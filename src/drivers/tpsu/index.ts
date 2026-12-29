/**
 * TP-Link واي فاي بالواجهة الجديدة (Archer C50 الجديد · C54 · C6 · C24 · C64 · C80) — ٢٥ ديسمبر ٢٠٢٦.
 * بدون شريحة ← صفحة «راوتر واي فاي». المرحلة ١ (الدخول · الأجهزة · النت من وين) مؤكدة ميداني على C50 (صورة عضو ٢٥ ديسمبر ١٢:٤٤).
 * المرحلة ٢ (٢٥ ديسمبر): الحظر · تحديد السرعة · الواي فاي (اسم/كلمة/قناة/تشغيل) · الضيوف · DNS · UPnP · DMZ · الأنوار · إعادة التشغيل —
 * من كود صفحات C50/C80 (parse.ts)، كل تغيير نقرأه بعده. المرحلة ٢ لسا ما انجرّبت ميداني.
 * موديلات الشريحة (Archer MR505 — ٢٩ ديسمبر): نفس الواجهة + بلوكات LTE ‏(lte.ts). قراءة بس، وما تأثر على موديلات الواي فاي.
 */
import { nameIn, saveName } from '../hostName';
import { noChange } from '../noChange';
import { RouterDriver, Capability, DeviceDetails, ConnectedDevice, Uplink, RouterExtras, WifiRadio, DnsConfig, Traffic, SpeedLimit, Signal, NetworkInfo, Carrier, CellTower, SignalSnapshot, SmsMessage, LabItem } from '../types';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import { http } from '../http';
import { diag } from '../../services/diag';
import { scrubLive } from '../../services/routerDump';
import { isLanHost } from '../../utils/host';
import { isBadPassword, markBadPassword } from '../zte/formulaStore';
import type { ModelProfile } from '../models';
import { TpKeys, tpAesDecrypt, tpAesEncrypt, tpGenKeys, tpRsaPad } from '../tplink/crypto';
import {
  SB, SU, SU_CODE, SU_SEC, SU_TRIES, SuAuth, SuBlock, sameMac, suAuth, suBlacklist, suBlocks, suChannels, suClients, suCmd, suCountryChannels,
  suDevice, suIsPage, suPatch, suRate, suRsa, suSessionId, suSplit, suUplink, suVals,
} from './parse';
import { SIM_TEXT, SL, SL_DUMP, SL_PAGES, SM, smsCmd, smsMax, suInbox, suInfo, suSms, suCarriers, suCells, suHasSim, suLteTraffic, suNet, suSignal } from './lte';
import { buildSnapshot } from '../../utils/snapshot';

interface SuEnc { keys: TpKeys; nn: string; ee: string; seq: number }
interface SuSession { id: string; enc: SuEnc | null; fp: string; at: number }
/** نفس الراوتر ونفس الكلمة من نسخة ثانية ← نكمّل على الجلسة (الراوتر يحدد عدد المتصلين بصفحته) */
const SHARED = new Map<string, SuSession>();
const SHARED_AGE = 4 * 60 * 1000;
/** قراءات FULL — بدون بلوكات الواي فاي (33) لأن فيها الكلمات */
const DUMP = ['0|1,0,0', '1|1,0,0', '4|1,0,0', '13|1,0,0', '22|1,0,0', '23|1,0,0', '32|1,0,0', '32|2,0,0',
  SB.dhcp, SB.dmz, SB.upnp, SB.rebootSche, SB.ledNight, SB.smart, SB.acl, SB.led, SB.sw];
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const isIp = (v: string) => /^(\d{1,3}\.){3}\d{1,3}$/.test(v) && v.split('.').every(x => Number(x) < 256);
const NO_REPLY = 'الراوتر ما رد على القراءة — جرّب بعد شوي';
const SMART_MSG = 'راوترك دامج ٢.٤ و٥ باسم واحد (Smart Connect) — هذي تتغيّر بعد ما تطفي الدمج من صفحة الراوتر.';

export class TplinkSuDriver implements RouterDriver {
  readonly id = 'tplink-su';
  name = 'TP-Link';
  readonly capabilities: Capability[] = ['devices', 'block', 'reboot', 'traffic'];

  private host = '';
  private model = '';
  private s: SuSession | null = null;
  private creds: { user: string; password: string } | null = null;
  private reloginAt = 0;

  private base() { return 'http://' + this.host.replace(/^https?:\/\//, '').replace(/\/+$/, ''); }
  /** فيه شريحة ← نركّب قراءات الشريحة على النسخة (صفحة الراوتر تعرض عداد الإشارة لو getSignal موجود) */
  private sim = false;
  private nr = false;
  getSignal?: () => Promise<Signal>;
  getNetworkInfo?: () => Promise<NetworkInfo>;
  getCarriers?: () => Promise<Carrier[]>;
  getCells?: () => Promise<CellTower[]>;
  getSnapshot?: () => Promise<SignalSnapshot>;
  getRoaming?: () => Promise<{ flag?: boolean; serving?: string }>;
  listSms?: (box?: 'inbox' | 'sent') => Promise<SmsMessage[]>;
  markSmsRead?: (index: string) => Promise<void>;
  sendSms?: (phone: string, text: string) => Promise<void>;
  deleteSms?: (index: string) => Promise<void>;
  getLabs?: () => Promise<LabItem[]>;
  runLab?: (id: string) => Promise<string | void>;
  private noteDevice(b?: SuBlock) {
    if (!b || this.sim || !suHasSim(b)) return;
    this.sim = true;
    this.nr = /\bNX\d/i.test(b.f.modelName ?? '') || /(^|\s)5G(\s|$)/i.test(b.f.fullName ?? '');
    this.getSignal = async () => {
      const x = await this.lte();
      if (!x[SL.cells] && !x[SL.link]) throw new Error('الراوتر ما رد على قراءة الإشارة');
      return suSignal(x);
    };
    this.getNetworkInfo = async () => suNet(await this.lte(), this.nr);
    this.getCarriers = async () => suCarriers((await this.lte())[SL.cells]);
    this.getCells = async () => suCells((await this.lte())[SL.cells]);
    this.getSnapshot = async () => {
      const x = await this.lte();
      return buildSnapshot(suSignal(x), suCarriers(x[SL.cells]), suCells(x[SL.cells]), { driverId: this.id, driverName: this.name });
    };
    this.getRoaming = async () => {
      const x = await this.lte(), f = x[SL.link]?.f.roamingStatus, p = x[SL.isp]?.f;
      return { flag: f === undefined || f === '' ? undefined : f === '1', serving: p?.ispMcc && p.ispMcc !== '0' && p.ispMnc ? p.ispMcc + p.ispMnc.padStart(2, '0') : undefined };
    };
    this.listSms = async box => {
      if (box === 'sent') {
        await this.send('sms sent', SU_CODE.INSTR, smsCmd.sent);
        return suSms((await this.read([SM.sent]))?.b[SM.sent], 'to');
      }
      await this.send('sms unread', SU_CODE.INSTR, smsCmd.unread).catch(() => {});
      const x = suBlocks(await this.readMany([SM.inbox, SM.unread]));
      if (!x[SM.inbox] && !x[SM.unread]) throw new Error('الراوتر ما رد على قراءة الرسائل');
      return suInbox(suSms(x[SM.inbox], 'from'), suSms(x[SM.unread], 'from'));
    };
    this.markSmsRead = async index => { if (/^\d+$/.test(index)) await this.send('sms read', SU_CODE.INSTR, smsCmd.read(index)); };
    this.sendSms = (phone, text) => this.smsSend(phone, text);
    this.deleteSms = async () => { throw noChange('حذف الرسائل لسا ما انفتح لراوترك — احذفها من صفحة الراوتر.'); };
    this.getLabs = async () => suInfo(suBlocks(await this.readMany([SL.usage, '149|1,0,0'])));
    this.runLab = async () => { throw noChange('هذي للعرض بس'); };
  }
  private async smsSend(phone: string, text: string): Promise<void> {
    const to = phone.replace(/[\s-]/g, '');
    if (!/^\+?\d{3,20}$/.test(to)) throw noChange('رقم الجوال غير صحيح');
    // الأمر سطر واحد — السطر الجديد يصير مسافة
    const body = text.replace(/[\x00-\x1f]+/g, ' ').trim();
    if (!body) throw noChange('اكتب نص الرسالة');
    if (body.length > smsMax(body)) throw noChange(`الرسالة طويلة — الحد ${smsMax(body)} حرف`);
    const result = async () => (await this.read([SM.result]).catch(() => null))?.b[SM.result]?.f.smsSendResult;
    // نتيجة آخر رسالة تبقى محفوظة (راوتر العضو كان «3» وهو ما يرسل شي) ← ما نصدّق نفس القيمة إلا بعد ٤ ثواني أو بعد ما تصير «ترسل»
    const old = await result();
    let moved = false;
    await this.send('sms send', SU_CODE.INSTR, smsCmd.send(to, body));
    // نفس الصفحة: تسأل عن النتيجة كل نص ثانية لين تخلص
    for (let i = 0; i < 40; i++) {
      const v = await result();
      if (v !== old) moved = true;
      if (!moved && i < 8) { await wait(500); continue; }
      if (v === '0' || v === '1') return;
      if (v === '2' || v === '3') throw new Error('الشبكة رفضت الرسالة — تأكد من الرقم والرصيد.');
      await wait(500);
    }
    throw new Error('الراوتر ما أكد وصول الرسالة — شيّك على «المرسل» قبل ما ترسلها مرة ثانية.');
  }
  /** الصفحة تطلب الإشارة والشبكة والدمج مع بعض ← قراءة وحدة تكفيهم */
  private lteAt = 0;
  private lteRun: Promise<Record<string, SuBlock>> | null = null;
  private lte(): Promise<Record<string, SuBlock>> {
    if (this.lteRun && Date.now() - this.lteAt < 800) return this.lteRun;
    this.lteAt = Date.now();
    const run = this.readMany([SL.link, SL.isp, SL.cells, SL.wan]).then(suBlocks);
    this.lteRun = run;
    run.catch(() => { if (this.lteRun === run) this.lteRun = null; });
    return run;
  }

  private setModel(m: string) { this.model = m; this.name = /tp-?link/i.test(m) ? m : `TP-Link ${m}`; }

  private async post(q: string, body: string, timeout = 10000): Promise<{ status: number; text: string }> {
    const r = await http(`${this.base()}/?${q}`, {
      method: 'POST', body, credentials: 'omit',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest', Referer: this.base() + '/' },
    }, timeout);
    return { status: r.status, text: await r.text() };
  }

  /** معلومات الجهاز تنقرأ بدون دخول ولا تشفير (الصفحة نفسها تعرض الموديل قبل الدخول) */
  private async deviceNoLogin() {
    const a = suSplit((await this.post('code=2&asyn=1', SU.device, 5000)).text);
    const b = a?.code === 0 ? suBlocks(a.data)[SU.device] : undefined;
    this.noteDevice(b);
    return suDevice(b);
  }

  async detect(host: string): Promise<boolean> {
    if (!isLanHost(host)) return false;
    this.host = host;
    try {
      const page = await (await http(this.base() + '/', { method: 'GET' }, 4000)).text();
      if (!suIsPage(page)) return false;
      const d = await this.deviceNoLogin();
      if (!d) return false;
      if (d.model) this.setModel(d.model);
      return true;
    } catch { return false; }
  }

  async identify(): Promise<ModelProfile | null> {
    const key = this.model.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (this.sim) return {
      id: 'tplink-su-sim' + (key ? '-' + key : ''), label: this.name, brand: 'tplink', tech: this.nr ? '5G' : '4G', writeUnverified: true,
      note: 'راوتر شريحة. المتاح للحين: الإشارة والدمج، الرسائل، الأجهزة والحظر، الواي فاي، وإعادة التشغيل. اختيار الترددات لسا ما انفتح.',
    };
    return {
      id: 'tplink-su' + (key ? '-' + key : ''), label: this.name, brand: 'tplink', tech: '4G', writeUnverified: true,
      note: 'راوتر واي فاي بدون شريحة — ما فيه إشارة ولا ترددات نقرأها. المتاح: الأجهزة والحظر، الواي فاي، شبكة الضيوف، DNS، وإعادة التشغيل.',
    };
  }

  async login(host: string, username: string, password: string, opts?: { lastTry?: boolean; fresh?: boolean }): Promise<void> {
    if (!isLanHost(host)) throw new Error('العنوان لازم يكون محلي (192.168 / 10 / 172)');
    this.host = host;
    if (!password) throw new Error('اكتب كلمة مرور صفحة الراوتر (اللي حطيتها أول ما ركّبته — مو كلمة الواي فاي إلا لو اخترت نفسها).');
    // الصفحة بدون اسم مستخدم — الكلمة بس
    const fp = bytesToHex(sha256(utf8ToBytes(`tpsu:${password}`)));
    const key = 'tpsu:' + host;
    if (!opts?.fresh && !opts?.lastTry && await isBadPassword(key, fp)) {
      throw new Error('كلمة المرور المحفوظة رفضها الراوتر قبل — ما جرّبناها مرة ثانية عشان ما ينقفل. عدّلها من إعدادات الراوتر.');
    }
    const sh = SHARED.get(host);
    if (sh && !opts?.fresh && sh.fp === fp && Date.now() - sh.at < SHARED_AGE) {
      this.s = sh; this.creds = { user: username, password };
      const b = (await this.readOnce([SU.device]).catch(() => null))?.b[SU.device];
      this.noteDevice(b);
      if (b) { diag('[tpsu] جلسة قائمة ← كمّلنا عليها ✓'); return; }
    }
    SHARED.delete(host);
    this.s = null;

    // ١) مفتاح الدخول — قراءة، ما تنحسب محاولة
    const pre = await this.challenge();
    if (pre.state === 1) throw new Error('الراوتر قافل الدخول بعد محاولات غلط كثيرة — انتظر لين يفتح (ساعتين بالكثير) وجرّب مرة وحدة.');
    const left0 = SU_TRIES - pre.wrong;
    if (left0 <= 1 && !opts?.lastTry) {
      const e: any = new Error(`الراوتر باقي له محاولة وحدة قبل ما يقفل الدخول ساعتين (${pre.wrong} محاولات غلط) — تأكد من الكلمة بصفحة الراوتر أول.`);
      e.code = 'LAST_TRY'; e.left = 1;
      throw e;
    }
    // ٢) التشفير مفعّل؟ (الصفحة تسأل نفس السؤال)
    let enc: SuEnc | null = null;
    if (suSplit((await this.post('code=16&asyn=0', 'enable')).text)?.code === 0) {
      const g = suSplit((await this.post('code=16&asyn=0', 'get')).text);
      const p = g?.code === 0 ? suRsa(g.data) : null;
      if (!p) throw new Error('الراوتر ما أعطى مفتاح التشفير — اضغط «أرسل الخطأ للمطوّر»');
      enc = { keys: tpGenKeys(), ...p };
    }
    // ٣) الدخول
    const id = suSessionId(password, pre);
    const r = await this.post(`code=7&asyn=0&id=${encodeURIComponent(id)}`, '');
    const a = suSplit(r.text);
    if (a?.code !== 0) {
      const f = suAuth(a?.data ?? '');
      const left = f ? SU_TRIES - f.wrong : undefined;
      diag(`[tpsu] login → ${r.status} · رمز ${a?.code ?? '؟'} · حالة ${f?.state ?? '؟'} · غلط ${f?.wrong ?? '؟'} · طول الكلمة ${password.length}`);
      if (f?.state === 0) throw new Error('صفحة الراوتر مفتوحة من أجهزة كثيرة — سكّرها منها وجرّب بعد شوي.');
      if (f?.state === 1) throw new Error('الراوتر قفل الدخول بعد محاولات غلط كثيرة — انتظر لين يفتح (ساعتين بالكثير) وجرّب مرة وحدة.');
      if (f?.state === 5 && pre.state === 5) throw new Error('راوترك ما انحطت له كلمة دخول للحين — افتح صفحته من المتصفح وأنشئ الكلمة، وبعدها ارجع لـ Bandly.');
      if (f && [3, 5, 6].includes(f.state)) {
        await markBadPassword(key, fp);
        throw new Error(`كلمة المرور غلط — اكتب كلمة صفحة الراوتر اللي حطيتها أول ما ركّبته، مو كلمة الواي فاي${left !== undefined && left >= 0 ? ` · باقي ${left} محاولات` : ''}`);
      }
      throw new Error(`الراوتر رفض الدخول (رمز ${a?.code ?? r.status}${f ? `/${f.state}` : ''}) — اضغط «أرسل الخطأ للمطوّر»`);
    }
    // ٤) نعطيه مفتاح التشفير — من بعدها كل القراءات مشفّرة
    if (enc) {
      const set = await this.post(`code=16&asyn=0&id=${encodeURIComponent(id)}`, 'set ' + tpRsaPad(`k=${enc.keys.key}&i=${enc.keys.iv}`, enc.nn, enc.ee));
      if (suSplit(set.text)?.code !== 0) { diag(`[tpsu] set → ${set.status}`); throw new Error('الراوتر ما قبل مفتاح التشفير — اضغط «أرسل الخطأ للمطوّر»'); }
    }
    this.s = { id, enc, fp, at: Date.now() };
    this.creds = { user: username, password };
    await markBadPassword(key, null);
    const dev = (await this.readOnce([SU.device]).catch(() => null))?.b[SU.device];
    this.noteDevice(dev);
    const ok = !!dev;
    diag(`[tpsu] login ✓ · ${enc ? 'مشفّر' : 'بدون تشفير'} · القراءة ${ok ? '✓' : '✗'}`);
    if (!ok) { this.s = null; throw new Error('دخلنا الراوتر بس ما قدرنا نقرأ منه — اضغط «أرسل الخطأ للمطوّر»'); }
    SHARED.set(host, this.s);
  }

  /** code=2 بدون جسم ← 401 وفيه المفتاح والقاموس (getLoginParams) */
  private async challenge(): Promise<SuAuth> {
    const r = await this.post('code=2&asyn=1', '');
    const a = suAuth(suSplit(r.text)?.data ?? '');
    if (!a) { diag(`[tpsu] challenge → ${r.status} · ${r.text.length}B`); throw new Error('الراوتر ما أعطى مفتاح الدخول — اضغط «أرسل الخطأ للمطوّر»'); }
    return a;
  }

  /** طلب بالجلسة الحالية (مشفّر لو الراوتر مشفّر) — null = الجلسة راحت أو الرد ما انفك */
  private async callOnce(code: number, asyn: 0 | 1, plain: string, timeout?: number): Promise<{ code: number; data: string } | null> {
    const s = this.s;
    if (!s) return null;
    let body = plain;
    if (s.enc) {
      const data = tpAesEncrypt(plain, s.enc.keys);
      body = `sign=${tpRsaPad(`k=${s.enc.keys.key}&i=${s.enc.keys.iv}&s=${s.enc.seq + data.length}`, s.enc.nn, s.enc.ee)}\r\ndata=${data}`;
    }
    const r = await this.post(`code=${code}&asyn=${asyn}&id=${encodeURIComponent(s.id)}`, body, timeout);
    if (r.status === 401) return null;
    let t = r.text;
    if (s.enc && !/^\d{5}\r?\n/.test(t)) { try { t = tpAesDecrypt(t, s.enc.keys); } catch { return null; } }
    const a = suSplit(t);
    if (a) s.at = Date.now();
    return a;
  }
  /** قراءة بلوكات — null = الجلسة راحت. الراوتر رفض البلوك (ما يعرفه) ← فاضي بدون دخول جديد */
  private async readOnce(ids: string[]): Promise<{ text: string; b: Record<string, SuBlock> } | null> {
    const a = await this.callOnce(SU_CODE.READ, 1, ids.join('#'));
    if (!a) return null;
    if (a.code !== 0) { diag(`[tpsu] قراءة ${ids.join('#')} → رمز ${a.code}`); return { text: '', b: {} }; }
    return { text: a.data, b: suBlocks(a.data) };
  }
  /** الجلسة راحت ← دخول جديد مرة كل دقيقتين بالكثير */
  private async again<T>(fn: () => Promise<T | null>): Promise<T | null> {
    const r = await fn();
    if (r) return r;
    if (!this.creds || Date.now() - this.reloginAt < 120_000) return null;
    this.reloginAt = Date.now();
    diag('[tpsu] الجلسة انتهت — دخول جديد');
    await this.login(this.host, this.creds.user, this.creds.password, { fresh: true });
    return fn();
  }
  private read(ids: string[]) { return this.again(() => this.readOnce(ids)); }

  /** أمر أو كتابة — يرمي لو الراوتر رفض. (401 = ما تنفّذ ← نعيده بعد دخول جديد) */
  private async send(what: string, code: number, plain: string, asyn: 0 | 1 = 0): Promise<string> {
    const a = await this.again(() => this.callOnce(code, asyn, plain, 15000));
    diag(`[tpsu] ${what} → ${a ? a.code : 'بدون رد'}`);
    if (!a) throw new Error('الراوتر ما رد على الأمر — جرّب بعد شوي');
    if (a.code !== 0) throw new Error(`الراوتر رفض التغيير (رمز ${a.code}) — اضغط «أرسل الخطأ للمطوّر»`);
    return a.data;
  }
  /** بلوكات كثيرة — لو الراوتر رفض الطلب المجمّع (واحد ما يعرفه) نقراها وحدة وحدة */
  private async readMany(ids: string[]): Promise<string> {
    let out = '';
    for (let i = 0; i < ids.length; i += 4) {
      const part = ids.slice(i, i + 4);
      const r = await this.read(part);
      if (!r) throw new Error(NO_REPLY);
      if (r.text) { out += r.text.replace(/\r?\n?$/, '\r\n'); continue; }
      for (const id of part) { const one = await this.read([id]); if (one?.text) out += one.text.replace(/\r?\n?$/, '\r\n'); }
    }
    return out;
  }
  /** يقرأ البلوكات ← يغيّر الخانات ← يرجّعها كاملة (مثل زر الحفظ في الصفحة) */
  private async patch(what: string, set: Record<string, Record<string, string>>, text?: string): Promise<void> {
    const ids = Object.keys(set);
    const cur = text ?? await this.readMany(ids);
    await this.send(what, SU_CODE.WRITE, ids.map(id => suPatch(cur, id, set[id])).join(''));
  }

  async logout(): Promise<void> { /* الجلسة تنتهي لحالها مثل الصفحة */ }

  async isConnected(): Promise<boolean> {
    try { await http(this.base() + '/', { method: 'GET' }, 4000); return true; } catch { return false; }
  }

  async getDeviceDetails(): Promise<DeviceDetails> {
    const d = suDevice((await this.read([SU.device]).catch(() => null))?.b[SU.device]) ?? await this.deviceNoLogin().catch(() => null);
    if (d?.model) this.setModel(d.model);
    if (this.sim) {
      const x = await this.lte().catch(() => ({} as Record<string, SuBlock>)), w = x[SL.wan], ip = w?.f.ip;
      const dns = (w?.rows ?? []).map(r => r.dns).filter(v => v && v !== '0.0.0.0').join(' · ');
      return {
        model: this.name, software: d?.software ?? 'tpsu', hardware: d?.hardware, operator: suNet(x, this.nr).operator, simStatus: SIM_TEXT[x[SL.link]?.f.simStatus ?? ''],
        wanIp: ip && ip !== '0.0.0.0' ? ip : undefined, dns: dns || undefined,
      };
    }
    return { model: this.name, software: d?.software ?? 'tpsu', hardware: d?.hardware };
  }

  async getDevices(): Promise<ConnectedDevice[]> {
    const r = await this.read([SU.clients]);
    if (!r?.b[SU.clients]) throw new Error('الراوتر ما رد على قراءة الأجهزة');
    return suClients(r.b[SU.clients]);
  }

  /* ═══ الأجهزة: الحظر والسرعة ═══ */
  async getBlockedDevices(): Promise<ConnectedDevice[]> {
    const t = await this.readMany([SB.acl, SB.black]);
    const a = suVals(t, SB.acl);
    if (a?.ctrlEnable !== '1' || a.isWhiteList === '1') return [];
    return suBlacklist(suBlocks(t)[SB.black]).map(x => ({ mac: x.mac.replace(/-/g, ':').toUpperCase(), name: x.name, blocked: true }));
  }
  /** سطر الجهاز من جدول الراوتر — الأوامر تاخذ الـ MAC بنفس كتابته هناك */
  private async client(mac: string): Promise<Record<string, string> | undefined> {
    return (await this.read([SU.clients]))?.b[SU.clients]?.rows.find(r => sameMac(r.mac, mac));
  }
  async canRenameDevice(): Promise<boolean> { return true; }
  async renameDevice(mac: string, name: string): Promise<void> {
    await saveName({
      raw: name, max: 32, read: async () => nameIn(await this.getDevices(), mac),
      write: async n => {
        const c = await this.client(mac);
        if (!c) throw noChange('ما لقينا الجهاز في قائمة الراوتر.');
        await this.send('name', SU_CODE.INSTR, suCmd.rename(c.mac, n));
      },
    });
  }
  async blockDevice(mac: string, block: boolean, name?: string): Promise<void> {
    const t = await this.readMany([SB.acl, SB.black]);
    const a = suVals(t, SB.acl);
    if (!a || a.ctrlEnable === undefined) throw new Error('راوترك ما يدعم حظر الأجهزة');
    const inList = suBlacklist(suBlocks(t)[SB.black]).find(x => sameMac(x.mac, mac));
    if (block) {
      if (a.isWhiteList === '1') throw new Error('راوترك على وضع «المسموح لهم بس» — غيّره لقائمة الحظر من صفحة الراوتر أول.');
      // الصفحة تقفل الزر على جهازك — لو حظرته ما تقدر ترجع
      const me = await this.send('peer', SU_CODE.PEER_MAC, '').catch(() => '');
      if (sameMac(me, mac)) throw new Error('هذا جوالك — لو حظرته ما تقدر ترجع تدخل الراوتر.');
      if (!inList) {
        const c = await this.client(mac);
        await this.send('block', SU_CODE.INSTR, suCmd.block(c?.mac ?? mac.replace(/:/g, '-'), c?.name?.trim() || name || 'Unknown'));
      }
      if (a.ctrlEnable !== '1') await this.send('acl on', SU_CODE.INSTR, suCmd.aclOn);
    } else if (inList) {
      await this.send('unblock', SU_CODE.INSTR, suCmd.unblock(inList.mac));
    }
    const now = (await this.getBlockedDevices()).some(x => sameMac(x.mac, mac));
    if (now !== block) throw new Error('الراوتر رد بموافقة بس الحظر ما تغيّر');
  }

  /** speedLimit=1 في WEB_SWITCH ← الصفحة تعرض السرعة اللحظية وتحديدها */
  private sw: Record<string, string> | null = null;
  private async switches(): Promise<Record<string, string>> {
    this.sw ??= suVals(await this.readMany([SB.sw]), SB.sw) ?? {};
    return this.sw;
  }
  /** سرعة البيت الحين = مجموع الأجهزة */
  async getTraffic(): Promise<Traffic> {
    if (this.sim) {
      const t = suLteTraffic((await this.read([SL.usage]))?.b[SL.usage]);
      if (t) return t;
    }
    if ((await this.switches()).speedLimit !== '1') throw new Error('راوترك ما يعرض السرعة اللحظية');
    const b = (await this.read([SU.clients]))?.b[SU.clients];
    if (!b) throw new Error(NO_REPLY);
    const r = suRate(b);
    return { downBytesPerSec: r.down / 8, upBytesPerSec: r.up / 8, connectedSecs: 0 };
  }
  async getSpeedLimit(mac: string): Promise<SpeedLimit | null> {
    if ((await this.switches()).speedLimit !== '1') return null;
    const c = await this.client(mac);
    if (!c || c.slEnable === undefined) return null;
    const on = c.slEnable === '1';
    return { downKbps: on ? Math.round(Number(c.downLimit) / 1024) || 0 : 0, upKbps: on ? Math.round(Number(c.upLimit) / 1024) || 0 : 0 };
  }
  async setSpeedLimit(mac: string, l: SpeedLimit): Promise<void> {
    if ((await this.switches()).speedLimit !== '1') throw new Error('راوترك ما يدعم تحديد السرعة');
    const c = await this.client(mac);
    if (!c) throw new Error('الجهاز مو في قائمة الراوتر الحين — وصّله وجرّب.');
    const on = l.downKbps > 0 || l.upKbps > 0;
    const up = on ? l.upKbps * 1024 : Number(c.upLimit) || 0, down = on ? l.downKbps * 1024 : Number(c.downLimit) || 0;
    await this.send('limit', SU_CODE.INSTR, suCmd.limit(c.mac, c.name ?? '', up, down, on));
    const now = await this.getSpeedLimit(mac);
    if (!now || now.downKbps !== l.downKbps || now.upKbps !== l.upKbps) throw new Error('الراوتر رد بموافقة بس السرعة ما تغيّرت');
  }

  /* ═══ الواي فاي ═══ */
  private async smartOn(): Promise<boolean> { return suVals(await this.readMany([SB.smart]), SB.smart)?.enable === '1'; }

  /** قنوات البلد ما تتغيّر — نسأل عنها مرة */
  private chans = new Map<string, string[]>();
  async getWifiRadios(): Promise<WifiRadio[]> {
    const t = await this.readMany([SB.radio2, SB.radio5, SB.smart]);
    const smart = suVals(t, SB.smart)?.enable === '1';
    const multi = (await this.switches().catch(() => ({} as Record<string, string>))).multiCountryCodeSwitch === '1';
    const out: WifiRadio[] = [];
    for (const [band, id] of [['2.4', SB.radio2], ['5', SB.radio5]] as const) {
      const v = suVals(t, id);
      if (v?.uChannel === undefined) continue;
      let allowed = this.chans.get(band) ?? [];
      if (!allowed.length) try {
        allowed = multi
          ? suCountryChannels((await this.read([SB.country]))?.b[SB.country], v.currentCountryName, band)
          : suChannels(await this.send('channelList', SU_CODE.INSTR, suCmd.channels(band)));
        if (allowed.length) this.chans.set(band, allowed);
      } catch {}
      // بدون قائمة الراوتر ما نفتح التغيير — ما نخمّن قنوات البلد
      out.push({ band, channel: v.uChannel, ...(allowed.length ? { allowed } : {}), writable: !smart && allowed.length > 0 });
    }
    return out;
  }
  async setWifiChannel(band: '2.4' | '5', channel: string): Promise<void> {
    const r = (await this.getWifiRadios()).find(x => x.band === band);
    if (!r) throw new Error('راوترك ما فيه هالشبكة');
    if (await this.smartOn()) throw new Error(SMART_MSG);
    if (!r.allowed?.includes(channel)) throw new Error('هالقناة مو من قنوات راوترك');
    // الصفحة ترسل إعداد الراديو والشبكة مع بعض
    await this.patch('channel', band === '5' ? { [SB.radio5]: { uChannel: channel }, [SB.main5]: {} } : { [SB.radio2]: { uChannel: channel }, [SB.main2]: {} });
  }

  async setWifiNames(names: { index: string; name: string }[], password?: string): Promise<void> {
    if (password && !/^[\x20-\x7e]{8,63}$/.test(password)) throw new Error('كلمة الواي فاي من ٨ إلى ٦٣ حرف إنجليزي أو رقم');
    const t = await this.readMany([SB.radio2, SB.radio5, SB.main2, SB.main5, SB.smart]);
    const smart = suVals(t, SB.smart)?.enable === '1';
    const set: Record<string, Record<string, string>> = {};
    for (const [index, radio, main] of [['1', SB.radio2, SB.main2], ['2', SB.radio5, SB.main5]] as const) {
      const v = suVals(t, main);
      const n = names.find(x => x.index === (smart ? '1' : index));
      if (!v || !n || !suVals(t, radio)) continue;
      const f: Record<string, string> = { cSsid: n.name };
      if (password) {
        const sec = Number(v.SecurityType);
        if (!(sec >= 1 && sec <= 5)) throw new Error('حماية الواي فاي في راوترك من نوع الشركات (RADIUS) — غيّرها من صفحة الراوتر.');
        if (sec === SU_SEC.NONE) f.SecurityType = String(SU_SEC.WPA2);
        f.cPskSecret = password;
      }
      set[radio] = {}; set[main] = f;
    }
    if (!Object.keys(set).length) throw new Error(NO_REPLY);
    await this.patch('wifi names', set, t);
  }
  async setBandOn(band: '2.4' | '5', on: boolean): Promise<void> {
    const t = await this.readMany([SB.radio2, SB.radio5, SB.main2, SB.main5, SB.smart]);
    if (suVals(t, SB.smart)?.enable === '1') throw new Error(SMART_MSG);
    const [radio, main, other] = band === '5' ? [SB.radio5, SB.main5, SB.main2] : [SB.radio2, SB.main2, SB.main5];
    if (!on && suVals(t, other)?.bEnable !== '1') throw new Error('هذي الشبكة الوحيدة الشغّالة — لو طفيتها ما تقدر تدخل الراوتر بالواي فاي.');
    const v = on ? '1' : '0';
    await this.patch(`band ${band}`, { [main]: { bEnable: v }, [radio]: { bEnabled: v } }, t);
  }
  /** الضيوف: على كل شبكة أساسيتها شغّالة — effectiveTime بالدقايق (0 = بدون إطفاء) */
  async setGuest(on: boolean, offHours: number): Promise<void> {
    const t = await this.readMany([SB.main2, SB.main5, SB.guest2, SB.guest5]);
    const set: Record<string, Record<string, string>> = {};
    for (const [main, guest] of [[SB.main2, SB.guest2], [SB.main5, SB.guest5]]) {
      if (!suVals(t, guest) || (on && suVals(t, main)?.bEnable !== '1')) continue;
      set[guest] = on ? { bEnable: '1', effectiveTime: String(offHours * 60) } : { bEnable: '0' };
    }
    if (!Object.keys(set).length) throw new Error('شغّل الواي فاي الأساسي أول');
    await this.patch('guest', set, t);
  }

  /* ═══ مركز التحكم ═══ */
  async getExtras(): Promise<RouterExtras> {
    const t = await this.readMany([SB.main2, SB.main5, SB.guest2, SB.guest5, SB.smart, SB.rebootSche, SB.led, SB.ledNight, SB.upnp, SB.dmz]);
    const v = (id: string) => suVals(t, id);
    const x: RouterExtras = {};
    const flag = (s?: string) => s === '0' || s === '1';
    const smart = v(SB.smart)?.enable === '1';
    const nets = ([['1', '2.4', SB.main2], ['2', '5', SB.main5]] as const).flatMap(([index, band, id]) => {
      const m = v(id);
      return m?.cSsid !== undefined ? [{ index, band, name: m.cSsid, secured: m.SecurityType !== '1', on: m.bEnable === '1' }] : [];
    });
    if (nets.length) x.wifiNets = (smart ? nets.slice(0, 1) : nets).map(({ on: _on, ...n }) => n);
    if (nets.length > 1 && !smart) x.bands = nets.map(n => ({ band: n.band, on: n.on }));
    const gs = [v(SB.guest2), v(SB.guest5)].filter(g => flag(g?.bEnable));
    const g = gs.find(z => z!.bEnable === '1') ?? gs[0];
    if (g) x.guest = { on: g.bEnable === '1', name: g.cSsid ?? '', open: g.SecurityType === '1', offHours: Math.ceil((Number(g.effectiveTime) || 0) / 60) };
    if (x.guest?.on && x.guest.offHours) {
      // «wlan getRemTime» ← {"remainingTime": ثواني}
      const left = Number(/"remainingTime"\s*:\s*"?(\d+)/.exec(await this.send('remTime', SU_CODE.INSTR, 'wlan getRemTime').catch(() => ''))?.[1]);
      if (left > 0) x.guest.remainSecs = left;
    }
    const rb = v(SB.rebootSche);
    if (flag(rb?.enable)) {
      const at = (Number(rb!.hour) || 0) * 60 + (Number(rb!.minute) || 0);
      x.autoReboot = { on: rb!.enable === '1', everyDays: rb!.repeat === '1' ? 7 : rb!.repeat === '2' ? 30 : 1, from: at, to: at };
    }
    const led = v(SB.led)?.enable, ln = v(SB.ledNight), up = v(SB.upnp)?.igdEnable, dz = v(SB.dmz);
    if (flag(led)) x.led = led === '1';
    const hm = (h?: string, m?: string) => `${String(Number(h) || 0).padStart(2, '0')}:${String(Number(m) || 0).padStart(2, '0')}`;
    if (flag(ln?.night_enable)) x.ledNight = { on: ln!.night_enable === '1', start: hm(ln!.start_hour, ln!.start_minute), end: hm(ln!.end_hour, ln!.end_minute) };
    if (flag(up)) x.upnp = up === '1';
    if (flag(dz?.dmzEnable)) x.dmz = { on: dz!.dmzEnable === '1', ip: dz!.dmzClient ?? '' };
    return x;
  }
  async setUpnp(on: boolean): Promise<void> { await this.patch('upnp', { [SB.upnp]: { igdEnable: on ? '1' : '0' } }); }
  async setDmz(on: boolean, ip: string): Promise<void> {
    if (on && !isIp(ip)) throw new Error('آي بي الجهاز غير صحيح');
    await this.patch('dmz', { [SB.dmz]: on ? { dmzEnable: '1', dmzClient: ip } : { dmzEnable: '0' } });
  }
  async setLed(on: boolean): Promise<void> { await this.patch('led', { [SB.led]: { enable: on ? '1' : '0' } }); }
  async setLedNight(on: boolean, start: string, end: string): Promise<void> {
    const n = (s: string) => s.split(':').map(x => String(Number(x) || 0));
    const [sh, sm] = n(start), [eh, em] = n(end);
    await this.patch('led night', { [SB.ledNight]: on ? { night_enable: '1', start_hour: sh, start_minute: sm, end_hour: eh, end_minute: em } : { night_enable: '0' } });
  }
  /** تشغيل بدون وقت محفوظ ← كل يوم الساعة ٤ الفجر */
  async setAutoReboot(on: boolean): Promise<void> {
    const t = await this.readMany([SB.rebootSche]);
    const v = suVals(t, SB.rebootSche);
    const fresh = on && !Number(v?.hour) && !Number(v?.minute);
    await this.patch('reboot sche', { [SB.rebootSche]: { enable: on ? '1' : '0', ...(fresh ? { repeat: '0', hour: '4', minute: '0' } : {}) } }, t);
  }

  /** DNS اللي يوزّعه الراوتر على الأجهزة (DHCP) — 0.0.0.0 = تلقائي */
  async getDns(): Promise<DnsConfig> {
    const v = suVals(await this.readMany([SB.dhcp]), SB.dhcp);
    if (v?.['dns 0'] === undefined) throw new Error('راوترك ما يعرض إعداد DNS');
    const f = (s?: string) => (s && s !== '0.0.0.0' ? s : undefined);
    return { manual: !!f(v['dns 0']), primary: f(v['dns 0']), secondary: f(v['dns 1']) };
  }
  async setDns(c: DnsConfig): Promise<void> {
    const a = c.manual ? c.primary?.trim() ?? '' : '0.0.0.0', b = (c.manual && c.secondary?.trim()) || '0.0.0.0';
    if (!isIp(a) || !isIp(b) || (c.manual && a === '0.0.0.0')) throw new Error('عنوان DNS غير صحيح');
    const t = await this.readMany([SB.dhcp]);
    if (suVals(t, SB.dhcp)?.enable !== '1') throw new Error('توزيع العناوين (DHCP) طافي في راوترك — غيّر الـ DNS من الراوتر اللي قبله.');
    await this.patch('dns', { [SB.dhcp]: { 'dns 0': a, 'dns 1': b } }, t);
    await wait(800);
    const now = await this.getDns();
    if ((now.primary ?? '0.0.0.0') !== a) throw new Error('الراوتر رد بموافقة بس الـ DNS ما تغيّر');
  }

  async reboot(): Promise<void> {
    await this.send('reboot', SU_CODE.REBOOT, '', 1);
    SHARED.delete(this.host); this.s = null;
  }

  /** النت جاي من وين (WAN) — قراءة بس */
  async getUplink(): Promise<Uplink | null> {
    if (this.sim) return null; // النت من الشريحة — بلوك WAN كله أصفار
    return suUplink((await this.read([SU.wan]))?.b[SU.wan]);
  }

  private dump(): string[] { return this.sim ? [...DUMP, ...SL_DUMP] : DUMP; }
  afterLoginPages(): string[] { return [...this.dump().map(x => `/_bandly/tpsu/${x.replace('|', '_').replace(/,/g, '-')}.txt`), ...(this.sim ? SL_PAGES : [])]; }
  async fetchAuthPage(path: string): Promise<{ ok: boolean; status: number; text: string; type: string }> {
    // كود صفحات الراوتر (ملفات ثابتة، GET بس)
    if (this.sim && SL_PAGES.includes(path)) {
      const r = await http(this.base() + path, { method: 'GET', headers: { Referer: this.base() + '/' } }, 10000);
      const text = await r.text();
      diag(`[tpsu] ${path} → ${r.status} · ${text.length}B`);
      return { ok: r.ok, status: r.status, text, type: r.headers.get('content-type') ?? '' };
    }
    const m = path.match(/^\/_bandly\/tpsu\/(\d+)_(\d+)-(\d+)-(\d+)\.txt$/);
    const id = m ? `${m[1]}|${m[2]},${m[3]},${m[4]}` : '';
    if (!this.dump().includes(id)) return { ok: false, status: 0, text: '', type: '' };
    const r = await this.read([id]).catch(() => null);
    const text = (r?.text ?? '')
      .replace(/([0-9A-F]{2}[-:][0-9A-F]{2}[-:][0-9A-F]{2})([-:][0-9A-F]{2}){3}/gi, '$1-••-••-••')
      .replace(/^((?:\w*(?:key|secret|pwd|pass|ssid)\w*|(?:reserved_)?name|username|serialNumber|deviceId|warnSimNumber|\w*imsi\w*|simCardNumber)(?: \d+)?) .*$/gim, '$1 •');
    return { ok: true, status: 200, text: text ? scrubLive(text) : '(فاضي)', type: 'text/plain' };
  }
}
