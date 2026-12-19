/**
 * ZTE U30 Pro / U30 Air — قراءة الإشارة مثل صفحة الراوتر نفسها (ملف عضو ١٩ ديسمبر، LTT طرابلس):
 *   service.js getNetworkInfomation ← cmd=network_information,Lte_ca_status,Nr_ca_status,network_rmcc,network_rmnc,network_lac_code (multi_data)
 *   js/adm/network_info.js ← Lte_bands · Lte_fcn · Lte_pci · Lte_bands_widths (kHz) · lte_rsrp/lte_rsrq/Lte_snr/lte_rssi · Nr_*
 * أسماء MU5001 (lte_band, lte_pci, Z5g_rsrp…) ترجع فاضية هنا ← كان التطبيق يعرض «0 من 100 · غير معروف».
 * قواعد الصفحة: LTE ← 4G بس · ENDC ← الاثنين · SA/5G ← 5G بس · الثانوي بس لو Lte_ca_status / Nr_ca_status = on.
 * ملف صافي — عليه اختبارات (tests/zteU30Net.test.ts).
 */
import type { BatteryInfo, Carrier, Signal } from '../types';

export const U30_NET_FIELDS = ['network_information', 'Lte_ca_status', 'Nr_ca_status', 'network_rmcc', 'network_rmnc', 'network_lac_code', 'network_type'];

type Raw = Record<string, string>;
const txt = (v?: string) => { const t = (v ?? '').trim(); return t && t !== '--' && t !== 'null' ? t : undefined; };
const val = (v?: string) => { const t = txt(v); const n = t === undefined ? NaN : Number(t); return Number.isFinite(n) && n !== -32768 ? n : undefined; };
/** signalFormat في util.js: الموجب ينعرض بالسالب، و-32768 = ما فيه قراءة */
const dbm = (v?: string) => { const n = val(v); return n === undefined || n === 0 ? undefined : n > 0 ? -n : n; };
const rsrqOf = (v?: string) => { const n = val(v); return n !== undefined && n < 0 ? n : undefined; };
const bandOf = (v?: string) => { const n = parseInt((v ?? '').replace(/^\D+/, ''), 10); return n > 0 ? n : undefined; };
/** الصفحة تقسم العرض على ١٠٠٠ (kHz ← MHz) */
const mhz = (v?: string) => { const n = val(v); return n !== undefined && n > 0 ? n / 1000 : undefined; };
/** قناة 5G/4G: الصفر = فاضي */
const chan = (v?: string) => { const n = val(v); return n !== undefined && n > 0 ? String(n) : undefined; };
const list = (v?: string) => (txt(v) ?? '').split(',').map(x => x.trim());

/** الحقول مسطّحة في الرد؛ ولو فيرموير حطّها داخل network_information نفكّها */
export function u30Flat(r: Raw): Raw {
  const inner = txt(r.network_information);
  if (!inner || !inner.startsWith('{')) return r;
  try {
    const j = JSON.parse(inner) as Record<string, unknown>;
    const out: Raw = { ...r };
    for (const k of Object.keys(j)) if (j[k] !== null && typeof j[k] !== 'object') out[k] = String(j[k]);
    return out;
  } catch { return r; }
}

const modeOf = (type?: string) => {
  const t = (type ?? '').trim().toUpperCase();
  if (/^(SA|5G|NR5G-SA)$/.test(t)) return { lte: false, nr: true };
  if (t === 'ENDC') return { lte: true, nr: true };
  if (/^(LTE|4G|EHRPD)/.test(t)) return { lte: true, nr: false };
  return { lte: false, nr: false };
};

export function u30Carriers(raw: Raw): Carrier[] {
  const r = u30Flat(raw);
  const m = modeOf(r.network_type);
  const out: Carrier[] = [];
  const add = (tech: 'LTE' | 'NR', main: Omit<Carrier, 'tech' | 'role' | 'band'>, band: number | undefined, ca: string | undefined,
    bands?: string, widths?: string, pcis?: string, chans?: string) => {
    if (!band) return;
    out.push({ tech, role: out.length ? 'SCC' : 'PCC', band, ...main });
    if ((ca ?? '').trim() !== 'on' || !txt(bands)) return;
    const [w, p, c] = [list(widths), list(pcis), list(chans)];
    list(bands).forEach((b, i) => {
      const n = bandOf(b);
      if (n) out.push({ tech, role: 'SCC', band: n, arfcn: chan(c[i]), pci: txt(p[i]), bandwidth: mhz(w[i]) });
    });
  };
  if (m.lte) {
    add('LTE', { arfcn: chan(r.Lte_fcn), pci: txt(r.Lte_pci), bandwidth: mhz(r.Lte_bands_widths), rsrp: dbm(r.lte_rsrp), rsrq: rsrqOf(r.lte_rsrq), sinr: val(r.Lte_snr) },
      bandOf(r.Lte_bands), r.Lte_ca_status, r.Lte_s_cell_bands, r.Lte_s_cell_bands_widths, r.lte_pci_scc, r.lte_fcn_scc);
  }
  if (m.nr) {
    add('NR', { arfcn: chan(r.Nr_fcn), pci: txt(r.Nr_pci), bandwidth: mhz(r.Nr_band_widths), rsrp: dbm(r.nr_rsrp) ?? dbm(r.Nr_signal_strength), rsrq: rsrqOf(r.nr_rsrq), sinr: val(r.Nr_snr) },
      bandOf(r.Nr_bands), r.Nr_ca_status, r.Nr_s_cell_bands, r.Nr_s_cell_bands_widths, r.nr_pci_scc, r.nr_fcn_scc);
  }
  return out;
}

/** null = الرد ما فيه أي قراءة (فيرموير ثاني) ← الدرايفر يكمّل بالأسماء القديمة */
export function u30Signal(raw: Raw): Signal | null {
  const r = u30Flat(raw);
  const ca = u30Carriers(r);
  if (!ca.length) return null;
  const lte = ca.filter(c => c.tech === 'LTE');
  const nr = ca.find(c => c.tech === 'NR');
  const p = lte[0];
  // نفس صيغة الدمج اللي تقراها الواجهة: "20MHz@3350(B7) + 10MHz@6300(B20)"
  const band = lte.map(c => `${c.bandwidth ? c.bandwidth + 'MHz' : ''}${c.arfcn ? '@' + c.arfcn : ''}(B${c.band})`).join(' + ');
  return {
    network: txt(r.network_type),
    band: band || undefined,
    cellId: p ? chan(r.Lte_cell_id) : undefined,
    tac: txt(r.network_lac_code),
    pci: p?.pci, earfcn: p?.arfcn, dlBandwidth: p?.bandwidth ? String(p.bandwidth) : undefined,
    rsrp: p?.rsrp, rsrq: p?.rsrq, sinr: p?.sinr, rssi: p ? dbm(r.lte_rssi) : undefined,
    nrBand: nr ? 'n' + nr.band : undefined, nrPci: nr?.pci, nrArfcn: nr?.arfcn,
    nrDlBandwidth: nr?.bandwidth ? String(nr.bandwidth) : undefined,
    nrRsrp: nr?.rsrp, nrRsrq: nr?.rsrq, nrSinr: nr?.sinr,
  };
}

/** للتقرير: الأسماء والقيم بدون رقم الخلية/المنطقة (مكان العضو) */
export function u30NetBrief(raw: Raw): string {
  const r = u30Flat(raw);
  return Object.keys(r).filter(k => !/cell_id|lac|network_information/i.test(k) && txt(r[k])).map(k => `${k}=${r[k]}`).join(' ').slice(0, 600);
}

/** service.js: battery_vol_percent = النسبة · battery_charging = "1" يشحن */
export function u30Battery(r: Raw): BatteryInfo | null {
  const p = val(r.battery_vol_percent);
  if (p === undefined || p < 0 || p > 100) return null;
  return { percent: Math.round(p), charging: (r.battery_charging ?? '').trim() === '1' && p < 100 };
}
