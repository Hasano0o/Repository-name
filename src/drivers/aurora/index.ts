/**
 * STC 5G CPE «Aurora C082 Pro» (5G Enterprise — 192.168.8.1، الدخول admin + «Login Password» من الملصق).
 *
 * من ملف «مو مدعوم؟» عضو (٢ نوفمبر ٢٠٢٦) — كل أمر هنا منقول من كود صفحة الراوتر نفسه (التفاصيل في parse.ts):
 *  • الدخول: account.get_rand ← account.login (hex_md5(rand + الكلمة)) — مؤكد من login.html الخام
 *  • الإشارة: cm.query_eng_info (صفحة «RF Parameters» حق STC) + cm.get_cell_info (الشبكة/الشركة)
 *  • الدمج: cm.get_ca_info (ca_info + nr_ca_info) · الآي بي/DNS: cm.get_current_wan_info · الشريحة: sim.get_sim_status
 *  • الأجهزة والحظر: statistics.get_conn_clients_info / set_forbidden (القائمة السوداء بس)
 *  • الاستهلاك والسرعة: statistics.stat_get_common_data / stat_get_traffic_transport_status
 *  • الترددات 4G/5G: cm.eng_get_bands / eng_set_bands (صفحة engineering.html — حساب «super» في الصفحة؛
 *    لو حساب admin ما يقبلها الراوتر يرد خطأ ونقول للعضو، ما نخمّن شي ثاني)
 *  • قناة الواي فاي: wireless.wifi_get_ap_config / wifi_set_ap_config (كل إعدادات الشبكة كما هي + القناة)
 *  • الرسائل: sms.list_by_type / get_by_id / delete / send · آي بي جديد: cm.disconnect ← cm.connect · إعادة تشغيل: router.router_call_reboot
 * وضع الشبكة (صفحة set_network.html) ما انجمع في الملف — FULL/AUTH يجمعه (afterLoginPages) وبعدها نضيفه.
 * لسا ما انجرّب ميداني.
 */
import { RouterDriver, Capability, Signal, NetworkInfo, DeviceDetails, Carrier, ConnectedDevice, Traffic, Usage, BandConfig, ActiveLock, LockSnapshot, WifiRadio, SmsMessage } from '../types';
import { noChange } from '../noChange';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import { http } from '../http';
import { diag } from '../../services/diag';
import { isLanHost } from '../../utils/host';
import { isBadPassword, markBadPassword } from '../zte/formulaStore';
import type { ModelProfile } from '../models';
import {
  isAuroraPage, isAuroraLogin, isAsrMifiPage, asrNetwork, auroraUrl, auroraBody, asrBody, asrMergeCookies, ASR_INIT, isSessionErr, auroraPass, auroraUserId, loginResultMsg, auroraSignal, auroraNetwork,
  auroraCarriers, auroraClients, auroraBands, AuroraBands, lockedOf, union, auroraBandBody, sameSet, auroraWifiRadios, auroraWifiBody,
  auroraSmsList, uniDecode, uniEncode, isGsm7, smsTime, smsDate, auroraWan, auroraSim, auroraMask, num,
} from './parse';

/** صفحات تغيّر شي — الجامع ما يفتحها */
const AURORA_DANGER = /reboot|reset|restore|upgrade|firmware|update|logout|config_backup|set_config|file\.cgi/i;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
/** أوامر قراءة تنسحب خام (مخفية الأسرار) في AUTH — نتأكد من الصيغة عند العضو */
const RAW_READS: [string, string][] = [
  ['cm', 'query_eng_info'], ['cm', 'get_cell_info'], ['cm', 'get_ca_info'], ['cm', 'eng_get_bands'], ['cm', 'get_network_settings'],
  ['cm', 'get_current_wan_info'], ['cm', 'get_wan_settings'], ['sim', 'get_sim_status'], ['sim', 'get_lock_status'], ['router', 'get_feature_list'],
  ['router', 'router_get_work_mode'], ['router', 'get_runtime_info'], ['statistics', 'stat_get_common_data'], ['package', 'get_package_status'],
  ['wireless', 'wifi_get_ap_config'], ['statistics', 'get_black_white_mode'], ['cm', 'get_link_context'],
];

export class AuroraDriver implements RouterDriver {
  readonly id: string;
  readonly name: string;
  readonly capabilities: Capability[];

  /**
   * 'asr' = جيب 4G بنفس إطار ASR (SAM 4G — ٧ ديسمبر): دخول + قراءة بس (writeUnverified في identify)، id لحاله
   * عشان «وش الجديد» وأي إصلاح لـ Aurora ما يختلط معه.
   */
  constructor(private readonly variant: 'aurora' | 'asr' = 'aurora') {
    this.id = variant === 'asr' ? 'asr-mifi' : 'aurora';
    this.name = variant === 'asr' ? 'جيب 4G (ASR)' : 'STC 5G CPE (Aurora)';
    this.capabilities = variant === 'asr' ? ['signal'] : ['signal', 'devices', 'bandLock', 'reboot', 'sms', 'usage', 'block', 'traffic'];
  }

  private host = '';
  private token = '';
  private cookie = '';
  private creds: { user: string; password: string } | null = null;
  private reloginAt = 0;
  private model = '';

  /** الراوتر حوّل أوامر القراءة لاسمه (my.5g.device) ← نرسل الباقي له على طول: POST عبر تحويل 301/302 يوصل GET فاضي */
  private origin = '';
  private base(host = this.host) { return this.origin || 'http://' + host.replace(/^https?:\/\//, '').replace(/\/+$/, ''); }
  private setHost(host: string) { if (host !== this.host) this.origin = ''; this.host = host; }

  /** ajaxHandler: GET بدون بيانات · POST JSON مع _ts/_token. يحفظ _token وكوكي CGISID */
  private async raw(path: string, method: string, data?: Record<string, any> | null, opts?: { asText?: boolean; timeout?: number }): Promise<any> {
    const timeout = opts?.timeout ?? 10000;
    const asr = this.variant === 'asr';
    const url = this.base() + auroraUrl(path, method, asr ? 20 : Math.max(1, Math.round(timeout / 1000)));
    const headers: Record<string, string> = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store, no-cache, must-revalidate', Pragma: 'no-cache', Expires: '-1' };
    if (asr) {
      // jQuery يضيف X-Requested-With لأي طلب من نفس الموقع، والمتصفح يرسل Referer صفحة الدخول
      headers['X-Requested-With'] = 'XMLHttpRequest';
      headers.Referer = this.base() + '/login.html';
    }
    if (this.cookie) headers.Cookie = this.cookie;
    const ts = Math.floor(Date.now() / 1000);
    const init: RequestInit = data ? { method: 'POST', headers, body: asr ? asrBody(data, opts?.asText !== false) : auroraBody(data, this.token, ts, opts?.asText !== false) } : { method: 'GET', headers };
    const r = await http(url, init, timeout + 2000);
    this.keepCookie(r);
    if (!asr && !data) this.followOrigin(url, r.url);
    const text = await r.text();
    let o: any;
    try { o = text ? JSON.parse(text) : {}; } catch { return { __raw: text.slice(0, 120), __status: r.status, result: -1 }; }
    if (o && typeof o === 'object') {
      if (o._token) this.token = String(o._token);
      if (o.result === undefined) o.result = 0;
      o.result = parseInt(String(o.result), 10);
    }
    return o ?? {};
  }

  private followOrigin(asked: string, got?: string) {
    try {
      if (!got) return;
      const a = new URL(asked), b = new URL(got);
      if (a.origin === b.origin || b.pathname !== a.pathname || !isLanHost(b.host)) return;
      this.origin = b.origin;
      diag(`[aurora] الراوتر حوّلنا لـ ${b.origin} — نكمل عليه`);
    } catch {}
  }

  /** كوكيز الرد: Aurora = CGISID بس (مثل قبل)؛ جيب ASR = كل الكوكيز (ما ندري اسم كوكي جلسة صفحة الدخول) */
  private cookieNames = '';
  private keepCookie(r: Response) {
    try {
      const sc = r.headers?.get?.('set-cookie') || '';
      if (!sc) return;
      if (this.variant !== 'asr') {
        const m = sc.match(/CGISID=([^;,\s]+)/);
        if (m) this.cookie = 'CGISID=' + m[1];
        return;
      }
      this.cookie = asrMergeCookies(this.cookie, sc);
      const names = this.cookie.split(/;\s*/).map(kv => kv.split('=')[0]).join(',');
      if (names !== this.cookieNames) { this.cookieNames = names; diag(`[asr] كوكيز: ${names}`); }
    } catch {}
  }

  /**
   * جيب ASR (SAM M50 — ١٢ ديسمبر): قبل أي أمر account الصفحة تفتح login.html وتنادي init_page ← multicalls
   * (cm.get_link_context · router.get_ui_language · get_guide_config · get_sys_time). بدونها account.* ترد {"result":4}
   * (parse_result في login.html: 4 = timeout_error — جلسة صفحة الدخول ما بدت). قراءة بس — نفس الصفحة بالضبط.
   */
  private async asrPrime(): Promise<void> {
    try {
      const r = await http(this.base() + '/login.html?admin', { method: 'GET', headers: { ...(this.cookie ? { Cookie: this.cookie } : {}) } }, 8000);
      this.keepCookie(r);
      diag(`[asr] login.html → ${r.status}`);
    } catch (e: any) { diag(`[asr] login.html ✗ ${String(e?.message ?? e).slice(0, 60)}`); }
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store, no-cache, must-revalidate', Pragma: 'no-cache', Expires: '-1', 'X-Requested-With': 'XMLHttpRequest', Referer: this.base() + '/login.html' };
      if (this.cookie) headers.Cookie = this.cookie;
      const r = await http(this.base() + '/api.cgi?multicalls=1&timeout=20', { method: 'POST', headers, body: asrBody(ASR_INIT) }, 22000);
      this.keepCookie(r);
      const t = await r.text();
      diag(`[asr] multicalls → ${r.status} · ${t.replace(/"(IMEI|IMSI|ICCID|imei|imsi|iccid)":"[^"]*"/g, '"$1":"•"').slice(0, 160)}`);
    } catch (e: any) { diag(`[asr] multicalls ✗ ${String(e?.message ?? e).slice(0, 60)}`); }
  }

  /** أمر بالجلسة: لو الراوتر قال الجلسة راحت ← دخول جديد ونعيده مرة (القراءة مرة كل دقيقتين بالكثير، الكتابة دايماً) */
  private async call(path: string, method: string, data?: Record<string, any> | null, opts?: { asText?: boolean; timeout?: number; write?: boolean }): Promise<any> {
    let o = await this.raw(path, method, data, opts);
    if (isSessionErr(o) && this.creds && (opts?.write || Date.now() - this.reloginAt > 120_000)) {
      this.reloginAt = Date.now();
      diag(`[aurora] ${path}.${method}: ${o.system_err} — دخول جديد`);
      await this.login(this.host, this.creds.user, this.creds.password, { fresh: true });
      o = await this.raw(path, method, data, opts);
    }
    if (isSessionErr(o)) throw new Error('ما عندك صلاحية (الجلسة انتهت) — ادخل من جديد');
    return o;
  }

  async detect(host: string): Promise<boolean> {
    if (!isLanHost(host)) return false;
    this.setHost(host);
    const page = async (p: string): Promise<string | null> => {
      try { return await (await http(this.base() + p, { method: 'GET' }, 4000)).text(); } catch { return null; }
    };
    const home = await page('/');
    if (this.variant === 'asr') return isAsrMifiPage(home ?? '');
    if (home !== null) return isAuroraPage(home) || isAuroraLogin(home);
    // «/» ما انفتحت (تحويل لـ my.5g.device يمنعه الجوال، أو https): صفحة الدخول، وبعدها أول أمر قراءة تسأله صفحة الدخول نفسها
    const login = await page('/login.html');
    if (login !== null) return isAuroraLogin(login);
    try {
      const f = await this.raw('router', 'get_feature_list', null, { timeout: 4000 });
      return !!f?.features && typeof f.features === 'object';
    } catch { return false; }
  }

  async identify(): Promise<ModelProfile | null> {
    if (this.variant === 'asr') return {
      id: 'asr-mifi', label: 'جيب 4G (ASR)', brand: 'aurora', tech: '4G', writeUnverified: true,
      note: 'جيب 4G بإطار ASR (SAM 4G وأمثاله). الدعم للحين: الدخول والشبكة — أرسل ملفات راوترك (الكرت تحت) عشان نضيف أرقام الإشارة والباقي.',
    };
    return {
      id: 'stc-aurora-c082', label: 'STC 5G CPE (Aurora C082 Pro)', brand: 'aurora', tech: '5G',
      note: 'من صفحة الراوتر نفسها: الإشارة 4G/5G والدمج · الأجهزة والحظر · الاستهلاك · تثبيت ترددات 4G و5G · قناة الواي فاي · الرسائل · آي بي جديد · إعادة التشغيل. كل أمر نتأكد منه بالقراءة بعده — لسا ما انجرّب على جهاز حقيقي.',
    };
  }

  async login(host: string, username: string, password: string, opts?: { lastTry?: boolean; fresh?: boolean }): Promise<void> {
    if (!isLanHost(host)) throw new Error('العنوان لازم يكون محلي (192.168 / 10 / 172)');
    this.setHost(host);
    const fp = bytesToHex(sha256(utf8ToBytes(`aurora:${username}:${password}`)));
    const key = 'aurora:' + host;
    if (!opts?.fresh && !opts?.lastTry && await isBadPassword(key, fp)) {
      throw new Error('كلمة المرور المحفوظة رفضها الراوتر قبل — ما جرّبناها مرة ثانية عشان ما ينقفل. عدّلها من إعدادات الراوتر.');
    }
    // الصفحة ما تمسح token (localStorage) ولا الكوكي قبل الدخول — نفس الشي هنا

    // الصفحة: بدون اسم مستخدم لو features.username = 0
    let withUser = true;
    try { const f = await this.raw('router', 'get_feature_list'); if (f?.features?.username === 0) withUser = false; diag(`[aurora] features.username = ${JSON.stringify(f?.features?.username) ?? '—'}${f?.system_err ? ` · ${f.system_err}` : ''}`); } catch {}
    const user = withUser ? ((username || '').trim() || 'admin') : '';

    if (this.variant === 'asr') await this.asrPrime();

    // المحاولات الباقية قبل ما نرسل (الصفحة تقفل الزر لو count=0 والوقت باقي)
    let left: number | undefined;
    try {
      const t = await this.raw('account', 'get_retrytimes_and_time', { type: 'admin' });
      if (this.variant === 'asr') diag(`[asr] get_retrytimes → ${JSON.stringify(t ?? null).slice(0, 100)}`);
      const c = num(t?.count ?? t?.retry_times ?? t?.retrytimes), w = num(t?.time ?? t?.remain_time);
      if (c !== undefined) left = c;
      if (c === 0 && (w ?? 0) > 0) throw new Error(`الراوتر قافل الدخول (محاولات غلط كثيرة) — انتظر ${Math.ceil((w ?? 60) / 60)} دقيقة وجرّب مرة وحدة.`);
    } catch (e) { if (/قافل/.test(String((e as any)?.message))) throw e; }

    const uid = auroraUserId();
    let rand: any;
    try { rand = await this.raw('account', 'get_rand', { type: 'admin', user_id: uid }, { timeout: 8000 }); }
    catch (e: any) { throw new Error(`الراوتر ما رد على الدخول — ${String(e?.message ?? e).slice(0, 60)}`); }
    if (rand?.result !== 0 || !rand?.rand) {
      diag(`[aurora] get_rand → result ${rand?.result ?? '؟'}${rand?.__raw !== undefined ? ` · رد مو JSON (${rand.__status}): ${rand.__raw}` : ` · الرد ${JSON.stringify(rand ?? null).slice(0, 120)}`}`);
      throw new Error('الراوتر ما عطانا رمز الدخول — تأكد إنك متصل بشبكته وجرّب.');
    }
    const o = await this.raw('account', 'login', { type: 'admin', username: user, password: auroraPass(String(rand.rand), this.variant === 'asr' ? password.toLowerCase() : password), user_id: uid }, { timeout: 15000 });
    diag(`[aurora] login (${user || 'بدون اسم'}) → result ${o?.result ?? '؟'} · token ${this.token ? '✓' : '✗'} · كوكي ${this.cookie ? '✓' : '✗'}${left !== undefined ? ` · باقي ${left}` : ''}`);
    const msg = loginResultMsg(o?.result, left !== undefined ? Math.max(0, left - 1) : undefined);
    if (!msg) {
      await markBadPassword(key, null);
      this.creds = { user: username, password };
      return;
    }
    if ([0, 1, 2].includes(Number(o?.result))) await markBadPassword(key, fp);
    throw new Error(msg);
  }

  async logout(): Promise<void> { /* ما نطلع — الجلسة تنتهي لحالها مثل الصفحة */ }

  async isConnected(): Promise<boolean> {
    try { await http(this.base() + '/', { method: 'GET' }, 4000); return true; } catch { return false; }
  }

  private cellCache: { at: number; v: any } | null = null;
  private async cellInfo(): Promise<any> {
    if (this.cellCache && Date.now() - this.cellCache.at < 3000) return this.cellCache.v;
    const v = await this.call('cm', 'get_cell_info');
    this.cellCache = { at: Date.now(), v };
    return v;
  }

  async getSignal(): Promise<Signal> {
    const cell = await this.cellInfo().catch(() => ({} as any));
    const e = await this.call('cm', 'query_eng_info');
    if (!this.engLogged) {
      this.engLogged = true;
      const d = e?.eng_info?.data ?? {};
      diag(`[aurora] eng_info: result ${e?.result} · rat ${e?.eng_info?.rat ?? '؟'} · أقسام ${Object.keys(d).join(',').slice(0, 120)} · data_mode ${cell?.celluar_basic_info?.data_mode ?? '؟'}`);
    }
    if (e?.result !== 0 || !e?.eng_info) {
      // جيب ASR: الصفحة تقرأ الإشارة من get_link_context (signal_info: level · rat) — الأرقام بعد FULL
      if (this.variant === 'asr') {
        const l = await this.call('cm', 'get_link_context').catch(() => ({} as any));
        const si = l?.signal_info ?? {};
        if (!this.linkLogged) { this.linkLogged = true; diag(`[asr] get_link_context: result ${l?.result ?? '؟'} · مفاتيح ${Object.keys(l ?? {}).join(',').slice(0, 120)} · signal_info ${Object.keys(si).join(',').slice(0, 80)}`); }
        return { network: asrNetwork(si.rat) ?? auroraNetwork(cell?.celluar_basic_info?.data_mode) };
      }
      return { network: auroraNetwork(cell?.celluar_basic_info?.data_mode) };
    }
    return auroraSignal(e.eng_info, cell?.celluar_basic_info?.data_mode);
  }
  private engLogged = false;
  private linkLogged = false;

  async getNetworkInfo(): Promise<NetworkInfo> {
    const c = await this.cellInfo();
    const b = c?.celluar_basic_info ?? {};
    const w = auroraWan(await this.call('cm', 'get_current_wan_info').catch(() => ({})));
    const sim = auroraSim(await this.call('sim', 'get_sim_status').catch(() => ({})));
    return {
      operator: (Number(b.roaming) === 1 ? b.roaming_network_name : b.network_name) || undefined,
      connected: w.connected, mode: auroraNetwork(b.data_mode), supports5g: this.variant !== 'asr', ...(sim ? { sim } : {}),
    };
  }

  async getRoaming(): Promise<{ flag?: boolean }> {
    const b = (await this.cellInfo())?.celluar_basic_info ?? {};
    return b.roaming === undefined ? {} : { flag: Number(b.roaming) === 1 };
  }

  async getDeviceDetails(): Promise<DeviceDetails> {
    if (!this.model) {
      try {
        const r = await http(this.base() + '/data/config.json', { method: 'GET' }, 5000);
        const j = JSON.parse(await r.text());
        this.model = String(j?.MODEL ?? '').replace(/^WW_PRODUCT_MODEL_/i, '') || 'Aurora';
        diag(`[aurora] config.json: MODEL ${j?.MODEL ?? '؟'} · PLATFORM ${j?.PLATFORM ?? '؟'} · SUBMODEL ${j?.SUBMODEL ?? '؟'} · ODU ${j?.IS_OUTDOOR_CPE ?? '؟'}`);
      } catch { this.model = 'Aurora'; }
    }
    const c = await this.cellInfo().catch(() => ({} as any));
    const w = auroraWan(await this.call('cm', 'get_current_wan_info').catch(() => ({})));
    const s = await this.call('sim', 'get_sim_status').catch(() => ({}));
    const sim = auroraSim(s);
    return {
      model: this.model, software: 'aurora-pages-1',
      operator: c?.celluar_basic_info?.network_name || undefined, wanIp: w.ip, dns: w.dns.join(' · ') || undefined,
      simStatus: sim === 'absent' ? 'ما فيه شريحة' : sim === 'pin' ? 'تنتظر PIN' : sim === 'puk' ? 'تنتظر PUK' : s?.pin_puk ? 'جاهزة' : undefined,
    };
  }

  async getCarriers(): Promise<Carrier[]> {
    const ca = await this.call('cm', 'get_ca_info');
    if (!this.caLogged) { this.caLogged = true; diag(`[aurora] ca: ${JSON.stringify({ ca: ca?.ca_info, nr: ca?.nr_ca_info }).slice(0, 220)}`); }
    const list = auroraCarriers(ca);
    if (list.length) return list;
    // ما فيه جدول دمج ← الأساسي من الإشارة
    const s = await this.getSignal();
    const out: Carrier[] = [];
    const b4 = Number(String(s.band ?? '').replace(/\D/g, '')), b5 = Number(String(s.nrBand ?? '').replace(/\D/g, ''));
    if (b4) out.push({ tech: 'LTE', band: b4, role: 'PCC', arfcn: s.earfcn, pci: s.pci, rsrp: s.rsrp, rsrq: s.rsrq, sinr: s.sinr });
    if (b5) out.push({ tech: 'NR', band: b5, role: b4 ? 'SCC' : 'PCC', arfcn: s.nrArfcn, pci: s.nrPci, rsrp: s.nrRsrp, rsrq: s.nrRsrq, sinr: s.nrSinr });
    return out;
  }
  private caLogged = false;

  // ═══ الأجهزة والحظر (user.html) ═══
  async getDevices(): Promise<ConnectedDevice[]> {
    const o = await this.call('statistics', 'get_conn_clients_info', { request_type: 'get_active_users' });
    if (!Array.isArray(o?.clients_info)) throw new Error('ما قدرنا نقرأ الأجهزة المتصلة من الراوتر');
    return auroraClients(o.clients_info);
  }
  async getBlockedDevices(): Promise<ConnectedDevice[]> {
    const o = await this.call('statistics', 'get_conn_clients_info', { request_type: 'get_forbidden_users' });
    return auroraClients(o?.clients_info, true);
  }
  /** القائمة السوداء: set_forbidden {mac, enable: 1 حظر / 0 فك} — نفس زر الجهاز في user.html */
  async blockDevice(mac: string, block: boolean, name?: string): Promise<void> {
    const m = await this.call('statistics', 'get_black_white_mode');
    if (String(m?.mode ?? 'black').toLowerCase() !== 'black') throw noChange('راوترك على «القائمة البيضاء» — الحظر من صفحة الراوتر نفسه. ما غيّرنا شي.');
    const mc = mac.toUpperCase().replace(/-/g, ':');
    const r = await this.call('statistics', 'set_forbidden', { mac: mc, enable: block ? 1 : 0, ...(name && block ? { alias: name } : {}) }, { write: true });
    diag(`[aurora] set_forbidden ${block ? 'حظر' : 'فك'} → result ${r?.result ?? '؟'}`);
    if (r?.result !== 0) throw new Error(`الراوتر رفض ${block ? 'الحظر' : 'فك الحظر'} (${r?.result ?? 'رد غير متوقع'})`);
    await sleep(1500);
    const now = (await this.getBlockedDevices().catch(() => [])).some(d => d.mac === mc);
    if (now !== block) throw new Error(`الراوتر قبل الأمر بس القائمة بعده ما تغيّرت`);
  }

  // ═══ السرعة والاستهلاك (home.html · set_connection.html) ═══
  async getTraffic(): Promise<Traffic> {
    const t = await this.call('statistics', 'stat_get_traffic_transport_status');
    const c = await this.call('statistics', 'stat_get_common_data').catch(() => ({} as any));
    const s = t?.traffic_transport_status ?? {};
    const st = c?.statistics ?? {};
    return {
      // الصفحة تعرضها bps (translate2Kbps)
      downBytesPerSec: Math.max(0, (num(s.rx_status) ?? 0) / 8), upBytesPerSec: Math.max(0, (num(s.tx_status) ?? 0) / 8),
      connectedSecs: num(st.duration) ?? 0,
      ...(num(st.rx_bytes) !== undefined ? { sessionDownBytes: num(st.rx_bytes), sessionUpBytes: num(st.tx_bytes) } : {}),
    };
  }
  async getUsage(): Promise<Usage> {
    const c = await this.call('statistics', 'stat_get_common_data');
    const st = c?.statistics;
    if (!st) throw new Error('ما قدرنا نقرأ الاستهلاك من الراوتر');
    return { downloadBytes: num(st.total_rx_bytes) ?? num(st.rx_bytes) ?? 0, uploadBytes: num(st.total_tx_bytes) ?? num(st.tx_bytes) ?? 0, monthSecs: num(st.total_duration) };
  }

  async reboot(): Promise<void> {
    try { await this.call('router', 'router_call_reboot', null, { timeout: 8000, write: true }); } catch (e) {
      if (!/abort|timeout|network|تعذر|ما رد/i.test(String((e as any)?.message ?? e))) throw e;
    }
  }

  /** آي بي جديد — زر الاتصال في home.html: cm.disconnect ← انتظار ← cm.connect، ونتأكد إن الاتصال رجع */
  async reconnectData(opts?: { holdSecs?: number }): Promise<void> {
    const wan = async () => auroraWan(await this.call('cm', 'get_current_wan_info'));
    const before = await wan();
    if (before.connected === false) throw noChange('الراوتر أصلاً مو متصل بالنت — ما لمسنا شي.');
    const off = await this.call('cm', 'disconnect', null, { timeout: 20000, write: true }).catch(() => null);
    diag(`[aurora] disconnect → result ${off?.result ?? '؟'}`);
    await sleep(Math.max(3, opts?.holdSecs ?? 5) * 1000);
    let ok = false;
    for (let i = 0; i < 3 && !ok; i++) {
      const on = await this.call('cm', 'connect', null, { timeout: 20000, write: true }).catch(() => null);
      diag(`[aurora] connect (${i + 1}) → result ${on?.result ?? '؟'}`);
      await sleep(4000);
      ok = (await wan().catch(() => ({ connected: false }))).connected === true;
    }
    if (!ok) throw new Error('قطعنا الاتصال بس الراوتر ما رجع يتصل — افتح صفحة الراوتر واضغط «اتصال»، أو أعد تشغيله.');
  }

  // ═══ الترددات (engineering.html: eng_get_bands / eng_set_bands) ═══
  private bandLogged = false;
  private async bands(): Promise<AuroraBands> {
    const o = await this.call('cm', 'eng_get_bands');
    if (!this.bandLogged) { this.bandLogged = true; diag(`[aurora] eng_get_bands: result ${o?.result} · ${JSON.stringify(o?.bands ?? o?.system_err ?? null).slice(0, 260)}`); }
    if (o?.result !== 0 || !o?.bands) {
      this.report('getBands', `result ${o?.result ?? '؟'} ${o?.system_err ?? ''}`);
      throw noChange('راوترك ما عطانا قائمة الترددات (صفحتها في حساب المهندس) — ما غيّرنا شي.');
    }
    return auroraBands(o);
  }
  private report(fn: string, msg: string): void {
    diag(`[aurora] band ${fn}: ${msg}`);
    try { void require('../../services/errors').reportError('aurora-band:' + fn, msg.slice(0, 200), { driverName: this.name }); } catch {}
  }

  async getBandConfig(): Promise<BandConfig> {
    const b = await this.bands();
    const nr = union(b.nsa.support, b.sa.support);
    const nrLocked = union(lockedOf(b.nsa), lockedOf(b.sa));
    return { supported: b.lte.support, locked: lockedOf(b.lte), nrSupported: nr, nrLocked, nrPreferred: nr, mode: '', modes: [] };
  }

  async setBand(bands: number[] | 'keep', nrBands?: number[]): Promise<void> {
    const b = await this.bands();
    const want4 = bands === 'keep' ? undefined : bands;
    if (want4 && want4.length && !want4.some(x => b.lte.support.includes(x))) throw noChange('الترددات اللي اخترتها ما تطلع في قائمة راوترك — ما غيّرنا شي.');
    if (nrBands && nrBands.length && !nrBands.some(x => b.nsa.support.includes(x) || b.sa.support.includes(x))) throw noChange('ترددات 5G اللي اخترتها ما تطلع في قائمة راوترك — ما غيّرنا شي.');
    const body = auroraBandBody(b, want4, nrBands);
    const cur = auroraBandBody(b, undefined, undefined);
    if (['lte', 'nr-nsa', 'nr'].every(k => sameSet(body.bands[k], cur.bands[k]))) return;
    const r = await this.call('cm', 'eng_set_bands', body, { asText: false, timeout: 20000, write: true });
    const ok = r?.cm?.setting_response === 'OK' || (r?.result === 0 && r?.cm === undefined);
    diag(`[aurora] eng_set_bands lte=${body.bands.lte.join(',')} nsa=${body.bands['nr-nsa'].join(',')} sa=${body.bands.nr.join(',')} → result ${r?.result ?? '؟'} · ${r?.cm?.setting_response ?? r?.system_err ?? ''}`);
    if (!ok) {
      this.report('setBand', `result ${r?.result ?? '؟'} ${r?.cm?.setting_response ?? ''} ${r?.system_err ?? ''}`);
      if (r?.result === 6 || /permission|authoriz/i.test(String(r?.system_err ?? ''))) throw noChange('الراوتر يقول تغيير الترددات يحتاج حساب المهندس (مو admin) — ما تغيّر شي.');
      throw new Error(`الراوتر رفض أمر الترددات (${r?.cm?.setting_response ?? r?.result ?? 'رد غير متوقع'})`);
    }
    await sleep(3000);
    const a = await this.bands();
    const got = auroraBandBody(a, undefined, undefined);
    if (!['lte', 'nr-nsa', 'nr'].every(k => sameSet(got.bands[k], body.bands[k]))) {
      this.report('setBand', 'القراءة بعد الأمر مختلفة');
      throw new Error('الراوتر قبل أمر الترددات بس القراءة بعده مختلفة');
    }
  }

  async getActiveLock(): Promise<ActiveLock | null> {
    const c = await this.getBandConfig();
    return c.locked.length || c.nrLocked.length ? { bands: c.locked, nrBands: c.nrLocked } : null;
  }

  async readLockState(): Promise<LockSnapshot> {
    const b = await this.bands();
    const data = { lte: b.lte.config, nsa: b.nsa.config, sa: b.sa.config };
    const f = (a: number[], s: number[], p: string) => (a.length && a.length < s.length ? a.map(x => p + x).join('+') : 'تلقائي');
    return { driver: this.id, at: Date.now(), summary: `4G: ${f(b.lte.config, b.lte.support, 'B')} · 5G: ${f(union(b.nsa.config, b.sa.config), union(b.nsa.support, b.sa.support), 'n')}`, data };
  }
  async restoreLockState(snap: LockSnapshot): Promise<void> {
    if (snap.driver !== this.id) throw new Error('اللقطة من نوع راوتر ثاني — ما نرجّعها');
    const x = snap.data as { lte: number[]; nsa: number[]; sa: number[] };
    const b = await this.bands();
    const body = { bands: { wcdma: b.wcdma.config.length ? b.wcdma.config : b.wcdma.support, lte: x.lte.length ? x.lte : b.lte.support, 'nr-nsa': x.nsa.length ? x.nsa : b.nsa.support, nr: x.sa.length ? x.sa : b.sa.support } };
    const r = await this.call('cm', 'eng_set_bands', body, { asText: false, timeout: 20000, write: true });
    if (!(r?.cm?.setting_response === 'OK' || (r?.result === 0 && r?.cm === undefined))) throw new Error('mismatch: الترددات');
    await sleep(3000);
    const a = await this.bands();
    if (!sameSet(a.lte.config, body.bands.lte) || !sameSet(a.nsa.config, body.bands['nr-nsa']) || !sameSet(a.sa.config, body.bands.nr)) throw new Error('mismatch: الترددات');
  }

  // ═══ قناة الواي فاي (wireless.html) ═══
  private async wifiCfg(): Promise<any> {
    const o = await this.call('wireless', 'wifi_get_ap_config');
    if (o?.result !== 0 || !o?.config) throw new Error('ما قدرنا نقرأ إعدادات الواي فاي من الراوتر');
    return o.config;
  }
  async getWifiRadios(): Promise<WifiRadio[]> {
    const cfg = await this.wifiCfg();
    if (cfg.switch === 'off') return [];
    return auroraWifiRadios(cfg);
  }
  async setWifiChannel(band: '2.4' | '5', channel: string): Promise<void> {
    const cfg = await this.wifiCfg();
    const r = auroraWifiRadios(cfg).find(x => x.band === band);
    if (!r) throw noChange(`راوترك ما فيه شبكة ${band === '5' ? '5GHz' : '2.4GHz'} نقدر نغيّر قناتها — ما غيّرنا شي.`);
    if (channel !== '0' && r.allowed?.length && !r.allowed.includes(channel)) throw noChange(`القناة ${channel} مو من قنوات راوترك — ما غيّرنا شي.`);
    if (r.channel === channel) return;
    const res = await this.call('wireless', 'wifi_set_ap_config', auroraWifiBody(cfg, band, channel), { timeout: 20000, write: true }).catch(() => null);
    if (res && res.result !== 0) {
      if (res.result === -1001) throw noChange('الراوتر يطلب تغيير كلمة الواي فاي الأصلية أول (من صفحته) — ما تغيّر شي.');
      throw noChange(`الراوتر رفض تغيير القناة (${res.result ?? '؟'}) — ما تغيّر شي.`);
    }
    for (const wait of [4000, 6000, 8000]) {
      await sleep(wait);
      const x = await this.wifiCfg().then(c => auroraWifiRadios(c).find(y => y.band === band)).catch(() => null);
      if (x && x.channel === channel) return;
    }
    throw new Error('أرسلنا القناة بس ما قدرنا نتأكد إنها تغيّرت — افتح الشاشة من جديد وشوف القناة الحالية.');
  }

  // ═══ الرسائل (set_smsinbox.html) ═══
  async listSms(box: 'inbox' | 'sent' = 'inbox'): Promise<SmsMessage[]> {
    const out: SmsMessage[] = [];
    for (let page = 1; page <= 5; page++) {
      const o = await this.call('sms', 'sms.list_by_type', { sms: { page_index: page, list_type: box === 'sent' ? 1 : 0 } });
      if (parseInt(String(o?.sms?.resp), 10) !== 0) break;
      out.push(...auroraSmsList(o));
      if (page >= (Number(o.sms.page_count) || 1)) break;
    }
    return out;
  }
  /** فتح الرسالة في الصفحة (sms.get_by_id) يحطها مقروءة */
  async markSmsRead(index: string): Promise<void> {
    await this.call('sms', 'sms.get_by_id', { sms: { id: index } });
  }
  async deleteSms(index: string): Promise<void> {
    const o = await this.call('sms', 'sms.delete', { sms: { id: index } }, { write: true });
    if (parseInt(String(o?.sms?.resp), 10) !== 0) throw new Error('الراوتر ما حذف الرسالة');
  }
  async sendSms(phone: string, text: string): Promise<void> {
    const o = await this.call('sms', 'sms.send', {
      sms: { id: -1, gsm7: isGsm7(text) ? 1 : 0, address: phone.replace(/[^\d+]/g, '') + ',', body: uniEncode(text), date: smsTime(), protocol: '0' },
    }, { timeout: 30000, write: true });
    diag(`[aurora] sms.send → ${JSON.stringify(o?.sms ?? o).slice(0, 120)}`);
    if (!(Number(o?.sms?.smsSendSucc) > 0)) throw new Error('الراوتر ما أرسل الرسالة');
  }

  // ═══ FULL / AUTH ═══
  afterLoginPages(): string[] {
    const html = ['set_status', 'set_network', 'set_operators', 'set_dhcp', 'set_traffic', 'set_parental', 'firewall_ip', 'set_vpn', 'set_pin',
      'set_admin', 'set_diagnosis', 'set_wps', 'set_signal', 'set_location', 'set_ddns', 'set_notify', 'set_ping', 'set_smb', 'set_voice', 'set_ntp',
      'set_night', 'set_vpn_passthrough', 'set_ripv2', 'set_qos', 'set_phonebook', 'engineer_info', 'set_connection', 'set_wan', 'user', 'wireless', 'module', 'home'];
    const out = ['/data/config.json', '/index.html', '/engineering.html'];
    for (const h of html) out.push(`/html/${h}.html`);
    for (const [p, m] of RAW_READS) out.push(`/_bandly/aurora/${p}.${m}.json`);
    return out.filter(p => !AURORA_DANGER.test(p) || p.startsWith('/_bandly/'));
  }

  async fetchAuthPage(path: string): Promise<{ ok: boolean; status: number; text: string; type: string }> {
    const v = path.match(/^\/_bandly\/aurora\/(\w+)\.(\w+)\.json$/);
    if (v) {
      if (!RAW_READS.some(([p, m]) => p === v[1] && m === v[2])) return { ok: false, status: 404, text: '', type: '' };
      try {
        const o = await this.call(v[1], v[2]);
        return { ok: true, status: 200, text: JSON.stringify(auroraMask(o), null, 1), type: 'application/json' };
      } catch (e) { return { ok: false, status: 500, text: String((e as any)?.message ?? e).slice(0, 120), type: 'text/plain' }; }
    }
    if (AURORA_DANGER.test(path)) return { ok: false, status: 0, text: '', type: '' };
    try {
      const headers: Record<string, string> = this.cookie ? { Cookie: this.cookie } : {};
      const r = await http(this.base() + path, { method: 'GET', headers }, 10000);
      const text = await r.text();
      const type = /\.js(\?|$)/i.test(path) ? 'application/javascript' : /\.json(\?|$)/i.test(path) ? 'application/json' : /\.css(\?|$)/i.test(path) ? 'text/css' : 'text/html';
      return { ok: r.status >= 200 && r.status < 400, status: r.status, text, type };
    } catch { return { ok: false, status: 0, text: '', type: '' }; }
  }

  authHeaders(): Record<string, string> { return this.cookie ? { Cookie: this.cookie } : {}; }
}

// للاختبار
export { uniDecode, smsDate };
