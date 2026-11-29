import { Signal } from '../types';

/**
 * QModem (luci-app-qmodem — OpenWrt 24.10) — eSimIRAQ AW1000 (عدي الطائي، FULL ٢٩ نوفمبر ١٠:٥٠ م):
 * الصفحة (view/qmodem/overview.js + qmodem/qmodem.js) تقرأ المودم من ubus:
 *   qmodem.base_info / sim_info / network_info / cell_info {config_section}
 *   ← { modem_info: [ {key, value, full_name?, type: 'plain_text'|'progress_bar', class, extra_info?, min_value?, max_value?, unit?} … ] }
 * config_section = قسم «modem-device» في uci qmodem (اللي مو disabled وعنده at_port) — نفس getModemList في الصفحة.
 * أسماء الخانات ما شفنا ردها الحقيقي ← نطابق بالاسم (key أو full_name)، وأي قيمة خارج المعقول تنشال.
 * قراءة بس — أوامر التغيير (set_lockband …) بعد ما نشوف صيغتها من config_advanced.js.
 */
export interface QmEntry {
  key?: string; value?: unknown; full_name?: string; type?: string;
  class?: string; extra_info?: string;
}

const s = (v: unknown) => (v === undefined || v === null ? '' : String(v)).trim();
function num(v: unknown, lo: number, hi: number): number | undefined {
  const m = s(v).match(/-?\d+(?:\.\d+)?/);
  if (!m) return undefined;
  const x = Number(m[0]);
  return Number.isFinite(x) && x >= lo && x <= hi ? x : undefined;
}
const okId = (v: unknown) => { const x = s(v); return x && !/^(-1|-|0+|N\/?A|unknown)$/i.test(x) ? x : undefined; };
const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '');

/** قسم المودم من رد uci get {config:'qmodem', type:'modem-device'} */
export function qmSection(values: unknown): string | null {
  if (!values || typeof values !== 'object') return null;
  const all = Object.entries(values as Record<string, any>);
  const pick = all.find(([, v]) => v && v.state !== 'disabled' && v.at_port) ?? all.find(([, v]) => v && v.state !== 'disabled') ?? all[0];
  if (!pick) return null;
  const name = s(pick[1]?.['.name']) || pick[0];
  return /^[\w.-]{1,64}$/.test(name) ? name : null;
}

/** يجمع modem_info من أكثر من رد */
export function qmEntries(...replies: unknown[]): QmEntry[] {
  const out: QmEntry[] = [];
  for (const r of replies) {
    const list = r && typeof r === 'object' ? (r as any).modem_info : null;
    if (Array.isArray(list)) for (const e of list) if (e && typeof e === 'object' && e.type !== 'warning_message') out.push(e as QmEntry);
  }
  return out;
}

const is5g = (e: QmEntry) => /NR|5G/i.test(`${e.extra_info ?? ''} ${e.class ?? ''}`);
const is4g = (e: QmEntry) => /LTE|4G/i.test(`${e.extra_info ?? ''} ${e.class ?? ''}`) && !is5g(e);

/** أول قيمة اسمها يطابق واحد من الأسماء (بعد التطبيع)، من المجموعة المطلوبة */
function get(list: QmEntry[], names: string[], filter?: (e: QmEntry) => boolean): unknown {
  const want = names.map(norm);
  for (const e of list) {
    if (filter && !filter(e)) continue;
    const k = norm(s(e.key)), f = norm(s(e.full_name));
    if (want.includes(k) || want.includes(f)) {
      const v = s(e.value);
      if (v && !/^N\/?A$/i.test(v)) return v;
    }
  }
  return undefined;
}

export function qmNetwork(list: QmEntry[]): string | undefined {
  const m = s(get(list, ['Network Mode', 'network_mode', 'Mode', 'System Mode', 'Network Type'])).toUpperCase();
  if (/NSA/.test(m) || (/LTE|4G/.test(m) && /NR|5G/.test(m))) return '5G NSA';
  if (/NR|5G/.test(m)) return '5G SA';
  if (/LTE|4G/.test(m)) return '4G';
  if (/WCDMA|UMTS|3G/.test(m)) return '3G';
  const has5 = list.some(is5g), has4 = list.some(is4g);
  if (has5 && has4) return '5G NSA';
  if (has5) return '5G SA';
  if (has4) return '4G';
  return undefined;
}

const BAND = ['Band', 'Freq band indicator', 'Frequency Band', 'Band Indicator', 'band_indicator', 'freq_band_ind'];
const RSRP = ['RSRP', 'Reference Signal Received Power', 'SS-RSRP', 'ssb_rsrp'];
const RSRQ = ['RSRQ', 'Reference Signal Received Quality', 'SS-RSRQ'];
const SINR = ['SINR', 'Signal to Interference plus Noise Ratio', 'SNR', 'SS-SINR'];
const RSSI = ['RSSI', 'Received Signal Strength Indicator'];
const PCI = ['Physical Cell ID', 'PCI', 'PhyCellID', 'physical_cell_id'];
const CELL = ['Cell ID', 'CellID', 'cell_id', 'Global Cell ID'];
const ARFCN = ['EARFCN', 'ARFCN', 'NR-ARFCN', 'NRARFCN', 'Channel', 'E-UTRA Absolute Radio Frequency Channel Number', 'NR Absolute Radio Frequency Channel Number', 'Absolute Radio Frequency Channel Number'];
const CQI = ['CQI', 'Channel Quality Indicator'];
const TAC = ['TAC', 'Tracking Area Code', 'LAC'];
const DLBW = ['DL Bandwidth', 'Downlink Bandwidth', 'dl_bandwidth', 'Bandwidth'];

const bandNo = (v: unknown) => s(v).match(/(\d{1,3})/)?.[1];

/** QModem (AT+QENG) يطبع Cell ID و TAC بالـ hex دايماً («682440C» · «B01E») ← عشري مثل باقي الدرايفرات */
const hexId = (v: unknown) => { const x = okId(v); return x && /^[0-9a-f]{1,10}$/i.test(x) ? String(parseInt(x, 16)) : x; };

/** التردد من رقم القناة — cell_info في QModem ما فيه خانة Band (الحقيقي ٢٩ نوفمبر: EARFCN 1300 بدون باند) */
const LTE_EARFCN: [number, number, number][] = [
  [1, 0, 599], [3, 1200, 1949], [5, 2400, 2649], [7, 2750, 3449], [8, 3450, 3799], [18, 5850, 5999], [19, 6000, 6149],
  [20, 6150, 6449], [26, 8690, 9039], [28, 9210, 9659], [32, 9920, 10359], [34, 36200, 36349], [38, 37750, 38249],
  [39, 38250, 38649], [40, 38650, 39649], [41, 39650, 41589], [42, 41590, 43589], [43, 43590, 45589],
];
const NR_ARFCN: [number, number, number][] = [
  [28, 151600, 160600], [20, 158200, 164200], [8, 185000, 192000], [3, 361000, 376000], [1, 422000, 434000],
  [41, 499200, 537999], [78, 620000, 653333], [77, 653334, 680000],
];
export function bandOfArfcn(arfcn: unknown, nr: boolean): number | undefined {
  const a = Number(s(arfcn));
  if (!Number.isFinite(a) || a <= 0) return undefined;
  return (nr ? NR_ARFCN : LTE_EARFCN).find(([, lo, hi]) => a >= lo && a <= hi)?.[0];
}

export function qmSignal(list: QmEntry[]): Signal {
  const network = qmNetwork(list);
  const grouped = list.some(e => is4g(e) || is5g(e));
  // بدون تصنيف 4G/5G في الخانة (RSSI · CQI في الرد الحقيقي): تنحسب للشبكة الحالية لو هي وحدة (4G أو SA)
  const plain = (e: QmEntry) => !s(e.extra_info);
  const f4 = grouped ? (e: QmEntry) => is4g(e) || (network === '4G' && plain(e)) : network === '5G SA' ? () => false : undefined;
  const f5 = grouped ? (e: QmEntry) => is5g(e) || (network === '5G SA' && plain(e)) : network === '5G SA' ? undefined : () => false;
  const sig: Signal = { network };
  if (f4 !== undefined || network !== '5G SA') {
    const b = bandNo(get(list, BAND, f4)) ?? bandOfArfcn(get(list, ARFCN, f4), false);
    Object.assign(sig, {
      band: b ? 'B' + b : undefined, cqi: num(get(list, CQI, f4), 0, 15),
      rsrp: num(get(list, RSRP, f4), -150, -30), rsrq: num(get(list, RSRQ, f4), -40, 0),
      sinr: num(get(list, SINR, f4), -30, 50), rssi: num(get(list, RSSI, f4), -125, -10),
      pci: okId(get(list, PCI, f4)), earfcn: okId(get(list, ARFCN, f4)), cellId: hexId(get(list, CELL, f4)),
      tac: hexId(get(list, TAC, f4)), dlBandwidth: okId(get(list, DLBW, f4)),
    });
  }
  if (network === '5G SA' || network === '5G NSA') {
    const b = bandNo(get(list, BAND, f5)) ?? bandOfArfcn(get(list, ARFCN, f5), true);
    Object.assign(sig, {
      nrBand: b ? 'n' + b : undefined, nrCqi: num(get(list, CQI, f5), 0, 15),
      nrRsrp: num(get(list, RSRP, f5), -156, -31), nrRsrq: num(get(list, RSRQ, f5), -43, 20),
      nrSinr: num(get(list, SINR, f5), -30, 50), nrPci: okId(get(list, PCI, f5)), nrArfcn: okId(get(list, ARFCN, f5)),
      nrDlBandwidth: okId(get(list, DLBW, f5)), nrActiveFromStatus: true,
    });
    if (network === '5G SA' && !sig.cellId) sig.cellId = hexId(get(list, CELL, f5));
  }
  for (const k of Object.keys(sig) as (keyof Signal)[]) if (sig[k] === undefined) delete sig[k];
  return sig;
}

/** اسم الشركة من network_info / sim_info */
const PLMN: Record<string, string> = {
  '42001': 'STC', '42003': 'Mobily', '42004': 'Zain', '42005': 'Virgin', '42006': 'Lebara',
  '41820': 'Zain IQ', '41830': 'Zain IQ', '41805': 'Asiacell', '41840': 'Korek', '41808': 'SanaTel',
};
/** اسم الشركة: من الرد لو فيه، وإلا من MCC/MNC (QModem الحقيقي يعطي 418/20 بدون اسم) */
export function qmOperator(list: QmEntry[]): string | undefined {
  const named = s(get(list, ['Operator', 'Network Operator', 'ISP', 'Carrier', 'Provider', 'operator']));
  if (named) return named;
  const mcc = s(get(list, ['MCC', 'Mobile Country Code'])), mnc = s(get(list, ['MNC', 'Mobile Network Code']));
  if (!/^\d{3}$/.test(mcc) || !/^\d{1,3}$/.test(mnc)) return undefined;
  const key = mcc + mnc.padStart(2, '0');
  return PLMN[key] ?? PLMN[mcc + mnc.padStart(3, '0')] ?? `${mcc}-${mnc}`;
}

/**
 * الخلايا المجاورة من qmodem.get_neighborcell — الحقيقي (٢٩ نوفمبر):
 * {neighborcell: {LTE: [{neighbourcell:"neighbourcell intra", arfcn:"1300", pci:"60", rsrp:"-54", rsrq:"-11"}…], NR: [], lockcell_status:{LTE,NR}}}
 */
export interface QmCell { tech: 'LTE' | 'NR'; arfcn?: string; pci?: string; rsrp?: number; rsrq?: number; band?: number; intra?: boolean }
export function qmNeighbours(reply: unknown): QmCell[] {
  const nc = reply && typeof reply === 'object' ? (reply as any).neighborcell : null;
  if (!nc || typeof nc !== 'object') return [];
  const out: QmCell[] = [];
  for (const tech of ['LTE', 'NR'] as const) {
    const list = Array.isArray(nc[tech]) ? nc[tech] : [];
    for (const c of list) {
      if (!c || typeof c !== 'object') continue;
      const arfcn = okId(c.arfcn), pci = okId(c.pci);
      if (!pci) continue;
      out.push({
        tech, arfcn, pci, intra: /intra/i.test(s(c.neighbourcell)),
        rsrp: tech === 'NR' ? num(c.rsrp, -156, -31) : num(c.rsrp, -150, -30),
        rsrq: tech === 'NR' ? num(c.rsrq, -43, 20) : num(c.rsrq, -40, 0),
        band: bandOfArfcn(arfcn, tech === 'NR'),
      });
    }
  }
  return out;
}

// ═══════════ الكتابة — من view/qmodem/config_advanced.js (صفحة الراوتر نفسها، ٢٩ نوفمبر) ═══════════
//  الترددات   qmodem.set_lockband {config_section, params: {band_class: 'LTE'|'NR'|'NR_NSA', lock_band: '1,3,7'}}
//             (الصفحة ترسل band_id مرتبة بفاصلة — فك القفل = كل المتاح)
//  وضع الشبكة qmodem.set_network_prefer {config_section, params: ['4G','5G']} (مفاتيح get_network_prefer اللي قيمتها 1)
//  البرج      qmodem.set_neighborcell {config_section, params: {rat '0' LTE / '1' NR, pci, arfcn, band (NR), scs ('0' 15KHZ / '1' 30KHZ), en_boot_hook '0'}}
//             فك = نفس الأمر بكل شي فاضي (rat '0')

export interface QmBandList { avail: number[]; locked: number[] }
/** get_lockband ← {LTE, NR (SA), NR_NSA, UMTS: {available_band:[{band_id}], lock_band:[…]}} */
export function qmBands(reply: unknown): Record<string, QmBandList> {
  const lb = reply && typeof reply === 'object' ? (reply as any).lockband : null;
  const out: Record<string, QmBandList> = {};
  if (!lb || typeof lb !== 'object') return out;
  for (const [k, v] of Object.entries(lb as Record<string, any>)) {
    if (!v || typeof v !== 'object') continue;
    const avail = (Array.isArray(v.available_band) ? v.available_band : []).map((b: any) => Number(b?.band_id)).filter((n: number) => n > 0);
    const raw = Array.isArray(v.lock_band) ? v.lock_band : typeof v.lock_band === 'string' ? v.lock_band.split(',') : [];
    const locked = raw.map((x: unknown) => Number(s(x))).filter((n: number) => n > 0);
    out[k] = { avail, locked };
  }
  return out;
}
/** «مقفول» = بعض المتاح بس. كل المتاح (أو فاضي) = تلقائي ← [] */
export function qmLocked(l?: QmBandList): number[] {
  if (!l || !l.locked.length) return [];
  const all = new Set(l.avail);
  return l.locked.length >= all.size && l.avail.every(b => l.locked.includes(b)) ? [] : [...l.locked].sort((a, b) => a - b);
}
/** قائمة الترددات للأمر: [] = كل المتاح (فك القفل) */
export function qmLockArg(l: QmBandList, want: number[]): string {
  const list = want.length ? want : l.avail;
  return [...new Set(list)].sort((a, b) => a - b).join(',');
}

/** get_network_prefer ← {network_prefer: {'3G':'1','4G':'1','5G':'1'}} */
export function qmPrefer(reply: unknown): { keys: string[]; on: string[] } {
  const p = reply && typeof reply === 'object' ? (reply as any).network_prefer : null;
  if (!p || typeof p !== 'object') return { keys: [], on: [] };
  const keys = Object.keys(p).filter(k => /^[\w]{1,8}$/.test(k));
  return { keys, on: keys.filter(k => p[k] === '1' || p[k] === 1) };
}
/** خيارات وضع الشبكة (القيمة = المفاتيح بفاصلة، نفس مربعات الصفحة) */
export function qmModes(keys: string[]): { value: string; label: string }[] {
  const has = (k: string) => keys.includes(k);
  const out: { value: string; label: string }[] = [];
  const add = (ks: string[], label: string) => { if (ks.every(has)) out.push({ value: ks.join(','), label }); };
  add(keys.filter(k => /^[345]G$/.test(k)), 'تلقائي');
  add(['4G', '5G'], '4G + 5G');
  add(['4G'], '4G فقط');
  add(['5G'], '5G فقط');
  return out.filter((m, i) => out.findIndex(x => x.value === m.value) === i && m.value);
}
/** SCS لتثبيت برج 5G: الصفحة تعطي 15KHZ='0' و 30KHZ='1' */
export function qmScs(band?: number): '0' | '1' | undefined {
  if (band === undefined) return undefined;
  if ([38, 40, 41, 77, 78, 79].includes(band)) return '1';
  if ([1, 3, 5, 7, 8, 20, 28, 71].includes(band)) return '0';
  return undefined;
}

/**
 * استهلاك كل جهاز من luci.bandix (نفس قائمة «Usage Ranking» في صفحتهم — view/bandix/index.js):
 * getTrafficUsageRanking {network_type:'wan'} ← {r: [{r, host, ip4, mac, tx_b, rx_b, t_b, pct}], t_tx_b, t_rx_b, t_b}
 * بالبايت.
 */
export function bandixRanking(reply: unknown): { mac: string; name?: string; ip?: string; down: number; up: number; total: number }[] {
  const list = reply && typeof reply === 'object' ? (reply as any).r : null;
  if (!Array.isArray(list)) return [];
  const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) && x >= 0 ? x : 0; };
  return list
    .filter((x: any) => x && typeof x === 'object' && /^[0-9a-f]{2}([:-][0-9a-f]{2}){5}$/i.test(s(x.mac)))
    .map((x: any) => ({ mac: s(x.mac).toUpperCase(), name: s(x.host) || undefined, ip: s(x.ip4) || undefined, down: n(x.rx_b), up: n(x.tx_b), total: n(x.t_b) || n(x.rx_b) + n(x.tx_b) }))
    .sort((a, b) => b.total - a.total);
}
