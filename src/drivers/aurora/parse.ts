/**
 * STC 5G CPE «Aurora C082 Pro» (5G Enterprise — 192.168.8.1) — منطق صافي بدون react-native (عليه اختبار).
 * من ملف «مو مدعوم؟» عضو (٢ نوفمبر ٢٠٢٦): index.html · login.html · js/base/ajax_calls.js · engineering.html ·
 * html/{engineer_info,home,user,wireless,set_smsinbox,set_connection,set_wan,module}.html.
 *
 * كل شي ubus عبر /api.cgi (ajaxHandler في ajax_calls.js):
 *   • قراءة بدون بيانات: GET /api.cgi?path=<p>&method=<m>&timeout=10
 *   • مع بيانات: POST نفس الرابط JSON + `_ts` (ثواني) + `_token` = hex_md5(token + '|' + _ts) — token من `_token` في آخر رد
 *     (فاضي قبل أول token). الأرقام تتحوّل نص (toStringData) إلا لو الصفحة قالت toStringData:false (eng_set_bands).
 *   • الجلسة كوكي CGISID · «session no exist / session fail / token fail / authorization is not ok» = لازم دخول جديد.
 * الدخول (login.html — مؤكد من الكود الخام):
 *   router.get_feature_list ← features.username (0 = بدون اسم مستخدم)
 *   account.get_rand {type:'admin', user_id:<٨ حروف [0-9a-z]>} ← rand
 *   account.login {type:'admin', username, password: hex_md5(rand + الكلمة), user_id} ← result: 3 نجاح ·
 *     0 الاسم/الكلمة · 1 الكلمة · 2 الاسم · 4 مهلة · 5 «hack detected» · 6 مقفول
 *   account.get_retrytimes_and_time {type} ← المحاولات الباقية/وقت القفل (الصفحة: ٥ محاولات)
 */
import { wiredOnly } from '../hostName';
import { md5 } from '@noble/hashes/legacy';
import { bytesToHex } from '@noble/hashes/utils';
import type { Signal, Carrier, ConnectedDevice, WifiRadio } from '../types';

/** hex_md5 حق الصفحة: str2binl ياخذ أول ٨ بت من كل حرف (charCodeAt & 0xFF) — مو UTF-8 */
export function pageMd5(s: string): string {
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff;
  return bytesToHex(md5(b));
}

export const auroraPass = (rand: string, password: string) => pageMd5(String(rand) + password);
export const auroraToken = (token: string, ts: number) => (token ? pageMd5(token + '|' + ts) : '');

/** get_random_user_id: ٨ حروف من 0-9a-z */
export function auroraUserId(rnd: () => number = Math.random): string {
  const a = '0123456789abcdefghijklmnopqrstuvwxyz';
  let s = '';
  for (let i = 0; i < 8; i++) s += a.charAt(Math.floor(rnd() * 36));
  return s;
}

/** الصفحة الرئيسية: index.html بملفات ajax_calls.js + xml_helper.js و G_IS_OUTDOOR_CPE */
export function isAuroraPage(html: string): boolean {
  const h = String(html ?? '');
  return /js\/base\/ajax_calls\.js/.test(h) && /js\/base\/xml_helper\.js/.test(h) && /G_IS_OUTDOOR_CPE|cmCelluarInfo/.test(h);
}

/** login.html حق Aurora: ما فيها xml_helper.js — نستخدمها لو «/» ما انفتحت أو حوّلتنا */
export function isAuroraLogin(html: string): boolean {
  const h = String(html ?? '');
  return /js\/base\/ajax_calls\.js/.test(h) && /G_IS_OUTDOOR_CPE/.test(h) && /get_retrytimes_and_time/.test(h) && !/[?&]_=asr\d/.test(h);
}

/**
 * نفس إطار ASR (api.cgi + ajax_calls.js + xml_helper.js) بس جيب 4G — «SAM 4G» (192.168.8.1، ملف «مو مدعوم؟» ٧ ديسمبر):
 * ملفات الصفحة بعلامة «?_=asr00N» وبدون علامات Aurora. الدخول في login.html: hex_md5(rand + الكلمة.toLowerCase())
 */
export function isAsrMifiPage(html: string): boolean {
  const h = String(html ?? '');
  return /js\/base\/ajax_calls\.js/.test(h) && /js\/base\/xml_helper\.js/.test(h) && /[?&]_=asr\d/.test(h) && !isAuroraPage(h);
}
/** get_link_context.signal_info.rat ← الشبكة */
export function asrNetwork(rat: unknown): string | undefined {
  const r = String(rat ?? '').toLowerCase();
  return /5g|nr/.test(r) ? '5G' : /4g|lte/.test(r) ? '4G' : /3g|wcdma|umts/.test(r) ? '3G' : /2g|gsm/.test(r) ? '2G' : undefined;
}

/** رابط الأمر — نفس ajaxHandler */
export function auroraUrl(path: string, method: string, timeoutSec = 10): string {
  return `/api.cgi?path=${encodeURIComponent(path)}&method=${encodeURIComponent(method)}&timeout=${timeoutSec}`;
}

/** جسم الطلب — نفس ajaxHandler (الأرقام نص إلا لو toString=false) */
/**
 * جيب ASR (SAM M50 / Rayson — ١٢ ديسمبر): ajax_calls.js حقه يرسل البيانات **بس** (JSON، الأرقام نص) — بدون _ts ولا _token،
 * و timeout=20 بالرابط (الافتراضي في صفحته). بـ _ts/_token الراوتر رد {"result":4} على get_rand لكل محاولة.
 */
export function asrBody(data: Record<string, any>, toString = true): string {
  return JSON.stringify(data, (_k, v) => (typeof v === 'number' && toString ? v.toString() : v));
}

/** init_page في login.html حقه (نفس الطلبات والترتيب) — multicalls قبل أوامر account */
export const ASR_INIT = { requests: [
  { path: 'cm', method: 'get_link_context', timeout: '10' },
  { path: 'router', method: 'get_ui_language', timeout: '10' },
  { path: 'router', method: 'get_guide_config', timeout: '10' },
  { path: 'router', method: 'get_sys_time', timeout: '10' },
] };

/** يدمج Set-Cookie (ممكن أكثر من كوكي بفاصلة) مع الموجود — name=value بس */
export function asrMergeCookies(cur: string, setCookie: string): string {
  const jar = new Map<string, string>();
  for (const kv of String(cur || '').split(/;\s*/)) { const i = kv.indexOf('='); if (i > 0) jar.set(kv.slice(0, i), kv.slice(i + 1)); }
  for (const part of String(setCookie || '').split(/,(?=\s*[A-Za-z0-9_.-]+=)/)) {
    const m = part.trim().match(/^([A-Za-z0-9_.-]+)=([^;]*)/);
    if (m && !/^(path|expires|domain|max-age|samesite)$/i.test(m[1])) jar.set(m[1], m[2]);
  }
  return [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
}

export function auroraBody(data: Record<string, any>, token: string, ts: number, toString = true): string {
  const o = { ...data, _ts: ts, _token: auroraToken(token, ts) };
  return JSON.stringify(o, (_k, v) => (typeof v === 'number' && toString ? v.toString() : v));
}

const SESSION_ERR = /session no exist|session fail|token fail|authorization is not ok/i;
export function isSessionErr(o: any): boolean {
  return !!o && typeof o === 'object' && SESSION_ERR.test(String(o.system_err ?? ''));
}

export function loginResultMsg(result: unknown, left?: number): string | null {
  const r = Number(result);
  if (r === 3) return null;
  const tail = typeof left === 'number' && left >= 0 ? ` (باقي ${left} محاولات)` : '';
  if (r === 6) return 'الراوتر قافل الدخول (محاولات غلط كثيرة) — انتظر شوي وجرّب مرة وحدة بالكلمة اللي على الملصق.';
  if (r === 5) return 'الراوتر رفض الدخول («hack detected») — انتظر دقيقة وجرّب مرة وحدة.';
  if (r === 4) return 'انتهت مهلة الدخول في الراوتر — جرّب مرة ثانية.';
  if (r === 2) return `الراوتر رفض اسم المستخدم${tail}. على الملصق: admin.`;
  if (r === 1 || r === 0) return `الراوتر رفض الكلمة${tail}. على الملصق: «Login Password» (مو كلمة الواي فاي).`;
  return 'ما قدرنا ندخل — رد الراوتر مختلف عن اللي نعرفه. اضغط «أرسل الخطأ للمطوّر».';
}

/** أول رقم في النص (‎-85 · "-85dBm" · "12.5" · "20MHz") */
export function num(v: unknown): number | undefined {
  if (v === null || v === undefined || v === '') return undefined;
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  const m = String(v).match(/-?\d+(?:\.\d+)?/);
  if (!m) return undefined;
  const n = Number(m[0]);
  return Number.isFinite(n) ? n : undefined;
}
const r1 = (v: number | undefined) => (v === undefined ? undefined : Math.round(v * 10) / 10);
const str = (v: unknown) => (v === null || v === undefined || String(v).trim() === '' || /^(n\/?a|null|--?)$/i.test(String(v).trim()) ? undefined : String(v).trim());
/** «LTE BAND 3» · «B3» · «3» · «n78» ← 3 / 78 */
export function bandNum(v: unknown): number | undefined {
  const s = str(v);
  if (!s) return undefined;
  const m = s.match(/(\d+)/);
  return m ? Number(m[1]) : undefined;
}
/** RSRP/RSRQ/SINR: الصفر = ما فيه قراءة (الراوتر يعبّيها صفر) */
const sig = (v: unknown) => { const n = num(v); return n === undefined || n === 0 ? undefined : r1(n); };

/** cm.get_cell_info → celluar_basic_info.data_mode (UBUS_RADIO_TECH) — نفس parse_mobile_data_mode */
export function auroraNetwork(dataMode: unknown): string | undefined {
  const m = Number(dataMode);
  if (m === 21) return '5G';
  if (m === 22) return '5G NSA';
  if (m === 14 || m === 19) return '4G';
  if ([3, 7, 8, 9, 10, 11, 12, 13, 15, 17, 18, 20].includes(m)) return '3G';
  if ([1, 2, 4, 5, 6, 16].includes(m)) return '2G';
  return undefined;
}

/** cm.query_eng_info → eng_info {rat, data:{lte, 'nr5g-nsa', 'nr5g-sa'} أو مسطّح} — نفس engineer_info.html */
export function engParts(eng: any): { rat: string; lte?: any; nsa?: any; sa?: any } {
  const rat = String(eng?.rat ?? '').toLowerCase();
  const d = eng?.data ?? {};
  const lte = d.lte || d['4g'] || (rat === 'lte' || rat === '4g' ? d : undefined);
  const nsa = d['nr5g-nsa'] || (rat === 'nr5g-nsa' ? d : undefined);
  const sa = d['nr5g-sa'] || (rat === 'nr5g-sa' ? d : undefined);
  return { rat, lte, nsa, sa };
}

export function auroraSignal(eng: any, dataMode?: unknown): Signal {
  const { rat, lte, nsa, sa } = engParts(eng);
  const out: Signal = { network: auroraNetwork(dataMode) ?? (sa ? '5G' : nsa ? '5G NSA' : lte ? '4G' : undefined) };
  if (lte) {
    out.rsrp = sig(lte.rsrp); out.rsrq = sig(lte.rsrq); out.sinr = sig(lte.sinr); out.rssi = sig(lte.rssi);
    const b = bandNum(lte.band); if (b) out.band = 'B' + b;
    out.pci = str(lte.pci); out.earfcn = str(lte.dl_earfcn); out.cellId = str(lte.cell_id);
    const bw = num(lte.dl_bandwidth); if (bw) out.dlBandwidth = String(bw);
  }
  const nr = sa || nsa;
  if (nr && nr !== lte) {
    out.nrRsrp = sig(nr.rsrp); out.nrRsrq = sig(nr.rsrq); out.nrSinr = sig(nr.sinr);
    const b = bandNum(nr.band); if (b) out.nrBand = 'n' + b;
    out.nrPci = str(nr.pci); out.nrArfcn = str(nr.arfcn);
    const bw = num(nr.dl_bandwidth); if (bw) out.nrDlBandwidth = String(bw);
    if (sa) { out.cellId = str(sa.cell_id) ?? out.cellId; out.tac = str(sa.tac); }
    if (out.nrRsrp !== undefined || out.nrBand) out.nrActiveFromStatus = true;
  }
  void rat;
  return out;
}

/** cm.get_ca_info → ca_info (4G) + nr_ca_info (5G): {is_pcc, freq, band_width, band, pcid, rsrp, rsrq, rssi} */
export function auroraCarriers(ca: any): Carrier[] {
  const out: Carrier[] = [];
  const add = (list: any, tech: 'LTE' | 'NR') => {
    if (!Array.isArray(list)) return;
    for (const c of list) {
      const band = bandNum(c?.band);
      if (!band) continue;
      const pcc = c?.is_pcc === true || Number(c?.is_pcc) === 1 || String(c?.is_pcc).toLowerCase() === 'true';
      const bw = num(c?.band_width);
      out.push({
        tech, band, role: pcc ? 'PCC' : 'SCC', arfcn: str(c?.freq), pci: str(c?.pcid),
        ...(bw && bw > 0 ? { bandwidth: bw } : {}),
        rsrp: sig(c?.rsrp), rsrq: sig(c?.rsrq),
      });
    }
  };
  add(ca?.ca_info, 'LTE');
  add(ca?.nr_ca_info, 'NR');
  return out;
}

/** statistics.get_conn_clients_info → clients_info [{mac, ip, name, alias, type}] */
export function auroraClients(list: any, blocked = false): ConnectedDevice[] {
  if (!Array.isArray(list)) return [];
  return list.filter(c => c?.mac).map(c => ({
    mac: String(c.mac).toUpperCase().replace(/-/g, ':'),
    ip: str(c.ip), name: str(c.alias) ?? str(c.name),
    ...(str(c.alias) && str(c.name) ? { hostName: str(c.name) } : {}), ...wiredOnly(c.type),
    ...(blocked ? { blocked: true } : {}),
  }));
}

// ═══ الترددات (cm.eng_get_bands / eng_set_bands — engineering.html) ═══
export interface AuroraBandSet { support: number[]; config: number[] }
export interface AuroraBands { wcdma: AuroraBandSet; lte: AuroraBandSet; nsa: AuroraBandSet; sa: AuroraBandSet }
const nums = (a: any): number[] => (Array.isArray(a) ? a.map(x => Number(x)).filter(x => Number.isInteger(x) && x > 0) : []);
const set = (o: any): AuroraBandSet => ({ support: nums(o?.support), config: nums(o?.config) });
export function auroraBands(res: any): AuroraBands {
  const b = res?.bands ?? {};
  return { wcdma: set(b.wcdma), lte: set(b.lte), nsa: set(b['nr-nsa']), sa: set(b.nr) };
}
/** «مقفول» = المختار أقل من المدعوم (كل الصناديق مختارة = تلقائي) */
export const lockedOf = (s: AuroraBandSet): number[] => (s.config.length && s.config.length < s.support.length ? [...s.config].sort((a, b) => a - b) : []);
export const union = (...a: number[][]): number[] => [...new Set(a.flat())].sort((x, y) => x - y);

/**
 * جسم eng_set_bands: لكل قسم — undefined = نفس المكتوب حالياً · [] = فك (كل المدعوم).
 * ما نرسل قسم فاضي أبد (الصفحة تسمح وتطيّح الخدمة) — فاضي = كل المدعوم. 5G: نفس الاختيار على nr-nsa و nr (كل واحد من المدعوم عنده).
 */
export function auroraBandBody(b: AuroraBands, lte: number[] | undefined, nr: number[] | undefined): { bands: Record<string, number[]> } {
  const pick = (s: AuroraBandSet, want: number[] | undefined) => {
    if (want === undefined) return s.config.length ? s.config : s.support;
    const w = want.filter(x => s.support.includes(x));
    return w.length ? w : s.support;
  };
  return {
    bands: {
      wcdma: b.wcdma.config.length ? b.wcdma.config : b.wcdma.support,
      lte: pick(b.lte, lte),
      'nr-nsa': pick(b.nsa, nr),
      nr: pick(b.sa, nr),
    },
  };
}
export const sameSet = (a: number[], c: number[]) => a.length === c.length && a.every(x => c.includes(x));

// ═══ الواي فاي (wireless.wifi_get_ap_config / wifi_set_ap_config — wireless.html) ═══
export function auroraChannels(r: any): string[] {
  const cl = r?.channel_list ?? {};
  const out: string[] = [];
  for (const k of ['non_dfs', 'dfs', 'indoor', 'indoor_or_dfs']) for (const c of String(cl[k] ?? '').split(' ')) if (c.trim()) out.push(c.trim());
  return [...new Set(out)].sort((a, b) => Number(a) - Number(b));
}
export function auroraWifiRadios(cfg: any): WifiRadio[] {
  const out: WifiRadio[] = [];
  const mode = String(cfg?.mode ?? '');
  for (const [band, key, tag] of [['2.4', 'wifi_if_24G', '2.4G'], ['5', 'wifi_if_5G', '5G']] as const) {
    const r = cfg?.[key];
    if (!r) continue;
    if (mode && !mode.includes(tag) && !mode.includes('DUAL')) continue;
    const allowed = auroraChannels(r);
    out.push({ band, channel: String(r.channel ?? '0'), ...(allowed.length ? { allowed } : {}), writable: true });
  }
  return out;
}
/**
 * جسم تغيير القناة — نفس submit_master_wifi_config: switch/maxassoc/mode كما هي + إعدادات الشبكة كما قرأناها والقناة الجديدة بس.
 * DUAL (دمج النطاقين): wifi_if_24G/5G = channel/bandwidth/isolate + wifi_if_DUAL = الاسم والحماية (مثل الصفحة).
 */
export function auroraWifiBody(cfg: any, band: '2.4' | '5', channel: string): Record<string, any> {
  const mode = String(cfg?.mode ?? '');
  const key = band === '5' ? 'wifi_if_5G' : 'wifi_if_24G';
  const base = { switch: cfg?.switch, maxassoc: cfg?.maxassoc, mode };
  const r = cfg?.[key] ?? {};
  if (mode.includes('DUAL')) {
    const part = (x: any, ch?: string) => ({ channel: String(ch ?? x?.channel ?? '0'), bandwidth: x?.bandwidth, isolate: x?.isolate });
    const d = cfg?.wifi_if_DUAL ?? {};
    return {
      ...base,
      wifi_if_24G: part(cfg?.wifi_if_24G, band === '2.4' ? channel : undefined),
      wifi_if_5G: part(cfg?.wifi_if_5G, band === '5' ? channel : undefined),
      wifi_if_DUAL: { ssid: d.ssid, encryption: d.encryption, key: d.key, hidden: d.hidden },
    };
  }
  return {
    ...base,
    [key]: { ssid: r.ssid, encryption: r.encryption, key: r.key, hidden: r.hidden, net_mode: r.net_mode, channel, bandwidth: r.bandwidth, isolate: r.isolate },
  };
}

// ═══ إعدادات الواي فاي (wireless.html: submit_master_wifi_config / submit_guest_wifi_config) ═══
type WifiKey = '24' | '5' | 'dual';
const WIFI_IF: Record<WifiKey, string> = { '24': 'wifi_if_24G', '5': 'wifi_if_5G', dual: 'wifi_if_DUAL' };
const modeTags = (cfg: any) => String(cfg?.mode ?? '').split(/\s+/).filter(Boolean);
export const auroraWifiOpen = (r: any) => !r?.encryption || r.encryption === 'none';

/** شبكات الواي فاي الأساسية الشغالة — دمج النطاقين (DUAL) = اسم واحد */
export function auroraWifiNets(cfg: any): { index: string; band: '2.4' | '5'; name: string; secured: boolean }[] {
  const t = modeTags(cfg);
  const keys: WifiKey[] = t.includes('DUAL') ? ['dual'] : [...(t.includes('2.4G') ? ['24' as const] : []), ...(t.includes('5G') ? ['5' as const] : [])];
  return keys.filter(k => cfg?.[WIFI_IF[k]]?.ssid).map(k => ({ index: k, band: k === '24' ? '2.4' : '5', name: String(cfg[WIFI_IF[k]].ssid), secured: !auroraWifiOpen(cfg[WIFI_IF[k]]) }));
}

/** حقول الشبكة نفس الصفحة: DUAL = الاسم والحماية بس · 24/5 = كل الحقول */
function wifiPart(cfg: any, k: WifiKey, set?: { ssid?: string; key?: string }) {
  const r = cfg?.[WIFI_IF[k]] ?? {};
  const base = { ssid: set?.ssid ?? r.ssid, encryption: r.encryption, key: set?.key ?? r.key, hidden: r.hidden };
  return k === 'dual' ? base : { ...base, net_mode: r.net_mode, channel: r.channel, bandwidth: r.bandwidth, isolate: r.isolate };
}
/**
 * جسم الحفظ — نفس submit_master_wifi_config: switch/maxassoc/mode + كل شبكة في الوضع كما قرأناها + التغيير بس.
 * لو الحد الجديد أقل من حد الضيوف، الصفحة تنزّل حد الضيوف معه.
 */
export function auroraMasterBody(cfg: any, ch: { mode?: string; on?: boolean; maxassoc?: number; nets?: Partial<Record<WifiKey, { ssid?: string; key?: string }>> }): Record<string, any> {
  const mode = ch.mode ?? String(cfg?.mode ?? '');
  const t = mode.split(/\s+/);
  const max = String(ch.maxassoc ?? cfg?.maxassoc);
  const out: Record<string, any> = { switch: ch.on ? 'on' : cfg?.switch, maxassoc: max, mode };
  if (t.includes('2.4G')) out.wifi_if_24G = wifiPart(cfg, '24', ch.nets?.['24']);
  if (t.includes('5G')) out.wifi_if_5G = wifiPart(cfg, '5', ch.nets?.['5']);
  if (t.includes('DUAL')) {
    const part = (r: any) => ({ channel: String(r?.channel ?? '0'), bandwidth: r?.bandwidth, isolate: r?.isolate });
    out.wifi_if_24G = part(cfg?.wifi_if_24G); out.wifi_if_5G = part(cfg?.wifi_if_5G); out.wifi_if_DUAL = wifiPart(cfg, 'dual', ch.nets?.dual);
  }
  if (parseInt(max, 10) < parseInt(cfg?.wifi_if_GUEST?.maxassoc, 10)) out.wifi_if_GUEST = { maxassoc: max };
  return out;
}
/** الوضع بعد تشغيل/إطفاء نطاق — الترتيب نفس الصفحة: 2.4G ثم 5G ثم GUEST */
export function auroraBandMode(cfg: any, band: '2.4' | '5', on: boolean): string {
  const t = modeTags(cfg), tag = band === '5' ? '5G' : '2.4G';
  // الواي فاي كله طافي ← نشغّل النطاق المطلوب لحاله
  const base = cfg?.switch === 'off' ? [] : t.filter(x => x === '2.4G' || x === '5G');
  const want = new Set(on ? [...base, tag] : base.filter(x => x !== tag));
  return [...['2.4G', '5G'].filter(x => want.has(x)), ...(cfg?.switch !== 'off' && t.includes('GUEST') ? ['GUEST'] : [])].join(' ');
}
/** شبكة الضيوف — نفس submit_guest_wifi_config: الوضع مع/بدون GUEST + حقول الضيوف كما قرأناها (isolate من مفتاح شبكة 5G مثل الصفحة) */
export function auroraGuestBody(cfg: any, on: boolean): Record<string, any> {
  const g = cfg?.wifi_if_GUEST ?? {};
  const mode = [...modeTags(cfg).filter(x => x !== 'GUEST'), ...(on ? ['GUEST'] : [])].join(' ');
  return { mode, wifi_if_GUEST: { band_mode: g.band_mode, ssid: g.ssid, encryption: g.encryption, key: g.key, hidden: g.hidden, isolate: cfg?.wifi_if_5G?.isolate, maxassoc: g.maxassoc } };
}

// ═══ الرسائل (sms.list_by_type — set_smsinbox.html) ═══
export const uniDecode = (s: unknown) => { const t = String(s ?? ''); let o = ''; for (let i = 0; i + 4 <= t.length; i += 4) o += String.fromCharCode(parseInt(t.substr(i, 4), 16)); return o; };
export const uniEncode = (s: string) => Array.from({ length: s.length }, (_, i) => s.charCodeAt(i).toString(16).padStart(4, '0')).join('');
/** date «26,12,6,8,19,3,+3» ← «2026/12/06 08:19» */
export function smsDate(d: unknown): string {
  const p = String(d ?? '').split(',');
  if (p.length < 6) return '';
  const z = (x: string) => String(x).padStart(2, '0');
  return `20${z(p[0])}/${z(p[1])}/${z(p[2])} ${z(p[3])}:${z(p[4])}`;
}
export function auroraSmsList(res: any): { index: string; phone: string; content: string; date: string; unread: boolean }[] {
  const s = res?.sms ?? {};
  const count = Number(s.count) || 0;
  const out = [];
  for (let i = 1; i <= count; i++) {
    const m = s.node_list?.['s' + i];
    if (!m || m.protocol === '-2147483648') continue;
    out.push({ index: String(m.id), phone: String(m.address ?? '').replace(/,+$/, ''), content: uniDecode(m.body), date: smsDate(m.date), unread: Number(m.read) === 0 });
  }
  return out;
}
/** IsGSM7Code حق utils.js (المختصر: ASCII + €) */
export const isGsm7 = (s: string) => [...s].every(ch => { const c = ch.charCodeAt(0); return (c >= 0x20 && c <= 0x7f) || c === 0x0a || c === 0x0d || c === 0x20ac; });
/** GetSmsTime: «yy,m,d,h,mi,s,%2B3» */
export function smsTime(d = new Date()): string {
  const tz = -d.getTimezoneOffset() / 60;
  return `${String(d.getFullYear()).slice(2)},${d.getMonth() + 1},${d.getDate()},${d.getHours()},${d.getMinutes()},${d.getSeconds()},${tz > 0 ? '%2B' + tz : '-' + Math.abs(tz)}`;
}

/** cm.get_current_wan_info → contextlist[0] {connection_status, ipv4_ip, ipv4_dns1, ipv4_dns2} */
export function auroraWan(w: any): { connected?: boolean; ip?: string; dns: string[] } {
  const c = Array.isArray(w?.contextlist) ? w.contextlist[0] ?? {} : {};
  const st = Number(c.connection_status);
  return {
    connected: Number.isFinite(st) ? st === 1 : undefined,
    ip: str(c.ipv4_ip),
    dns: [str(c.ipv4_dns1), str(c.ipv4_dns2)].filter(Boolean) as string[],
  };
}

/** sim.get_sim_status → pin_puk {sim_status 0 ما فيه/1 موجودة/2 خطأ · pin_status 2 PIN/3 PUK/5 جاهزة} */
export function auroraSim(s: any): 'absent' | 'pin' | 'puk' | undefined {
  const p = s?.pin_puk ?? {};
  if (Number(p.sim_status) === 0) return 'absent';
  if (Number(p.pin_status) === 2) return 'pin';
  if (Number(p.pin_status) === 3) return 'puk';
  return undefined;
}

/** نخفي الأرقام الحساسة في الردود الخام (AUTH) — IMEI/ICCID/IMSI/MAC/كلمات */
export function auroraMask(o: any): any {
  const SECRET = /imei|iccid|imsi|password|passwd|^key$|psk|mac|serial|sn$|token|adbkey|acs_|pin_code|puk/i;
  const walk = (v: any, k = ''): any => {
    if (Array.isArray(v)) return v.map(x => walk(x, k));
    if (v && typeof v === 'object') { const r: any = {}; for (const [kk, vv] of Object.entries(v)) r[kk] = walk(vv, kk); return r; }
    if (SECRET.test(k) && v !== '' && v !== null && v !== undefined) return '«محذوف»';
    if (typeof v === 'string' && /^\d{14,20}$/.test(v)) return '«محذوف»';
    return v;
  };
  return walk(o);
}
