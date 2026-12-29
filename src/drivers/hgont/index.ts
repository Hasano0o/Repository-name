/**
 * هواوي فايبر (ONT): DG8245V (STC) · HG8245W5 · HG8245X6-8Ne («Mobily Fiber») · LG8245X6 — راوترات ألياف بدون شريحة.
 * المرحلة ١ (٧ نوفمبر ٢٠٢٦): التعرّف + الدخول + كرت FULL (صفحات ما بعد الدخول) — بدون أي أمر كتابة.
 * المرحلة ٢ (بعد أول FULL): قوة الإشارة الضوئية (Rx/Tx dBm) · الأجهزة · إعادة التشغيل.
 *
 * الدخول من كود صفحاتهم (parse.ts): رمز (من الصفحة أو /asp/GetRandCount.asp) ← POST /login.cgi بكلمة base64.
 * ⚠️ DG8245V يقفل بعد ٣ محاولات غلط (errloginlockNum='3'، LockTime 60) ← محاولة وحدة لكل دخول،
 *    والكلمة المرفوضة تنحفظ وما نعيدها لحالنا (نفس ZTE).
 */
import { kindOf, ontKind, saveName } from '../hostName';
import { noChange } from '../noChange';
import { RouterDriver, Capability, DeviceDetails, NetworkInfo, ConnectedDevice, OpticReading, RouterExtras, WifiRadio, WifiTuning } from '../types';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import { http } from '../http';
import { diag } from '../../services/diag';
import { isLanHost } from '../../utils/host';
import { isBadPassword, markBadPassword } from '../zte/formulaStore';
import type { ModelProfile } from '../models';
import * as X from './x6';
import * as Q from './q';
import { ontHttpsPort, isOntLoginPage, tokenFromPage, tokenFromReply, productName, loginLanguage, lockInfo, loginBody, pageSendsLanguage, cookieFrom, deviceInfo, userDevices, uplinkState, opticInfo, pageUsesSha256, parseRandInfo, sha256LoginPassword, ontFailLocked } from './parse';

export class HuaweiOntDriver implements RouterDriver {
  // ⚠️ المعرّف بدون كلمة «huawei»: قاعدة كرت FULL تعامل أي «huawei» كراوتر شريحة (ما يطلع إلا لموديل مجهول)
  readonly id = 'hgont';
  name = 'هواوي فايبر';
  capabilities: Capability[] = ['devices'];

  private host = '';
  private model = '';
  private logged = false;

  /** https لو صفحة http تحوّل لها (ontHttpsPort — DN8245V-56). ينضبط في detect/login */
  private tls: number | null = null;
  private base(host = this.host) {
    const h = host.replace(/^https?:\/\//, '').replace(/\/+$/, '');
    return this.tls ? `https://${h}${this.tls === 443 ? '' : ':' + this.tls}` : 'http://' + h;
  }
  /** «/» — ولو هي صفحة التحويل لـ https نلحقها (شهادة ذاتية — محلي بس) */
  private async home(timeout: number) {
    this.tls = null;
    let r = await this.get('/', timeout);
    const port = ontHttpsPort(r.text);
    if (port) {
      this.tls = port;
      diag(`[ont] الصفحة تحوّل لـ https:${port} — نكمّل عليها`);
      r = await this.get('/', timeout);
    }
    return r;
  }
  /**
   * كوكي يدوي (credentials: 'omit') — جرة النظام كانت تغطي على «Cookie=body:Language:…:id=-1» حقت الدخول
   * (الصفحة تمسح الكوكيز وتكتب هذي قبل login.cgi). ١٤ نوفمبر: DG8245V بكلمة الملصق الصحيحة + LG8245X6 + HS8145C5 كلهم رفض.
   * الجلسة بعد الدخول من set-cookie، ونعطيها للجامع (authHeaders) عشان صفحات ما بعد الدخول.
   */
  private cookie = '';
  private async req(path: string, init: RequestInit = {}, timeout = 8000, cookieOverride?: string) {
    const ck = cookieOverride ?? this.cookie;
    const headers = { ...(init.headers as Record<string, string> | undefined), ...(ck ? { Cookie: ck } : {}) };
    const r = await http(this.base() + path, { ...init, headers, credentials: 'omit' } as RequestInit, timeout);
    let sc = '';
    try { sc = r.headers?.get?.('set-cookie') || ''; } catch {}
    const c = sc ? cookieFrom(sc) : '';
    if (c) this.cookie = c;
    return { status: r.status, text: await r.text(), setCookie: !!c };
  }
  private async get(path: string, timeout = 8000) {
    return this.req(path, { method: 'GET' }, timeout);
  }
  authHeaders(): Record<string, string> { return this.cookie ? { Cookie: this.cookie } : {}; }
  /** آخر دخول ناجح (بالذاكرة بس) — عشان نجدد الجلسة لو انتهت وقت سحب الصفحات */
  private creds: { user: string; password: string } | null = null;
  private reloginAt = 0;
  /**
   * صفحة بعد الدخول من خلال الدرايفر نفسه (نفس الكوكي) — الجامع يستخدمها بدل fetch حقه.
   * FULL ١٤ نوفمبر ٢٣:٠٣: كل الصفحات رجعت «Waiting… top.location.replace('/')» (530B) والدرايفر نفسه فتح /index.asp (21516B)
   * ← الجلسة راحت قبل الجامع. لو شفنا صفحة التحويل ندخل من جديد مرة وحدة ونعيد.
   */
  async fetchAuthPage(path: string): Promise<{ ok: boolean; status: number; text: string; type: string }> {
    const expired = (t: string) => t.length < 1500 && /top\.location\.replace\(\s*pageName\s*\)|<title>\s*Waiting/i.test(t) && /pageName\s*=\s*['"]\/['"]/.test(t);
    let r = await this.get(path, 10000);
    // دخول جديد مرة وحدة بس لكل دقيقتين — HG8145V5 (١٥ نوفمبر) رجّع 403 لكل صفحة فصار يدخل مع كل صفحة (يحرق محاولات)
    if ((expired(r.text) || r.status === 403) && this.creds && Date.now() - this.reloginAt > 120_000) {
      this.reloginAt = Date.now();
      diag(`[ont] الجلسة انتهت عند ${path} — دخول جديد`);
      try { await this.login(this.host, this.creds.user, this.creds.password, { fresh: true }); r = await this.get(path, 10000); } catch {}
    }
    const type = /\.js(\?|$)/i.test(path) ? 'application/javascript' : /\.css(\?|$)/i.test(path) ? 'text/css' : 'text/html';
    return { ok: r.status >= 200 && r.status < 400, status: r.status, text: r.text, type };
  }

  async detect(host: string): Promise<boolean> {
    if (!isLanHost(host)) return false;
    this.host = host;
    try {
      const r = await this.home(4000);
      if (!isOntLoginPage(r.text)) return false;
      const p = productName(r.text);
      if (p) this.setModel(p);
      return true;
    } catch { return false; }
  }

  /** الموديل من صفحة معلومات الجهاز — صفحة الدخول أحياناً اسم الشركة («Mobily Fiber») */
  private real = '';
  /** موديل عرفنا أوامره من صفحاته */
  private known(m: string) { return X.isX6Model(m) || Q.isQModel(m); }
  private get isQ() { return Q.isQModel(this.realModel()); }
  private realModel() { return this.known(this.model) ? this.model : this.real; }
  private async readRealModel(): Promise<void> {
    if (/^[A-Z]{2}\d{4}/i.test(this.model)) return;
    try {
      const m = deviceInfo((await this.get('/html/ssmp/deviceinfo/deviceinfo.asp')).text)?.model;
      if (m) { this.real = m; diag(`[ont] الموديل الفعلي: ${m}`); this.applyX6(this.known(m)); }
    } catch {}
  }
  private setModel(p: string) {
    this.model = p;
    this.name = /huawei/i.test(p) ? p : `هواوي فايبر ${p}`;
    this.applyX6(this.known(this.realModel()));
  }

  async identify(): Promise<ModelProfile | null> {
    if (!this.model) { try { const p = productName((await this.get('/')).text); if (p) this.setModel(p); } catch {} }
    const key = this.model.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return {
      id: 'hgont' + (key ? '-' + key : ''), label: this.name, brand: 'ont', tech: '4G',
      writeUnverified: true,
      note: this.known(this.realModel())
        ? 'راوتر فايبر (ألياف) — ما فيه شريحة ولا ترددات. التحكم: إعادة التشغيل، اسم الواي فاي وكلمته، القناة وعرضها وقوة الإرسال، تشغيل النطاقات، حظر الأجهزة، الأنوار.'
        : 'راوتر فايبر (ألياف) — ما فيه شريحة ولا ترددات. الدعم للحين: الدخول بس. أرسل ملفات راوترك عشان نضيف قوة الإشارة الضوئية والأجهزة.',
    };
  }

  async login(host: string, username: string, password: string, opts?: { lastTry?: boolean; fresh?: boolean }): Promise<void> {
    if (!isLanHost(host)) throw new Error('العنوان لازم يكون محلي (192.168 / 10 / 172)');
    this.host = host;
    this.logged = false;
    this.cookie = '';
    const user = (username || '').trim() || 'admin';
    const fp = bytesToHex(sha256(utf8ToBytes(`ont:${user}:${password}`)));
    const key = 'ont:' + host;
    // كلمة انرفضت قبل ← ما نحرق محاولة (الجهاز يقفل بعد ٣) — إلا لو المستخدم كتبها بنفسه
    if (!opts?.fresh && !opts?.lastTry && await isBadPassword(key, fp)) {
      throw new Error('كلمة المرور المحفوظة رفضها الراوتر قبل — ما جرّبناها مرة ثانية عشان ما ينقفل. عدّلها من إعدادات الراوتر.');
    }
    const page = (await this.home(10000)).text;
    // https رجّع صفحة فاضية أو نفس التحويل ← مو جلسة شغالة
    if (this.tls && (!page.trim() || ontHttpsPort(page))) throw new Error('راوترك يفتح على https وما رد علينا عليها — تأكد إنك على شبكة الراوتر وجرّب مرة ثانية.');
    if (!isOntLoginPage(page)) {
      // دخلنا قبل (الجلسة شغالة) — الصفحة الرئيسية بدل الدخول
      diag('[ont] / مو صفحة دخول — نعتبر الجلسة شغالة');
      this.logged = true;
      return;
    }
    const p = productName(page); if (p) this.setModel(p);
    const lk = lockInfo(page);
    if (lk.leftSecs > 0) throw new Error(`الراوتر قافل الدخول بعد محاولات غلط — انتظر ${lk.leftSecs} ثانية وجرّب`);
    // FailStat=1 (HG8145X6 STC ١٦ نوفمبر): الصفحة نفسها تقفل الخانات «تم إجراء المحاولة مرات عديدة» — أي محاولة ثانية ما تفيد وتطوّل القفل
    if (ontFailLocked(page)) {
      diag('[ont] FailStat=1 — الراوتر قافل الدخول (محاولات كثيرة) — ما نرسل شي');
      throw new Error('الراوتر قافل الدخول من كثر المحاولات الغلط. طفّه من الكهرب ٣٠ ثانية وشغّله، وبعدها ادخل مرة وحدة بالاسم والكلمة اللي على ملصق الفايبر.');
    }
    // الفيرموير الجديد: الرمز والملح والتكرارات من GetRandInfo.asp والكلمة PBKDF2-SHA256 (loginWithSha256 في الصفحة)
    let sha: [string, string, number] | null = null;
    if (pageUsesSha256(page)) {
      try {
        const r = await this.req('/asp/GetRandInfo.asp?&1=1', {
          method: 'POST', headers: { 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
          body: 'Username=' + encodeURIComponent(user),
        }, 8000);
        sha = parseRandInfo(r.text);
        diag(`[ont] GetRandInfo → ${r.status} · ${sha ? `تكرارات ${sha[2]}` : `ما فهمنا الرد: ${r.text.replace(/[0-9a-f]{16,}/gi, '«…»').slice(0, 80)}`}`);
      } catch {}
    }
    let token = sha?.[0] ?? tokenFromPage(page);
    if (!token) {
      try {
        const r = await this.req('/asp/GetRandCount.asp', {
          method: 'POST', headers: { 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' }, body: '',
        }, 8000);
        token = tokenFromReply(r.text);
      } catch {}
    }
    diag(`[ont] الرمز: ${token ? (tokenFromPage(page) ? 'من الصفحة' : 'GetRandCount') : 'ما لقيناه'} · ${this.model || '؟'} · القفل بعد ${lk.maxTries ?? '؟'}`);
    if (!token) throw new Error('صفحة الدخول في راوترك مختلفة عن اللي نعرفه — اضغط «أرسل الخطأ للمطوّر» عشان نضيفها');
    const lang = loginLanguage(page);
    const withLang = pageSendsLanguage(page);
    let res: { status: number; text: string; setCookie: boolean };
    try {
      // نفس صفحة الجهاز: تمسح الكوكيز وتكتب document.cookie = "Cookie=body:Language:<لغة>:id=-1" — ولا شي غيره
      res = await this.req('/login.cgi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: this.base() + '/' },
        body: sha
          ? `UserName=${encodeURIComponent(user)}&PassWord=${encodeURIComponent(await sha256LoginPassword(password, sha[1], sha[2]))}&Language=${encodeURIComponent(lang)}&x.X_HW_Token=${encodeURIComponent(token)}`
          : loginBody(user, password, lang, token, withLang),
      }, 15000, `Cookie=body:Language:${lang}:id=-1`);
      diag(`[ont] login.cgi${sha ? ' (sha256)' : ''}: Language ${sha || withLang ? 'مع' : 'بدون'} · set-cookie ${res.setCookie ? '✓' : '✗'}`);
    } catch (e) {
      throw new Error(`الراوتر ما رد على الدخول (POST /login.cgi) — ${String((e as any)?.message ?? e).slice(0, 60)}`);
    }
    // بعد الدخول: «/» يرجع الصفحة الرئيسية — لو رجع فورم الدخول = ما دخلنا
    // الحكم من رد login.cgi نفسه: فشل = صفحة الدخول (فورم + عدّاد المحاولات). نجاح = رد صغير يحوّل للرئيسية + set-cookie.
    // تقرير ١٤ نوفمبر ٢٢:٣٧ (DG8245V): login.cgi → 200 · 538B · set-cookie ✓ وبعدها «/» رجّع فورم الدخول بـ «محاولات 0»
    // (يعني الراوتر ما حسبها غلط) ← كنا نحكم من «/» ونقول «الكلمة غلط» وهي صحيحة. «/» عند هالأجهزة يبقى صفحة الدخول.
    const after = res.text;
    let ok = !isOntLoginPage(after);
    let fakeOk = false;
    diag(`[ont] رد login.cgi: ${after.replace(/\s+/g, ' ').replace(/[0-9a-f]{16,}/gi, '«…»').slice(0, 160)}`);
    if (ok) {
      // تأكيد للتشخيص بس (ما يغيّر الحكم): الرئيسية بالجلسة
      try {
        const h = await this.get('/index.asp', 10000);
        diag(`[ont] /index.asp بعد الدخول → ${h.status} · ${h.text.length}B · ${isOntLoginPage(h.text) ? 'فورم دخول ⚠️' : 'الرئيسية ✓'}`);
        // HG8145V5/X6 (١٥–١٦ نوفمبر): login.cgi ما رجّع فورم الدخول بس بدون كوكي وكل الصفحات 403 ← ما دخلنا.
        // كنا نقول «فيرموير جديد يشفّر الكلمة» — بس صفحاتهم (COMMON4 / STC2) تدخل بنفس طريقتنا (GetRandCount + base64)،
        // والراوتر يعدّ المحاولة (يقفل بعدها) ← الرفض من اسم المستخدم/الكلمة. نعلّمها غلط عشان الخلفية ما تحرق محاولات.
        if (h.status === 403 && !res.setCookie) { ok = false; fakeOk = true; }
      } catch {}
    }
    const lk2 = lockInfo(after);
    diag(`[ont] login.cgi → ${res.status} · ${res.text.length}B · ${ok ? 'دخلنا ✓' : `رفض${lk2.times !== undefined ? ` (محاولات ${lk2.times})` : ''}${lk2.leftSecs ? ` · قفل ${lk2.leftSecs}ث` : ''}`}`);
    if (fakeOk && pageUsesSha256(page) && !sha) {
      // صفحة sha256 فعلاً (DVODACOM2WIFI) وما قدرنا نجيب الملح — هنا بس المشكلة في طريقة الدخول
      throw new Error('راوترك بفيرموير جديد يشفّر الكلمة بطريقة ثانية — نضيفها قريب. اضغط «أرسل الخطأ للمطوّر».');
    }
    if (fakeOk) diag('[ont] login.cgi بدون كوكي والصفحات 403 ← الراوتر رفض الاسم/الكلمة');
    if (ontFailLocked(after)) {
      await markBadPassword(key, fp);
      throw new Error('الراوتر قافل الدخول من كثر المحاولات الغلط. طفّه من الكهرب ٣٠ ثانية وشغّله، وبعدها ادخل مرة وحدة بالاسم والكلمة اللي على ملصق الفايبر.');
    }
    if (!ok) {
      await markBadPassword(key, fp);
      if (lk2.leftSecs > 0) throw new Error(`الراوتر قفل الدخول ${lk2.leftSecs} ثانية بعد محاولات غلط — انتظر وجرّب بالكلمة اللي على الملصق`);
      throw new Error(`الراوتر رفض اسم المستخدم أو الكلمة. أجهزة الفايبر غالباً اسم المستخدم مو admin — شوف الملصق (مثل «user» عند STC) واكتبه مع الكلمة اللي جنبه. انتبه: الراوتر يقفل بعد ${lk.maxTries ?? 3} محاولات غلط.`);
    }
    await markBadPassword(key, null);
    this.creds = { user, password };
    this.logged = true;
    await this.readRealModel();
  }

  async logout(): Promise<void> {
    // ما نعرف أمر الخروج بدليل للحين — نخلي الجلسة تنتهي لحالها (ما نرسل شي ما شفناه)
    this.logged = false;
  }

  /** صفحات بعد الدخول للجامع (FULL/AUTH) — عرض GET بس. مسارات هواوي ONT المعروفة؛ اللي ما يرد يتسجّل «ما وصل» */
  afterLoginPages(): string[] {
    return [
      '/', '/index.asp', '/CustomApp/mainpage.asp', '/html/ssmp/default/default.asp',
      '/html/amp/opticinfo/opticinfo.asp', '/html/ssmp/deviceinfo/deviceinfo.asp',
      '/html/bbsp/waninfo/waninfo.asp', '/html/bbsp/userdevinfo/userdevinfo.asp',
      '/html/amp/wlaninfo/wlaninfo.asp', '/html/amp/wlanbasic/WlanBasic.asp', '/html/amp/wlanadv/WlanAdvance.asp',
      '/html/bbsp/dhcpinfo/dhcpinfo.asp', '/html/ssmp/devmanage/devmanage.asp', '/html/ssmp/reset/reset.asp',
      '/html/ssmp/accoutcfg/ontmngt.asp', '/html/ssmp/common/getmenu.asp', '/menu.asp', '/frame.asp',
      // DG8245V: الإشارة الضوئية — مسارات هواوي الثانية (opticinfo.asp ما وصل في FULL ١٤ نوفمبر)
      '/html/amp/opticinfo/opticinfo_ont.asp', '/html/amp/ponopticinfo/ponopticinfo.asp', '/html/bbsp/common/GetLanUserDevInfo.asp',
      '/html/ssmp/devmanage/cfgfile.asp', '/html/ssmp/reset/rebootdevice.asp',
    ];
  }

  async isConnected(): Promise<boolean> {
    try { await this.get('/', 4000); return true; } catch { return false; }
  }

  /** DG8245V ١٤ نوفمبر: PonMode='ge' ← النت داخل من كابل إيثرنت مو من الفايبر (ما فيه قراءة ضوئية أصلاً) */
  async getNetworkInfo(): Promise<NetworkInfo> {
    try {
      const u = uplinkState((await this.fetchAuthPage('/html/bbsp/common/ontstate.asp')).text);
      if (u) return { connected: u.online, mode: u.mode };
    } catch {}
    return { connected: true, mode: 'فايبر' };
  }

  /** software = نسخة قائمة الصفحات — نرفعها لو أضفنا صفحات عشان يرجع كرت FULL */
  async getDeviceDetails(): Promise<DeviceDetails> {
    // software = نسخة قائمة الصفحات (كرت FULL يرجع لو تغيّرت) — نخليها لو الصفحة ما قرت
    let info: ReturnType<typeof deviceInfo> = null;
    try { info = deviceInfo((await this.fetchAuthPage('/html/ssmp/deviceinfo/deviceinfo.asp')).text); } catch {}
    if (!info) return { model: this.name, software: 'hgont-pages-2' };
    return { model: info.model || this.name, software: info.software, hardware: info.hardware, imei: info.serial };
  }

  /** الإشارة الضوئية — opticinfo.asp (موبايلي فايبر HG8245X6 ١٤ نوفمبر). على كيبل إيثرنت (DG8245V · LG8245X6) الصفحة ما ترد ← viaEthernet */
  async getOptic(): Promise<OpticReading | null> {
    const r = await this.fetchAuthPage('/html/amp/opticinfo/opticinfo.asp');
    const o = r.ok ? opticInfo(r.text) : null;
    if (o?.rx !== undefined) return o;
    // ما فيه قراءة ← نسأل الراوتر من وين داخل النت (LG8245X6 على كيبل إيثرنت: صفحة الضوء 404)
    try {
      const u = uplinkState((await this.fetchAuthPage('/html/bbsp/common/ontstate.asp')).text);
      if (u?.viaEthernet) return { linkOk: false, viaEthernet: true };
    } catch {}
    return o;
  }

  /** الأجهزة المتصلة (Online بس) — GetLanUserDevInfo.asp (قراءة بس؛ الحظر ما شفنا أمره) */
  async getDevices(): Promise<ConnectedDevice[]> {
    const r = await this.fetchAuthPage('/html/bbsp/common/GetLanUserDevInfo.asp');
    return userDevices(r.text).filter(d => d.online).map(d => ({ mac: d.mac, ip: d.ip, name: d.name, ...(d.hostName ? { hostName: d.hostName } : {}), ...kindOf(ontKind(d.port)) }));
  }
  /** الموديلات اللي فتحنا كتابتها بس (نفس شرط الحظر)، وغير HG8245Q (صفحته ما شفنا فيها الاسم) */
  async canRenameDevice(): Promise<boolean> {
    return !!this.blockDevice && !this.isQ && X.nameShown(await this.x6Page(X.NAME_PAGE));
  }
  async renameDevice(mac: string, name: string): Promise<void> {
    const rows = async () => userDevices((await this.fetchAuthPage('/html/bbsp/common/GetLanUserDevInfo.asp')).text);
    const m = X.normMac(mac);
    await saveName({
      raw: name, max: 32, bytes: true, gap: 1500, read: async () => (await rows()).find(d => d.mac === m)?.name ?? null,
      write: async n => {
        const d = (await rows()).find(x => x.mac === m);
        if (!d?.domain || !/^InternetGatewayDevice\.LANDevice\.1\.X_HW_UserDev\.\d+$/.test(d.domain)) throw noChange('ما لقينا الجهاز في قائمة الراوتر.');
        await this.x6Send(X.aliasReq(d.domain, n, d.type || '0'), X.NAME_PAGE, await this.x6Page(X.NAME_PAGE));
      },
    });
  }

  // ───────────────────────── HG8145X6-10: أوامر التغيير (الدفعة الأولى — x6.ts) ─────────────────────────
  // تنفتح لهالموديل بس (غيره من الفايبر يبقى دخول + قراءة). الأوامر من كود صفحة الراوتر نفسه، وكل كتابة تتأكد بالقراءة بعدها.
  reboot?: () => Promise<void>;
  getWifiRadios?: () => Promise<WifiRadio[]>;
  setWifiChannel?: (band: '2.4' | '5', channel: string) => Promise<void>;
  getWifiTuning?: () => Promise<WifiTuning[]>;
  setWifiWidth?: (band: '2.4' | '5', width: string) => Promise<void>;
  setWifiPower?: (band: '2.4' | '5', percent: number) => Promise<void>;
  getExtras?: () => Promise<RouterExtras>;
  setBandOn?: (band: '2.4' | '5', on: boolean) => Promise<void>;
  setWifiNames?: (names: { index: string; name: string }[], password?: string) => Promise<void>;
  setLed?: (on: boolean) => Promise<void>;
  getBlockedDevices?: () => Promise<ConnectedDevice[]>;
  blockDevice?: (mac: string, block: boolean, name?: string) => Promise<void>;

  private applyX6(on: boolean) {
    this.capabilities = on ? ['devices', 'reboot', 'block'] : ['devices'];
    this.reboot = on ? () => this.x6Reboot() : undefined;
    this.getWifiRadios = on ? () => this.x6Radios() : undefined;
    this.setWifiChannel = on ? (b, c) => this.x6Channel(b, c) : undefined;
    this.getWifiTuning = on ? () => this.x6Tuning() : undefined;
    this.setWifiWidth = on ? (b, w) => this.x6Adv(b, { width: w }) : undefined;
    this.setWifiPower = on ? (b, p) => this.x6Adv(b, { power: p }) : undefined;
    this.getExtras = on ? () => this.x6Extras() : undefined;
    this.setBandOn = on ? (b, v) => this.x6Band(b, v) : undefined;
    this.setWifiNames = on ? (n, p) => this.x6Names(n, p) : undefined;
    this.setLed = on && X.hasX6Led(this.realModel()) ? v => this.x6Led(v) : undefined;
    this.getBlockedDevices = on ? () => this.x6Blocked() : undefined;
    this.blockDevice = on ? (m, b, n) => this.x6Block(m, b, n) : undefined;
  }

  private async x6Page(path: string): Promise<string> {
    const r = await this.fetchAuthPage(path);
    if (!r.ok) throw new Error(`صفحة الراوتر ما فتحت (${r.status}) — ${path.split('/').pop()}`);
    return r.text;
  }
  /** يرسل أمر بنفس رمز الصفحة اللي أخذنا منها الحقول (وإلا GetRandToken) — الرد لازم يكون ٢xx */
  private async x6Send(req: X.X6Req, page: string, html: string, timeout = 20000): Promise<{ status: number; text: string }> {
    let token = X.pageToken(html);
    if (!token) token = X.tokenFromRand((await this.get(X.PAGES.token)).text);
    if (!token) throw new Error('الراوتر ما عطانا رمز الأمر — جرّب بعد ما تدخل من جديد');
    const r = await this.req(req.path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: this.base() + page },
      body: X.encodeBody(req.fields, token),
    }, timeout);
    diag(`[ont] ${req.path.split('?')[0].replace('/', '')} ${req.path.match(/[?&]x=([^&]+)|[?&]y=([^&]+)/)?.slice(1).find(Boolean)?.split('.').slice(-2).join('.') ?? ''} → ${r.status}`);
    if (r.status >= 400) throw new Error(`الراوتر رفض الأمر (${r.status})`);
    if (isOntLoginPage(r.text) || /top\.location\.replace/.test(r.text) && r.text.length < 1500) throw new Error('انتهت جلسة الراوتر — ادخل من جديد وجرّب');
    return r;
  }
  /** نقرأ لين يتحقق الشرط (الواي فاي يرجع بعد ثواني من إعادة التشغيل الداخلية) */
  private async x6Until<T>(read: () => Promise<T>, ok: (v: T) => boolean, what: string, tries = 8, gapMs = 3000): Promise<T> {
    let last: T | undefined; let err: unknown;
    for (let i = 0; i < tries; i++) {
      await new Promise(res => setTimeout(res, i === 0 ? 1500 : gapMs));
      try { last = await read(); if (ok(last)) return last; } catch (e) { err = e; }
    }
    throw new Error(last === undefined
      ? `نفّذنا الأمر بس ما قدرنا نقرأ الراوتر بعده (${String((err as any)?.message ?? err).slice(0, 50)}) — تأكد إن جوالك على واي فاي الراوتر وافتح الصفحة تشوف وضعها`
      : `أرسلنا الأمر بس الراوتر ما طبّق ${what} — ما فيه شي تغيّر عندك`);
  }
  private async x6Basic() { return X.parseWlanBasic(await this.x6Page(X.PAGES.basic)); }
  private async x6Adv_() { return this.advRows(await this.x6Page(this.advPage())); }
  private advPage() { return this.isQ ? X.PAGES.advForm : X.PAGES.adv; }
  private advRows(html: string) { return this.isQ ? Q.parseAdvanceQ(html) : X.parseAdvance(html); }
  /** القنوات المسموحة: من الصفحة، أو نسأل الراوتر (HG8245Q — WlanChannel.asp قراءة)، أو الافتراضية */
  private async chansOf(r: X.AdvRow, width = r.width): Promise<string[]> {
    if (r.possible.length) return r.possible;
    if (this.isQ) try {
      const c = Q.parseChannels((await this.req(Q.CHANNEL_PAGE, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: this.base() + X.PAGES.advForm }, body: Q.channelBody(r, width),
      })).text);
      if (c.length) return c;
    } catch {}
    return X.DEFAULT_CHANNELS[r.band];
  }
  private x6Main<T extends { inst: number; band: '2.4' | '5' }>(rows: T[], band: '2.4' | '5'): T {
    const r = rows.find(x => x.band === band && (x.inst === 1 || x.inst === 5));
    if (!r) throw new Error(band === '5' ? 'ما لقينا شبكة 5 جيجا في الراوتر' : 'ما لقينا شبكة 2.4 جيجا في الراوتر');
    return r;
  }

  private async x6Reboot(): Promise<void> {
    const html = await this.x6Page(X.PAGES.reset);
    if (!/ResetBoard|btnReboot/.test(html)) throw new Error('صفحة إعادة التشغيل في راوترك مختلفة عن اللي نعرفه — ما أرسلنا شي');
    try { await this.x6Send(X.rebootReq(), X.PAGES.reset, html, 12000); }
    catch (e) {
      // الراوتر يقطع الاتصال وهو يعيد التشغيل — هذا نجاح، مو فشل
      if (!/رفض|رمز|جلسة/.test(String((e as any)?.message ?? e))) diag('[ont] reboot: انقطع الرد (متوقع)');
      else throw e;
    }
    this.logged = false; this.cookie = '';
  }

  private async x6Radios(): Promise<WifiRadio[]> {
    const out: WifiRadio[] = [];
    for (const r of (await this.x6Adv_()).filter(x => x.inst === 1 || x.inst === 5)) out.push({ band: r.band, channel: r.channel, allowed: await this.chansOf(r), writable: true });
    return out;
  }
  private async x6Tuning(): Promise<WifiTuning[]> {
    const rows = (await this.x6Adv_()).filter(r => r.inst === 1 || r.inst === 5);
    const chans: string[][] = [];
    for (const r of rows) chans.push(await this.chansOf(r));
    return rows.map((r, i) => ({
      band: r.band, channel: r.channel, auto: r.auto, width: r.width, power: r.power,
      channels: chans[i],
      widths: X.widthChoices(r.band, r.width).map(v => ({ v, label: X.WIDTH_LABEL[v] ?? `عرض ${v}` })),
      powers: X.POWERS,
    }));
  }
  private async x6Channel(band: '2.4' | '5', channel: string): Promise<void> {
    const auto = /^(0|auto)$/i.test(String(channel).trim());
    return this.x6Adv(band, auto ? { auto: true } : { channel: String(channel).trim() });
  }
  /** قناة / عرض / قوة — صفحة WlanAdvance؛ نتحقق من القيمة بالقراءة بعد الكتابة */
  private async x6Adv(band: '2.4' | '5', ch: X.AdvChange): Promise<void> {
    const html = await this.x6Page(this.advPage());
    const row = this.x6Main(this.advRows(html), band);
    if (!row.enabled) throw new Error(band === '5' ? 'شبكة 5 جيجا مطفية — شغّلها أول' : 'شبكة 2.4 جيجا مطفية — شغّلها أول');
    const allowed = ch.channel === undefined ? [] : await this.chansOf(row, ch.width);
    if (ch.channel !== undefined && !allowed.includes(ch.channel)) throw new Error(`القناة ${ch.channel} مو من قنوات راوترك (${allowed.join('، ')})`);
    if (ch.width !== undefined && !X.widthChoices(band, row.width).includes(ch.width)) throw new Error('هالعرض مو متاح لهالنطاق في راوترك');
    if (ch.power !== undefined && !X.POWERS.includes(ch.power)) throw new Error('قوة الإرسال لازم وحدة من: ' + X.POWERS.join('، '));
    // نفس القيمة الحالية ← ما نكتب شي
    const same = (ch.auto ? row.auto : ch.channel === undefined || (!row.auto && row.channel === ch.channel))
      && (ch.width === undefined || row.width === ch.width) && (ch.power === undefined || row.power === ch.power);
    if (same) return;
    // نرسل بس اللي تغيّر
    const eff: X.AdvChange = {
      ...(ch.auto && !row.auto ? { auto: true } : {}),
      ...(ch.channel !== undefined && (row.auto || row.channel !== ch.channel) ? { channel: ch.channel } : {}),
      ...(ch.width !== undefined && row.width !== ch.width ? { width: ch.width } : {}),
      ...(ch.power !== undefined && row.power !== ch.power ? { power: ch.power } : {}),
    };
    // الرمز من صفحة WlanAdvance.asp نفسها (wlanadvance_api.asp بيانات بس)
    let form = this.isQ ? html : '';
    if (!form) try { form = await this.x6Page(X.PAGES.advForm); } catch {}
    await this.x6Send(this.isQ ? Q.qAdvReq(html, row, eff) : X.advReq(row, eff), X.PAGES.advForm, form);
    await this.x6Until(() => this.x6Adv_(), rows => {
      const r = rows.find(x => x.inst === row.inst);
      return !!r && (eff.auto === undefined || r.auto) && (eff.channel === undefined || (!r.auto && r.channel === eff.channel))
        && (eff.width === undefined || r.width === eff.width) && (eff.power === undefined || r.power === eff.power);
    }, 'التغيير', 10);
  }

  private async x6Extras(): Promise<RouterExtras> {
    const ex: RouterExtras = {};
    try {
      const rows = X.mainNets(await this.x6Basic());
      ex.wifiNets = rows.map(r => ({ index: String(r.inst), band: r.band, name: r.ssid, secured: r.beacon !== 'Basic' }));
      // ما عرفنا حالة النطاق ← ما نعرض المفاتيح (أحسن من حالة غلط)
      const rad = await this.x6Radio().catch(() => null);
      if (rad && rows.every(r => rad.has(X.radioOf(r)))) ex.bands = rows.map(r => ({ band: r.band, on: !!rad.get(X.radioOf(r)) && r.enabled }));
    } catch {}
    if (this.setLed) try { const s = X.ledState(await this.x6Page(X.PAGES.led)); if (s) ex.led = s !== 'off'; } catch {}
    return ex;
  }

  private async x6Radio() { return X.parseRadios(await this.x6Page(X.PAGES.radio)); }

  private async x6Band(band: '2.4' | '5', on: boolean): Promise<void> {
    const html = await this.x6Page(X.PAGES.basic);
    const rows = X.mainNets(X.parseWlanBasic(html));
    const row = this.x6Main(rows, band);
    const rad = await this.x6Radio();
    const key = X.radioOf(row);
    if (!rows.every(r => rad.has(X.radioOf(r)))) throw new Error('ما قدرنا نقرأ حالة النطاق من راوترك — ما أرسلنا شي');
    if (rad.get(key) === on) {
      if (on && !row.enabled) throw new Error('النطاق شغّال بس الشبكة نفسها مطفية من صفحة الراوتر — شغّلها من هناك (Enable SSID)');
      return;
    }
    if (X.wifiCoverOff(html)) throw new Error('إعداد الواي فاي في راوترك مختلف عن اللي نعرفه — ما أرسلنا شي');
    // ما نطفي آخر نطاق شغّال — وقتها ما نقدر نوصل الراوتر من الواي فاي نرجّعه
    if (!on && !rows.some(r => r.band !== band && r.enabled && rad.get(X.radioOf(r)))) throw new Error('ما نقدر نطفي آخر نطاق واي فاي شغّال — بتقطع على نفسك التحكم من الجوال');
    await this.x6Send(X.bandReq(row, on), X.PAGES.basic, html);
    await this.x6Until(() => this.x6Radio(), rs => rs.get(key) === on, on ? 'التشغيل' : 'الإطفاء', 8);
  }

  private async x6Names(names: { index: string; name: string }[], password?: string): Promise<void> {
    const html = await this.x6Page(X.PAGES.basic);
    const rows = X.mainNets(X.parseWlanBasic(html));
    if (!rows.length) throw new Error('ما قرينا شبكات الواي فاي من الراوتر');
    const pw = password !== undefined && password !== '' ? X.checkPassword(password) : undefined;
    const todo = (names.length ? names : rows.map(r => ({ index: String(r.inst), name: r.ssid }))).map(n => {
      const row = rows.find(r => String(r.inst) === String(n.index));
      if (!row) throw new Error('ما لقينا هالشبكة في الراوتر');
      const ssid = X.checkSsid(n.name);
      return { row, ssid: ssid !== row.ssid ? ssid : undefined, pw: pw !== undefined && pw !== row.psk ? pw : undefined, want: ssid };
    }).filter(t => t.ssid !== undefined || t.pw !== undefined);
    if (!todo.length) return;
    if (X.wifiCoverOff(html)) throw new Error('إعداد الواي فاي في راوترك مختلف عن اللي نعرفه — ما أرسلنا شي');
    let first = true;
    for (const t of todo) {
      // كل أمر بصفحة طازة ورمز طازج (بعد أول أمر الواي فاي يعيد نفسه)
      const h = first ? html : await this.x6Page(X.PAGES.basic);
      first = false;
      const row = X.mainNets(X.parseWlanBasic(h)).find(r => r.inst === t.row.inst) ?? t.row;
      const o = { ssid: t.ssid, password: t.pw };
      await this.x6Send(this.isQ ? Q.qWlanReq(h, row, o) : X.wlanReq(row, o), X.PAGES.basic, h);
    }
    await this.x6Until(async () => X.mainNets(await this.x6Basic()), rs => todo.every(t => {
      const r = rs.find(x => x.inst === t.row.inst);
      return !!r && (t.ssid === undefined || r.ssid === t.ssid) && (t.pw === undefined || r.psk === t.pw || X.pskMasked(r.psk));
    }), 'الاسم/الكلمة', 10);
  }

  private async x6Led(on: boolean): Promise<void> {
    const html = await this.x6Page(X.PAGES.led);
    const cur = X.ledState(html);
    if (!cur) throw new Error('صفحة الأنوار في راوترك مختلفة عن اللي نعرفه — ما أرسلنا شي');
    if ((cur !== 'off') === on && cur !== 'night') return;
    await this.x6Send(X.ledReq(on), X.PAGES.led, html);
    await this.x6Until(async () => X.ledState(await this.x6Page(X.PAGES.led)), s => (on ? s === 'on' : s === 'off'), on ? 'تشغيل الأنوار' : 'إطفاء الأنوار', 6, 2000);
  }

  private async x6Blocked(): Promise<ConnectedDevice[]> {
    const st = X.parseMacFilter(await this.x6Page(X.PAGES.mac));
    if (!st.enabled || !st.blacklist) return [];
    const seen = new Map<string, ConnectedDevice>();
    for (const r of st.rules) if (!seen.has(r.mac)) seen.set(r.mac, { mac: r.mac, name: r.name || undefined, blocked: true });
    return [...seen.values()];
  }
  /** حظر = قاعدة في القائمة السوداء على كل شبكة أساسية (١ و٥)؛ فك الحظر = حذف قواعد الجهاز */
  private async x6Block(mac: string, block: boolean, name?: string): Promise<void> {
    if (!X.validMac(mac)) throw new Error('عنوان الجهاز (MAC) غير صحيح');
    const m = X.normMac(mac);
    let html = await this.x6Page(X.PAGES.mac);
    let st = X.parseMacFilter(html);
    if (!st.blacklist) throw new Error('فلتر الأجهزة في راوترك على «القائمة البيضاء» (يسمح لأجهزة محددة بس) — ما نغيّره من التطبيق');
    const mine = st.rules.filter(r => r.mac === m);
    if (!block) {
      if (!mine.length) return;
      await this.x6Send(X.macDelReq(mine.map(r => r.domain)), X.PAGES.mac, html);
      await this.x6Until(async () => X.parseMacFilter(await this.x6Page(X.PAGES.mac)), s => !s.rules.some(r => r.mac === m), 'فك الحظر', 6, 2000);
      return;
    }
    const ssids = (st.ssids.length ? st.ssids : ['SSID-1', 'SSID-5']).filter(s => /^SSID-[15]$/.test(s));
    const missing = ssids.filter(s => !mine.some(r => r.ssid === s));
    if (st.enabled && !missing.length) return;
    if (this.isQ && missing.some(s => st.rules.filter(r => r.ssid === s).length >= Q.MAX_RULES)) throw new Error('قائمة الحظر في راوترك مليانة (٨ أجهزة لكل شبكة) — فك حظر جهاز أول');
    if (!st.enabled) {
      await this.x6Send(X.macEnableReq(true), X.PAGES.mac, html);
      html = await this.x6Page(X.PAGES.mac);
    }
    for (const s of missing) {
      await this.x6Send(X.macAddReq(s, m, this.isQ ? undefined : (name ?? '').replace(/[^\w .\-]/g, '').slice(0, 31) || m), X.PAGES.mac, html);
      html = await this.x6Page(X.PAGES.mac);
    }
    st = await this.x6Until(async () => X.parseMacFilter(await this.x6Page(X.PAGES.mac)),
      s => s.enabled && ssids.every(x => s.rules.some(r => r.mac === m && r.ssid === x)), 'الحظر', 6, 2000);
  }

}
