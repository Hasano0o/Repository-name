/**
 * «وزن الإشارة المتقدم» — منطق القياسات المحفوظة (صافي، tests/measureCore.test.ts).
 */
import type { Signal } from '../drivers/types';

export interface TechRead { rsrp?: number; rsrq?: number; sinr?: number; rssi?: number; rssiCalc?: boolean; band?: string; ch?: string; pci?: string; cell?: string; tac?: string; width?: string }
export interface Measure { id: string; at: number; place: string; router: string; operator?: string; lte?: TechRead; nr?: TechRead }

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * RSSI محسوب من تعريف المواصفة: RSRQ = N × RSRP ÷ RSSI ← RSSI = RSRP − RSRQ + 10·log10(N).
 * N = عدد الـ RB: في 4G من عرض القناة، وفي 5G عرض إشارة المزامنة (SSB) = ٢٠.
 */
export function calcRssi(rsrp?: number, rsrq?: number, rb?: number): number | undefined {
  if (!num(rsrp) || !num(rsrq) || !num(rb) || rb <= 0) return undefined;
  return Math.round(rsrp - rsrq + 10 * Math.log10(rb));
}
const LTE_RB: Record<string, number> = { '1.4': 6, '3': 15, '5': 25, '10': 50, '15': 75, '20': 100 };
const lteRb = (bw?: string) => LTE_RB[String(bw ?? '').match(/\d+(\.\d+)?/)?.[0] ?? ''];

const has = (t: TechRead) => num(t.rsrp) || num(t.sinr) || num(t.rsrq);
const clean = (v?: string) => { const s = String(v ?? '').trim(); return s && s !== '0' && !/^(-+|—|n\/?a|unknown)$/i.test(s) ? s : undefined; };

export function lteOf(s?: Signal | null): TechRead | undefined {
  if (!s) return undefined;
  const given = num(s.rssi);
  const rssi = given ? s.rssi : calcRssi(s.rsrp, s.rsrq, lteRb(s.dlBandwidth));
  const t: TechRead = { rsrp: s.rsrp, rsrq: s.rsrq, sinr: s.sinr, rssi, rssiCalc: !given && rssi !== undefined,
    band: clean(s.band), ch: clean(s.earfcn), pci: clean(s.pci), cell: clean(s.cellId), tac: clean(s.tac), width: clean(s.dlBandwidth) };
  return has(t) ? t : undefined;
}
export function nrOf(s?: Signal | null): TechRead | undefined {
  if (!s) return undefined;
  const rssi = calcRssi(s.nrRsrp, s.nrRsrq, 20);
  // في SA (ما فيه 4G) رقم الخلية والمنطقة حق 5G. في NSA هم حق 4G ← ما نكتبهم هنا
  const sa = !num(s.rsrp);
  const t: TechRead = { rsrp: s.nrRsrp, rsrq: s.nrRsrq, sinr: s.nrSinr, rssi, rssiCalc: rssi !== undefined,
    band: clean(s.nrBand), ch: clean(s.nrArfcn), pci: clean(s.nrPci), cell: sa ? clean(s.cellId) : undefined, tac: sa ? clean(s.tac) : undefined, width: clean(s.nrDlBandwidth) };
  return has(t) ? t : undefined;
}

export interface DiffRow { key: string; label: string; unit: string; a?: number; b?: number; d?: number; better?: boolean }
/** قبل (a) وبعد (b) — أعلى = أحسن في القيم الأربع */
export function compare(a?: TechRead, b?: TechRead): DiffRow[] {
  const rows: [keyof TechRead, string, string][] = [['rsrp', 'RSRP', 'dBm'], ['rsrq', 'RSRQ', 'dB'], ['sinr', 'SINR', 'dB'], ['rssi', 'RSSI', 'dBm']];
  return rows.map(([k, label, unit]) => {
    const x = a?.[k] as number | undefined, y = b?.[k] as number | undefined;
    const d = num(x) && num(y) ? Math.round((y - x) * 10) / 10 : undefined;
    return { key: String(k), label, unit, a: x, b: y, d, better: d === undefined || Math.abs(d) < 1 ? undefined : d > 0 };
  }).filter(r => r.a !== undefined || r.b !== undefined);
}

const line = (name: string, t?: TechRead) => !t ? [] : [
  `${name}${t.band ? ` · ${t.band}` : ''}`,
  [num(t.rsrp) && `RSRP ${t.rsrp} dBm`, num(t.sinr) && `SINR ${t.sinr} dB`, num(t.rsrq) && `RSRQ ${t.rsrq} dB`].filter(Boolean).join(' | '),
  [t.pci && `PCI ${t.pci}`, t.ch && `CH ${t.ch}`].filter(Boolean).join(' | '),
].filter(Boolean) as string[];

/** نص الواتساب للعميل */
export function measureText(m: Measure, word: string, tech?: string, note?: string): string {
  return [
    '📶 تقرير قياس الإشارة', `النتيجة: ${word}`,
    m.place && `الموقع: ${m.place}`, m.operator && `الشركة: ${m.operator}`, '',
    ...line('5G', m.nr), m.nr && m.lte ? '' : null, ...line('4G', m.lte),
    note ? `\nملاحظة: ${note}` : null, tech ? `\nالفني: ${tech}` : null, '\nتم القياس بتطبيق Bandly — bandly.store',
  ].filter((x): x is string => typeof x === 'string').join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** الأحدث أول، وآخر ٦٠ بس */
export const MAX_MEASURES = 60;
export const pushMeasure = (list: Measure[], m: Measure) => [m, ...list.filter(x => x.id !== m.id)].slice(0, MAX_MEASURES);
