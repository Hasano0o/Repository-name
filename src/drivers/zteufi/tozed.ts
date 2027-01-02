/**
 * ZLT القديم من Tozed (P11H السودان — فيديو عضو ٢٩ ديسمبر، وAWT M30T): واجهة ZTE القديمة على /reqproc، بس غير Cool4G:
 *   • السيرفر (Demo-Webs) يقطع الاتصال على طلب درايفر Cool4G (cr_version بدون isTest) ← نرسل نفس طلبات الصفحة بالحرف: isTest=false&cmd=…&multi_data=1&_=
 *     (المرجّح — ما تأكدنا على راوتر حقيقي. تقرير العضو 1228-224721 وفحص M30T الاثنين «unexpected end of stream»)
 *   • أي مسار غلط يرجّع صفحة البداية 200
 *   • الإشارة: cmd=system_status — صفحة الحالة تقراها قبل الدخول (rsrp rsrq sinr lte_band phy_cell_id enode_id cell_id …)
 *   • الدخول: get_random_login ← goformId=LOGIN {username, CSRFToken, password}. صيغة الكلمة ناخذها من js/service.js حق الراوتر نفسه (tzLoginForm)،
 *     وصيغة ما نعرفها ← ما نرسل شي (الراوتر يقفل بعد ٥ محاولات)
 * المصدر: archive/router-Model-AWT-M30T-1212-1506.zip · والمرحلة ٢ (٢ يناير ٢٠٢٧) archive/router-ZLT-V3T-4G-FULL-1231-2105.zip —
 * كل أمر وحقل تحت من service.js وصفحته (مو تخمين)، وصيغة الرسائل والوحدات من js/util.js حق M30T (نفس العائلة).
 * ما انضاف عمداً: تحديد السرعة (وحدته مو مكتوبة في الملفات) · إطفاء الواي فاي (يقطع العضو) · AT/PIN/TR069.
 */
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import { RouterDriver, Capability, Signal, NetworkInfo, SignalSnapshot, CellTower, DeviceDetails, ConnectedDevice, BandConfig, CellLockTarget, CellLockState, ActiveLock,
  Traffic, Usage, SmsMessage, ApnProfile, RouterExtras, PortRule, WifiRadio, LabItem } from '../types';
import { LockSnapshot, restoreMismatch } from '../lockSnapshot';
import { noChange } from '../noChange';
import { zteNames, zteRename } from '../hostName';
import { ucs2Hex, ngSmsNow } from '../zteng/sms';
import { tzApn, tzBandList, tzHex, tzPort, tzSmsDate, tzWhyHidden, tzZeact, TzWifi } from './tozedParse';
import { http } from '../http';
import { diag } from '../../services/diag';
import { isLanHost } from '../../utils/host';
import { buildSnapshot } from '../../utils/snapshot';
import { scrubLive } from '../../services/routerDump';
import type { ModelProfile } from '../models';

const str = (v: unknown) => { const s = String(v ?? '').trim(); return s && !/^-+$/.test(s) && s !== 'fail' ? s : undefined; };
const num = (v: unknown, lo: number, hi: number) => { const s = str(v); const x = s === undefined ? NaN : parseFloat(s); return Number.isFinite(x) && x >= lo && x <= hi ? x : undefined; };
const b64 = (s: string) => { let bin = ''; utf8ToBytes(s).forEach(b => { bin += String.fromCharCode(b); }); return btoa(bin); };

export interface TzLogin { hash: 'rnd+pw' | 'pw+rnd' | null; b64: boolean; user: 'b64' | 'plain' | null; token: boolean }
/** صيغة الدخول من كود الصفحة (service.js، عادي أو مضغوط) — null = صيغة ما نعرفها، ما نخمّن */
export function tzLoginForm(js: string): TzLogin | null {
  const at = js.search(/goformId["']?\s*[:=]\s*["']LOGIN["']/);
  if (at < 0) return null;
  // حقول نفس الكائن: بعد goformId لين القوس (أو نقطة الفاصلة)
  const body = js.slice(at, at + 600).split(/\}\s*[;,]?|return\b/)[0].replace(/\s+/g, '');
  const field = (k: string) => {
    const m = new RegExp(`(?:^|[,;{.])["']?${k}["']?[:=]`).exec(body);
    if (!m) return undefined;
    let depth = 0, out = '';
    for (const c of body.slice(m.index + m[0].length)) {
      if (c === '(') depth++; else if (c === ')') depth--;
      if (depth < 0 || (!depth && (c === ',' || c === ';'))) break;
      out += c;
    }
    // config.PASSWORD_ENCODE ? مشفّر : عادي ← config.js عنده true
    return out.replace(/^\w+\.PASSWORD_ENCODE\?(.+):.+$/, '$1');
  };
  const pw = field('password'), un = field('username');
  if (!pw) return null;
  const enc = /^\w+\.encode\((.+)\)$/.exec(pw), inner = enc ? enc[1] : pw;
  const P = '\\w+\\.password', R = '\\w+\\.random_login';
  const hash = new RegExp(`^\\w+\\(${R}\\+${P}\\)$`).test(inner) ? 'rnd+pw' : new RegExp(`^\\w+\\(${P}\\+${R}\\)$`).test(inner) ? 'pw+rnd' : null;
  // اسم دالة التجزئة لازم sha256 بالاسم (غيرها ما نعرفها)
  if (hash ? !/^sha256\(/i.test(inner) : !new RegExp(`^${P}$`).test(inner)) return null;
  const user = un === undefined ? null : /^\w+\.encode\(\w+\.username\)$/.test(un) ? 'b64' : /^\w+\.username$/.test(un) ? 'plain' : undefined;
  return user === undefined ? null : { hash, b64: !!enc, user, token: /CSRFToken/.test(body) };
}
export function tzPassword(f: TzLogin, pw: string, rnd: string): string {
  const x = f.hash ? bytesToHex(sha256(utf8ToBytes(f.hash === 'rnd+pw' ? rnd + pw : pw + rnd))) : pw;
  return f.b64 ? b64(x) : x;
}

/** system_status ← إشارة. رقم الخلية الكامل = eNB×256 + رقم القطاع (formatCellId في util.js يعرضهم «0001028-001») */
export function tzSignal(r: Record<string, any>): Signal {
  const nt = String(r.network_type ?? '').toUpperCase(), b = String(r.lte_band ?? '').match(/\d+/);
  const enb = num(r.enode_id, 1, 1048575), sec = num(r.cell_id, 0, 255);
  return {
    network: /LTE|4G/.test(nt) ? '4G' : /WCDMA|UMTS|HSPA|HSDPA|3G/.test(nt) ? '3G' : /GSM|EDGE|GPRS|2G/.test(nt) ? '2G' : undefined,
    band: b ? 'B' + b[0] : undefined, pci: str(r.phy_cell_id) ?? str(r.nv_pci), earfcn: str(r.nv_arfcn),
    enodebId: enb !== undefined ? String(enb) : undefined,
    cellId: enb !== undefined && sec !== undefined ? String(enb * 256 + sec) : str(r.cell_id),
    rsrp: num(r.rsrp, -150, -30) ?? num(r.lte_rsrp, -150, -30), rsrq: num(r.rsrq, -40, 0), sinr: num(r.sinr, -30, 50), rssi: num(r.rssi, -130, -10),
  };
}

const LOGIN_INFO = 'loginfo,tz_account_power,tz_build_time';
const LOGIN_DATA = 'modem_main_state,puknumber,pinnumber,blc_wan_mode,blc_wan_auto_mode,psw_fail_num_str,login_lock_time,unlock_plmn_time,auto_simpin';
const WIFI_INFO = 'wifi_cur_state,NoForwarding,WPAPSK1_encode,MAX_Station_num,SSID1,AuthMode,HideSSID,MAX_Access_num,EncrypType,DefaultKeyID,Key1Str1,Key2Str1,Key3Str1,Key4Str1';
const WIFI_ADV = 'tz_wifi_ch_hi_max,WirelessMode,CountryCode,Channel,HT_MCS,wifi_band,wifi_11n_cap,MAX_Access_num,m_MAX_Access_num,wifi_channel_selection_times,wifi_channel_selection_dcs';
const RATES = ['1', '2', '5.5', '6', '6.5', '9', '11', '12', '13', '18', '19.5', '24', '26', '36', '39', '48', '52', '54', '58.5', '65'];
const MODES: [string, string, string][] = [['NETWORK_auto', 'تلقائي', 'is_show_auto_select'], ['Only_LTE', '4G فقط', 'is_show_4g_select'],
  ['TD_W_LTE', '4G + 3G', 'is_show_4g_3g_select'], ['TD_W', '3G فقط', 'is_show_3g_select']];
const WIFI_CUT = 'الواي فاي يقطع ثواني ويرجع لكل الأجهزة. كمّل؟';
const SENT = 'أرسلنا التغيير والواي فاي انقطع وهو يتطبّق. ارجع اتصل بالشبكة وافتح الصفحة تتأكد.';
const sleep = (ms: number) => new Promise(res => setTimeout(res, ms));
const CELL_INFO = 'nv_arfcn,nv_pci,actionlte,cellParaIdlte,uarfcnlte,CellLockSet';

export class ZltTozedDriver implements RouterDriver {
  readonly id = 'zlt-tozed';
  name = 'ZLT 4G';
  readonly capabilities: Capability[] = ['signal', 'cells', 'devices', 'reboot', 'block', 'sms', 'usage', 'traffic', 'bandLock'];
  readonly labsAreSettings = true;
  private creds: { user: string; password: string } | null = null;
  private host = '';
  private form: TzLogin | null = null;
  private noCell = false;
  private logged1 = false;
  private last: { at: number; r: Record<string, any> } | null = null;

  private base() { return 'http://' + this.host.replace(/^https?:\/\//, '').replace(/\/+$/, ''); }
  private headers(extra: Record<string, string> = {}) {
    return { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json, text/javascript, */*; q=0.01', Referer: this.base() + '/index.html', ...extra };
  }
  private async json(r: Response, what: string): Promise<Record<string, any>> {
    let j: any;
    try { j = JSON.parse(await r.text()); } catch { throw new Error(`${what}: رد غير متوقع`); }
    if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error(`${what}: رد غير متوقع`);
    return j;
  }
  /** نفس ترتيب jQuery في الصفحة */
  private async get(cmd: string, timeout = 8000, extra = ''): Promise<Record<string, any>> {
    const r = await http(`${this.base()}/reqproc/proc_get?isTest=false&cmd=${encodeURIComponent(cmd)}${cmd.includes(',') ? '&multi_data=1' : ''}${extra}&_=${Date.now()}`, { headers: this.headers() }, timeout);
    return this.json(r as any, 'proc_get');
  }
  private async post(body: Record<string, string>): Promise<Record<string, any>> {
    const form = Object.entries({ isTest: 'false', ...body }).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');
    const r = await http(`${this.base()}/reqproc/proc_post`, { method: 'POST', headers: this.headers({ 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' }), body: form }, 12000);
    return this.json(r as any, body.goformId);
  }

  async detect(host: string): Promise<boolean> {
    if (!isLanHost(host)) return false;
    this.host = host;
    try {
      const r = await this.get(LOGIN_INFO, 4000);
      if (!('loginfo' in r)) return false;
      const s = await this.get('system_status', 4000).catch(() => ({} as Record<string, any>));
      if ('rsrp' in s || 'platform_version' in s) return true;
      // Cool4G وأخوانه js/3rd — Tozed js/lib/require
      return /js\/lib\/require\//.test(await (await http(this.base() + '/', { headers: this.headers() }, 4000)).text());
    } catch { return false; }
  }
  private async status(): Promise<Record<string, any>> {
    if (this.last && Date.now() - this.last.at < 900) return this.last.r;
    const r = await this.get('system_status');
    if (!this.noCell) {
      try { Object.assign(r, await this.get(CELL_INFO, 4000)); } catch { this.noCell = true; }
    }
    if (!this.logged1) { this.logged1 = true; diag(`[zlt-tozed] الحالة خام: ${scrubLive(JSON.stringify(r)).slice(0, 900)}`); }
    this.last = { at: Date.now(), r };
    return r;
  }
  async identify(): Promise<ModelProfile | null> {
    const r = await this.get('system_status').catch(() => ({} as Record<string, any>));
    const m = str(r.platform_version)?.match(/^([A-Za-z]+\d+[A-Za-z]*)(?:_|-|\s|$)/)?.[1] ?? '';
    return {
      id: 'zlt-tozed' + (m ? '-' + m.toLowerCase() : ''), label: m ? `ZLT ${m} (4G)` : 'ZLT (4G)', brand: 'zlt', tech: '4G', nrLock: false, writeUnverified: true,
      note: 'راوتر ZLT 4G بالواجهة القديمة. الأوامر من صفحة الراوتر نفسها ولسا جديدة — لو شي ما ضبط اضغط «أرسل الخطأ للمطوّر».',
    };
  }

  async login(host: string, username: string, password: string, opts?: { lastTry?: boolean; fresh?: boolean }): Promise<void> {
    if (!isLanHost(host)) throw new Error('العنوان لازم يكون محلي (192.168 / 10 / 172)');
    this.host = host;
    if (!opts?.fresh && !opts?.lastTry && (await this.get(LOGIN_INFO).catch(() => ({} as Record<string, any>))).loginfo === 'ok') { this.creds = { user: username, password }; return; }
    const st = await this.get(LOGIN_DATA).catch(() => ({} as Record<string, any>));
    const left = parseInt(st.psw_fail_num_str ?? '', 10);
    if (left === 0) throw new Error(`الراوتر قفل الدخول بعد محاولات غلط — جرّب بعد ${Math.max(1, Math.ceil(Number(st.login_lock_time || 300) / 60))} دقايق`);
    if (left === 1 && !opts?.lastTry) {
      const e = new Error('باقي محاولة وحدة قبل ما يقفل الراوتر الدخول — تأكد من كلمة المرور.');
      (e as any).code = 'LAST_TRY'; (e as any).left = 1;
      throw e;
    }
    if (!this.form) {
      const js = await (await http(`${this.base()}/js/service.js`, { headers: this.headers() }, 20000)).text();
      this.form = tzLoginForm(js);
      const at = js.search(/goformId["']?\s*[:=]\s*["']LOGIN["']/);
      diag(`[zlt-tozed] صيغة الدخول: ${JSON.stringify(this.form)} · ${at < 0 ? 'ما لقينا LOGIN' : js.slice(at, at + 330).replace(/\s+/g, ' ')}`);
    }
    const f = this.form;
    if (!f) throw new Error('طريقة دخول راوترك جديدة علينا، ما أرسلنا الكلمة. اضغط «أرسل الخطأ للمطوّر» عشان نضيفها.');
    const rnd = f.hash ? String((await this.get('get_random_login')).random_login ?? '') : '';
    if (f.hash && !rnd) throw new Error('الراوتر ما أعطى رمز الدخول، ما أرسلنا الكلمة. جرّب بعد شوي.');
    const token = f.token ? String((await this.get('get_token').catch(() => ({} as Record<string, any>))).token ?? '') : '';
    const user = username.trim() || 'admin';
    const j = await this.post({
      goformId: 'LOGIN', ...(f.user ? { username: f.user === 'b64' ? b64(user) : user } : {}), ...(f.token ? { CSRFToken: token } : {}), password: tzPassword(f, password, rnd),
    });
    const res = String(j.result ?? '');
    diag(`[zlt-tozed] LOGIN (طول الكلمة ${password.length}، رمز ${token.length}) → ${res || '؟'}${Number.isFinite(left) ? ` · باقي قبل ${left}` : ''}`);
    if (res === '0' || res === '4') { this.noCell = false; this.last = null; this.creds = { user: username, password }; return; }
    if (res === '3') throw new Error('كلمة المرور غلط — اكتب كلمة دخول صفحة الراوتر (الافتراضية admin غالباً، أو اللي على الملصق)');
    if (res === '5') throw new Error('اسم المستخدم غلط — اكتب نفس الاسم اللي تدخل به صفحة الراوتر');
    if (res === '2') throw new Error('فيه أحد داخل صفحة الراوتر من جهاز ثاني — سكّرها وجرّب بعد دقيقة');
    throw new Error(`LOGIN: الراوتر رفض الدخول (${res || '؟'}) — اضغط «أرسل الخطأ للمطوّر»`);
  }
  async logout(): Promise<void> { try { await this.post({ goformId: 'LOGOUT' }); } catch {} }

  async getSignal(): Promise<Signal> { return tzSignal(await this.status()); }
  async getCells(): Promise<CellTower[]> {
    const s = await this.getSignal();
    return s.pci || s.rsrp !== undefined
      ? [{ kind: 'serving', tech: 'LTE', pci: s.pci, arfcn: s.earfcn, band: s.band ? parseInt(s.band.slice(1), 10) : undefined, cellId: s.cellId, rsrp: s.rsrp, rsrq: s.rsrq, sinr: s.sinr }] : [];
  }
  async getSnapshot(): Promise<SignalSnapshot> {
    return buildSnapshot(await this.getSignal(), [], await this.getCells(), { driverId: this.id, driverName: this.name });
  }
  async getNetworkInfo(): Promise<NetworkInfo> {
    const r = await this.status();
    return { operator: str(r.plmn), plmn: /^\d{5,6}$/.test(String(r.plmn_id ?? '')) ? String(r.plmn_id) : undefined, connected: await this.isConnected(), mode: tzSignal(r).network, supports5g: false };
  }
  async isConnected(): Promise<boolean> {
    try { const r = await this.status(); return r.service_status === 'ok' && !!str(r.wan_ip) && r.wan_ip !== '0.0.0.0'; } catch { return false; }
  }
  async getDeviceDetails(): Promise<DeviceDetails> {
    const r = await this.status().catch(() => ({} as Record<string, any>));
    return { model: (await this.identify())?.label, software: `${str(r.platform_version) ?? 'tozed'}|tz-pages-1`, wanIp: str(r.wan_ip), operator: str(r.plmn) };
  }
  /** صفحة «الأجهزة المتصلة»: station_list (واي فاي، ip_addr) + lan_station_list (كيبل، ip) */
  async getDevices(): Promise<ConnectedDevice[]> {
    const w = await this.get('station_list'), l = await this.get('lan_station_list').catch(() => ({} as Record<string, any>));
    const out = new Map<string, ConnectedDevice>();
    const add = (list: unknown, wired: boolean) => (Array.isArray(list) ? list : []).forEach((d: any) => {
      const mac = String(d?.mac_addr ?? '').trim().toUpperCase();
      if (/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(mac) && !out.has(mac)) out.set(mac, { mac, ip: str(d.ip_addr) ?? str(d.ip), name: str(d.hostname), ...(wired ? { wifi: 'wired' as const } : {}) });
    });
    add(w.station_list, false); add(l.lan_station_list, true);
    if (out.size) for (const [mac, name] of zteNames(await this.get('hostNameList').catch(() => null))) { const d = out.get(mac); if (d && name) d.name = name; }
    return [...out.values()];
  }

  // ═══ الأوامر ═══
  /** القراءات المحمية ترجع فاضية (مو خطأ) لو الجلسة انتهت ← نتأكد قبلها */
  private async auth(): Promise<void> {
    if ((await this.get(LOGIN_INFO)).loginfo === 'ok') return;
    if (!this.creds) throw new Error('الجلسة انتهت — ادخل الراوتر من جديد');
    await this.login(this.host, this.creds.user, this.creds.password);
  }
  /** الصفحة تحط CSRFToken جديد مع كل أمر (v في service.js) */
  private async act(body: Record<string, string>, what: string): Promise<Record<string, any>> {
    await this.auth();
    const token = String((await this.get('get_token').catch(() => ({} as Record<string, any>))).token ?? '');
    const j = await this.post({ ...body, CSRFToken: token });
    const res = String(j.result ?? '');
    diag(`[zlt-tozed] ${body.goformId} → ${res || '؟'}`);
    if (res !== 'success' && !(body.goformId === 'TZ_SET_LOCK_BAND' && res === '0')) throw new Error(`${what}: الراوتر رفض (${res.slice(0, 30) || '؟'})`);
    return j;
  }
  /** أوامر الواي فاي: الرد ممكن يضيع لأن الواي فاي نفسه يعيد التشغيل ← false = انرسل وما تأكدنا */
  private async wifiAct(body: Record<string, string>, what: string): Promise<boolean> {
    if (String((await this.get('WscModeOption,wifi_cur_state').catch(() => ({} as Record<string, any>))).WscModeOption) === '1') throw noChange('زر WPS شغّال في الراوتر الحين — انتظر دقيقتين وجرّب. ما غيّرنا شي.');
    try { await this.act(body, what); return true; } catch (e: any) {
      if (/رفض|رد غير متوقع|الجلسة|كلمة المرور|محاول/.test(String(e?.message ?? e)) || (e as any)?.noChange) throw e;
      return false;
    }
  }
  async reboot(): Promise<void> { await this.act({ goformId: 'REBOOT_DEVICE' }, 'إعادة التشغيل').catch(e => { if (/رفض|رد غير متوقع|الجلسة|كلمة المرور|محاول/.test(String(e?.message))) throw e; }); }
  async factoryReset(): Promise<void> { await this.act({ goformId: 'RESTORE_FACTORY_SETTINGS' }, 'ضبط المصنع'); }
  async reconnectData(opts?: { holdSecs?: number }): Promise<void> {
    await this.act({ goformId: 'DISCONNECT_NETWORK', notCallback: 'true', disconnect_internet: '1' }, 'فصل البيانات');
    try { await sleep(Math.max(3, opts?.holdSecs ?? 3) * 1000); } finally {
      await this.act({ goformId: 'CONNECT_NETWORK', notCallback: 'true', disconnect_internet: '0' }, 'رجوع البيانات');
    }
  }
  /** الصفحة: transUnit(uplink_rate, true) = بايت/ث · online_time بالثواني */
  async getTraffic(): Promise<Traffic> {
    const r = await this.status(), n = (k: string) => num(r[k], 0, 1e15);
    return { downBytesPerSec: n('downlink_rate') ?? 0, upBytesPerSec: n('uplink_rate') ?? 0, connectedSecs: n('online_time') ?? 0, sessionDownBytes: n('downlink_traffic'), sessionUpBytes: n('uplink_traffic') };
  }
  async getUsage(): Promise<Usage> {
    await this.auth();
    const r = await this.get('monthly_tx_bytes,monthly_rx_bytes,monthly_time'), d = num(r.monthly_rx_bytes, 0, 1e16), u = num(r.monthly_tx_bytes, 0, 1e16);
    if (d === undefined && u === undefined) throw new Error('راوترك ما يعطي استهلاك الشهر');
    return { downloadBytes: d ?? 0, uploadBytes: u ?? 0, monthSecs: num(r.monthly_time, 0, 1e9) };
  }

  // ═══ وضع الشبكة والترددات (net_select.js · frequency.js) ═══
  /** 1 مفعّل · 0 مطفي · 2/3 الشركة قافلته */
  private async bandsRaw(): Promise<Record<string, any>> { await this.auth(); return this.post({ goformId: 'TZ_GET_LOCK_BAND' }); }
  private bandsOf(r: Record<string, any>): { av: number[]; on: number[]; max: number } {
    const all = Object.keys(r).map(k => /^band(\d+)$/.exec(k)?.[1]).filter(Boolean).map(Number).sort((a, b) => a - b);
    return { av: all.filter(b => /^[01]$/.test(String(r['band' + b]))), on: all.filter(b => String(r['band' + b]) === '1'), max: Math.max(0, ...all) };
  }
  async getBandConfig(): Promise<BandConfig> {
    const { av, on } = this.bandsOf(await this.bandsRaw());
    const n = await this.get('net_select,' + MODES.map(m => m[2]).join(',')).catch(() => ({} as Record<string, any>));
    const modes = str(n.net_select) ? MODES.filter(m => n[m[2]] !== 'no').map(([value, label]) => ({ value, label })) : [];
    // تردد واحد بس (V3T نسخة B40) = ما فيه شي يتثبّت
    return { supported: av.length > 1 ? av : [], locked: av.length > 1 && on.length < av.length ? on : [], nrSupported: [], nrLocked: [], mode: str(n.net_select) ?? '', modes };
  }
  async setNetworkMode(mode: string): Promise<void> {
    if (!(await this.getBandConfig()).modes.some(m => m.value === mode)) throw noChange('راوترك ما يعرض هالوضع — ما غيّرنا شي.');
    await this.act({ goformId: 'SET_BEARER_PREFERENCE', BearerPreference: mode }, 'وضع الشبكة');
    for (let i = 0; i < 4; i++) {
      await sleep(1500);
      if ((await this.get('net_select').catch(() => ({} as Record<string, any>))).net_select === mode) return;
    }
    throw new Error('الراوتر قبل الطلب بس ما غيّر وضع الشبكة');
  }
  async setBand(bands: number[] | 'keep'): Promise<void> {
    if (bands === 'keep') return;
    const { av, on, max } = this.bandsOf(await this.bandsRaw());
    if (av.length < 2) { if (!bands.length) return; throw noChange('راوترك فيه تردد 4G واحد بس، فما فيه شي نثبّته — ما غيّرنا شي.'); }
    const want = bands.length ? av.filter(b => bands.includes(b)) : av;
    if (!want.length) throw noChange('الترددات اللي اخترتها ما يدعمها راوترك — ما غيّرنا شي.');
    const same = (x: number[]) => x.length === want.length && x.every(b => want.includes(b));
    if (same(on)) return;
    // ترددات 3G نرجّعها كما هي (الصفحة ترسل المعلّم عليه الحين)
    const g = await this.get('tz_wcdma_bands,tz_tds_bands,tz_lock_wcdma_band,tz_lock_tds_band').catch(() => null);
    if (!g) throw noChange('ما قدرنا نقرأ ترددات 3G الحالية — ما غيّرنا شي. جرّب مرة ثانية.');
    const keep = (sup: unknown, cur: unknown, n: number) => { const c = String(str(sup) ? cur ?? '' : '').split(','); return Array.from({ length: n }, (_, i) => String(parseInt(c[i] ?? '', 10) || 0)).join(','); };
    await this.act({ goformId: 'TZ_SET_LOCK_BAND', band_state: 'yes', band_list: tzBandList(want, max), wcdma_list: keep(g.tz_wcdma_bands, g.tz_lock_wcdma_band, 3), tds_list: keep(g.tz_tds_bands, g.tz_lock_tds_band, 2), zeact: String(tzZeact(want)) }, 'تثبيت الترددات');
    await sleep(3000);
    if (!same(this.bandsOf(await this.bandsRaw()).on)) throw new Error('الراوتر قبل أمر الترددات بس القراءة بعده مختلفة');
  }

  // ═══ تثبيت الخلية (net_lockpci.js) — ينحفظ وبعده إعادة تشغيل، مثل الصفحة ═══
  private async cellRaw(): Promise<{ on: boolean; pci: string; arfcn: string }> {
    await this.auth();
    const r = await this.get(CELL_INFO);
    if (!('actionlte' in r)) throw new Error('راوترك ما يعرض تثبيت الخلية');
    const on = String(r.actionlte) === '1';
    return { on, pci: on ? String(r.cellParaIdlte ?? '') : '', arfcn: on ? String(r.uarfcnlte ?? '') : '' };
  }
  private async writeCell(w: { on: boolean; pci: string; arfcn: string }): Promise<void> {
    await this.act({ goformId: 'LOCK_FREQUENCY', actionlte: w.on ? '1' : '0', uarfcnlte: w.arfcn, cellParaIdlte: w.pci }, 'تثبيت الخلية');
    let ok = false;
    for (let i = 0; i < 15 && !ok; i++) {
      await sleep(2000);
      const s = String((await this.get(CELL_INFO).catch(() => ({} as Record<string, any>))).CellLockSet ?? '');
      if (s === 'CellFail') throw new Error('الراوتر ما قدر يحفظ تثبيت الخلية');
      ok = s === 'CellSuccess';
    }
    if (!ok) throw new Error('الراوتر ما أكّد تثبيت الخلية');
    diag('[zlt-tozed] انحفظ التثبيت — نعيد التشغيل عشان يشتغل');
    await this.reboot();
    await sleep(20_000);
    const until = Date.now() + 170_000;
    let up = false;
    while (!up && Date.now() < until) {
      try { up = (await this.get('system_status', 4000)).service_status === 'ok'; } catch {}
      if (!up) await sleep(3000);
    }
    this.last = null;
    if (!up) throw new Error(w.on ? 'الراوتر أعاد التشغيل وما شبك على هالخلية' : 'الراوتر أعاد التشغيل ولسا ما شبك');
    const now = await this.cellRaw();
    if (now.on !== w.on || (w.on && (now.pci !== w.pci || now.arfcn !== w.arfcn))) throw new Error('الراوتر ما حفظ تثبيت الخلية');
  }
  async lockCell(t: CellLockTarget): Promise<void> {
    const pci = String(t.pci ?? '').trim(), arfcn = String(t.arfcn ?? '').match(/\d+/)?.[0] ?? '';
    if (t.tech === 'NR') throw noChange('راوترك 4G بس — ما غيّرنا شي.');
    if (!/^\d{1,3}$/.test(pci) || Number(pci) > 503 || !arfcn || Number(arfcn) > 65534) throw noChange('رقم الخلية أو القناة ناقص — ما غيّرنا شي.');
    const c = await this.cellRaw();
    if (c.on && c.pci === pci && c.arfcn === arfcn) return;
    await this.writeCell({ on: true, pci, arfcn });
  }
  async unlockCell(): Promise<void> { if ((await this.cellRaw()).on) await this.writeCell({ on: false, pci: '', arfcn: '' }); }
  async getCellLock(): Promise<CellLockState | null> { const c = await this.cellRaw(); return c.on ? { tech: 'LTE', pci: c.pci, arfcn: c.arfcn } : null; }
  async getCellLocks(): Promise<CellLockState[]> { const c = await this.getCellLock(); return c ? [c] : []; }
  async getActiveLock(): Promise<ActiveLock | null> {
    const c = await this.cellRaw(), b = (await this.getBandConfig()).locked;
    return c.on || b.length ? { bands: b, nrBands: [], ...(c.on ? { pci: c.pci } : {}) } : null;
  }
  async readLockState(): Promise<LockSnapshot> {
    const cell = await this.cellRaw(), cfg = await this.getBandConfig();
    return { driver: this.id, at: Date.now(), data: { cell, bands: cfg.locked, mode: cfg.mode },
      summary: `4G: ${cell.on ? `خلية ${cell.pci}` : cfg.locked.map(b => 'B' + b).join('+') || 'تلقائي'}${cfg.mode ? ` · الشبكة: ${cfg.modes.find(m => m.value === cfg.mode)?.label ?? cfg.mode}` : ''}` };
  }
  async restoreLockState(snap: LockSnapshot): Promise<void> {
    if (snap.driver !== this.id) throw new Error('اللقطة من نوع راوتر ثاني — ما نرجّعها');
    const d = snap.data as { cell: { on: boolean; pci: string; arfcn: string }; bands: number[]; mode: string }, left: string[] = [];
    const cfg = await this.getBandConfig();
    if (d.mode && cfg.mode !== d.mode) { try { await this.setNetworkMode(d.mode); } catch { left.push('وضع الشبكة'); } }
    try { await this.setBand(d.bands); } catch { left.push('الترددات'); }
    const c = await this.cellRaw();
    if (c.on !== d.cell.on || c.pci !== d.cell.pci || c.arfcn !== d.cell.arfcn) { try { await this.writeCell(d.cell); } catch { left.push('تثبيت الخلية'); } }
    if (left.length) throw restoreMismatch(left);
  }
  async restoreAll(): Promise<void> {
    try { await this.setNetworkMode('NETWORK_auto'); } catch {}
    try { await this.setBand([]); } catch {}
    await this.unlockCell();
  }

  // ═══ الأجهزة: الحظر والاسم (station_info.js) ═══
  async canRenameDevice(): Promise<boolean> { return true; }
  async renameDevice(mac: string, name: string): Promise<void> {
    await zteRename({ getRaw: f => this.get(f), act: async b => { await this.act(b, 'تغيير اسم الجهاز'); return 'success'; }, refused: () => new Error('الراوتر رفض تغيير الاسم') }, mac, name, async ms => { await sleep(ms); });
  }
  private async filter() {
    await this.auth();
    const r = await this.get('ACL_mode,wifi_mac_black_list,wifi_hostname_black_list,user_ip_addr');
    if (r.ACL_mode === undefined) throw new Error('راوترك ما يعرض حظر الأجهزة');
    const names = String(r.wifi_hostname_black_list ?? '').split(';');
    return { mode: String(r.ACL_mode), me: str(r.user_ip_addr), black: String(r.wifi_mac_black_list ?? '').split(';').map((m, i) => ({ mac: m.trim().toUpperCase(), name: names[i]?.trim() ?? '' })).filter(x => x.mac) };
  }
  async getBlockedDevices(): Promise<ConnectedDevice[]> {
    const f = await this.filter();
    return f.mode === '2' ? f.black.map(x => ({ mac: x.mac, name: x.name || undefined, blocked: true })) : [];
  }
  async blockDevice(mac: string, block: boolean, name = ''): Promise<void> {
    const m = mac.toUpperCase(), f = await this.filter();
    if (f.mode === '1') throw noChange('راوترك على «المسموح لهم بس» — غيّرها أول من إعدادات الراوتر ← الواي فاي. ما غيّرنا شي.');
    const had = f.black.some(x => x.mac === m);
    if (block ? had && f.mode === '2' : !had) return;
    if (block) {
      if (f.me && (await this.getDevices()).some(d => d.mac === m && d.ip === f.me)) throw noChange('هذا جوالك نفسه — ما حظرناه.');
      if (!had && f.black.length >= 10) throw noChange('راوترك يحظر ١٠ أجهزة بالكثير — فك حظر جهاز أول. ما غيّرنا شي.');
    }
    const next = block ? (had ? f.black : [{ mac: m, name: name.replace(/;/g, ' ') }, ...f.black]) : f.black.filter(x => x.mac !== m);
    await this.act({ goformId: 'WIFI_MAC_FILTER', ACL_mode: '2', wifi_hostname_black_list: next.map(x => x.name).join(';'), wifi_mac_black_list: next.map(x => x.mac).join(';') }, block ? 'حظر الجهاز' : 'فك الحظر');
    if ((await this.filter()).black.some(x => x.mac === m) !== block) throw new Error('الراوتر قبل الأمر بس القائمة ما تغيّرت');
  }

  // ═══ الرسائل (sms.js · util.js) ═══
  async listSms(box: 'inbox' | 'sent' = 'inbox'): Promise<SmsMessage[]> {
    await this.auth();
    const r = await this.get('sms_data_total', 15000, `&page=0&data_per_page=500&mem_store=1&tags=10&order_by=${encodeURIComponent('order by id desc')}`);
    return (Array.isArray(r.messages) ? r.messages : []).filter((m: any) => (box === 'inbox' ? /^[01]$/ : /^[23]$/).test(String(m?.tag)))
      .map((m: any) => ({ index: String(m.id), phone: String(m.number ?? ''), content: tzHex(String(m.content ?? '')), date: tzSmsDate(String(m.date ?? '')), unread: String(m.tag) === '1' }));
  }
  private async smsDone(cmd: string, fail: string): Promise<void> {
    for (let i = 0; i < 12; i++) {
      const s = String((await this.get('sms_cmd_status_info', 8000, `&sms_cmd=${cmd}`).catch(() => ({} as Record<string, any>))).sms_cmd_status_result ?? '');
      if (s === '3') return;
      if (s === '2') throw new Error(fail);
      await sleep(3000);
    }
    throw new Error(`${fail} (الراوتر ما أكّد)`);
  }
  async markSmsRead(index: string): Promise<void> { await this.act({ goformId: 'SET_MSG_READ', msg_id: index + ';', tag: '0' }, 'تعليم الرسالة'); }
  async deleteSms(index: string): Promise<void> { await this.act({ goformId: 'DELETE_SMS', msg_id: index + ';', notCallback: 'true' }, 'حذف الرسالة'); await this.smsDone('6', 'الراوتر ما حذف الرسالة'); }
  async sendSms(phone: string, text: string): Promise<void> {
    const gsm = /^[\n\r\x20-\x5f\x61-\x7e]*$/.test(text);
    await this.act({ goformId: 'SEND_SMS', notCallback: 'true', Number: phone.trim(), sms_time: ngSmsNow(), MessageBody: ucs2Hex(text), ID: '-1', encode_type: gsm ? 'GSM7_default' : 'UNICODE' }, 'إرسال الرسالة');
    await sleep(1000);
    await this.smsDone('4', 'الرسالة ما انرسلت — تأكد من رصيد الشريحة');
  }

  // ═══ APN (apn_setting.js) ═══
  private async apnRaw(): Promise<Record<string, any>> {
    await this.auth();
    return this.get([...Array(20).keys()].map(i => 'APN_config' + i).join(',') + ',m_profile_name,profile_name,apn_mode,main_nat,control_apn_edit_input', 10000);
  }
  async getApnProfiles(): Promise<ApnProfile[]> {
    const r = await this.apnRaw(), cur = str(r.m_profile_name) ?? str(r.profile_name), out: ApnProfile[] = [];
    for (let i = 0; i < 20; i++) {
      const p = tzApn(r['APN_config' + i]);
      if (p) out.push({ index: String(i), name: p.name, apn: p.apn, username: p.user || undefined, authMode: p.auth, ipType: p.pdp, current: p.name === cur });
    }
    return out;
  }
  private async apnDefault(r: Record<string, any>, index: string, pdp: string): Promise<void> {
    await this.act({ goformId: 'APN_PROC_EX', main_nat: String(r.main_nat ?? ''), apn_mode: 'manual', apn_action: 'set_default', set_default_flag: '1', pdp_type: pdp, index }, 'اختيار APN');
    await sleep(3000);
    await this.reconnectData().catch(e => diag(`[zlt-tozed] إعادة الاتصال بعد APN: ${String(e?.message ?? e).slice(0, 60)}`));
  }
  async selectApn(index: string): Promise<void> {
    const r = await this.apnRaw(), p = tzApn(r['APN_config' + index]);
    if (!p) throw noChange('ما لقينا هالـ APN في الراوتر — ما غيّرنا شي.');
    await this.apnDefault(r, index, p.pdp);
  }
  async setApn(a: { index: string; name: string; apn: string; username?: string; password?: string; authMode?: string }): Promise<void> {
    const r = await this.apnRaw(), list = await this.getApnProfiles();
    if (r.control_apn_edit_input === 'no') throw noChange('شركتك قافلة تعديل APN في هالراوتر — ما غيّرنا شي.');
    const old = tzApn(r['APN_config' + a.index]), index = old ? a.index : String(list.length);
    if (!old && list.length >= 10) throw noChange('وصلت الحد (١٠ ملفات APN) — ما غيّرنا شي.');
    // الصفحة نفسها ما تسمح بتعديل الملف المستخدم الحين
    if (old && list.find(x => x.index === index)?.current) throw noChange('الراوتر ما يسمح بتعديل الـ APN المستخدم الحين — أضف واحد جديد واختره. ما غيّرنا شي.');
    if (list.some(x => x.name === a.name && x.index !== index)) throw noChange('فيه APN بنفس الاسم — غيّر الاسم. ما غيّرنا شي.');
    const pdp = old?.pdp || 'IP', auth = a.authMode && /^(chap|pap|none)$/i.test(a.authMode) ? a.authMode.toLowerCase() : old?.auth || 'none';
    const user = a.username ?? old?.user ?? '', pass = a.password ?? old?.pass ?? '';
    const v4 = { wan_apn: a.apn, ppp_auth_mode: auth, ppp_username: user, ppp_passwd: pass, dns_mode: 'auto', prefer_dns_manual: '', standby_dns_manual: '' };
    const v6 = { ipv6_wan_apn: a.apn, ipv6_ppp_auth_mode: auth, ipv6_ppp_username: user, ipv6_ppp_passwd: pass, ipv6_dns_mode: 'auto', ipv6_prefer_dns_manual: '', ipv6_standby_dns_manual: '' };
    await this.act({ goformId: 'APN_PROC_EX', apn_action: 'save', apn_mode: 'manual', profile_name: a.name, wan_dial: '*99#', apn_select: 'manual', pdp_type: pdp, pdp_select: 'auto', pdp_addr: '', main_nat: String(r.main_nat ?? ''), index,
      ...(pdp === 'IPv6' ? {} : v4), ...(pdp === 'IP' ? {} : v6) }, 'حفظ APN');
    await this.apnDefault(r, index, pdp);
  }

  // ═══ الواي فاي (wifi_main.js · wifi_advance.js) ═══
  private async wifi(): Promise<TzWifi> {
    await this.auth();
    const r = await this.get(WIFI_INFO);
    if (!str(r.SSID1)) throw new Error('راوترك ما يعرض إعدادات الواي فاي');
    return r as TzWifi;
  }
  /** الصفحة ترسل كل خانات الشبكة مع بعض ← نفس المقروء مع تعديل اللي انطلب بس */
  private async saveWifi(p: { ssid?: string; pass?: string; hidden?: boolean; isolate?: boolean; max?: number }): Promise<boolean> {
    const w = await this.wifi(), mode = String(w.AuthMode ?? '');
    const wpa = /^(WPA2PSK|WPAPSKWPA2PSK|WPAWPA2PSKTKIP|WPAWPA2PSKAES|WPA3PSKWPA2PSK|WPA3PSK)$/.test(mode), open = mode === 'OPEN' && w.EncrypType !== 'WEP';
    if (!wpa && !open) throw noChange(`حماية شبكتك (${mode || '؟'}) قديمة وما نعدّلها من هنا — غيّرها من صفحة الراوتر. ما غيّرنا شي.`);
    if (wpa && !w.WPAPSK1_encode) throw noChange('الراوتر ما رجّع كلمة الواي فاي الحالية، فما نقدر نحفظ بأمان — ما غيّرنا شي.');
    if (open && p.pass) throw noChange('شبكتك بدون كلمة مرور — شغّل الحماية من صفحة الراوتر أول. ما غيّرنا شي.');
    const cipher = mode === 'WPA2PSK' ? '1' : mode === 'WPAPSKWPA2PSK' ? '2' : '3', key = /^[0-3]$/.test(String(w.DefaultKeyID)) ? Number(w.DefaultKeyID) : 0;
    const wep = String([w.Key1Str1, w.Key2Str1, w.Key3Str1, w.Key4Str1][key] ?? '');
    return this.wifiAct({
      goformId: 'SET_WIFI_SSID1_SETTINGS', ssid: p.ssid ?? String(w.SSID1), broadcastSsidEnabled: (p.hidden ?? String(w.HideSSID) === '1') ? '1' : '0',
      MAX_Access_num: String(p.max ?? w.MAX_Access_num ?? ''), security_mode: mode, cipher, NoForwarding: (p.isolate ?? String(w.NoForwarding) === '1') ? '1' : '0', show_qrcode_flag: '0',
      wep_default_key: String(key), wep_key_1: String(w.Key1Str1 ?? ''), wep_key_2: String(w.Key2Str1 ?? ''), wep_key_3: String(w.Key3Str1 ?? ''), wep_key_4: String(w.Key4Str1 ?? ''), [`WEP${key + 1}Select`]: /^(.{5}|.{13})$/.test(wep) ? '1' : '0',
      security_shared_mode: wpa ? cipher : 'NONE', ...(wpa ? { passphrase: p.pass !== undefined ? b64(p.pass) : String(w.WPAPSK1_encode) } : {}),
    }, 'حفظ الواي فاي');
  }
  async setWifiNames(names: { index: string; name: string }[], password?: string): Promise<void> {
    const ssid = names.find(n => n.index === '1')?.name.trim();
    if (ssid !== undefined && (!ssid || utf8ToBytes(ssid).length > 32)) throw noChange('اسم الشبكة من حرف إلى ٣٢ (العربي ينحسب حرفين) — ما غيّرنا شي.');
    if (password && !/^[0-9a-zA-Z!#()+\-./%=?@^_{|}~&*:';<>]{8,63}$/.test(password)) throw noChange('كلمة الواي فاي ٨ أحرف أو أكثر، إنجليزي وأرقام ورموز بدون مسافة — ما غيّرنا شي.');
    await this.saveWifi({ ssid, pass: password || undefined });
  }
  private async adv(): Promise<Record<string, any>> { await this.auth(); return this.get(WIFI_ADV); }
  async getWifiRadios(): Promise<WifiRadio[]> {
    const r = await this.adv();
    if (!str(r.Channel)) return [];
    const five = r.wifi_band === 'a';
    return [{ band: five ? '5' : '2.4', channel: String(r.Channel), writable: !five, ...(five ? {} : { allowed: ['0', ...Array.from({ length: 11 }, (_, i) => String(i + 1))] }) }];
  }
  async setWifiChannel(band: '2.4' | '5', channel: string): Promise<void> {
    const r = await this.adv();
    if (band !== '2.4' || r.wifi_band === 'a') throw noChange('قناة 5GHz يختارها هالراوتر لحاله — ما غيّرنا شي.');
    if (!/^(0|[1-9]|1[01])$/.test(channel)) throw noChange('اختر قناة من ١ إلى ١١ أو تلقائي — ما غيّرنا شي.');
    const v = (k: string) => String(r[k] ?? '');
    const ok = await this.wifiAct({
      goformId: 'SET_WIFI_INFO', wifiMode: v('WirelessMode'), countryCode: v('CountryCode').toUpperCase(), MAX_Access_num: v('MAX_Access_num'), wifi_channel_selection_times: v('wifi_channel_selection_times'),
      wifi_channel_selection_dcs: v('wifi_channel_selection_dcs') === '1' ? '1' : '0', m_MAX_Access_num: v('m_MAX_Access_num'), wifi_band: 'b', selectedChannel: channel, abg_rate: RATES.includes(v('HT_MCS')) ? v('HT_MCS') : '0', wifi_11n_cap: v('wifi_11n_cap'),
    }, 'قناة الواي فاي');
    if (!ok) return;
    await sleep(3000);
    const now = await this.adv().catch(() => null);
    if (now && str(now.Channel) && String(now.Channel) !== channel) throw new Error('الراوتر قبل الأمر بس القناة ما تغيّرت');
  }

  // ═══ مركز التحكم: UPnP · DMZ · المنافذ ═══
  private async ports(): Promise<{ on: boolean; rules: (PortRule & { id: number })[] }> {
    const r = await this.get('PortForwardEnable,' + [...Array(10).keys()].map(i => 'PortForwardRules_' + i).join(','));
    if (r.PortForwardEnable === undefined) throw new Error('ما فيه منافذ');
    const on = String(r.PortForwardEnable) === '1', rules: (PortRule & { id: number })[] = [];
    for (let i = 0; i < 10; i++) { const p = tzPort(r['PortForwardRules_' + i]); if (p) rules.push({ ...p, on, id: i }); }
    return { on, rules };
  }
  async getExtras(): Promise<RouterExtras> {
    await this.auth();
    const r = await this.get('upnpEnabled,DMZEnable,DMZIPAddress').catch(() => ({} as Record<string, any>)), out: RouterExtras = {};
    if (str(r.upnpEnabled)) out.upnp = r.upnpEnabled === '1';
    if (str(r.DMZEnable)) out.dmz = { on: r.DMZEnable === '1', ip: str(r.DMZIPAddress) ?? '' };
    try { out.ports = (await this.ports()).rules.map(({ id: _id, ...p }) => p); out.portMax = 10; } catch {}
    try { const w = await this.wifi(), a = await this.adv(); out.wifiNets = [{ index: '1', band: a.wifi_band === 'a' ? '5' : '2.4', name: String(w.SSID1), secured: w.AuthMode !== 'OPEN' }]; } catch {}
    return out;
  }
  async setUpnp(on: boolean): Promise<void> { await this.act({ goformId: 'UPNP_SETTING', upnp_setting_option: on ? '1' : '0' }, 'UPnP'); }
  async setDmz(on: boolean, ip: string): Promise<void> {
    if (on && !isLanHost(ip)) throw noChange('اختر جهاز متصل بالراوتر — ما غيّرنا شي.');
    await this.act({ goformId: 'DMZ_SETTING', DMZEnabled: on ? '1' : '0', ...(on ? { DMZIPAddress: ip } : {}) }, 'DMZ');
  }
  async addPort(p: PortRule): Promise<void> {
    await this.auth();
    const { on, rules } = await this.ports();
    if (p.lanFrom !== undefined && p.lanFrom !== p.from) throw noChange('راوترك ما يحوّل لمنفذ مختلف — خلّ نفس المنفذ داخل وبرّا. ما غيّرنا شي.');
    if (rules.length >= 10) throw noChange('وصلت الحد (١٠ منافذ) — احذف واحد أول. ما غيّرنا شي.');
    if (rules.some(x => x.ip === p.ip && x.from === p.from && x.to === p.to && x.proto === p.proto)) throw noChange('هالمنفذ مضاف من قبل.');
    // تشغيل الخاصية يشغّل معه أي قواعد قديمة — ما نسويه بدون علمه
    if (!on && rules.length) throw noChange('فتح المنافذ طافي في راوترك وفيه قواعد قديمة — شغّله أول من «كل إعدادات الراوتر» ← فتح المنافذ. ما غيّرنا شي.');
    if (!on) await this.act({ goformId: 'VIRTUAL_SERVER', PortForwardEnable: '1' }, 'تشغيل فتح المنافذ');
    await this.act({ goformId: 'FW_FORWARD_ADD', ipAddress: p.ip, portStart: String(p.from), portEnd: String(p.to), protocol: p.proto === 'tcp' ? 'TCP' : p.proto === 'udp' ? 'UDP' : 'TCP&UDP', comment: p.name.replace(/[^\x20-\x7e]|[,;&]/g, '').trim() || 'Bandly' }, 'فتح المنفذ');
    if (!(await this.ports()).rules.some(x => x.ip === p.ip && x.from === p.from && x.to === p.to)) throw new Error('الراوتر قبل الأمر بس المنفذ ما انضاف');
  }
  async editPort(p: PortRule, on?: boolean): Promise<void> {
    if (on !== undefined) throw noChange('راوترك يشغّل المنافذ كلها أو يطفيها كلها — احذف المنفذ لو ما تبيه. ما غيّرنا شي.');
    await this.auth();
    const r = (await this.ports()).rules.find(x => x.ip === p.ip && x.from === p.from && x.to === p.to && x.proto === p.proto);
    if (!r) throw noChange('ما لقينا هالمنفذ في الراوتر.');
    await this.act({ goformId: 'FW_FORWARD_DEL', delete_id: r.id + ';' }, 'حذف المنفذ');
  }

  // ═══ كل إعدادات الراوتر ═══
  async getLabs(): Promise<LabItem[]> {
    const G = 'الواي فاي', out: LabItem[] = [], w = await this.wifi();
    const a = await this.adv().catch(() => ({} as Record<string, any>)), acl = await this.filter().catch(() => null), n = await this.get('station_list').then(x => (Array.isArray(x.station_list) ? x.station_list.length : undefined)).catch(() => undefined);
    const why = tzWhyHidden(w, str(a.Channel), acl?.mode, n);
    diag(`[zlt-tozed] ظهور الشبكة: HideSSID=${w.HideSSID} state=${w.wifi_cur_state} ch=${a.Channel} max=${w.MAX_Access_num} on=${n ?? '؟'} ACL=${acl?.mode ?? '؟'}`);
    out.push({ id: 'tz-why', group: G, title: 'الشبكة ما تطلع لجهاز ثاني؟', kind: 'info', desc: why.length ? 'لقينا سبب في إعدادات الراوتر:' : 'إعدادات الراوتر سليمة والشبكة ظاهرة للكل. خلّ الجهاز الثاني يقرّب من الراوتر، أو أعد تشغيل الراوتر.',
      rows: [{ label: 'الشبكة', value: String(w.HideSSID) === '1' ? 'مخفية' : 'ظاهرة' }, { label: 'القناة', value: a.Channel === '0' ? 'تلقائي' : str(a.Channel) ?? '؟' }, { label: 'الأجهزة على الواي فاي', value: `${n ?? '؟'} من ${w.MAX_Access_num || '؟'}` }, ...why.map(x => ({ label: 'السبب', value: x }))] });
    out.push({ id: 'tz-show', group: G, title: 'إظهار اسم الشبكة', desc: 'مطفي = الشبكة مخفية: اللي متصل من قبل يدخل عادي، والجديد ما يشوفها.', kind: 'toggle', value: String(w.HideSSID) === '1' ? '0' : '1', confirm: WIFI_CUT, cmd: 'SET_WIFI_SSID1_SETTINGS' });
    if (acl && acl.mode === '1') out.push({ id: 'tz-acl', group: G, title: 'افتح الشبكة لكل الأجهزة', desc: 'راوترك على «المسموح لهم بس» — أي جهاز برّا القائمة ما يدخل.', kind: 'action', btn: 'افتحها', cmd: 'WIFI_MAC_FILTER' });
    const max = num(w.MAX_Station_num, 1, 128) ?? 32;
    out.push({ id: 'tz-max', group: G, title: 'أكثر عدد أجهزة', desc: `من ١ إلى ${max}. لو اكتمل العدد الجهاز الجديد ما يدخل.`, kind: 'form', fields: [{ key: 'n', label: 'العدد', type: 'text', value: String(w.MAX_Access_num ?? '') }], confirm: WIFI_CUT, cmd: 'SET_WIFI_SSID1_SETTINGS' });
    out.push({ id: 'tz-iso', group: G, title: 'عزل الأجهزة عن بعض', desc: 'الأجهزة تاخذ نت بس ما تشوف بعضها (الطابعة والتلفزيون ما يطلعون).', kind: 'toggle', value: String(w.NoForwarding) === '1' ? '1' : '0', confirm: WIFI_CUT, cmd: 'SET_WIFI_SSID1_SETTINGS' });
    try { const p = await this.ports(); out.push({ id: 'tz-ports', group: 'الألعاب والمنافذ', title: 'فتح المنافذ', desc: `يشغّل أو يطفي كل المنافذ المضافة (${p.rules.length}). الإضافة من مركز التحكم.`, kind: 'toggle', value: p.on ? '1' : '0', cmd: 'VIRTUAL_SERVER' }); } catch {}
    return out;
  }
  async runLab(id: string, value?: string): Promise<string | void> {
    if (id === 'tz-show') return (await this.saveWifi({ hidden: value !== '1' })) ? (value === '1' ? 'الشبكة صارت ظاهرة للكل' : 'الشبكة صارت مخفية') : SENT;
    if (id === 'tz-iso') return (await this.saveWifi({ isolate: value === '1' })) ? 'تم' : SENT;
    if (id === 'tz-max') {
      const n = Number(JSON.parse(value || '{}').n), max = num((await this.wifi()).MAX_Station_num, 1, 128) ?? 32;
      if (!Number.isInteger(n) || n < 1 || n > max) throw noChange(`اكتب رقم من ١ إلى ${max} — ما غيّرنا شي.`);
      const now = await this.get('station_list').then(x => (Array.isArray(x.station_list) ? x.station_list.length : 0)).catch(() => 0);
      if (n < now) throw noChange(`عندك ${now} أجهزة متصلة الحين — الراوتر ما يقبل أقل منها. ما غيّرنا شي.`);
      return (await this.saveWifi({ max: n })) ? 'تم' : SENT;
    }
    if (id === 'tz-acl') { await this.act({ goformId: 'WIFI_MAC_FILTER', ACL_mode: '0' }, 'فتح الشبكة'); return 'الشبكة صارت مفتوحة لكل الأجهزة'; }
    if (id === 'tz-ports') { await this.act({ goformId: 'VIRTUAL_SERVER', PortForwardEnable: value === '1' ? '1' : '0' }, 'فتح المنافذ'); return 'تم'; }
    throw noChange('ميزة غير معروفة');
  }

  /** ملفات راوتره (موديلات العائلة تختلف) */
  afterLoginPages(): string[] {
    return ['/js/service.js', '/js/config/config.js', '/js/config/ufi/config.js', '/js/config/ufi/menu.js', '/js/network/net_lockpci.js', '/js/network/net_select.js', '/js/adm/frequency.js',
      '/tmpl/network/net_lockpci.html', '/tmpl/home.html', '/js/home.js', '/js/util.js', '/tmpl/firewall/rate_limit.html', '/_bandly/tozed/status.json', '/_bandly/tozed/lock.json', '/_bandly/tozed/bands.json'];
  }
  async fetchAuthPage(path: string): Promise<{ ok: boolean; status: number; text: string; type: string }> {
    const m = path.match(/^\/_bandly\/tozed\/(status|lock|bands)\.json$/);
    if (m) {
      try {
        const r = m[1] === 'bands' ? await this.post({ goformId: 'TZ_GET_LOCK_BAND' }) : await this.get(m[1] === 'status' ? 'system_status' : CELL_INFO);
        return { ok: true, status: 200, text: scrubLive(JSON.stringify(r, null, 1)), type: 'application/json' };
      } catch (e: any) { return { ok: true, status: 200, text: `خطأ: ${String(e?.message ?? e).slice(0, 120)}`, type: 'text/plain' }; }
    }
    if (/reqproc|cgi-bin|logout/i.test(path)) return { ok: false, status: 0, text: '', type: '' };
    try {
      const r = await http(this.base() + path, { headers: this.headers() }, 20000);
      return { ok: r.status >= 200 && r.status < 400, status: r.status, text: await r.text(), type: /\.js(\?|$)/i.test(path) ? 'application/javascript' : 'text/html' };
    } catch { return { ok: false, status: 0, text: '', type: '' }; }
  }
}
