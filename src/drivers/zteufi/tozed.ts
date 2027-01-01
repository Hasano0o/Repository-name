/**
 * ZLT القديم من Tozed (P11H السودان — فيديو عضو ٢٩ ديسمبر، وAWT M30T): واجهة ZTE القديمة على /reqproc، بس غير Cool4G:
 *   • السيرفر (Demo-Webs) يقطع الاتصال على طلب درايفر Cool4G (cr_version بدون isTest) ← نرسل نفس طلبات الصفحة بالحرف: isTest=false&cmd=…&multi_data=1&_=
 *     (المرجّح — ما تأكدنا على راوتر حقيقي. تقرير العضو 1228-224721 وفحص M30T الاثنين «unexpected end of stream»)
 *   • أي مسار غلط يرجّع صفحة البداية 200
 *   • الإشارة: cmd=system_status — صفحة الحالة تقراها قبل الدخول (rsrp rsrq sinr lte_band phy_cell_id enode_id cell_id …)
 *   • الدخول: get_random_login ← goformId=LOGIN {username, CSRFToken, password}. صيغة الكلمة ناخذها من js/service.js حق الراوتر نفسه (tzLoginForm)،
 *     وصيغة ما نعرفها ← ما نرسل شي (الراوتر يقفل بعد ٥ محاولات)
 * المصدر: archive/router-Model-AWT-M30T-1212-1506.zip. المرحلة ١ قراءة بس. الأوامر الموجودة هناك (تنتظر ملفات P11H نفسه):
 * LOCK_FREQUENCY {actionlte, uarfcnlte, cellParaIdlte} · TZ_SET_LOCK_BAND {band_state, band_list, …}
 */
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import { RouterDriver, Capability, Signal, NetworkInfo, SignalSnapshot, CellTower, DeviceDetails, ConnectedDevice } from '../types';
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
const CELL_INFO = 'nv_arfcn,nv_pci,actionlte,cellParaIdlte,uarfcnlte,CellLockSet';

export class ZltTozedDriver implements RouterDriver {
  readonly id = 'zlt-tozed';
  name = 'ZLT 4G';
  readonly capabilities: Capability[] = ['signal', 'cells', 'devices'];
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
  private async get(cmd: string, timeout = 8000): Promise<Record<string, any>> {
    const r = await http(`${this.base()}/reqproc/proc_get?isTest=false&cmd=${encodeURIComponent(cmd)}${cmd.includes(',') ? '&multi_data=1' : ''}&_=${Date.now()}`, { headers: this.headers() }, timeout);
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
      note: 'راوتر ZLT 4G بالواجهة القديمة. الدعم للحين: الدخول والإشارة والأجهزة. أرسل ملفات راوترك (الكرت تحت) عشان نضيف الباقي.',
    };
  }

  async login(host: string, username: string, password: string, opts?: { lastTry?: boolean; fresh?: boolean }): Promise<void> {
    if (!isLanHost(host)) throw new Error('العنوان لازم يكون محلي (192.168 / 10 / 172)');
    this.host = host;
    if (!opts?.fresh && !opts?.lastTry && (await this.get(LOGIN_INFO).catch(() => ({} as Record<string, any>))).loginfo === 'ok') return;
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
    if (res === '0' || res === '4') { this.noCell = false; this.last = null; return; }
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
    return { operator: str(r.plmn), connected: await this.isConnected(), mode: tzSignal(r).network, supports5g: false };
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
    return [...out.values()];
  }

  /** ملفات راوتره عشان نضيف التثبيت (المرحلة ٢) */
  afterLoginPages(): string[] {
    return ['/js/service.js', '/js/config/config.js', '/js/config/ufi/config.js', '/js/config/ufi/menu.js', '/js/network/net_lockpci.js', '/js/network/net_select.js', '/js/adm/frequency.js',
      '/tmpl/network/net_lockpci.html', '/tmpl/home.html', '/js/home.js', '/_bandly/tozed/status.json', '/_bandly/tozed/lock.json', '/_bandly/tozed/bands.json'];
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
