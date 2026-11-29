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
const ARFCN = ['EARFCN', 'ARFCN', 'NR-ARFCN', 'NRARFCN', 'Channel'];
const TAC = ['TAC', 'Tracking Area Code', 'LAC'];
const DLBW = ['DL Bandwidth', 'Downlink Bandwidth', 'dl_bandwidth', 'Bandwidth'];

const bandNo = (v: unknown) => s(v).match(/(\d{1,3})/)?.[1];

export function qmSignal(list: QmEntry[]): Signal {
  const network = qmNetwork(list);
  const grouped = list.some(e => is4g(e) || is5g(e));
  // بدون تصنيف 4G/5G في الرد: كل القراءات للشبكة الحالية
  const f4 = grouped ? is4g : network === '5G SA' ? () => false : undefined;
  const f5 = grouped ? is5g : network === '5G SA' ? undefined : () => false;
  const sig: Signal = { network };
  if (f4 !== undefined || network !== '5G SA') {
    const b = bandNo(get(list, BAND, f4));
    Object.assign(sig, {
      band: b ? 'B' + b : undefined,
      rsrp: num(get(list, RSRP, f4), -150, -30), rsrq: num(get(list, RSRQ, f4), -40, 0),
      sinr: num(get(list, SINR, f4), -30, 50), rssi: num(get(list, RSSI, f4), -125, -10),
      pci: okId(get(list, PCI, f4)), earfcn: okId(get(list, ARFCN, f4)), cellId: okId(get(list, CELL, f4)),
      tac: okId(get(list, TAC, f4)), dlBandwidth: okId(get(list, DLBW, f4)),
    });
  }
  if (network === '5G SA' || network === '5G NSA') {
    const b = bandNo(get(list, BAND, f5));
    Object.assign(sig, {
      nrBand: b ? 'n' + b : undefined,
      nrRsrp: num(get(list, RSRP, f5), -156, -31), nrRsrq: num(get(list, RSRQ, f5), -43, 20),
      nrSinr: num(get(list, SINR, f5), -30, 50), nrPci: okId(get(list, PCI, f5)), nrArfcn: okId(get(list, ARFCN, f5)),
      nrDlBandwidth: okId(get(list, DLBW, f5)), nrActiveFromStatus: true,
    });
    if (network === '5G SA' && !sig.cellId) sig.cellId = okId(get(list, CELL, f5));
  }
  for (const k of Object.keys(sig) as (keyof Signal)[]) if (sig[k] === undefined) delete sig[k];
  return sig;
}

/** اسم الشركة من network_info / sim_info */
export function qmOperator(list: QmEntry[]): string | undefined {
  return s(get(list, ['Operator', 'Network Operator', 'ISP', 'Carrier', 'Provider', 'operator'])) || undefined;
}
