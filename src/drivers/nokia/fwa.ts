/**
 * Nokia FastMile 6.1 (زين — واجهة Angular الجديدة «EAA Phase 3»، 192.168.1.1) — من ملفات صفحة عضو (٣١ أكتوبر، router-Nokia-6-1).
 * درايفر لحاله: صفحته وبروتوكوله غير FastMile 3.1 (./index) — أي تعديل هنا ما يلمس 3.1.
 *
 * من كود الصفحة (main.da0b… + 797.a93b…):
 *   الدخول (isFWADevice): POST login_web_app.cgi?nonce «userName=» ← {nonce, randomKey, iterations, pubkey}
 *     ← POST login_web_app.cgi?salt «userhash&nonce» ← {alati}
 *     ← secret = hex(SHA256(alati+كلمة)) مكرر iterations ثم sha256(user, secret) ← POST login_web_app.cgi ← {result 0, token, sid}
 *     result ‎-1 كلمة غلط (failurecount) · ‎-2 حاول بعدين.
 *   «ubus»: POST JSON service_function_web_app.cgi {version:1, csrf_token, id:1, interface:"Nokia.GenericService", service:"OAM", function, paralist}
 *     ← {result 0, FunctionResult}. ما ينشفّر.
 *   POST_CSRF (إعادة التشغيل…): الجسم + csrf_token مشفّر بـ pubkey (encrypt_post_data — ./crypto nkEncryptPost).
 *
 * الموجود وبنيناه: الإشارة (status_get_web_app.cgi = نفس خانات 3.1) + الدمج (GetCAState) · معلومات الجهاز والشريحة ·
 *   استهلاك الشريحة · إعادة التشغيل · **الترددات 4G و5G** (Get/SetSupportedCellularBands — بس لو BandLockMode = String_based مثل الصفحة) ·
 *   **وضع الشبكة** (Get/SetCellularAccessConfig: 1 = SA+NSA · 2 = NSA · 3 = SA · 4 = LTE).
 * موجود بصفحته وما انضاف للحين: تثبيت الأبراج (قائمة خلايا cell_management + SetCellLockConfig) — ننتظر أول تجربة للترددات.
 * لسا ما انجرّب على راوتر حقيقي.
 */
import * as Crypto from 'expo-crypto';
import {
  RouterDriver, Capability, Signal, NetworkInfo, SignalSnapshot, CellTower, Carrier, Usage, DeviceDetails, BandConfig,
} from '../types';
import { http } from '../http';
import { noChange } from '../noChange';
import { buildSnapshot } from '../../utils/snapshot';
import { ModelProfile } from '../models';
import { nkLoginBody, nkSha256url, nkEscape, nkEncryptPost } from './crypto';
import { rawFrom, signalFrom, carriersFrom, cellsFrom, bandNum, NkRaw } from './parse';
import { NokiaDriver } from './index';
import { diag } from '../../services/diag';

const USER_HINT = 'اسم المستخدم مكتوب على ملصق الراوتر تحت Username (admin أو userAdmin — بنفس الحروف الكبيرة والصغيرة) والكلمة تحت Password';

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const rand = (n: number) => Crypto.getRandomBytes(n);

/** وضع الشبكة: AccessModeNo في الصفحة ← أكواد التطبيق (نفس اللي في OPPO/هواوي) */
export const NK_MODES: { no: number; code: string; label: string }[] = [
  { no: 1, code: '00', label: 'تلقائي (5G SA/NSA + 4G)' },
  { no: 2, code: 'nsa', label: '5G NSA فقط' },
  { no: 3, code: '08', label: '5G SA فقط' },
  { no: 4, code: '03', label: '4G فقط' },
];

/** GetCAState ← نفس شكل cell_CA_stats_cfg في 3.1 عشان نستخدم نفس القارئ (LTEDLCA ثم NRDLCA) */
export function caFrom(r: any): any {
  const x = r?.FunctionResult && (r.FunctionResult.LTEDLCA || r.FunctionResult.NRDLCA) ? r.FunctionResult : r;
  const lte: any[] = Array.isArray(x?.LTEDLCA) ? x.LTEDLCA : [];
  const nr: any[] = Array.isArray(x?.NRDLCA) ? x.NRDLCA : [];
  const ca: any = { X_ALU_COM_DLCarrierAggregationNumberOfEntries: lte.length + nr.length };
  let i = 1;
  for (const c of lte) ca[i++] = { ScellBand: String(c.ScellBand ?? '').replace(/^\s*n/i, ''), ScellChannel: c.DownlinkEarfcn, PhysicalCellID: c.PhysicalCellID };
  for (const c of nr) { const b = bandNum(c.ScellBand); ca[i++] = { ScellBand: b ? 'n' + b : '', ScellChannel: c.Downlinkarfcn, PhysicalCellID: c.PhysicalCellID }; }
  return ca;
}

/**
 * 5G-24W-A (ملف 6.e95274c… في صفحته): fastmile_radio_status فيه stat ناقص — البرج اسمه «PCI» مو PhysicalCellID،
 * والتردد و RSRQ تعرضها الصفحة من fastmile_statistics_status (cell_LTE/5G_stats_cfg[0].stat: Band RSRQCurrent PCI Cellid).
 * ندمج: قراءة radio هي الأساس، والناقص منها من statistics، و PCI ← PhysicalCellID. 5G في صفحته بدون RSRQ أصلاً.
 */
export function merge24w(radio: any, stats: any): any {
  const fill = (key: string) => {
    const a = radio?.[key]?.[0]?.stat ?? {}, b = stats?.[key]?.[0]?.stat ?? {};
    const m: any = { ...b };
    for (const [k, v] of Object.entries(a)) if (v !== null && v !== undefined && v !== '') m[k] = v;
    if ((m.PhysicalCellID === undefined || m.PhysicalCellID === '') && m.PCI !== undefined && m.PCI !== '') m.PhysicalCellID = m.PCI;
    return Object.keys(m).length ? [{ ...(radio?.[key]?.[0] ?? {}), stat: m }] : radio?.[key];
  };
  return { ...(radio ?? {}), cell_LTE_stats_cfg: fill('cell_LTE_stats_cfg'), cell_5G_stats_cfg: fill('cell_5G_stats_cfg') };
}

/** ردود قراءة صفحته (من relativeUrls في main.js) — AUTH يسحبها خام */
const NK_RAW_PAGES: Record<string, string> = {
  status_get: 'status_get_web_app.cgi',
  prelogin_status: 'prelogin_status_web_app.cgi',
  statistics: 'fastmile_statistics_status_web_app.cgi',
  cells: 'cell_management_get_web_app.cgi',
  main: 'main_web_app.cgi',
};
/** أوامر ubus قراءة بس (Get…) */
const NK_UBUS_READS = ['GetCAState', 'GetSupportedCellularBands', 'GetCellularAccessConfig'];

/** الرد ممكن يجي ملفوف {data:{…}} مثل api.request في صفحته */
export function nkUnwrap(x: any): any {
  if (x && typeof x === 'object' && !nkHasCells(x) && x.data && typeof x.data === 'object') return x.data;
  return x;
}
export function nkHasCells(x: any): boolean {
  return !!(x && typeof x === 'object' && (Array.isArray(x.cell_LTE_stats_cfg) && x.cell_LTE_stats_cfg.length || Array.isArray(x.cell_5G_stats_cfg) && x.cell_5G_stats_cfg.length));
}
/** نخفي الأرقام الشخصية قبل ما يطلع الرد من الجوال */
export function nkMask(x: any): any {
  const SECRET = /imei|imsi|iccid|msisdn|serial|mac|password|psk|key|token|sid|nonce|salt/i;
  const walk = (v: any, k = ''): any => {
    if (Array.isArray(v)) return v.map(e => walk(e, k));
    if (v && typeof v === 'object') { const o: any = {}; for (const [kk, vv] of Object.entries(v)) o[kk] = walk(vv, kk); return o; }
    if (k && SECRET.test(k) && v !== '' && v !== null && v !== undefined) return '•••';
    return v;
  };
  return walk(x);
}

export interface NkBands { mode: string; b4: { Band: unknown; Enable: boolean }[]; b5: { Band: unknown; ForNSA: boolean; ForSA: boolean }[] }
export function bandsFrom(fr: any): NkBands {
  return {
    mode: String(fr?.BandLockMode ?? ''),
    b4: (Array.isArray(fr?.Bands4G) ? fr.Bands4G : []).map((b: any) => ({ Band: b.Band, Enable: !!b.Enable })),
    b5: (Array.isArray(fr?.Bands5G) ? fr.Bands5G : []).map((b: any) => ({ Band: b.Band, ForNSA: !!b.ForNSA, ForSA: !!b.ForSA })),
  };
}

export class NokiaFwaDriver implements RouterDriver {
  id = 'nokia-fwa';
  name = 'Nokia FastMile 6.1';
  capabilities: Capability[] = ['signal', 'cells', 'reboot', 'usage', 'bandLock'];

  private host = '';
  private token = '';
  private pubkey = '';
  private model = '';
  /**
   * فيرموير أقدم بنفس الصفحة (5G-24W-A — ملفات المكتبة Nokia-FastMile-6.1-5G-24W-A، main.7c150fd0…):
   * login() في صفحته ما فيه «?salt» ولا iterations: response = sha256url(sha256(user, كلمة), nonce) مثل 3.1،
   * والقراءة من fastmile_radio_status_web_app.cgi (نفس 3.1). الراوتر يرد على ?salt بجسم فاضي ← نكمّل بدرايفر 3.1.
   * تقارير add-login ١٣ نوفمبر: الكلمة صحيحة (نفس شكل الملصق) و ?salt → len=0 ← «كلمة المرور غلط».
   */
  private legacy: NokiaDriver | null = null;

  private base() { return 'http://' + this.host.replace(/^https?:\/\//, '').replace(/\/+$/, ''); }
  private hdr(json = false): Record<string, string> {
    return { 'Content-Type': json ? 'application/json' : 'application/x-www-form-urlencoded', Accept: 'application/json, text/plain, */*', Referer: this.base() + '/web_whw/' };
  }
  private async req(path: string, body?: string, json = false, timeout = 10000): Promise<any> {
    const r = await http(`${this.base()}/${path}`, body === undefined ? { headers: this.hdr() } : { method: 'POST', headers: this.hdr(json), body }, timeout);
    if (r.status === 401 || r.status === 403) throw new Error('انتهت الجلسة');
    const t = (await r.text()).trim();
    if (!r.ok) throw new Error(`${path.split('?')[0]}: HTTP ${r.status}`);
    if (!t) return {};
    try { return JSON.parse(t); } catch {
      if (/<html|<!doctype/i.test(t)) throw new Error('انتهت الجلسة');
      throw new Error(`${path.split('?')[0]}: رد غير متوقع`);
    }
  }
  /** نداء «ubus» مثل callUBUS في الصفحة */
  private async ubus(fn: string, paralist: unknown[] = []): Promise<any> {
    const body = JSON.stringify({ version: 1, csrf_token: this.token, id: 1, interface: 'Nokia.GenericService', service: 'OAM', function: fn, paralist });
    const r = await this.req('service_function_web_app.cgi', body, true);
    const d = r && typeof r === 'object' && 'data' in r && r.data && typeof r.data === 'object' && 'result' in r.data ? r.data : r;
    return d;
  }
  private async ubusOk(fn: string, paralist: unknown[] = [], what = fn): Promise<any> {
    const d = await this.ubus(fn, paralist);
    if (Number(d?.result) !== 0) throw new Error(`${what}: الراوتر رفض (${d?.reason ?? d?.result ?? 'رد غير متوقع'})`);
    return d.FunctionResult ?? {};
  }
  /** POST_CSRF: الجسم + csrf_token مشفّر بمفتاح الراوتر */
  private postCsrf(path: string, data?: string, timeout?: number) {
    const plain = (data ? data + '&' : '') + 'csrf_token=' + this.token;
    return this.req(path, this.pubkey ? nkEncryptPost(this.pubkey, plain, rand) : plain, false, timeout);
  }

  async detect(host: string): Promise<boolean> {
    this.host = host;
    try {
      const r = await http(this.base() + '/', {}, 4000);
      if (r.status >= 400) return false;
      const t = await r.text();
      // 3.1 = main-es2015 + «FastMile» في العنوان (./index) — 6.1 = main.<hash>.js بدون عنوان
      if (!/web_whw/i.test(t) || /main-es2015/i.test(t)) return false;
      const n = await this.req('login_web_app.cgi?nonce');
      return !!n?.nonce && !!n?.pubkey;
    } catch { return false; }
  }

  async identify(): Promise<ModelProfile | null> {
    if (!this.model) {
      try { this.model = String((await this.req('main_web_app.cgi'))?.gwmodel ?? '').trim(); } catch {}
    }
    const m = this.model;
    return {
      id: 'nokia-fwa' + (m ? '-' + m.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : ''),
      label: (/^5G-24W/i.test(m) ? 'Nokia FastMile 5G Gateway' : 'Nokia FastMile 6.1') + (m ? ` (${m})` : ''), brand: 'nokia', tech: '5G', nrLock: !/^5G-24W/i.test(m),
    };
  }

  async login(host: string, username: string, password: string): Promise<void> {
    this.host = host;
    this.token = '';
    this.legacy = null;
    this.bandTools(true);
    this.model = '';
    const user = (username || '').trim() || 'admin';
    // 5G-24W-A (main_web_app يرد قبل الدخول): نفس login() في صفحته بالضبط — GET ?nonce ثم الدخول مباشرة، بدون ?salt.
    // تقرير ١٤ نوفمبر ١٧:٥١: بعد ?salt (رد فاضي) الدخول بالكلمة الصحيحة رجع -1 ← ?salt يحرق الـ nonce عند هالفيرموير.
    await this.identify();
    if (/^5G-24W/i.test(this.model)) return this.loginLegacy(user, password);
    const n = await this.req('login_web_app.cgi?nonce', `userName=${encodeURIComponent(user)}`);
    const nonce = String(n?.nonce ?? '');
    if (!nonce) throw new Error('login_web_app: الراوتر ما أعطى nonce');
    this.pubkey = String(n?.pubkey ?? '');
    const s = await this.req('login_web_app.cgi?salt', `userhash=${nkSha256url(user, nonce)}&nonce=${nkEscape(nonce)}`).catch(() => ({}));
    const salt = String(s?.alati ?? '');
    if (!salt) {
      // فيرموير أقدم ما نعرف موديله: nonce جديد (القديم انحرق مع ?salt) والدخول بطريقة صفحته
      diag('[nokia-fwa] ?salt رجع فاضي ← nonce جديد ودخول الفيرموير الأقدم (sha256(user, كلمة)) وقراءة 3.1');
      return this.loginLegacy(user, password);
    }
    const { body } = nkLoginBody(user, password, nonce, String(n?.randomKey ?? ''), rand, Number(n?.iterations) || 0, salt);
    this.finish(await this.req('login_web_app.cgi', body, false, 30000), false);
  }
  /** login() في صفحة 5G-24W-A (main.7c150fd0…): userservice.getnonce() = GET ?nonce ← response = sha256url(sha256(user, كلمة), nonce) */
  private async loginLegacy(user: string, password: string): Promise<void> {
    diag('[nokia-fwa] دخول 5G-24W-A: GET ?nonce ← sha256(user, كلمة) بدون salt');
    const n = await this.req('login_web_app.cgi?nonce');
    const nonce = String(n?.nonce ?? '');
    if (!nonce) throw new Error('login_web_app: الراوتر ما أعطى nonce');
    this.pubkey = String(n?.pubkey ?? '');
    const { body } = nkLoginBody(user, password, nonce, String(n?.randomKey ?? ''), rand);
    this.finish(await this.req('login_web_app.cgi', body, false, 30000), true);
  }
  /**
   * 5G-24W-A: صفحته ما فيها ترددات ولا وضع شبكة ← نخفي الدوال من هالنسخة نفسها، فالشاشات (featuresOf / !!d.getBandConfig)
   * ما تعرض «الأساسي والثانوي» وأدوات الترددات بدل ما تفتح وتطلّع خطأ. on = نرجّعها (دخول جديد لموديل 6.1 العادي).
   */
  private bandTools(on: boolean): void {
    const self = this as any;
    for (const k of ['getBandConfig', 'setBand', 'setNetworkMode']) {
      if (on) delete self[k]; else self[k] = undefined;
    }
    this.capabilities = on ? ['signal', 'cells', 'reboot', 'usage', 'bandLock'] : ['signal', 'cells', 'reboot', 'usage'];
  }
  /**
   * فحص (قراءة بس — ما يغيّر شي): هل نظام 5G-24W-A يعرف أوامر الترددات حق 6.1 حتى لو صفحته ما تعرضها؟
   * GetSupportedCellularBands على service_function_web_app.cgi — الرد يوصل للرسيفر (errors.jsonl: nokia24w-bandprobe) مرة باليوم.
   * لو رد بالقائمة (result 0 + Bands4G) نفتح الترددات بأوامر 6.1 في خطوة ثانية — قرار حسن ١٤ نوفمبر.
   */
  private probed = false;
  private async probeBands(): Promise<void> {
    if (this.probed) return;
    this.probed = true;
    let msg: string;
    try {
      const body = JSON.stringify({ version: 1, csrf_token: this.token, id: 1, interface: 'Nokia.GenericService', service: 'OAM', function: 'GetSupportedCellularBands', paralist: [] });
      const r = await http(`${this.base()}/service_function_web_app.cgi`, { method: 'POST', headers: this.hdr(true), body }, 8000);
      const t = (await r.text()).replace(/\s+/g, ' ').trim();
      msg = `HTTP ${r.status} · ${t.slice(0, 200) || '(فاضي)'}`;
    } catch (e) {
      msg = 'ما رد: ' + String((e as any)?.message ?? e).slice(0, 100);
    }
    diag(`[nokia-fwa] فحص ترددات 5G-24W-A (قراءة بس): ${msg}`);
    try { require('../../services/errors').reportError('nokia24w-bandprobe', msg, { driverName: 'Nokia ' + (this.model || '5G-24W-A') }); } catch {}
  }
  private finish(r: any, legacy: boolean): void {
    const res = Number(r?.result);
    if (res === 0 && r?.token) {
      this.token = String(r.token);
      if (legacy) {
        void this.probeBands().catch(() => {});
        const v = new NokiaDriver();
        Object.assign(v as any, { host: this.host, token: this.token });
        this.bandTools(false);
        // 5G-24W-A: القراءة = radio + الناقص من statistics (merge24w) — يخص هالدرايفر بس، 3.1 ما يتأثر
        const vr = v as any;
        vr.raw = async () => {
          const [r, st] = await Promise.all([vr.req('fastmile_radio_status_web_app.cgi'), vr.req('fastmile_statistics_status_web_app.cgi').catch(() => null)]);
          if (!r || typeof r !== 'object' || (!r.cell_LTE_stats_cfg && !r.cell_5G_stats_cfg)) throw new Error('fastmile_radio_status: رد غير متوقع');
          return rawFrom(merge24w(r, st));
        };
        this.legacy = v;
      }
      return;
    }
    if (legacy) diag(`[nokia-fwa] رد الدخول القديم: ${JSON.stringify(r ?? null).slice(0, 120)}`);
    if (res === -2) throw new Error('الراوتر قفل الدخول بعد محاولات غلط — انتظر شوي وجرّب (محاولات كثيرة)');
    if (res === -1) throw new Error('كلمة المرور غلط' + (r?.failurecount ? ` (المحاولة ${r.failurecount})` : '') + ' — ' + USER_HINT);
    throw new Error(`تعذّر تسجيل الدخول (login_web_app: ${r?.result ?? 'رد غير متوقع'})`);
  }
  async logout(): Promise<void> {
    try { await this.req('login_web_app.cgi?out'); } catch {}
    this.token = '';
    this.legacy = null;
  }

  // ═══ الإشارة ═══
  /**
   * ٥ ديسمبر (أول 6.1 دخل ميداني — 3TG03034، تشخيص ١٧:٠٨): status_get يرد 200 (≈1.4KB) كل ٥ ثواني بس التطبيق
   * يعرض «منقطع / 0». بطاقة الإشارة في صفحته نفسها (processRadioAccessCard) تقرأ من prelogin_status_web_app.cgi،
   * والرد ممكن يجي ملفوف بـ data. فـ: نفك data، ولو status_get بدون خانات الخلايا نكمّل من prelogin_status.
   * أول مرة نسجّل المفاتيح وطول الردود في التشخيص، و«ساعدنا ندعم راوترك» (AUTH) يسحب الردود الخام.
   */
  private async raw(): Promise<NkRaw> {
    const [st0, ca] = await Promise.all([this.req('status_get_web_app.cgi'), this.ubus('GetCAState').catch(() => null)]);
    let st = nkUnwrap(st0);
    let src = 'status_get';
    if (!nkHasCells(st)) {
      const pre = nkUnwrap(await this.req('prelogin_status_web_app.cgi').catch(() => null));
      if (nkHasCells(pre)) { st = { ...(st && typeof st === 'object' ? st : {}), ...pre }; src = 'prelogin_status'; }
    }
    if (!this.rawLogged) {
      this.rawLogged = true;
      const keys = (o: any) => (o && typeof o === 'object' ? Object.keys(o).join(',').slice(0, 200) : typeof o);
      const l = st?.cell_LTE_stats_cfg?.[0]?.stat, n = st?.cell_5G_stats_cfg?.[0]?.stat;
      diag(`[nokia-fwa] status_get مفاتيح: ${keys(st0)}${st0?.data ? ` · data: ${keys(st0.data)}` : ''} · المصدر ${nkHasCells(st) ? src : 'ما فيه خلايا'}`
        + ` · LTE RSRP=${l?.RSRPCurrent ?? '—'} Band=${l?.Band ?? '—'} · 5G RSRP=${n?.RSRPCurrent ?? '—'} Band=${n?.Band ?? '—'}`
        + ` · CA: ${ca ? JSON.stringify(ca).slice(0, 120) : 'ما رد'}`);
    }
    if (!nkHasCells(st)) throw new Error('status_get: رد غير متوقع');
    const raw = rawFrom(st);
    if (ca) raw.ca = caFrom(ca);
    return raw;
  }
  private rawLogged = false;

  /** «ساعدنا ندعم راوترك» (AUTH): ردود القراءة الخام بجلستنا — نعرف منها أسماء الخانات بالضبط (قراءة بس) */
  afterLoginPages(): string[] {
    if (this.legacy) return [];
    return [...Object.keys(NK_RAW_PAGES).map(k => `/_bandly/nokia/${k}.json`), ...NK_UBUS_READS.map(f => `/_bandly/nokia/ubus-${f}.json`)];
  }
  async fetchAuthPage(path: string): Promise<{ ok: boolean; status: number; text: string; type: string }> {
    const m = path.match(/^\/_bandly\/nokia\/([\w-]+)\.json$/);
    if (!m) {
      try {
        const r = await http(this.base() + path, { headers: this.hdr() }, 10000);
        return { ok: r.ok, status: r.status, text: await r.text(), type: r.headers?.get?.('content-type') ?? 'text/html' };
      } catch { return { ok: false, status: 0, text: '', type: '' }; }
    }
    try {
      const k = m[1];
      const data = k.startsWith('ubus-')
        ? (NK_UBUS_READS.includes(k.slice(5)) ? await this.ubus(k.slice(5)) : null)
        : NK_RAW_PAGES[k] ? await this.req(NK_RAW_PAGES[k]) : null;
      if (data === null) return { ok: false, status: 404, text: '', type: '' };
      return { ok: true, status: 200, text: JSON.stringify(nkMask(data), null, 1), type: 'application/json' };
    } catch (e) {
      return { ok: false, status: 500, text: String((e as any)?.message ?? e).slice(0, 200), type: 'text/plain' };
    }
  }
  async getSignal(): Promise<Signal> { return this.legacy ? this.legacy.getSignal() : signalFrom(await this.raw()); }
  async getCells(): Promise<CellTower[]> { return this.legacy ? this.legacy.getCells() : cellsFrom(signalFrom(await this.raw())); }
  async getCarriers(): Promise<Carrier[]> { return this.legacy ? this.legacy.getCarriers() : carriersFrom(await this.raw()); }
  async getSnapshot(): Promise<SignalSnapshot> {
    if (this.legacy) return this.legacy.getSnapshot();
    const r = await this.raw();
    return buildSnapshot(signalFrom(r), carriersFrom(r), cellsFrom(signalFrom(r)), { driverId: this.id, driverName: this.name });
  }
  async getNetworkInfo(): Promise<NetworkInfo> {
    if (this.legacy) return this.legacy.getNetworkInfo();
    const s = signalFrom(await this.raw());
    return { connected: s.rsrp !== undefined || s.nrRsrp !== undefined, mode: s.network, supports5g: true };
  }
  async isConnected(): Promise<boolean> {
    if (this.legacy) return this.legacy.isConnected();
    try { const s = signalFrom(await this.raw()); return s.rsrp !== undefined || s.nrRsrp !== undefined; } catch { return false; }
  }
  async getUsage(): Promise<Usage> {
    if (this.legacy) return this.legacy.getUsage();
    const c = (await this.raw()).cell ?? {};
    return { downloadBytes: Number(c.BytesReceived) || 0, uploadBytes: Number(c.BytesSent) || 0 };
  }
  async getDeviceDetails(): Promise<DeviceDetails> {
    if (this.legacy) return this.legacy.getDeviceDetails();
    const [st, raw] = await Promise.all([this.req('fastmile_statistics_status_web_app.cgi').catch(() => null), this.raw().catch(() => null)]);
    const sim = st?.sim_cfg?.[0] ?? {};
    await this.identify();
    return {
      model: this.model ? 'FastMile 6.1 · ' + this.model : 'FastMile 6.1', imei: st?.network_cfg?.[0]?.IMEI || undefined,
      simStatus: sim.Status || undefined, wanIp: raw?.apn?.X_ALU_COM_IPAddressV4 || undefined,
    };
  }

  async reboot(): Promise<void> {
    if (this.legacy) return this.legacy.reboot();
    try { await this.postCsrf('reboot_web_app.cgi'); } catch (e) {
      if (!/تعذر الاتصال|ما رد|timeout|network|abort/i.test(String((e as any)?.message ?? e))) throw e;
    }
  }

  // ═══ الترددات ووضع الشبكة (صفحة «Cellular configuration») ═══
  private async bands(): Promise<NkBands> {
    return bandsFrom(await this.ubusOk('GetSupportedCellularBands', [], 'قائمة الترددات'));
  }
  private async accessMode(): Promise<number> {
    return Number((await this.ubusOk('GetCellularAccessConfig', [], 'وضع الشبكة'))?.AccessModeNo) || 0;
  }
  async getBandConfig(): Promise<BandConfig> {
    if (this.legacy) throw noChange('هالإصدار من صفحة نوكيا (5G-24W-A) ما فيه تثبيت ترددات ولا وضع شبكة — ما غيّرنا شي.');
    const [b, no] = await Promise.all([this.bands(), this.accessMode().catch(() => 0)]);
    const n4 = b.b4.map(x => bandNum(x.Band)).filter((x): x is number => !!x);
    const on4 = b.b4.filter(x => x.Enable).map(x => bandNum(x.Band)).filter((x): x is number => !!x);
    const n5 = b.b5.map(x => bandNum(x.Band)).filter((x): x is number => !!x);
    const on5 = b.b5.filter(x => x.ForNSA || x.ForSA).map(x => bandNum(x.Band)).filter((x): x is number => !!x);
    const editable = b.mode === 'String_based';
    return {
      supported: n4, locked: editable && on4.length < n4.length ? on4 : [],
      nrSupported: editable ? n5 : [], nrLocked: editable && on5.length < n5.length ? on5 : [],
      nrLockable: editable && n5.length > 0 ? undefined : false,
      mode: NK_MODES.find(m => m.no === no)?.code ?? '', modes: NK_MODES.map(m => ({ value: m.code, label: m.label })),
    };
  }
  async setBand(bands: number[] | 'keep', nrBands?: number[]): Promise<void> {
    if (this.legacy) throw noChange('هالإصدار من صفحة نوكيا (5G-24W-A) ما فيه تثبيت ترددات ولا وضع شبكة — ما غيّرنا شي.');
    const b = await this.bands();
    // الصفحة نفسها تعرض قائمة الترددات للتعديل بس في وضع String_based — غيره (Object_based) معلومات بس
    if (b.mode !== 'String_based') throw noChange('راوترك ما يسمح بتعديل الترددات من صفحته (القائمة للعرض بس) — ما غيّرنا شي.');
    const has4 = (n: number) => b.b4.some(x => bandNum(x.Band) === n);
    const has5 = (n: number) => b.b5.some(x => bandNum(x.Band) === n);
    let b4 = b.b4, b5 = b.b5;
    if (bands !== 'keep') {
      const want = bands.filter(has4);
      if (bands.length && !want.length) throw noChange('الترددات اللي اخترتها ما تطلع في قائمة راوترك — ما غيّرنا شي.');
      b4 = b.b4.map(x => ({ Band: x.Band, Enable: !want.length || want.includes(bandNum(x.Band) ?? -1) }));
    }
    if (nrBands !== undefined) {
      const want = nrBands.filter(has5);
      if (nrBands.length && !want.length) throw noChange('ترددات 5G اللي اخترتها ما تطلع في قائمة راوترك — ما غيّرنا شي.');
      b5 = b.b5.map(x => { const on = !want.length || want.includes(bandNum(x.Band) ?? -1); return { Band: x.Band, ForNSA: on, ForSA: on }; });
    }
    if (b4.length && !b4.some(x => x.Enable)) throw noChange('لازم يبقى تردد 4G واحد على الأقل — ما غيّرنا شي.');
    const same = JSON.stringify(b4) === JSON.stringify(b.b4) && JSON.stringify(b5) === JSON.stringify(b.b5);
    if (same) return;
    const payload: Record<string, unknown> = {};
    if (b4.length) payload.Bands4G = b4;
    if (b5.length) payload.Bands5G = b5;
    await this.ubusOk('SetSupportedCellularBands', [payload], 'الترددات');
    await sleep(3000);
    const after = await this.bands();
    const on = (l: { Band: unknown; Enable: boolean }[]) => l.filter(x => x.Enable).map(x => bandNum(x.Band)).sort().join(',');
    if (on(after.b4) !== on(b4)) throw new Error('الراوتر قبل أمر الترددات بس القراءة بعده مختلفة');
  }
  async setNetworkMode(mode: string): Promise<void> {
    if (this.legacy) throw noChange('هالإصدار من صفحة نوكيا (5G-24W-A) ما فيه تثبيت ترددات ولا وضع شبكة — ما غيّرنا شي.');
    const m = NK_MODES.find(x => x.code === mode);
    if (!m) throw noChange('هالوضع مو موجود في راوترك — ما غيّرنا شي.');
    if ((await this.accessMode().catch(() => 0)) === m.no) return;
    await this.ubusOk('SetCellularAccessConfig', [{ AccessModeNo: m.no }], 'وضع الشبكة');
    await sleep(2000);
    if ((await this.accessMode()) !== m.no) throw new Error('الراوتر قبل أمر وضع الشبكة بس ما تغيّر');
  }
}
