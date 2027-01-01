/**
 * TP-Link 4G القديمة — TL-MR100 (وعائلتها MR6400/MR200 بنفس الفيرموير). العنوان 192.168.1.1 (tplinkmodem.net)، المستخدم admin.
 * المرحلة ١ (٢١ نوفمبر ٢٠٢٦، من ملف «مو مدعوم؟» عضو): التعرّف + الدخول + القراءة + كرت FULL (ردود أوامر القراءة). بدون أي أمر كتابة.
 *
 * من lib.js + encrypt.js + tpEncrypt.js في صفحة الراوتر:
 *  • POST /cgi/getParm ← var ee/nn/seq (مفتاح RSA-512 عام) — نفس NX200
 *  • INCLUDE_LOGIN_GDPR_ENCRYPT = 1 (الافتراضي — tpEncrypt.js و cryptoJS موجودة):
 *      hash = md5("admin"+كلمة) · مفتاح AES عشوائي · data = AES("admin\nكلمة")
 *      sign = RSA_nopad("key=K&iv=I&h=hash&s=" + (seq + طول data))   ← Encryptor.getSignature(seq+len, isLogin=1)
 *      POST /cgi/login?data=<data>&sign=<sign>&Action=1&LoginStatus=0
 *    = 0: POST /cgi/login?UserName=RSA("admin")&Passwd=RSA(base64(كلمة))&Action=1&LoginStatus=0
 *  • بعد الدخول: TokenID من «/» (var token="…")، والأوامر POST /cgi_gdpr «sign=h=…&s=…\r\ndata=AES(الطلب)» (أو /cgi?… بدون تشفير)
 *  • الطلب بالصيغة القديمة (mrReq) والرد كتل key=value + [error]N
 *  • أوامر الراديو في الصفحة: LTE_NET_STATUS · LTE_BAND_SEL · LTE_SEARCH_BAND · LTE_CELL_LOCK · LTE_NET_SEL · LTE_SMS_* · LTE_USSD
 *    ⚠️ أسماء حقول الإشارة ما شفناها (صفحة الحالة بعد الدخول) — mrSignal يطابق بالاسم، والتشخيص يسجّل الحقول كلها مرة.
 */
import { RouterDriver, Capability, Signal, NetworkInfo, SignalSnapshot, CellTower, DeviceDetails } from '../types';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import { http } from '../http';
import { diag } from '../../services/diag';
import { isLanHost } from '../../utils/host';
import { buildSnapshot } from '../../utils/snapshot';
import { scrubLive } from '../../services/routerDump';
import { isBadPassword, markBadPassword } from '../zte/formulaStore';
import type { ModelProfile } from '../models';
import { TpState, tpGenKeys, tpHash, tpBody, tpAesEncrypt, tpAesDecrypt, tpSign, tpParm, tpRsa, tpB64 } from '../tplink/crypto';
import { tpBusy, tpPageVars } from '../tplink/parse';
import { mrIsLoginPage, mrGdprFlag, mrLoginViaGdpr, mrHasUserField, mrPadFlag, mrAdminOnly, mrHasLte, mrReq, mrParse, mrRet, mrToken, mrSignal, mrOperator, mrLockLeft, mrMaxTries, MR_ERR_PWD, MR_READ_OIDS, ACT, MrAct } from './parse';

/** صفحات تغيّر شي — ما تنفتح */
const MR_DANGER = /reboot|reset|restore|factory|upgrade|firmware|logout|backup|config\.bin/i;

/**
 * جلسة الراوتر مشتركة بين نسخ الدرايفر (١١ ديسمبر — nsacombo عضو TP-Link 700E/MR6400):
 * الراوتر يربط الجلسة بآي بي الجوال. «إضافة راوتر» دخلت بنسخة (ret=0)، وبعدها طبقة الجلسات سوّت نسخة ثانية
 * ودخلت من جديد بمفاتيح AES جديدة ← الراوتر رد 500 على getParm و /cgi/login (فيه جلسة قائمة) وفشلت كل محاولة.
 * الحين: النسخة الجديدة تاخذ مفاتيح الجلسة القائمة (نفس الراوتر ونفس الكلمة) وتتأكد بقراءة قبل أي دخول.
 */
interface MrShared { st: TpState | null; token: string; gdpr: boolean; fp: string; at: number; user: string; noLte: boolean }
const SHARED = new Map<string, MrShared>();
const SHARED_AGE = 4 * 60 * 1000;
/** رفض لسبب غير الكلمة (ret غير 0 و71233): الدخول التلقائي يهدأ دقيقة — بدون ما نحسب الكلمة غلط */
const REFUSED = new Map<string, { fp: string; at: number; msg: string }>();
const REFUSED_MS = 60_000;

export class TplinkMrDriver implements RouterDriver {
  readonly id = 'tplink-mr';
  name = 'TP-Link MR';
  readonly capabilities: Capability[] = ['signal'];

  private host = '';
  private model = '';
  private gdpr = true;
  private st: TpState | null = null;
  private token = '';
  private creds: { user: string; password: string } | null = null;
  /** راوتر واي فاي بدون شريحة (oid_str.js ما فيه LTE_NET_STATUS — Archer C50) */
  private noLte = false;
  /** التوقيع بحشو PKCS1 (من tpEncrypt.js) */
  private pad = false;
  /** الصفحة تدخل بـ admin دايماً مهما كتب العضو */
  private adminOnly = false;
  private reloginAt = 0;
  private logged = false;
  private last: { at: number; f: Record<string, string> } | null = null;

  private base(h = this.host) { return 'http://' + h.replace(/^https?:\/\//, '').replace(/\/+$/, ''); }
  private async raw(path: string, init: RequestInit = {}, timeout = 8000) {
    const r = await http(this.base() + path, { ...init, headers: { Referer: this.base() + '/', ...(init.headers as Record<string, string> | undefined) } }, timeout);
    return { status: r.status, text: await r.text() };
  }
  /** رفض الراوتر = 500 فاضي بدون رأس كامل: أندرويد يقراه 500 أو ‎ProtocolException‎، والآيفون «cannot parse response» ← نعامله 500 (كان يطلع «تعذر الاتصال» ويعيد الدخول لحاله) */
  private async gdprPost(headers: Record<string, string>, body: string, timeout: number) {
    try { return await this.raw('/cgi_gdpr', { method: 'POST', headers, body }, timeout); }
    catch (e: any) {
      if (!/cannot parse response|ProtocolException|unexpected end of stream/i.test(String(e?.raw ?? ''))) throw e;
      diag('[tpmr] /cgi_gdpr: رد ما ينقرا ← نعامله 500');
      return { status: 500, text: '' };
    }
  }
  /** بدون شريحة ← نشيل getSignal من النسخة (صفحة الراوتر تطلع «راوتر واي فاي» بدل عداد الإشارة) */
  private setNoLte(v: boolean) {
    this.noLte = v;
    if (v) (this as any).getSignal = undefined; else delete (this as any).getSignal;
  }
  private setModel(m: string) { this.model = m; this.name = /tp-?link/i.test(m) ? m : `TP-Link ${m}`; }

  private async parm() {
    for (const method of ['POST', 'GET']) {
      try {
        const r = await this.raw('/cgi/getParm', { method }, 6000);
        const p = tpParm(r.text);
        diag(`[tpmr] getParm ${method} → ${r.status} · ${p ? '✓' : r.text.replace(/\s+/g, ' ').slice(0, 60)}`);
        if (p) return p;
      } catch (e: any) { diag(`[tpmr] getParm ${method} ✗ ${String(e?.message ?? e).slice(0, 60)}`); }
    }
    return null;
  }

  async detect(host: string): Promise<boolean> {
    if (!isLanHost(host)) return false;
    this.host = host;
    try {
      const t = (await this.raw('/', {}, 4000)).text;
      if (!mrIsLoginPage(t)) return false;
      const v = tpPageVars(t);
      if (v.model) this.setModel(v.model);
      return !!(await this.parm());
    } catch { return false; }
  }

  async identify(): Promise<ModelProfile | null> {
    const key = this.model.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return {
      id: 'tplink-mr' + (key ? '-' + key : ''), label: this.name, brand: 'tplink', tech: '4G',
      writeUnverified: true,
      note: this.noLte
        ? 'راوتر واي فاي بدون شريحة — الدعم: الدخول ومعلومات الجهاز. الإشارة والترددات تحتاج راوتر فيه شريحة.'
        : 'TP-Link 4G (MR). الدعم للحين: الدخول والإشارة. أرسل ملفات راوترك (الكرت تحت) عشان نضيف الترددات والبرج — صفحته فيها LTE_BAND_SEL و LTE_CELL_LOCK.',
    };
  }

  /** خيار التشفير من كود الصفحة (lib.js / oid_str.js) — ما لقيناه ← مشفّر (tpEncrypt.js موجود) */
  private async readFlag(page: string) {
    let f = mrGdprFlag(page);
    let oid = '';
    try { oid = (await this.raw('/js/oid_str.js', {}, 8000)).text; } catch {}
    if (f === null) f = mrGdprFlag(oid);
    if (f === null) { try { f = mrGdprFlag((await this.raw('/js/lib.js', {}, 8000)).text); } catch {} }
    this.adminOnly = mrAdminOnly(page, oid);
    const lte = mrHasLte(oid);
    this.setNoLte(lte === false);
    if (lte === false) diag('[tpmr] oid_str.js بدون LTE_NET_STATUS ← راوتر واي فاي بدون شريحة');
    this.gdpr = f ?? /tpEncrypt\.js/.test(page);
    this.pad = false;
    if (this.gdpr) {
      let p: boolean | null = null;
      try { p = mrPadFlag((await this.raw('/js/tpEncrypt.js', {}, 8000)).text); } catch {}
      this.pad = p ?? false;
      diag(`[tpmr] توقيع RSA ${p === null ? 'ما لقينا نوعه ← بدون حشو' : p ? 'بحشو' : 'بدون حشو'}${this.adminOnly ? ' · الصفحة تدخل بـ admin بس' : ''}`);
    }
    diag(`[tpmr] INCLUDE_LOGIN_GDPR_ENCRYPT = ${f === null ? `ما لقيناه ← ${this.gdpr ? 'مشفّر' : 'RSA بس'}` : f ? '1' : '0'}`);
  }

  async login(host: string, username: string, password: string, opts?: { lastTry?: boolean; fresh?: boolean }): Promise<void> {
    if (!isLanHost(host)) throw new Error('العنوان لازم يكون محلي (192.168 / 10 / 172)');
    this.host = host;
    const typed = (username || '').trim();
    const fp = bytesToHex(sha256(utf8ToBytes(`tpmr:${typed || 'admin'}:${password}`)));
    const key = 'tpmr:' + host;
    if (!opts?.fresh && !opts?.lastTry && await isBadPassword(key, fp)) {
      throw new Error('كلمة المرور المحفوظة رفضها الراوتر قبل — ما جرّبناها مرة ثانية عشان ما ينقفل. عدّلها من إعدادات الراوتر.');
    }
    const ref = REFUSED.get(host);
    if (!opts?.fresh && !opts?.lastTry && ref?.fp === fp && Date.now() - ref.at < REFUSED_MS) throw new Error(ref.msg);
    // جلسة قائمة من نسخة ثانية (نفس الراوتر والكلمة) ← نكمّل عليها بدون دخول جديد
    const sh = SHARED.get(host);
    if (sh && !opts?.fresh && sh.fp === fp && Date.now() - sh.at < SHARED_AGE) {
      this.st = sh.st; this.token = sh.token; this.gdpr = sh.gdpr; this.creds = { user: sh.user, password }; this.setNoLte(sh.noLte); this.logged = true; this.last = null;
      const ok = this.noLte ? await this.devInfo(false).catch(() => null) : await this.read(false).catch(() => null);
      diag(`[tpmr] جلسة قائمة ← ${ok ? 'كمّلنا عليها ✓' : 'ما ردت — دخول جديد'}`);
      if (ok) return;
      SHARED.delete(host);
    }
    this.st = null; this.token = ''; this.logged = false; this.last = null;
    await this.doLogin(host, typed, password, fp, key, true, !!opts?.lastTry);
  }

  /**
   * الدخول نفسه. retry = لو الراوتر رد 500 (فيه جلسة قائمة لآي بي الجوال من قبل — التطبيق انقفل/نسخة ثانية)
   * نسوي مثل صفحة الراوتر لما ما تقدر تكمّل على الجلسة (lib.js initIndex): $.cgi("/cgi/logout") برأس TokenID ثم نعيد مرة وحدة.
   */
  private async doLogin(host: string, typed: string, password: string, fp: string, key: string, retry: boolean, lastTry = false): Promise<void> {
    const page = (await this.raw('/', {}, 10000)).text;
    const v = tpPageVars(page);
    if (v.model) this.setModel(v.model);
    if ((v.forbidTime ?? 0) > 0) throw new Error(this.lockedMsg(page, v.forbidTime ?? 0));
    await this.readFlag(page);
    // C50: الصفحة تقفل بعد ١٠ غلط ساعتين (authTimes من الصفحة) — باقي محاولة وحدة ← ما نرسل إلا بطلب صريح
    const limit = v.maxAuthTimes ?? mrMaxTries(page);
    if (v.authTimes !== undefined && limit - v.authTimes <= 1 && !lastTry) {
      throw new Error(`الراوتر باقي له محاولة وحدة قبل ما يقفل الدخول ساعتين (${v.authTimes} محاولات غلط) — تأكد من الاسم والكلمة بصفحة الراوتر أول.`);
    }
    const viaGdpr = this.gdpr && mrLoginViaGdpr(page);
    const user = viaGdpr && !this.adminOnly && mrHasUserField(page) ? (typed || 'admin') : 'admin';
    const p = await this.parm();
    if (!p) {
      if (retry && await this.dropStale(page)) return this.doLogin(host, typed, password, fp, key, false, lastTry);
      throw new Error('الراوتر ما أعطى مفتاح الدخول (getParm) — اضغط «أرسل الخطأ للمطوّر»');
    }

    let r: { status: number; text: string };
    let ret: number | null = null;
    if (viaGdpr) {
      // مثل PCSubWin: [/cgi/login#…]0,2 username/password مشفّرة على /cgi_gdpr بتوقيع الدخول، والرد مشفّر
      this.st = { keys: tpGenKeys(), hash: tpHash(user, password), seq: p.seq, nn: p.nn, ee: p.ee, pad: this.pad };
      const plain = mrReq([{ type: ACT.CGI, oid: '/cgi/login', attrs: [`username=${user}`, `password=${password}`] }]);
      try { r = await this.gdprPost({ 'Content-Type': 'text/plain' }, tpBody(plain, this.st, true), 15000); }
      catch (e: any) { throw new Error(`الراوتر ما رد على الدخول — ${String(e?.message ?? e).slice(0, 60)}`); }
      let dec = '';
      try { dec = r.text.trim() ? tpAesDecrypt(r.text, this.st.keys) : ''; } catch {}
      ret = mrRet(dec || r.text);
      if (ret === null && dec) ret = mrParse(dec).error;
      diag(`[tpmr] login /cgi_gdpr (${user === 'admin' ? 'admin' : 'مستخدم مخصص'}، طول الكلمة ${password.length}) → ${r.status} · ret=${ret ?? '—'} · ${r.text.length}B${dec ? '' : ' · ما انفك'}`);
    } else {
      ({ r, ret } = await this.loginCgi(password, p));
    }
    // كلمة غلط عند C50/C55 (تقرير 0101-201250): رد مقطوع بدون رمز، والصفحة تعرف من authTimes بعد التحديث ← نسوي مثلها
    if (r.status >= 500 && ret === null && v.authTimes !== undefined) {
      const now = (await this.raw('/', {}, 6000).catch(() => ({ text: '' }))).text;
      const a = tpPageVars(now);
      diag(`[tpmr] رد مقطوع · authTimes ${v.authTimes} ← ${a.authTimes ?? '؟'} · forbidTime=${a.forbidTime ?? '؟'}`);
      if ((a.forbidTime ?? 0) > 0) { await markBadPassword(key, fp); throw new Error(this.lockedMsg(now, a.forbidTime ?? 0)); }
      if (a.authTimes !== undefined && a.authTimes > v.authTimes) return this.afterLogin(r, MR_ERR_PWD, user, password, fp, key);
    }
    if (r.status >= 500 && ret === null && retry && await this.dropStale(page)) return this.doLogin(host, typed, password, fp, key, false, lastTry);
    return this.afterLogin(r, ret, user, password, fp, key);
  }

  private lockedMsg(page: string, elapsed: number): string {
    return `الراوتر قافل الدخول بعد محاولات غلط — انتظر ${Math.max(1, Math.ceil(mrLockLeft(page, elapsed) / 60))} دقيقة وجرّب مرة وحدة.`;
  }

  /** الدخول القديم (MR100/MR6400): POST /cgi/login?data=…&sign=… أو RSA بس */
  private async loginCgi(password: string, p: { nn: string; ee: string; seq: number }): Promise<{ r: { status: number; text: string }; ret: number | null }> {
    let url: string;
    if (this.gdpr) {
      this.st = { keys: tpGenKeys(), hash: tpHash('admin', password), seq: p.seq, nn: p.nn, ee: p.ee, pad: this.pad };
      const data = tpAesEncrypt('admin\n' + password, this.st.keys);
      const sign = tpSign(this.st, data.length, true);
      url = `/cgi/login?data=${encodeURIComponent(data)}&sign=${sign}&Action=1&LoginStatus=0`;
    } else {
      url = `/cgi/login?UserName=${tpRsa('admin', p.nn, p.ee)}&Passwd=${tpRsa(tpB64(password), p.nn, p.ee)}&Action=1&LoginStatus=0`;
    }
    // مثل doLogin في صفحة MR6400: getBusy أول، ولو الراوتر مشغول بجلسة ثانية تنتظر ثانية وتعيد (مرتين بالكثير) وبعدها تدخل
    try {
      const busy = async () => tpBusy((await this.raw('/cgi/getBusy', { method: 'POST' }, 5000)).text);
      let b = await busy();
      diag(`[tpmr] getBusy: داخل=${b.logined ? 1 : 0} مشغول=${b.busy ? 1 : 0}`);
      for (let i = 0; i < 2 && b.logined && b.busy; i++) { await new Promise(res => setTimeout(res, 1000)); b = await busy(); }
    } catch {}
    let r: { status: number; text: string };
    try { r = await this.raw(url, { method: 'POST' }, 15000); }
    catch (e: any) { throw new Error(`الراوتر ما رد على الدخول — ${String(e?.message ?? e).slice(0, 60)}`); }
    let ret = mrRet(r.text);
    if (ret === null && this.st && r.text.trim()) { try { ret = mrRet(tpAesDecrypt(r.text, this.st.keys)); } catch {} }
    diag(`[tpmr] login (${this.gdpr ? 'مشفّر' : 'RSA'}، طول الكلمة ${password.length}) → ${r.status} · ret=${ret ?? '—'} · ${r.text.length}B`);
    return { r, ret };
  }

  private async afterLogin(r: { status: number; text: string }, ret: number | null, user: string, password: string, fp: string, key: string): Promise<void> {
    if (ret === MR_ERR_PWD) {
      await markBadPassword(key, fp);
      const pg = (await this.raw('/', {}, 6000).catch(() => ({ text: '' }))).text;
      const after = tpPageVars(pg);
      const left = after.authTimes !== undefined ? (after.maxAuthTimes ?? mrMaxTries(pg)) - after.authTimes : undefined;
      throw new Error(`${user !== 'admin' ? 'اسم المستخدم أو ' : ''}كلمة المرور غلط — اكتب ${user !== 'admin' ? 'الاسم و' : ''}كلمة دخول صفحة الراوتر (الافتراضية admin أو اللي غيّرتها أول مرة)${left !== undefined && left >= 0 ? ` · باقي ${left} محاولات` : ''}`);
    }
    // صفحة الراوتر نفسها ما تحسب إلا 71233 «كلمة غلط» (setup-login-1227-123430: MR6400 رد -1) ← ما نوسم الكلمة المحفوظة
    if (ret !== null && ret !== 0) {
      const after = tpPageVars((await this.raw('/', {}, 6000).catch(() => ({ text: '' }))).text);
      diag(`[tpmr] رفض برمز ${ret} · authTimes=${after.authTimes ?? '؟'} forbidTime=${after.forbidTime ?? '؟'}`);
      const msg = `الراوتر رفض الدخول (رمز ${ret})، وما قال إن الكلمة خطأ. سكّر صفحة الراوتر وتطبيق Tether لو مفتوحين، وجرّب بعد دقيقة. لو تكرر اضغط «أرسل الخطأ للمطوّر».`;
      REFUSED.set(this.host, { fp, at: Date.now(), msg });
      throw new Error(msg);
    }
    REFUSED.delete(this.host);
    // TokenID من الصفحة بعد الدخول
    try { this.token = mrToken((await this.raw('/', {}, 10000)).text) ?? ''; } catch {}
    diag(`[tpmr] TokenID ${this.token ? '✓' : '✗'}`);
    this.creds = { user, password };
    this.logged = true;
    // نتأكد بقراءة (راوتر بدون شريحة ← معلومات الجهاز)
    const f = this.noLte ? await this.devInfo(false).catch(() => null) : await this.read(false).catch(() => null);
    if (!f) {
      if (r.status >= 400) { this.logged = false; throw new Error(`الدخول فشل (HTTP ${r.status}) — اضغط «أرسل الخطأ للمطوّر»`); }
      diag('[tpmr] بعد الدخول: القراءة ما ردت (نكمّل — الأسماء تنشاف في FULL)');
    }
    SHARED.set(this.host, { st: this.st, token: this.token, gdpr: this.gdpr, fp, at: Date.now(), user, noLte: this.noLte });
    await markBadPassword(key, null);
  }

  /** فيه جلسة قائمة؟ (var token في الصفحة) ← GET /cgi/logout برأس TokenID مثل صفحة الراوتر · true = سوّيناه */
  private async dropStale(page: string): Promise<boolean> {
    let tok = mrToken(page);
    if (!tok) { try { tok = mrToken((await this.raw('/', {}, 6000)).text); } catch {} }
    if (!tok) return false;
    SHARED.delete(this.host);
    try {
      const r = await this.raw('/cgi/logout', { headers: { TokenID: tok } }, 8000);
      diag(`[tpmr] الراوتر رد 500 وفيه جلسة قائمة ← خروج منها (/cgi/logout) → ${r.status} · نعيد الدخول مرة`);
    } catch (e: any) { diag(`[tpmr] /cgi/logout ✗ ${String(e?.message ?? e).slice(0, 60)}`); }
    await new Promise(res => setTimeout(res, 800));
    return true;
  }

  async logout(): Promise<void> { /* ما نرسل خروج — الصفحة نفسها تتعامل مع جلسة وحدة */ }

  /** طلب أوامر — مشفّر على /cgi_gdpr أو عادي على /cgi?… · الجلسة انتهت ← دخول جديد مرة كل دقيقتين بالكثير */
  private async exe(acts: MrAct[], again = true): Promise<{ text: string; parsed: ReturnType<typeof mrParse> }> {
    if (!this.logged) {
      if (!this.creds) throw new Error('ما دخلنا الراوتر');
      await this.login(this.host, this.creds.user, this.creds.password);
    }
    const plain = mrReq(acts);
    const headers: Record<string, string> = { 'Content-Type': 'text/plain', ...(this.token ? { TokenID: this.token } : {}) };
    let text = '', status = 0;
    if (this.gdpr && this.st) {
      const r = await this.gdprPost(headers, tpBody(plain, this.st, false), 10000);
      status = r.status;
      try { text = tpAesDecrypt(r.text, this.st.keys); } catch { text = ''; }
    } else {
      const r = await this.raw('/cgi?' + acts.map(a => a.type).join('&'), { method: 'POST', headers, body: plain.replace(/^[^\r\n]*\r\n/, '') }, 10000);
      status = r.status; text = r.text;
    }
    const parsed = mrParse(text);
    if (parsed.blocks.length) { const sh = SHARED.get(this.host); if (sh && sh.st === this.st) sh.at = Date.now(); }
    if ((status === 403 || status === 401 || !parsed.blocks.length && parsed.error === null) && again && this.creds && Date.now() - this.reloginAt > 120_000) {
      this.reloginAt = Date.now();
      diag(`[tpmr] الأمر رجع ${status} بدون بيانات — الجلسة انتهت؟ دخول جديد`);
      this.logged = false;
      await this.login(this.host, this.creds.user, this.creds.password, { fresh: true });
      return this.exe(acts, false);
    }
    return { text, parsed };
  }

  /** LTE_NET_STATUS + WAN_LTE_LINK_CFG (كل الحقول) — مرة كل ٣ ثواني بالكثير */
  private logged1 = false;
  private async read(again = true): Promise<Record<string, string> | null> {
    if (this.last && Date.now() - this.last.at < 3000) return this.last.f;
    const { parsed } = await this.exe([
      { type: ACT.GET, oid: 'LTE_NET_STATUS', stack: '2,1,0,0,0,0' },
      { type: ACT.GET, oid: 'WAN_LTE_LINK_CFG', stack: '2,1,0,0,0,0' },
    ], again);
    if (!parsed.blocks.length) { diag(`[tpmr] القراءة: بدون كتل (error ${parsed.error ?? '—'})`); return null; }
    const f: Record<string, string> = {};
    for (const b of parsed.blocks) Object.assign(f, b.f);
    if (!this.logged1) {
      this.logged1 = true;
      diag(`[tpmr] الحقول: ${scrubLive(Object.entries(f).map(([k, x]) => `${k}=${String(x).slice(0, 20)}`).join(' · ')).slice(0, 1200)}`);
    }
    this.last = { at: Date.now(), f };
    return f;
  }

  async isConnected(): Promise<boolean> {
    try { await this.raw('/', {}, 4000); return true; } catch { return false; }
  }

  async getSignal(): Promise<Signal> {
    const f = await this.read();
    if (!f) throw new Error('الراوتر ما رد على قراءة الإشارة');
    return mrSignal(f);
  }

  async getNetworkInfo(): Promise<NetworkInfo> {
    if (this.noLte) return { supports5g: false };
    const f = (await this.read().catch(() => null)) ?? {};
    const cs = Object.entries(f).find(([k]) => /connect_?stat/i.test(k))?.[1];
    return { operator: mrOperator(f), mode: '4G', supports5g: false, connected: cs === undefined ? undefined : /^(1|2|connected)$/i.test(cs) };
  }

  async getSnapshot(): Promise<SignalSnapshot> {
    const sig = await this.getSignal();
    return buildSnapshot(sig, [], cellsOf(sig), { driverId: this.id, driverName: this.name });
  }
  async getCells(): Promise<CellTower[]> { return cellsOf(await this.getSignal()); }

  /** IGD_DEV_INFO (الموديل والفيرموير) — null = ما رد */
  private async devInfo(again = true): Promise<Record<string, string> | null> {
    const { parsed } = await this.exe([{ type: ACT.GET, oid: 'IGD_DEV_INFO', stack: '0,0,0,0,0,0', attrs: ['modelName', 'softwareVersion', 'hardwareVersion'] }], again);
    const f = parsed.blocks[0]?.f;
    if (!f || !Object.keys(f).length) { diag(`[tpmr] IGD_DEV_INFO: بدون كتل (error ${parsed.error ?? '—'})`); return null; }
    return f;
  }

  async getDeviceDetails(): Promise<DeviceDetails> {
    let sw = '';
    try {
      const f = (await this.devInfo()) ?? {};
      if (f.modelName) this.setModel(f.modelName);
      sw = f.softwareVersion ?? '';
    } catch {}
    return { model: this.name, software: `${sw || 'mr'}|tpmr-pages-2` };
  }

  /** FULL: ردود أوامر القراءة (/_bandly/oid/…) + «/» بعد الدخول */
  afterLoginPages(): string[] {
    // صفحات الحالة من قائمة MR6400 (frame/menu.htm: status.htm · networkMap.htm · basicLte.htm) — فيها أسماء خانات الإشارة
    const v: string[] = ['/', '/main/status.htm', '/main/networkMap.htm', '/main/basicLte.htm', '/main/advanceLte.htm'];
    for (const o of MR_READ_OIDS) for (const s of o.stacks) v.push(`/_bandly/oid/get/${o.oid}/${s.replace(/,/g, '-')}.txt`);
    return v;
  }
  async fetchAuthPage(path: string): Promise<{ ok: boolean; status: number; text: string; type: string }> {
    const m = path.match(/^\/_bandly\/oid\/get\/([A-Z0-9_]+)\/([\d-]+)\.txt$/);
    if (m) {
      try {
        const { text, parsed } = await this.exe([{ type: ACT.GET, oid: m[1], stack: m[2].replace(/-/g, ',') }]);
        return { ok: true, status: 200, text: scrubLive(text) || `(فاضي · error ${parsed.error ?? '—'})`, type: 'text/plain' };
      } catch (e: any) {
        return { ok: true, status: 200, text: `خطأ: ${String(e?.message ?? e).slice(0, 120)}`, type: 'text/plain' };
      }
    }
    if (MR_DANGER.test(path)) return { ok: false, status: 0, text: '', type: '' };
    try {
      const r = await this.raw(path, this.token ? { headers: { TokenID: this.token } } : {}, 10000);
      const type = /\.js(\?|$)/i.test(path) ? 'application/javascript' : /\.css(\?|$)/i.test(path) ? 'text/css' : 'text/html';
      return { ok: r.status >= 200 && r.status < 400, status: r.status, text: r.text.replace(/(\bvar\s+token\s*=\s*")[^"]*"/, '$1«محذوف»"'), type };
    } catch { return { ok: false, status: 0, text: '', type: '' }; }
  }
}

function cellsOf(s: Signal): CellTower[] {
  if (s.rsrp === undefined) return [];
  const b = s.band ? Number(String(s.band).replace(/\D/g, '')) : undefined;
  return [{ kind: 'serving', tech: 'LTE', band: b || undefined, pci: s.pci, cellId: s.cellId, arfcn: s.earfcn, rsrp: s.rsrp, rsrq: s.rsrq, sinr: s.sinr, rssi: s.rssi }];
}
