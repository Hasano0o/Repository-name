/**
 * ZLT S200 (inwi المغرب) وكل ZLT بالواجهة الجديدة Vue/Vite — 192.168.1.1 غالباً. (٢٥ ديسمبر ٢٠٢٦)
 * فيديو عضو inwi (٢٥ ديسمبر، فيرموير 8.1.15.1): نفس الواجهة، الدخول admin/admin، والقراءات بصيغة «3+3+1».
 * من ملفين «مو مدعوم؟» بدون دخول: كود الصفحات كامل تقريباً (الترددات · الخلية · وضع الشبكة · الأجهزة · الجدار الناري · APN …)
 * بس صفحات الحالة/الرسائل/الواي فاي ما وصلت (حد الجمع) ← prepareAfterLogin يجمعها من أول عضو، وبعدها نضيفها.
 *
 *  • كل شي POST JSON على /cgi-bin/http.cgi: { …, cmd:<UUID>, method:"GET"|"POST", sessionId } والكتابة معها token.
 *  • الدخول: token من LOGIN_TOKEN ← { username, passwd: sha256(token+كلمة), token, sessionId:"" } ← sessionId.
 *    الصيغة نفس ZLT القديم (مؤكدة ميداني) ونفس صفحة S200 حقت Orange؛ لسا ما انجرّبت على S200 نفسه.
 *  • أوامر الكتابة وحقولها حرفياً من كود الصفحة، وكل وحدة نقرأ بعدها ونتأكد. الميزة اللي support_hex_string يقول
 *    إن الجهاز ما يدعمها توقف قبل الإرسال.
 */
import type {
  RouterDriver, Capability, Signal, NetworkInfo, SignalSnapshot, CellTower, DeviceDetails, BandConfig, Carrier, ConnectedDevice,
  CellLockTarget, CellLockState, ActiveLock, SpeedLimit, Usage, DataPlan, RouterExtras, ApnProfile, LabItem,
} from '../types';
import { LockSnapshot, restoreMismatch } from '../lockSnapshot';
import { noChange } from '../noChange';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import { http } from '../http';
import { diag } from '../../services/diag';
import { scrubLive } from '../../services/routerDump';
import { isLanHost } from '../../utils/host';
import { buildSnapshot } from '../../utils/snapshot';
import { isBadPassword, markBadPassword } from '../zte/formulaStore';
import type { ModelProfile } from '../models';
import { ZLT_CGI, parseZlt, isNoAuth, signalFrom, str, num } from './parse';
import {
  VC, DEV, isZltVuePage, isZltCgiReply, hexBits, normSignal, hasSignal, vueBands, lockedNow, bandBody, bandMatches, VueBands,
  vueCellLocks, cell4Body, cell5Body, vueModes, vueModeValue, vueModeCode, macKey, vueClients, vueCells, vueCarriers, blockedMacs, vueScan, vueLoginMsg, wantedChunks,
} from './vueParse';

const sha = (s: string) => bytesToHex(sha256(utf8ToBytes(s)));
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
type Cmd = string | number;

/** مفاتيح القراءة في FULL — الردود بدون أسرار */
const LIVE = ['INIT', 'CONFIG', 'LOOP', 'DEVICE', 'SIGNAL', 'BANDS', 'CELL_LOCK', 'NET_MODE', 'NET_CFG', 'TRAFFIC', 'ANTENNA', 'SMART_CELL', 'FAN'] as const;
const SECRET_KEY = /imei|imsi|iccid|mac|ssid|pass|pwd|key|token|session|phone|number|msisdn|serial|(^|_)sn$|username|user_name|ip$|dns/i;

export class ZltVueDriver implements RouterDriver {
  readonly id = 'zlt-vue';
  name = 'ZLT S200';
  readonly capabilities: Capability[] = ['signal', 'cells', 'devices', 'block', 'bandLock', 'reboot', 'usage'];
  readonly noWifi = 'إعدادات الواي فاي لراوتر ZLT تتغيّر من صفحته — نضيفها أول ما توصلنا ملفاتها.';

  private host = '';
  private scheme: 'http' | 'https' = 'http';
  private sid = '';
  private creds: { user: string; password: string } | null = null;
  private reloginAt = 0;
  private initJ: any = null;
  private cfgJ: any = null;
  private src: Cmd | null = null;
  private lastRaw: any = null;
  private logged = new Set<string>();
  private scan: { at: number; list: CellTower[] } | null = null;
  private chunks: string[] = [];

  private base() { return this.scheme + '://' + this.host.replace(/^https?:\/\//, '').replace(/\/+$/, ''); }

  // ═══ النقل ═══
  private async raw(cmd: Cmd, method: 'GET' | 'POST', extra: Record<string, unknown> = {}, sid = this.sid, timeout = 10000): Promise<{ text: string; j: any }> {
    const send = async () => {
      const r = await http(this.base() + ZLT_CGI, {
        method: 'POST', headers: { 'Content-Type': 'application/json;charset=UTF-8', Accept: 'application/json, text/plain, */*', Referer: this.base() + '/' },
        body: JSON.stringify({ ...extra, cmd, method, sessionId: sid }),
      }, timeout);
      const text = await r.text();
      return { text, j: parseZlt(text) };
    };
    try { return await send(); } catch (e) {
      // http مقفول؟ نجرّب https مرة — القراءة بس (الكتابة ممكن تكون وصلت، ما نعيدها)
      if (method !== 'GET' || this.scheme !== 'http') throw e;
      this.scheme = 'https';
      try { return await send(); } catch { this.scheme = 'http'; throw e; }
    }
  }
  private expired(r: { text: string; j: any }) { return isNoAuth(r.text, r.j) || r.j?.message === 'LOGIN_TIMEOUT'; }

  private async relogin(): Promise<void> {
    if (!this.creds) throw new Error('الجلسة انتهت — ادخل من جديد');
    this.reloginAt = Date.now();
    diag('[zltv] الجلسة انتهت — دخول جديد');
    await this.login(this.host, this.creds.user, this.creds.password, { fresh: true });
  }
  private async read(cmd: Cmd, extra: Record<string, unknown> = {}): Promise<any> {
    let r = await this.raw(cmd, 'GET', extra);
    if (this.expired(r) && this.creds && Date.now() - this.reloginAt > 120_000) { await this.relogin(); r = await this.raw(cmd, 'GET', extra); }
    if (!r.j || this.expired(r)) throw new Error('الراوتر ما رد على القراءة (الجلسة انتهت)');
    return r.j;
  }
  /** كتابة: رمز جديد ← POST. رفض الصلاحية = ما تغيّر شي */
  private async write(cmd: Cmd, extra: Record<string, unknown>, what: string, opts: { timeout?: number; ok?: (j: any) => boolean } = {}): Promise<any> {
    const tok = async () => str((await this.read(VC.TOKEN).catch(() => null))?.token) ?? '';
    let r = await this.raw(cmd, 'POST', { ...extra, token: await tok() }, this.sid, opts.timeout ?? 20000);
    if (this.expired(r)) { await this.relogin(); r = await this.raw(cmd, 'POST', { ...extra, token: await tok() }, this.sid, opts.timeout ?? 20000); }
    diag(`[zltv] ${what} → success=${r.j?.success ?? '؟'} · message=${String(r.j?.message ?? '—').slice(0, 60)}`);
    if (r.j?.message === 'prohibit_edit') throw noChange('حسابك في الراوتر ما عنده صلاحية لهالتغيير (شركة الاتصالات قافلته) — ما تغيّر شي.');
    if (this.expired(r)) throw noChange('الجلسة انتهت — ادخل من جديد. ما غيّرنا شي.');
    if (!(opts.ok ?? ((j: any) => j?.success === true))(r.j)) {
      this.report(what, `رفض: ${String(r.j?.message ?? r.text.slice(0, 60))}`);
      throw new Error(`الراوتر رفض ${what}${r.j?.message ? ` (${String(r.j.message).slice(0, 40)})` : ''}`);
    }
    return r.j;
  }
  private report(what: string, msg: string) {
    import('../../services/errors').then(m => m.reportError('zltv:' + what, msg.slice(0, 200), { driverName: this.name })).catch(() => {});
  }
  private once(k: string, line: () => string) { if (!this.logged.has(k)) { this.logged.add(k); diag('[zltv] ' + line()); } }

  // ═══ قدرات الجهاز ═══
  private async init(): Promise<any> { return (this.initJ ??= await this.read(VC.INIT)); }
  /** true = مدعوم · false = الجهاز يقول لا · undefined = ما عرفنا */
  private async dev(bit: number): Promise<boolean | undefined> {
    const b = hexBits((await this.init().catch(() => null))?.support_hex_string);
    return b.length ? b[bit] === '1' : undefined;
  }
  private async need(bit: number, what: string): Promise<void> {
    if ((await this.dev(bit)) === false) throw noChange(`راوترك ما يدعم ${what} — ما غيّرنا شي.`);
  }

  // ═══ التعرّف والدخول ═══
  async detect(host: string): Promise<boolean> {
    if (!isLanHost(host)) return false;
    this.host = host;
    for (const sc of ['http', 'https'] as const) {
      this.scheme = sc;
      try {
        const t = await (await http(this.base() + '/', { method: 'GET' }, 3000)).text();
        if (!isZltVuePage(t)) { this.scheme = 'http'; return false; }
        return isZltCgiReply((await this.raw(VC.INIT, 'GET', {}, '', 4000)).text);
      } catch { /* نجرّب https */ }
    }
    this.scheme = 'http';
    return false;
  }

  private model(): string {
    const m = str(this.cfgJ?.real_device) ?? str(this.initJ?.board_type) ?? str(this.initJ?.model_name) ?? '';
    return m.replace(/^zlt[\s_-]*/i, '').trim();
  }
  async identify(): Promise<ModelProfile | null> {
    if (!this.initJ) { try { const r = await this.raw(VC.INIT, 'GET', {}, this.sid, 5000); if (r.j && !this.expired(r)) this.initJ = r.j; } catch {} }
    if (!this.cfgJ && this.sid) this.cfgJ = await this.read(VC.CONFIG).catch(() => null);
    const m = this.model();
    if (m) this.name = `ZLT ${m}`;
    return {
      id: m ? 'zlt-' + m.toLowerCase().replace(/[^a-z0-9]+/g, '-') : 'zlt-vue', label: this.name, brand: 'zlt', tech: '5G',
      note: 'من صفحة راوترك نفسها (تجريبي): الإشارة · تثبيت ترددات 4G و5G والخلية · وضع الشبكة · الأجهزة والحظر · آي بي جديد. كل أمر نتأكد منه بالقراءة بعده. الرسائل والواي فاي بعد ما توصلنا ملفاتها.',
    };
  }

  async login(host: string, username: string, password: string, opts?: { lastTry?: boolean; fresh?: boolean }): Promise<void> {
    if (!isLanHost(host)) throw new Error('العنوان لازم يكون محلي (192.168 / 10 / 172)');
    this.host = host;
    const key = 'zltv:' + host, given = (username || '').trim();
    const fp = sha(`zltv:${given}:${password}`);
    if (!opts?.fresh && !opts?.lastTry && await isBadPassword(key, fp)) {
      throw new Error('كلمة المرور المحفوظة رفضها الراوتر قبل — ما جرّبناها مرة ثانية عشان ما ينقفل. عدّلها من إعدادات الراوتر.');
    }
    if (!opts?.fresh && this.sid) {
      try { const r = await this.raw(VC.CONFIG, 'GET'); if (r.j && !this.expired(r)) { this.creds = { user: given, password }; return; } } catch {}
    }
    this.sid = '';
    let ini: any = null;
    try { const r = await this.raw(VC.INIT, 'GET', {}, ''); if (r.j && !this.expired(r)) ini = this.initJ = r.j; } catch {}
    // الصفحة بدون خانة اسم: hide_no_account خانة 46 ← root · 45 ← admin
    const hide = hexBits(ini?.hide_no_account);
    const user = given || (hide[46] === '1' ? 'root' : 'admin');
    diag(`[zltv] init: ${str(ini?.board_type) ?? '؟'} · منطقة ${str(ini?.aeraId) ?? '؟'} · نسخة ${str(ini?.fake_version) ?? '؟'} · support ${str(ini?.support_hex_string)?.length ?? 0}`);

    await this.raw(VC.PRE_LOGIN, 'GET', {}, '').catch(() => null);
    const t = await this.raw(VC.LOGIN_TOKEN, 'GET', {}, '').catch((e: any) => { throw new Error(`الراوتر ما رد (http.cgi) — ${String(e?.message ?? e).slice(0, 60)}`); });
    const token = str(t.j?.token) ?? '';
    diag(`[zltv] رمز الدخول ${token ? token.length + ' خانة' : '✗ · مفاتيح ' + Object.keys(t.j ?? {}).join(',').slice(0, 80)}`);
    if (!token) throw new Error('صفحة الدخول في راوترك ما أعطت الرمز — اضغط «أرسل الخطأ للمطوّر» عشان نشوف ردها');
    const un = ini?.aeraId === 'BR0491' ? { username: sha(token + user), isProtectUN: '1' } : { username: user };
    const r = await this.raw(VC.LOGIN, 'POST', { ...un, passwd: sha(token + password), token, ...(ini?.aeraId === 'TN0698' ? { isSingleLogin: '1' } : {}) }, '', 15000)
      .catch((e: any) => { throw new Error(`الراوتر ما رد على الدخول — ${String(e?.message ?? e).slice(0, 60)}`); });
    diag(`[zltv] login (${given ? 'مستخدم مخصص' : user}، طول الكلمة ${password.length}) → مفاتيح ${Object.keys(r.j ?? {}).join(',').slice(0, 100)} · login_fail=${r.j?.login_fail ?? '—'} · times=${r.j?.login_times ?? '—'}`);
    const bad = vueLoginMsg(r.j);
    if (bad) {
      if (r.j?.login_fail === 'fail') await markBadPassword(key, fp);
      throw new Error(bad);
    }
    const sid = str(r.j?.sessionId);
    if (!sid) throw new Error('الراوتر ما رجّع جلسة بعد الدخول — اضغط «أرسل الخطأ للمطوّر» عشان نصلحها');
    this.sid = sid;
    const c = await this.raw(VC.CONFIG, 'GET').catch(() => null);
    if (!c?.j || this.expired(c)) { this.sid = ''; throw new Error('الراوتر قبل الكلمة بس رفض القراءة — اضغط «أرسل الخطأ للمطوّر» عشان نصلحها'); }
    this.cfgJ = c.j;
    this.initJ = await this.raw(VC.INIT, 'GET').then(x => (x.j && !this.expired(x) ? x.j : ini)).catch(() => ini);
    await markBadPassword(key, null);
    this.creds = { user: given, password };
    const m = this.model(); if (m) this.name = `ZLT ${m}`;
  }
  async logout(): Promise<void> { /* الجلسة تنتهي لحالها */ }
  async isConnected(): Promise<boolean> { try { await this.read(VC.LOOP); return true; } catch { return false; } }

  // ═══ الإشارة ═══
  /** صفحة الحالة بعد الدخول ما وصلتنا ← نجرّب مصادر القراءة المعروفة ونثبت على أول واحد فيه إشارة */
  private async sysInfo(): Promise<any> {
    const list: Cmd[] = [VC.SIGNAL, VC.LOOP, VC.DEVICE, VC.SYS_INFO];
    if (this.src !== null) {
      const o = normSignal(await this.read(this.src));
      if (hasSignal(o)) return (this.lastRaw = o);
      this.src = null;
    }
    let first: any = null;
    for (const c of list) {
      const j = await this.read(c).catch(() => null);
      if (!j) continue;
      const o = normSignal(j);
      this.once('sig' + c, () => `مصدر ${String(c).slice(0, 8)}: ${Object.entries(j).filter(([k]) => !SECRET_KEY.test(k)).map(([k, v]) => `${k}=${String(v).slice(0, 16)}`).join(' · ').slice(0, 900)}`);
      if (hasSignal(o)) { this.src = c; return (this.lastRaw = o); }
      if (!first && o.network_type_str) first = o;
    }
    if (!first) throw new Error('الراوتر ما عطانا قراءة الإشارة — اضغط «أرسل ملفات راوترك» عشان نضيف صفحة حالته');
    return (this.lastRaw = first);
  }
  async getSignal(): Promise<Signal> { return signalFrom(await this.sysInfo()); }
  async getSnapshot(): Promise<SignalSnapshot> {
    const s = await this.getSignal();
    return buildSnapshot(s, [], vueCells(this.lastRaw, s), { driverId: this.id, driverName: this.name });
  }
  async getCarriers(): Promise<Carrier[]> { const s = await this.getSignal(); return vueCarriers(this.lastRaw, s); }
  async getCells(): Promise<CellTower[]> {
    const s = await this.getSignal();
    const own = vueCells(this.lastRaw, s);
    const near = this.scan && Date.now() - this.scan.at < 10 * 60_000 ? this.scan.list : [];
    return [...own, ...near.filter(n => !own.some(o => o.tech === n.tech && o.pci === n.pci && o.arfcn === n.arfcn))];
  }
  async getNetworkInfo(): Promise<NetworkInfo> {
    const l = await this.read(VC.LOOP);
    const sys = await this.sysInfo().catch(() => ({} as any));
    const mode = str(l.network_type_str) ?? str(sys.network_type_str);
    const sim = String(l.lock_puk_flag) === '1' ? 'puk' as const : String(l.lock_pin_flag) === '1' ? 'pin' as const : undefined;
    return { operator: str(l.network_operator) ?? str(sys.network_operator), connected: !!mode && !/no ?service|limited/i.test(mode), mode, supports5g: true, ...(sim ? { sim } : {}) };
  }
  async getRoaming(): Promise<{ flag?: boolean }> {
    const v = str((await this.read(VC.LOOP)).roam_status);
    return v === undefined ? {} : { flag: v === '1' };
  }
  async getDeviceDetails(): Promise<DeviceDetails> {
    const i = await this.init().catch(() => ({} as any));
    this.cfgJ ??= await this.read(VC.CONFIG).catch(() => null);
    const n = await this.getNetworkInfo().catch(() => ({} as NetworkInfo));
    const m = this.model();
    return {
      model: m ? `ZLT ${m}` : this.name, hardware: str(i.hwversion), operator: n.operator,
      software: `${str(i.fake_version) ?? str(this.cfgJ?.fake_version) ?? 'vue'}|zltv-pages-1`,
      simStatus: n.sim === 'pin' ? 'تنتظر PIN' : n.sim === 'puk' ? 'تنتظر PUK' : undefined,
    };
  }

  // ═══ الترددات ووضع الشبكة ═══
  private async bands(): Promise<VueBands> {
    const j = await this.read(VC.BANDS);
    this.once('bands', () => `الترددات: ${['all_band_4g', 'band_4g_mask', 'band_4g_switch', 'all_band_5g', 'band_5g_mask', 'band_5g_switch'].map(k => `${k}=${j[k] ?? '—'}`).join(' · ')}`);
    return vueBands(j);
  }
  private async modeOpt(): Promise<unknown> {
    this.cfgJ ??= await this.read(VC.CONFIG).catch(() => null);
    return this.cfgJ?.networkMode_opt || (await this.init().catch(() => null))?.networkMode_opt;
  }
  async getBandConfig(): Promise<BandConfig> {
    const b = await this.bands();
    const [n, c, opt] = [await this.read(VC.NET_MODE).catch(() => ({} as any)), await this.getCellLocks().catch(() => []), await this.modeOpt()];
    const l4 = lockedNow(b.on4, b.l4, b.s4), l5 = lockedNow(b.on5, b.l5, b.s5);
    const kind = (t: 'LTE' | 'NR', l: number[]) => (c.some(x => x.tech === t) ? 'cell' as const : l.length ? 'band' as const : 'none' as const);
    return {
      supported: b.s4, locked: l4, nrSupported: b.s5, nrLocked: l5, nrLockable: b.s5.length > 0,
      mode: vueModeCode(opt, n.networkMode), modes: vueModes(opt, n.networkMode), lockKinds: { lte: kind('LTE', l4), nr: kind('NR', l5) },
    };
  }
  private async putBands(body: Record<string, string>): Promise<boolean> {
    await this.write(VC.BANDS, body, 'تثبيت الترددات');
    for (const w of [1500, 3000]) { await sleep(w); const a = await this.bands().catch(() => null); if (a && bandMatches(a, body)) return true; }
    return false;
  }
  async setBand(bands: number[] | 'keep', nrBands?: number[]): Promise<void> {
    await this.need(DEV.bands, 'تثبيت الترددات');
    const b = await this.bands().catch(() => { throw noChange('ما قدرنا نقرأ ترددات راوترك — ما غيّرنا شي.'); });
    const w4 = bands === 'keep' ? undefined : bands;
    if (w4?.length && !w4.some(x => b.s4.includes(x))) throw noChange('الترددات اللي اخترتها ما تطلع في قائمة راوترك — ما غيّرنا شي.');
    if (nrBands?.length && !nrBands.some(x => b.s5.includes(x))) throw noChange('ترددات 5G اللي اخترتها ما تطلع في قائمة راوترك — ما غيّرنا شي.');
    const body = bandBody(b, w4, nrBands);
    if (!Object.keys(body).length) throw noChange('راوترك ما عطانا قائمة ترددات — ما غيّرنا شي.');
    if (bandMatches(b, body)) return;
    if (!(await this.putBands(body))) { this.report('الترددات', 'القراءة بعد الأمر مختلفة'); throw new Error('الراوتر قبل أمر الترددات بس القراءة بعده مختلفة'); }
  }
  private async putMode(v: string, cur: any): Promise<void> {
    // نفس جسم الصفحة — redCap و«أولوية 5G» بس لو الراوتر نفسه يرجّعها
    const body: Record<string, unknown> = { networkMode: v, mode5g: '0' };
    if (cur.redCap !== undefined) body.redCap = cur.redCap;
    if (v === '1C' && cur.nw_5g_prio_sw !== undefined) {
      body.nw_5g_prio_sw = cur.nw_5g_prio_sw;
      if (String(cur.nw_5g_prio_sw) === '1') body.dial_reset_time = cur.dial_reset_time;
    }
    await this.write(VC.NET_MODE, body, 'وضع الشبكة');
    await sleep(2500);
    const a = str((await this.read(VC.NET_MODE).catch(() => ({} as any))).networkMode)?.toUpperCase();
    if (a && a !== v) throw new Error('الراوتر قبل أمر وضع الشبكة بس ما تغيّر');
  }
  async setNetworkMode(code: string): Promise<void> {
    await this.need(DEV.netMode, 'تغيير وضع الشبكة');
    const cur = await this.read(VC.NET_MODE).catch(() => { throw noChange('ما قدرنا نقرأ وضع الشبكة — ما غيّرنا شي.'); });
    const v = vueModeValue(await this.modeOpt(), cur.networkMode, code);
    if (!v) throw noChange('هالوضع مو موجود في قائمة راوترك — ما غيّرنا شي.');
    if ((str(cur.networkMode) ?? '').toUpperCase() !== v) await this.putMode(v, cur);
  }

  // ═══ تثبيت الخلية ═══
  async getCellLocks(): Promise<CellLockState[]> {
    const j = await this.read(VC.CELL_LOCK);
    this.once('cell', () => `الخلية: ${['lte_lock_sw', 'lte_lock_freq', 'lte_lock_pci', 'lock_4g_flag', 'nr_lock_sw', 'nr_lock_cell_band', 'nr_lock_freq', 'nr_lock_pci', 'nr_lock_scs', 'lock_5g_flag', 'lockPhy_num', 'lockPhy_isRest', 'FREQ', 'PCI', 'current_band', 'FREQ_5G', 'PCI_5G', 'current_band_5g', 'current_scs_5g'].map(k => `${k}=${j[k] ?? '—'}`).join(' · ')}`);
    return vueCellLocks(j);
  }
  async getCellLock(): Promise<CellLockState | null> { return (await this.getCellLocks())[0] ?? null; }
  async lockCell(t: CellLockTarget): Promise<void> {
    await this.need(DEV.cell, 'تثبيت الخلية');
    await this.need(t.tech === 'NR' ? DEV.cell5 : DEV.cell4, `تثبيت خلية ${t.tech === 'NR' ? '5G' : '4G'}`);
    const j = await this.read(VC.CELL_LOCK).catch(() => { throw noChange('ما قدرنا نقرأ تثبيت الخلية — ما غيّرنا شي.'); });
    if (String(j.lockPhy_isRest) === '1') throw noChange('راوترك ما يطبّق تثبيت الخلية إلا بعد إعادة تشغيل، فما نقدر نجرّبه ونرجّعه بأمان — سوّه من صفحة الراوتر. ما غيّرنا شي.');
    if (!t.arfcn || !/^\d+$/.test(t.arfcn) || !/^\d+$/.test(t.pci)) throw noChange('ناقص رقم القناة أو الخلية — ما غيّرنا شي.');
    let body: Record<string, unknown>;
    if (t.tech === 'NR') {
      if (!t.band) throw noChange('ناقص تردد خلية 5G — ما غيّرنا شي.');
      body = cell5Body(true, String(t.band), t.arfcn, t.pci, String(j.PCI_5G) === t.pci ? str(j.current_scs_5g) ?? '' : '');
    } else body = cell4Body(true, t.arfcn, t.pci);
    await this.write(VC.CELL_LOCK, body, 'تثبيت الخلية');
    await sleep(2500);
    if (!(await this.getCellLocks()).some(x => x.tech === t.tech && x.pci === t.pci && x.arfcn === t.arfcn)) {
      this.report('الخلية', 'القراءة بعد الأمر مختلفة');
      throw new Error('الراوتر قبل تثبيت الخلية بس القراءة بعده مختلفة');
    }
  }
  async unlockCell(tech?: 'LTE' | 'NR'): Promise<void> {
    const on = await this.getCellLocks();
    for (const t of ['LTE', 'NR'] as const) {
      if ((tech && tech !== t) || !on.some(x => x.tech === t)) continue;
      await this.write(VC.CELL_LOCK, t === 'LTE' ? cell4Body(false) : cell5Body(false), 'فك الخلية');
    }
    await sleep(1500);
    if ((await this.getCellLocks()).some(x => !tech || x.tech === tech)) throw new Error('الراوتر قبل فك الخلية بس القراءة بعده تقول باقي مثبّت');
  }
  async getActiveLock(): Promise<ActiveLock | null> {
    const c = await this.getBandConfig(), k = await this.getCellLocks().catch(() => []);
    return c.locked.length || c.nrLocked.length || k.length ? { bands: c.locked, nrBands: c.nrLocked, ...(k[0]?.pci ? { pci: k[0].pci } : {}) } : null;
  }
  async readLockState(): Promise<LockSnapshot> {
    const b = await this.bands(), c = await this.read(VC.CELL_LOCK), n = await this.read(VC.NET_MODE);
    const mode = str(n.networkMode)?.toUpperCase();
    if (!mode) throw noChange('ما قدرنا نقرأ وضع الشبكة — ما غيّرنا شي.');
    const l4 = lockedNow(b.on4, b.l4, b.s4), l5 = lockedNow(b.on5, b.l5, b.s5), cells = vueCellLocks(c);
    const show = (l: number[], p: string) => (l.length ? l.map(x => p + x).join('+') : 'تلقائي');
    const pick = (ks: string[]) => Object.fromEntries(ks.map(k => [k, c[k] ?? '']));
    return {
      driver: this.id, at: Date.now(),
      summary: `4G: ${show(l4, 'B')} · 5G: ${show(l5, 'n')}${cells.length ? ` · خلية ${cells.map(x => x.pci).join('+')}` : ''}`,
      data: { bands: bandBody(b), mode, cell4: { ...cell4Body(String(c.lte_lock_sw) === '1'), ...(String(c.lte_lock_sw) === '1' ? pick(['lte_lock_freq', 'lte_lock_pci', 'bandValue']) : {}) },
        cell5: { ...cell5Body(String(c.nr_lock_sw) === '1'), ...(String(c.nr_lock_sw) === '1' ? pick(['nr_lock_cell_band', 'nr_lock_freq', 'nr_lock_pci', 'nr_lock_scs']) : {}) } },
    };
  }
  async restoreLockState(snap: LockSnapshot): Promise<void> {
    if (snap.driver !== this.id) throw new Error('اللقطة من نوع راوتر ثاني — ما نرجّعها');
    const x = snap.data as { bands: Record<string, string>; mode: string; cell4: any; cell5: any };
    const miss: string[] = [];
    const same = (j: any, w: any) => { const a = vueCellLocks(j), k = vueCellLocks(w), t = 'lte_lock_sw' in w ? 'LTE' : 'NR'; return JSON.stringify(a.filter(y => y.tech === t)) === JSON.stringify(k); };
    for (const [w, label] of [[x.cell4, 'خلية 4G'], [x.cell5, 'خلية 5G']] as const) {
      if (same(await this.read(VC.CELL_LOCK), w)) continue;
      await this.write(VC.CELL_LOCK, w, 'رجوع الخلية');
      await sleep(1500);
      if (!same(await this.read(VC.CELL_LOCK), w)) miss.push(label);
    }
    if (!bandMatches(await this.bands(), x.bands) && !(await this.putBands(x.bands))) miss.push('الترددات');
    const n = await this.read(VC.NET_MODE);
    if (str(n.networkMode)?.toUpperCase() !== x.mode) await this.putMode(x.mode, n).catch(() => { miss.push('وضع الشبكة'); });
    if (miss.length) throw restoreMismatch(miss);
  }

  // ═══ إعادة التشغيل · آي بي جديد ═══
  async reboot(): Promise<void> {
    try { await this.write(VC.REBOOT, { rebootType: 2 }, 'إعادة التشغيل', { timeout: 8000, ok: j => j === null || j?.success !== false }); }
    catch (e: any) { if (!/abort|timeout|network|تعذر|ما رد/i.test(String(e?.message ?? e)) || e?.noChange) throw e; }
    this.sid = '';
  }
  private async offOn(cmd: Cmd, key: 'dialMode' | 'flightMode', off: string, on: string, hold: number, what: string) {
    const cur = await this.read(VC.NET_CFG).catch(() => { throw noChange('ما قدرنا نقرأ حالة الشبكة — ما غيّرنا شي.'); });
    if (String(cur[key]) !== on) throw noChange(key === 'dialMode' ? 'بيانات الجوال مطفية في راوترك — ما لمسنا شي.' : 'وضع الطيران مشغّل في راوترك — ما لمسنا شي.');
    let err: unknown;
    try { await this.write(cmd, { [key]: off }, what); await sleep(Math.max(3, hold) * 1000); } catch (e) { if ((e as any)?.noChange) throw e; err = e; }
    // لازم نرجّعه حتى لو أمر الإطفاء ما انعرف رده
    for (let i = 0; i < 4; i++) {
      try { await this.write(cmd, { [key]: on }, what + ' (رجوع)'); await sleep(1500); if (String((await this.read(VC.NET_CFG))[key]) === on) { if (err) throw err; return; } }
      catch (e) { if (e === err) throw e; }
      await sleep(3000);
    }
    throw new Error('قطعنا الاتصال بس الراوتر ما أكّد إنه رجع — افتح صفحة الراوتر وشغّل بيانات الجوال، أو أعد تشغيله.');
  }
  async reconnectData(opts?: { holdSecs?: number }): Promise<void> { await this.offOn(VC.DIAL, 'dialMode', '0', '1', opts?.holdSecs ?? 5, 'بيانات الجوال'); }
  async reattach(holdSecs = 8): Promise<void> { await this.offOn(VC.RADIO, 'flightMode', '1', '0', holdSecs, 'وضع الطيران'); }

  // ═══ الأجهزة · الحظر · السرعة ═══
  async getDevices(): Promise<ConnectedDevice[]> {
    const j = await this.read(VC.CLIENTS);
    if (!Array.isArray(j.dhcp_list_info)) throw new Error('ما قدرنا نقرأ الأجهزة المتصلة من الراوتر');
    return vueClients(j);
  }
  private async list(cmd: number): Promise<any[]> {
    const j = await this.read(cmd, { getfun: true });
    if (j.success === false) throw noChange('ما قدرنا نقرأ القائمة من الراوتر — ما غيّرنا شي.');
    return Array.isArray(j.datas) ? j.datas : [];
  }
  private async isWhite(cmd: number): Promise<boolean> { const j = await this.read(cmd); return Array.isArray(j.datas) && j.datas.length > 0 && !j.datas[0]?.acceptAll; }
  private async putList(cmd: number, datas: any[], what: string): Promise<void> {
    await this.write(cmd, { success: true, datas }, what);
    await this.write(VC.APPLY, {}, 'تطبيق ' + what);
    await sleep(1000);
  }
  async getBlockedDevices(): Promise<ConnectedDevice[]> {
    if (await this.isWhite(VC.FILTER_DEFAULT)) return [];
    const l = await this.list(VC.MAC_FILTER);
    return blockedMacs(l).map(mac => ({ mac, blocked: true, name: str(l.find(x => macKey(x?.mac) === mac)?.remark) }));
  }
  async blockDevice(mac: string, block: boolean, name?: string): Promise<void> {
    if (await this.isWhite(VC.FILTER_DEFAULT)) throw noChange('راوترك على «القائمة البيضاء» — الحظر من صفحة الراوتر نفسه. ما غيّرنا شي.');
    const l = await this.list(VC.MAC_FILTER), k = macKey(mac);
    if (!k) throw noChange('عنوان الجهاز ناقص — ما غيّرنا شي.');
    if (blockedMacs(l).includes(k) === block) return;
    const rest = l.filter(x => macKey(x?.mac) !== k);
    // الصفحة ترسل العنوان مثل ما رجّعه الراوتر، وتضيف قاعدتين: IPv4 و IPv6
    const rawMac = block ? ((await this.read(VC.CLIENTS).catch(() => null))?.dhcp_list_info ?? []).find?.((d: any) => macKey(d?.mac) === k)?.mac ?? k : k;
    const next = block ? [...rest, ...['IPV4', 'IPV6'].map(ippro => ({ enableRule: true, enableLink: false, remark: (name ?? '').slice(0, 100), mac: rawMac, ippro }))] : rest;
    if (next.length > 32) throw noChange('قائمة الحظر في راوترك مليانة (٣٢ قاعدة) — ما غيّرنا شي.');
    await this.putList(VC.MAC_FILTER, next, block ? 'الحظر' : 'فك الحظر');
    if (blockedMacs(await this.list(VC.MAC_FILTER)).includes(k) !== block) throw new Error('الراوتر قبل الأمر بس القائمة بعده ما تغيّرت');
  }
  private async ipOf(mac: string): Promise<string | undefined> { return (await this.getDevices()).find(d => d.mac === macKey(mac))?.ip; }
  /** الحد في الراوتر بعنوان IP وبالكيلوبايت/ث، ورقم واحد */
  async getSpeedLimit(mac: string): Promise<SpeedLimit | null> {
    if ((await this.dev(DEV.speed)) === false) return null;
    const ip = await this.ipOf(mac); if (!ip) return null;
    const v = num((await this.list(VC.SPEED)).find(x => x?.ip === ip && x?.enableRule)?.maxSpeed) ?? 0;
    return { downKbps: v * 8, upKbps: v * 8 };
  }
  async setSpeedLimit(mac: string, l: SpeedLimit): Promise<void> {
    await this.need(DEV.speed, 'تحديد السرعة');
    const ip = await this.ipOf(mac); if (!ip) throw noChange('الجهاز مو متصل الحين — ما غيّرنا شي.');
    const kb = Math.min(99999, Math.round((l.downKbps || l.upKbps) / 8));
    const rest = (await this.list(VC.SPEED)).filter(x => x?.ip !== ip);
    if (kb && rest.length >= 32) throw noChange('قائمة السرعة في راوترك مليانة (٣٢) — ما غيّرنا شي.');
    await this.putList(VC.SPEED, kb ? [...rest, { enableRule: true, ippro: 'IPV4', ip, maxSpeed: String(Math.max(1, kb)), remark: 'Bandly' }] : rest, 'تحديد السرعة');
    const now = num((await this.list(VC.SPEED)).find(x => x?.ip === ip)?.maxSpeed) ?? 0;
    if (now !== (kb ? Math.max(1, kb) : 0)) throw new Error('الراوتر قبل الأمر بس حد السرعة ما تغيّر');
  }

  // ═══ الاستهلاك (الراوتر يعدّه بالميجا، التنزيل بس) ═══
  async getUsage(): Promise<Usage> {
    const mb = num((await this.read(VC.TRAFFIC)).mon_download_flow);
    if (mb === undefined) throw new Error('ما قدرنا نقرأ الاستهلاك من الراوتر');
    return { downloadBytes: mb * 1048576, uploadBytes: 0 };
  }
  async getDataPlan(): Promise<DataPlan> {
    const j = await this.read(VC.TRAFFIC);
    const unit = [1048576, 1073741824, 1099511627776][num(j.flow_limit_unit) ?? 1] ?? 1073741824;
    return { startDay: num(j.startDate) ?? 1, limitBytes: String(j.limitSwitch) === '1' ? (num(j.limitSize) ?? 0) * unit : 0, monthThreshold: num(j.warn_percentage) ?? 0 };
  }

  // ═══ UPnP · DMZ · حجب المواقع ═══
  async getExtras(): Promise<RouterExtras> {
    const out: RouterExtras = {};
    if ((await this.dev(DEV.upnp)) !== false) try { const v = str((await this.read(VC.UPNP)).upnpSwitch); if (v !== undefined) out.upnp = v === '1'; } catch {}
    if ((await this.dev(DEV.dmz)) !== false) try { const d = await this.read(VC.SERVICE, { subcmd: 6 }); if (d.enabled !== undefined) out.dmz = { on: String(d.enabled) === '1', ip: str(d.ip) ?? '' }; } catch {}
    if ((await this.dev(DEV.url)) !== false) try {
      if (await this.isWhite(VC.URL_DEFAULT)) out.urlFilterWhite = true;
      else { out.urlBlocks = (await this.list(VC.URL_FILTER)).filter(x => x?.enableRule && !x?.enableLink).map(x => ({ url: String(x.url ?? ''), macs: [] })); out.urlBlockPerDevice = false; out.urlBlockMax = 32; }
    } catch {}
    return out;
  }
  async setUpnp(on: boolean): Promise<void> {
    await this.need(DEV.upnp, 'UPnP');
    await this.write(VC.UPNP, { upnpSwitch: on ? '1' : '0' }, 'UPnP');
    await sleep(800);
    if ((str((await this.read(VC.UPNP)).upnpSwitch) === '1') !== on) throw new Error('الراوتر قبل أمر UPnP بس ما تغيّر');
  }
  async setDmz(on: boolean, ip: string): Promise<void> {
    await this.need(DEV.dmz, 'DMZ');
    if (on && !/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) throw noChange('عنوان الجهاز غير صحيح — ما غيّرنا شي.');
    const cur = await this.read(VC.SERVICE, { subcmd: 6 });
    await this.write(VC.SERVICE, { subcmd: 6, success: true, enabled: on ? '1' : '0', ip: ip || str(cur.ip) || '' }, 'DMZ');
    await sleep(800);
    if ((String((await this.read(VC.SERVICE, { subcmd: 6 })).enabled) === '1') !== on) throw new Error('الراوتر قبل أمر DMZ بس ما تغيّر');
  }
  async setUrlBlocks(blocks: { url: string; macs: string[] }[]): Promise<void> {
    await this.need(DEV.url, 'حجب المواقع');
    if (await this.isWhite(VC.URL_DEFAULT)) throw noChange('فلتر المواقع في راوترك على «المسموح بس» — ما غيّرنا شي.');
    const cur = await this.list(VC.URL_FILTER), want = [...new Set(blocks.map(b => b.url.trim()).filter(Boolean))];
    if (want.length > 32) throw noChange('راوترك يقبل ٣٢ موقع بالكثير — ما غيّرنا شي.');
    // القواعد الموجودة تبقى بحقولها، والمطفية ما نلمسها
    const off = cur.filter(x => !x?.enableRule);
    const next = [...off, ...want.map(url => cur.find(x => x?.enableRule && x?.url === url) ?? { enableRule: true, enableLink: false, ippro: 'IPV4V6', url, remark: '' })];
    await this.putList(VC.URL_FILTER, next, 'حجب المواقع');
    const now = (await this.list(VC.URL_FILTER)).filter(x => x?.enableRule).map(x => x.url);
    if (want.some(u => !now.includes(u)) || now.length !== want.length) throw new Error('الراوتر قبل الأمر بس قائمة المواقع مختلفة');
  }

  // ═══ APN ═══
  private async apns(): Promise<any[]> {
    const l = (await this.read(VC.APN)).apn_list;
    if (!Array.isArray(l) || !l.length) throw noChange('ما قدرنا نقرأ نقاط الوصول من الراوتر — ما غيّرنا شي.');
    return l;
  }
  async getApnProfiles(): Promise<ApnProfile[]> {
    return (await this.apns()).map((a, i) => ({
      index: String(i), name: str(a.name) ?? str(a.apnName) ?? `APN ${i + 1}`, apn: str(a.apnName) ?? '', username: str(a.apnUserName),
      authMode: str(a.selectAuthtication), current: String(a.default_flag) === '1', readOnly: String(a.edit_flag) !== '1',
    }));
  }
  private async putApns(list: any[], changedDefault: boolean, ok: (l: any[]) => boolean): Promise<void> {
    await this.need(DEV.apn, 'تغيير نقطة الوصول');
    // هالمناطق الصفحة ترسل قبله أمر «APN متعدد» — ما نقلّده
    if (['CN0329', 'AE0001', 'TH0307'].includes(String((await this.init().catch(() => null))?.aeraId))) throw noChange('نقطة الوصول في نسخة راوترك تتغيّر من صفحته — ما غيّرنا شي.');
    await this.write(VC.APN, { apn_list: list, ...(changedDefault ? {} : { subcmd: '1' }) }, 'نقطة الوصول');
    await sleep(2000);
    if (!ok(await this.apns())) throw new Error('الراوتر قبل الأمر بس نقطة الوصول ما تغيّرت');
  }
  async selectApn(index: string): Promise<void> {
    const l = await this.apns(), i = Number(index);
    if (!l[i]) throw noChange('نقطة الوصول مو موجودة — ما غيّرنا شي.');
    if (String(l[i].default_flag) === '1') return;
    await this.putApns(l.map((a, k) => ({ ...a, default_flag: k === i ? '1' : '0' })), true, n => n.some(a => a.name === l[i].name && a.apnName === l[i].apnName && String(a.default_flag) === '1'));
  }
  async setApn(p: { index: string; name: string; apn: string; username?: string; password?: string; authMode?: string }): Promise<void> {
    const l = await this.apns(), i = p.index === '' ? -1 : Number(p.index), old = l[i];
    if (!p.name.trim() || !p.apn.trim() || p.name.trim().toLowerCase() === 'auto') throw noChange('اكتب اسم ونقطة وصول صحيحة — ما غيّرنا شي.');
    if (old && String(old.edit_flag) !== '1') throw noChange('هالنقطة من الشركة وما تتعدّل — أضف وحدة جديدة. ما غيّرنا شي.');
    if (!old && l.filter(a => String(a.edit_flag) === '1').length >= 4) throw noChange('راوترك يقبل ٤ نقاط بالكثير — ما غيّرنا شي.');
    const auth = p.authMode ?? (str(old?.selectAuthtication) ?? (p.username ? '3' : '0'));
    const row = { apnUserName: p.username ?? old?.apnUserName ?? '', apnUserPassword: p.password || old?.apnUserPassword || '', default_flag: old ? old.default_flag : '0', edit_flag: '1', apnName: p.apn.trim(), name: p.name.trim(), selectAuthtication: auth };
    await this.putApns(old ? l.map((a, k) => (k === i ? row : a)) : [...l, row], !!old && String(old.default_flag) === '1', n => n.some(a => a.name === row.name && a.apnName === row.apnName));
  }

  // ═══ مزايا تجريبية — تطلع بس لو الراوتر يقول إنه يدعمها ═══
  async getLabs(): Promise<LabItem[]> {
    const items: LabItem[] = [];
    const yes = async (b: number) => (await this.dev(b)) === true;
    const n = await this.read(VC.NET_CFG).catch(() => ({} as any));
    const flag = (v: unknown) => (String(v) === '1' ? '1' : '0');
    if (n.lteCA !== undefined && await yes(DEV.lteCA)) items.push({ id: 'lteCA', group: 'الدمج', kind: 'toggle', title: 'دمج ترددات 4G', value: flag(n.lteCA), cmd: 'lteCA', confirm: 'النت ممكن ينقطع لحظات.' });
    if (n.nrCA !== undefined && await yes(DEV.nrCA)) items.push({ id: 'nrCA', group: 'الدمج', kind: 'toggle', title: 'دمج ترددات 5G', value: flag(n.nrCA), cmd: 'nrCA', confirm: 'النت ممكن ينقطع لحظات.' });
    if (await yes(DEV.scan)) items.push({ id: 'scan', group: 'الخلية', kind: 'action', title: 'امسح الخلايا حولك', desc: 'النتيجة تطلع هنا وفي صفحة الأبراج ١٠ دقايق.', cmd: 'cellScan', confirm: 'النت ينقطع وقت البحث (ممكن يوصل ٣ دقايق) ويرجع لحاله.' });
    if (await yes(DEV.rescan)) items.push({ id: 'rescan', group: 'الخلية', kind: 'action', title: 'أعد البحث عن الشبكة', cmd: 'searchNetwork', confirm: 'النت بينقطع لحظات.' });
    if (await yes(DEV.smartCell)) try {
      const v = str((await this.read(VC.SMART_CELL)).right_away_pci_scan);
      if (v !== undefined) items.push({ id: 'smart', group: 'الخلية', kind: 'toggle', title: 'التثبيت الذكي للخلية', desc: 'خيار من صفحة الراوتر نفسه.', value: flag(v), cmd: 'right_away_pci_scan' });
    } catch {}
    if (await yes(DEV.antenna)) try {
      const a = await this.read(VC.ANTENNA), o = hexBits(a.antenna_type), special = /T6R PLUS|C200R/i.test(this.model());
      const opt = [['الأمامية', [0]], ['الخلفية', [1]], ['كل الاتجاهات', [2]], ['الداخلية', [3]], ['الخارجية', [4]]] as const;
      const options = [{ value: '0', label: 'تلقائي' }, ...opt.filter(([, b]) => b.every(x => o[x] === '1')).map(([label, b]) => ({ value: (1 << b[0]).toString(16), label }))];
      if (!special && options.length > 2) items.push({ id: 'ant', group: 'الأنتنا', kind: 'choice', title: 'اتجاه الأنتنا', value: str(a.antennaMode) ?? '0', options, cmd: 'antennaMode' });
    } catch {}
    if (await yes(DEV.fan)) try {
      const f = await this.read(VC.FAN);
      items.push({ id: 'fan', group: 'الحرارة', kind: 'choice', title: 'مروحة الراوتر', value: String(f.warmSwitch) === '1' ? '1' + (str(f.windSpeed) ?? '2') : str(f.warmSwitch) ?? '0', cmd: 'warmControl',
        options: [{ value: '0', label: 'طافية' }, { value: '2', label: 'ذكية' }, { value: '11', label: 'سرعة ١' }, { value: '12', label: 'سرعة ٢' }, { value: '13', label: 'سرعة ٣' }, { value: '14', label: 'سرعة ٤' }] });
    } catch {}
    if (n.roamingEnable !== undefined) items.push({ id: 'roam', group: 'الشريحة', kind: 'toggle', title: 'التجوال', desc: 'شغّله بس لو شريحتك من خارج البلد — التجوال ممكن يكلّف.', value: flag(n.roamingEnable), cmd: 'roamingEnable' });
    return items;
  }
  async runLab(id: string, value = ''): Promise<string> {
    const check = async (cmd: Cmd, key: string, want: string) => {
      await sleep(1500);
      const got = str((await this.read(cmd))[key]);
      if (got !== want) throw new Error(`${key}: الراوتر قبل الأمر بس القراءة «${got ?? '—'}»`);
      return 'تم';
    };
    const v = value === '1' ? '1' : '0';
    switch (id) {
      case 'lteCA': case 'nrCA':
        await this.need(id === 'lteCA' ? DEV.lteCA : DEV.nrCA, 'هالخيار');
        await this.write(VC.RADIO, { [id]: v }, id); return check(VC.NET_CFG, id, v);
      case 'roam': await this.write(VC.ROAM, { roamingEnable: v }, 'التجوال'); return check(VC.NET_CFG, 'roamingEnable', v);
      case 'smart': await this.need(DEV.smartCell, 'هالخيار'); await this.write(VC.SMART_CELL, { right_away_pci_scan: v }, 'التثبيت الذكي'); return check(VC.SMART_CELL, 'right_away_pci_scan', v);
      case 'rescan': await this.need(DEV.rescan, 'هالخيار'); await this.write(VC.RESCAN, {}, 'إعادة البحث'); return 'تم — الراوتر يدوّر على الشبكة';
      case 'ant': {
        const it = (await this.getLabs()).find(x => x.id === 'ant');
        if (!it?.options?.some(o => o.value === value)) throw noChange('هالاتجاه مو من خيارات راوترك — ما غيّرنا شي.');
        await this.write(VC.ANTENNA, { subcmd: 3, antennaMode: value }, 'الأنتنا', { ok: j => String(j?.flag) === '0' });
        return check(VC.ANTENNA, 'antennaMode', value);
      }
      case 'fan': {
        await this.need(DEV.fan, 'التحكم بالمروحة');
        if (!['0', '2', '11', '12', '13', '14'].includes(value)) throw noChange('خيار غير معروف — ما غيّرنا شي.');
        const cur = await this.read(VC.FAN);
        await this.write(VC.FAN, { warmSwitch: value[0], windSpeed: value[1] ?? str(cur.windSpeed) ?? '2' }, 'المروحة');
        return check(VC.FAN, 'warmSwitch', value[0]);
      }
      case 'scan': {
        await this.need(DEV.scan, 'البحث عن الخلايا');
        const list = vueScan(await this.write(VC.CELL_SCAN, { sccan_pci: '1' }, 'البحث عن الخلايا', { timeout: 200_000 }));
        this.scan = { at: Date.now(), list };
        return list.length ? list.slice(0, 12).map(c => `${c.tech === 'NR' ? 'n' : 'B'}${c.band ?? '؟'} · خلية ${c.pci} · ${c.rsrp ?? '—'} dBm`).join('\n') : 'ما لقى الراوتر خلايا ثانية';
      }
      default: throw noChange('ميزة مو معروفة');
    }
  }

  // ═══ الجامع (FULL): الصفحات الناقصة + ردود القراءة ═══
  async prepareAfterLogin(): Promise<void> {
    try {
      const home = await (await http(this.base() + '/', { method: 'GET' }, 8000)).text();
      const main = home.match(/\/assets\/index\.[0-9a-f]{8}\.js/i)?.[0];
      if (main) this.chunks = wantedChunks(await (await http(this.base() + main, { method: 'GET' }, 30000)).text());
      diag(`[zltv] صفحات ناقصة نجمعها: ${this.chunks.length}`);
    } catch (e: any) { diag(`[zltv] تجهيز الصفحات ✗ ${String(e?.message ?? e).slice(0, 60)}`); }
  }
  afterLoginPages(): string[] { return [...LIVE.map(k => `/_bandly/zltv/${k}.txt`), ...this.chunks]; }
  async fetchAuthPage(path: string): Promise<{ ok: boolean; status: number; text: string; type: string }> {
    const none = { ok: false, status: 0, text: '', type: '' };
    const live = LIVE.find(k => path === `/_bandly/zltv/${k}.txt`);
    if (live) {
      const j = await this.read(VC[live]).catch(() => null);
      if (!j) return none;
      const safe = JSON.stringify(j, (k, v) => (k && SECRET_KEY.test(k) && v !== '' && typeof v !== 'object' ? '•' : v), 1);
      return { ok: true, status: 200, text: scrubLive(safe), type: 'text/plain' };
    }
    // ملفات ثابتة بس — ما نفتح cgi
    if (!/^\/($|index\.html$|assets\/[\w.-]+\.(js|css)$)/i.test(path)) return none;
    try {
      const r = await http(this.base() + path, { method: 'GET' }, 20000);
      return { ok: r.status < 400, status: r.status, text: await r.text(), type: /\.js$/i.test(path) ? 'application/javascript' : /\.css$/i.test(path) ? 'text/css' : 'text/html' };
    } catch { return none; }
  }
}
