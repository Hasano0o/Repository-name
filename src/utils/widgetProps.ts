/**
 * بيانات ويدجتات «إشارة راوترك» (البناء ١.١.٣ — تصميم حسن ٥ ديسمبر: شريط · بطاقة كبيرة · 4G/5G · تفاصيل متقدمة).
 * منطق صافي (tests/widgetProps.test.ts). نفس حكم الإشارة في صفحة الراوتر (shareRows).
 */
import { shareRows, ShareSig, ShareRow } from './shareReading';

export type WRow = { band: string; rsrp: number; sinr: number | null; rsrq: number | null; level: number; verdict: string; pos: number };
export type WBand = { label: string; kind: 'p' | 's' | 'n' };
export type WidgetProps = {
  id: string; name: string; carrier: string; at: string; empty: boolean; connected: boolean;
  tech: string; rsrp: string; level: number; verdict: string; pos: number;
  r4: WRow | null; r5: WRow | null; bands: WBand[]; temp: number | null;
};
export type WidgetSig = ShareSig & { rsrq?: number; nrRsrq?: number };
export type WidgetCarrier = { tech: 'LTE' | 'NR'; band: number; role: 'PCC' | 'SCC' };

/** ٣:٠٧ م — بدون Intl (Hermes) */
export function clockAr(d: Date): string {
  const h = d.getHours(), m = d.getMinutes();
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${h < 12 ? 'ص' : 'م'}`;
}

/** مكان المؤشر على شريط الإشارة: ‎-120 = ٠ · ‎-70 = ١ */
export const barPos = (rsrp: number) => Math.max(0, Math.min(1, (rsrp + 120) / 50));
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function row(r: ShareRow | undefined, rsrq: unknown): WRow | null {
  if (!r || typeof r.rsrp !== 'number') return null;
  return { band: r.band, rsrp: r.rsrp, sinr: num(r.sinr), rsrq: num(rsrq), level: r.level, verdict: `إشارة ${r.verdict}`, pos: barPos(r.rsrp) };
}

/** شرائح الترددات: الأساسي ثم الثانوي (4G) ثم 5G — ٣ بالكثير (تصميم حسن: B20 · B3 · n78) */
export function widgetBands(sig: WidgetSig | null | undefined, carriers?: WidgetCarrier[] | null): WBand[] {
  const out: WBand[] = [];
  const add = (label: string, kind: WBand['kind']) => { if (label && !out.some(b => b.label === label)) out.push({ label, kind }); };
  if (carriers && carriers.length) {
    for (const c of carriers.filter(c => c.tech === 'LTE' && c.role === 'PCC')) add(`B${c.band}`, 'p');
    for (const c of carriers.filter(c => c.tech === 'LTE' && c.role === 'SCC')) add(`B${c.band}`, 's');
    for (const c of carriers.filter(c => c.tech === 'NR')) add(`n${c.band}`, 'n');
  } else {
    const rows = shareRows(sig);
    for (const r of rows) add(r.band, r.tech === '5G' ? 'n' : 'p');
  }
  return out.slice(0, 3);
}

export function widgetProps(
  sig: WidgetSig | null | undefined,
  o: { id: string; name: string; carrier?: string | null; carriers?: WidgetCarrier[] | null; temp?: number | null; connected?: boolean },
  now: Date,
): WidgetProps | null {
  const rows = shareRows(sig);
  if (!rows.length) return null;
  const r4 = row(rows.find(r => r.tech === '4G'), sig?.rsrq);
  const r5 = row(rows.find(r => r.tech === '5G'), sig?.nrRsrq);
  const main = (r4 ?? r5)!;
  return {
    id: o.id,
    name: (o.name || 'راوتري').slice(0, 24),
    carrier: (o.carrier || '').slice(0, 18),
    at: clockAr(now),
    empty: false,
    connected: o.connected !== false,
    tech: r4 && r5 ? '4G / 5G' : r5 ? '5G' : '4G',
    rsrp: String(main.rsrp),
    level: main.level,
    verdict: main.verdict,
    pos: main.pos,
    r4, r5,
    bands: widgetBands(sig, o.carriers),
    temp: typeof o.temp === 'number' && o.temp > 0 ? Math.round(o.temp) : null,
  };
}

/** نكتب للويدجت لو تغيّر شي يبان، أو مرّت ١٠ دقايق (عشان الوقت يتحدث) */
export function widgetChanged(prev: WidgetProps | null, next: WidgetProps, prevAt: number, now: number): boolean {
  if (!prev) return true;
  if (now - prevAt >= 10 * 60_000) return true;
  const key = (p: WidgetProps) => JSON.stringify([p.id, p.name, p.carrier, p.r4, p.r5, p.bands, p.temp, p.connected]);
  return key(prev) !== key(next);
}
