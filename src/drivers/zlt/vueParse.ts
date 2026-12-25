/**
 * ZLT بالواجهة الجديدة (Vue/Vite) — S200 (inwi المغرب) وكل موديل بنفس الصفحة (C100A…). منطق صافي بدون شبكة.
 * المصدر: كود صفحة S200 من ملفين «مو مدعوم؟» (٢٢ نوفمبر + ٢٤ ديسمبر ٢٠٢٦) — نفس أرقام الأوامر في النسختين.
 *
 * نفس بوابة ZLT القديمة (/cgi-bin/http.cgi، POST JSON) بس cmd صار UUID بدل رقم (وباقي شوي أرقام: 21/23/25/26/29/172/341).
 */
import { parseZlt, str, num, parts, caCellsFrom, carriersFrom } from './parse';
import type { BandConfig, Carrier, Signal, CellLockState, ConnectedDevice, CellTower } from '../types';

/** أسماؤنا ← cmd في كود الصفحة */
export const VC = {
  LOGIN_TOKEN: '3830c61a-620d-47da-ae47-33d8401401c4',
  PRE_LOGIN: '835e31b3-a45a-4504-80df-586bf8a509aa',
  LOGIN: 'd2aa9843-494b-4947-9621-a46ec652ecd9',
  /** رمز الكتابة — الصفحة تجدده بعد كل POST */
  TOKEN: 'f3b70f2f-8721-48c4-87ec-22d8c92dd3c9',
  INIT: '9f2861ee-baf8-4038-bab6-774ad4e930b0',
  CONFIG: '55f29f9b-20cd-4d72-ab20-63ba0b4d2a7a',
  LOOP: '2ee26212-96cc-45d3-8f0d-808e4cde884a',
  DEVICE: 'ece6b6d4-61c7-4dad-af23-c8249c75c58c',
  /** preLoginInfo: RSRP/RSRQ/SINR/RSSI/PCI/FREQ/CELL_ID/currentband/bandwidth (+ _5g) */
  SIGNAL: '7c6906a3-f7de-4795-a17e-ef032ffacda4',
  CLIENTS: '5332f5ee-5be9-4843-b85f-1b251aa5f4ff',
  BANDS: '829f5046-ffa1-4ed2-8a4c-4a4ac530d8c5',
  CELL_LOCK: '8fc99762-df1c-4f3d-880a-52d37ec11ec0',
  NET_MODE: '371dce21-2ba8-48e3-befe-79337182358f',
  CELL_SCAN: 'ecaf840e-cc98-4093-b147-6285658a59cc',
  REBOOT: '7a9cfe11-78bb-43aa-8041-4bcb0b839565',
  /** يطبّق قوائم الجدار الناري بعد حفظها (u_apply) */
  APPLY: '06df6e71-3091-4fd3-98c4-759127d0f366',
  NET_CFG: 'fffa9186-33dc-405e-823b-7e8a75726057',
  /** flightMode · lteCA · nrCA */
  RADIO: 'fc147a98-8e91-4b53-bdb9-73bf9cb3d726',
  DIAL: 'b34603f7-3f07-4469-be4b-a7d0f386203a',
  ROAM: '57b09cc7-33c3-415c-bca5-ce91c09b1ab9',
  RESCAN: '13856ff3-783e-4502-868f-acdd00944ae0',
  APN: '870ad941-ddef-4c52-9c36-a6d8f9c41c19',
  UPNP: '675d6544-1805-4e77-8b51-5884f508a071',
  ANTENNA: '2e5cc5cf-78bc-46f0-a7ac-e300671a5043',
  SMART_CELL: '7788ed41-26e4-405b-806c-ab767202418e',
  FAN: '8afb34da-3fe3-41d4-be9c-e57edb938ec7',
  TRAFFIC: '24959b3c-291a-47ff-83e6-bcce57de99a3',
  MAC_FILTER: 23, SPEED: 25, URL_FILTER: 26, FILTER_DEFAULT: 28, URL_DEFAULT: 29, SERVICE: 172, SYS_INFO: 205,
} as const;

/** خانات «الجهاز يدعم؟» في support_hex_string — من routerController بكود الصفحة */
export const DEV = {
  netMode: 6, apn: 11, traffic: 21, fan: 37, bands: 61, cell: 62, antenna: 71, dmz: 78, url: 81, speed: 84, upnp: 85,
  band4: 130, band5: 131, cell4: 132, cell5: 133, lteCA: 140, rescan: 168, nrCA: 202, smartCell: 295, prio5g: 309, scan: 383,
} as const;

/** «/» حقهم: Vite + element-plus + رسالة «WebUI resource loading failed» */
export function isZltVuePage(html: string): boolean {
  return /\/assets\/element-plus\.[0-9a-f]{8}\.js/i.test(html) && /WebUI resource loading failed/i.test(html);
}
/** رد http.cgi — حتى NO_AUTH شكله {"success":false,"cmd":-1,"message":"NO_AUTH"} */
export function isZltCgiReply(text: string): boolean {
  const j = parseZlt(text);
  return !!j && typeof j === 'object' && typeof j.success === 'boolean' && 'cmd' in j;
}

/** hex ← خانات من اليمين (الخانة 0 = أقل بت) — u_parseHex ثم reverse */
export function hexBits(hex: unknown): string[] {
  const h = String(hex ?? '').trim().replace(/^0x/i, '');
  if (!h || !/^[0-9a-f]+$/i.test(h)) return [];
  return [...h].map(c => parseInt(c, 16).toString(2).padStart(4, '0')).join('').split('').reverse();
}
/** الترددات في قناع hex: الخانة N-1 = التردد N */
export function maskBands(hex: unknown): number[] {
  return hexBits(hex).map((b, i) => (b === '1' ? i + 1 : 0)).filter(Boolean);
}
/** نفس u_binaryToHex بعد شيل الأصفار من اليسار · فاضي = "0" */
export function bandsMask(bands: number[]): string {
  const max = Math.max(0, ...bands);
  if (!max) return '0';
  const bits = Array.from({ length: Math.ceil(max / 4) * 4 }, (_, i) => (bands.includes(i + 1) ? '1' : '0')).reverse().join('');
  return (bits.match(/.{4}/g) ?? []).map(x => parseInt(x, 2).toString(16)).join('').replace(/^0+(?=.)/, '');
}

/**
 * رد الإشارة ← أسماء SYS_INFO_NETWORK اللي يفهمها signalFrom. الصفحة تدوّر على خانة 5G بدون حساسية للحروف
 * (RSRP_5g / RSRP_5G). راوتر SA يعرض 5G في الخانات الأساسية (التردد «n78») ← ننقلها لخانات 5G.
 */
const FIELDS = ['RSRP', 'RSRQ', 'SINR', 'RSSI', 'PCI', 'FREQ', 'CELL_ID', 'ENODEBID', 'currentband', 'bandwidth', 'CQI', 'dl_mcs'];
const lower5g = new Set(['currentband', 'bandwidth', 'dl_mcs']);
export function normSignal(j: any): any {
  if (!j || typeof j !== 'object') return {};
  const low = new Map(Object.keys(j).map(k => [k.toLowerCase(), k]));
  const get = (k: string) => { const r = low.get(k.toLowerCase()); return r === undefined ? undefined : j[r]; };
  const o: any = { network_type_str: get('network_type_str'), network_operator: get('network_operator') };
  for (const f of FIELDS) {
    o[f] = get(f);
    o[f + (lower5g.has(f) ? '_5g' : '_5G')] = get(f + '_5g');
  }
  const sa = /^\s*n\d/i.test(String(o.currentband ?? '')) || (/\bSA\b/.test(String(o.network_type_str ?? '')) && !/NSA/i.test(String(o.network_type_str ?? '')));
  if (sa && num(o.RSRP_5G) === undefined && num(o.RSRP) !== undefined) {
    for (const f of FIELDS) { o[f + (lower5g.has(f) ? '_5g' : '_5G')] = o[f]; o[f] = ''; }
  }
  // ما فيه ENODEBID: خلية 4G (ECI hex، ٢٨ بت) ← رقم البرج = بدون آخر خانتين (S200: ECGI 60402·226DF7B)
  const eci = str(o.CELL_ID);
  if (!str(o.ENODEBID) && eci && /^[0-9a-f]{6,7}$/i.test(eci) && num(o.RSRP) !== undefined) o.ENODEBID = String(parseInt(eci, 16) >> 8);
  return o;
}
/**
 * الخلايا والدمج: S200 يعطي التردد لكل ناقل (currentband «3+3+1» / «78+28» — فيديو عضو inwi ٢٥ ديسمبر) ← نثق فيه
 * بدل تخمينه من رقم القناة (قنوات 5G المنخفضة تتشارك فيها أكثر من تردد).
 */
export function vueCells(raw: any, sig: Signal): CellTower[] {
  const b = { LTE: parts(raw?.currentband), NR: parts(raw?.currentband_5g) }, i = { LTE: 0, NR: 0 };
  return caCellsFrom(raw, sig).map(c => { const n = Number(String(b[c.tech][i[c.tech]++] ?? '').replace(/\D/g, '')); return n ? { ...c, band: n } : c; });
}
export function vueCarriers(raw: any, sig: Signal): Carrier[] {
  const cells = vueCells(raw, sig).filter(c => c.band), base = carriersFrom(raw, sig), bw = { LTE: parts(raw?.bandwidth), NR: parts(raw?.bandwidth_5g) }, i = { LTE: 0, NR: 0 };
  return cells.map(c => {
    const w = num(bw[c.tech][i[c.tech]++]);
    const old = base.find(x => x.tech === c.tech && x.arfcn === c.arfcn && x.pci === c.pci);
    return { ...old, tech: c.tech, band: c.band!, role: c.kind === 'serving' ? 'PCC' as const : 'SCC' as const, arfcn: c.arfcn, pci: c.pci, ...(w && w > 0 ? { bandwidth: w } : {}) };
  });
}
export const hasSignal = (o: any): boolean => [o?.RSRP, o?.RSRP_5G].some(v => (num(v) ?? 0) < 0);

/* ═══ الترددات (frequencyBand.js) ═══ */
export interface VueBands { s4: number[]; s5: number[]; l4: number[]; l5: number[]; on4: boolean; on5: boolean; raw: any }
export function vueBands(j: any): VueBands {
  return {
    s4: maskBands(j?.all_band_4g), s5: maskBands(j?.all_band_5g), l4: maskBands(j?.band_4g_mask), l5: maskBands(j?.band_5g_mask),
    on4: String(j?.band_4g_switch) === '1', on5: String(j?.band_5g_switch) === '1', raw: j,
  };
}
/** المثبّت فعلاً: الزر شغال وفيه ترددات أقل من المدعوم */
export const lockedNow = (on: boolean, locked: number[], all: number[]) => (on && locked.length && locked.length < all.length ? locked : []);
/** جسم الحفظ — الصفحة ترسل القسمين مع بعض. undefined = خله مثل ما هو · [] = فك */
export function bandBody(b: VueBands, want4?: number[], want5?: number[]): Record<string, string> {
  const part = (want: number[] | undefined, on: boolean, cur: number[], all: number[]) => {
    if (want === undefined) return { sw: on ? '1' : '0', m: cur };
    const w = want.filter(x => all.includes(x));
    return !w.length || w.length >= all.length ? { sw: '0', m: cur } : { sw: '1', m: w };
  };
  const p4 = part(want4, b.on4, b.l4, b.s4), p5 = part(want5, b.on5, b.l5, b.s5);
  return {
    ...(b.s5.length ? { band5gRadio: p5.sw, lock5gBand: bandsMask(p5.m) } : {}),
    ...(b.s4.length ? { band4gRadio: p4.sw, lock4gBand: bandsMask(p4.m) } : {}),
  };
}
export function bandMatches(b: VueBands, body: Record<string, string>): boolean {
  const same = (on: boolean, l: number[], sw?: string, m?: string) => sw === undefined || (on === (sw === '1') && (!on || bandsMask(l) === m));
  return same(b.on4, b.l4, body.band4gRadio, body.lock4gBand) && same(b.on5, b.l5, body.band5gRadio, body.lock5gBand);
}

/* ═══ تثبيت الخلية (localPhysicalCellLocking.js) ═══ */
const csv = (v: unknown) => { const s = String(v ?? '').trim(); return s ? s.split(',').map(x => x.trim()) : []; };
export function vueCellLocks(j: any): CellLockState[] {
  const out: CellLockState[] = [];
  if (String(j?.lte_lock_sw) === '1') {
    const p = csv(j.lte_lock_pci);
    csv(j.lte_lock_freq).forEach((f, i) => out.push({ tech: 'LTE', arfcn: f, pci: p[i] || undefined }));
  }
  if (String(j?.nr_lock_sw) === '1') {
    const f = csv(j.nr_lock_freq), p = csv(j.nr_lock_pci);
    csv(j.nr_lock_cell_band).forEach((b, i) => out.push({ tech: 'NR', band: Number(b) || undefined, arfcn: f[i], pci: p[i] || undefined }));
  }
  return out;
}
export const cell4Body = (on: boolean, freq = '', pci = '', bandValue = '') =>
  ({ lte_lock_sw: on ? '1' : '0', subcmd: 0, lte_lock_freq: on ? freq : '', lte_lock_pci: on ? pci : '', bandValue: on ? bandValue : '' });
export const cell5Body = (on: boolean, band = '', freq = '', pci = '', scs = '') =>
  ({ nr_lock_sw: on ? '1' : '0', subcmd: 1, nr_lock_cell_band: on ? band : '', nr_lock_freq: on ? freq : '', nr_lock_pci: on ? pci : '', nr_lock_scs: on ? scs : '' });

/* ═══ وضع الشبكة (networkMode.js) ═══ */
const MODES: { v: string; bit: number; name: string }[] = [
  { v: '4', bit: 3, name: '4G فقط' }, { v: '40', bit: 4, name: '4G TDD فقط' }, { v: '20', bit: 5, name: '4G FDD فقط' },
  { v: '6', bit: 6, name: '4G/3G' }, { v: '7', bit: 7, name: '4G/3G/2G' }, { v: 'C', bit: 8, name: '5G NSA فقط' },
  { v: '10', bit: 9, name: '5G SA فقط' }, { v: '14', bit: 15, name: '5G SA / 4G' }, { v: '1C', bit: 10, name: '5G SA+NSA / 4G' },
  { v: 'E', bit: 11, name: '5G NSA / 4G / 3G' }, { v: 'F', bit: 12, name: '5G NSA / 4G / 3G / 2G' },
  { v: '1E', bit: 13, name: '5G SA+NSA / 4G / 3G' }, { v: '1F', bit: 14, name: '5G SA+NSA / 4G / 3G / 2G' },
];
const CODE: Record<string, string> = { '4': '03', '10': '08', C: 'nsa', '40': 'lte_tdd', '20': 'lte_fdd' };
/** opt = networkMode_opt (hex) · فاضي ← ما نعرف القائمة، نعرض الحالي بس (ما نخمّن وضع) */
export function vueModes(opt: unknown, cur: unknown): BandConfig['modes'] {
  const bits = hexBits(opt), c = (str(cur) ?? '').toUpperCase();
  const list = MODES.filter(m => bits[m.bit] === '1' || m.v === c);
  const auto = list.filter(m => m.v !== '20' && m.v !== '40').reduce<string>((a, m) => (parseInt(m.v, 16) > parseInt(a || '0', 16) ? m.v : a), '');
  return list.map(m => ({ value: m.v === auto && list.length > 1 ? '00' : CODE[m.v] ?? 'zlt:' + m.v, label: m.v === auto && list.length > 1 ? `تلقائي (${m.name})` : m.name }));
}
/** رمزنا ← قيمة الراوتر */
export function vueModeValue(opt: unknown, cur: unknown, code: string): string | undefined {
  const label = vueModes(opt, cur).find(m => m.value === code)?.label;
  return label && MODES.find(m => label === m.name || label === `تلقائي (${m.name})`)?.v;
}
export function vueModeCode(opt: unknown, cur: unknown): string {
  const c = (str(cur) ?? '').toUpperCase(), name = MODES.find(m => m.v === c)?.name;
  return vueModes(opt, cur).find(m => name && (m.label === name || m.label === `تلقائي (${name})`))?.value ?? 'zlt:' + c;
}

/* ═══ الأجهزة ═══ */
export const macKey = (m: unknown) => (String(m ?? '').match(/[0-9a-f]{2}/gi) ?? []).join(':').toUpperCase();
export function vueClients(j: any): ConnectedDevice[] {
  return (Array.isArray(j?.dhcp_list_info) ? j.dhcp_list_info : [])
    .map((d: any) => ({ mac: macKey(d?.mac), ip: str(d?.ip), name: str(d?.hostname) })).filter((d: ConnectedDevice) => d.mac);
}
/** قائمة cmd 23: enableLink=false يعني «ممنوع» */
export const blockedMacs = (list: any[]): string[] => [...new Set(list.filter(x => x?.enableRule && !x?.enableLink).map(x => macKey(x?.mac)).filter(Boolean))];

/** نتيجة البحث عن الخلايا (cellScan.js) — كل خانة قائمة مفصولة بفاصلة */
export function vueScan(j: any): CellTower[] {
  const out: CellTower[] = [];
  for (const [g, tech] of [['4g', 'LTE'], ['5g', 'NR']] as const) {
    const col = (n: string) => csv(j?.[`${n}_${g}`]);
    const r = col('rsrp'), q = col('rsrq'), s = col('sinr'), a = col('earfcn'), b = col('band');
    col('pcid').forEach((pci, i) => {
      if (!/^\d+$/.test(pci)) return;
      out.push({ kind: 'neighbor', tech, pci, arfcn: a[i] || undefined, band: Number(String(b[i] ?? '').replace(/\D/g, '')) || undefined, rsrp: num(r[i]), rsrq: num(q[i]), sinr: num(s[i]) });
    });
  }
  return out;
}

/** رسالة فشل الدخول: login_fail (باقي محاولات) · login_fail2 / صفر = مقفول لـ login_time ثانية */
export function vueLoginMsg(j: any): string | null {
  if (j?.success === false && j?.message === 'alreadyLogin') return 'فيه أحد داخل صفحة الراوتر الحين (جوال أو كمبيوتر ثاني) — اطلع منها وجرّب.';
  if (j?.login_fail !== 'fail' && j?.login_fail2 !== 'fail') return null;
  const secs = num(j?.login_time), times = num(j?.login_times);
  if (j?.login_fail2 === 'fail' || times === 0) return `الراوتر قفل الدخول بعد محاولات غلط — انتظر ${secs ? Math.ceil(secs / 60) : 3} دقيقة وجرّب مرة وحدة.`;
  return `اسم المستخدم أو الكلمة غلط${times !== undefined ? ` (باقي ${times} محاولات قبل ما ينقفل)` : ''}. جرّب admin / admin، أو اللي على ملصق الراوتر.`;
}

/** ملفات الصفحات اللي ما وصلتنا (الاسم فيه بصمة تتغيّر كل نسخة) — نطلعها من index.js */
const WANT = /^(status|statusChartInfo|networkInfo|smsCenter|smsSettings|draft|mainWifiSettings|secondaryWifi_\w+|wifi\w+|wpsSettings|atCommand|deviceInfo|detectionInformation|connectedDevice|systemLog|ussd\w*|timeLimit|urlLimit|limitSpeed|speedTest|deviceSelfCheck|autoCloseLed)$/;
export function wantedChunks(indexJs: string): string[] {
  const all = [...indexJs.matchAll(/import\("\.\/([A-Za-z0-9_]+)\.([0-9a-f]{8})\.js"\)/g)].filter(m => WANT.test(m[1])).map(m => `/assets/${m[1]}.${m[2]}.js`);
  return [...new Set(all)];
}
