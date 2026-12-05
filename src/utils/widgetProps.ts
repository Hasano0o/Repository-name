/**
 * بيانات ويدجت «إشارة راوترك» (البناء ١.١.٣) — منطق صافي (tests/widgetProps.test.ts).
 * نفس حكم الإشارة في صفحة الراوتر وصورة «شارك قراءتي» (shareRows).
 */
import { shareRows, ShareSig } from './shareReading';

export type WidgetProps = {
  name: string; carrier: string; tech: string; band: string;
  rsrp: string; sinr: string; verdict: string; level: number; at: string; empty: boolean;
};

/** ٣:٠٧ م — بدون Intl (Hermes) */
export function clockAr(d: Date): string {
  const h = d.getHours(), m = d.getMinutes();
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${h < 12 ? 'ص' : 'م'}`;
}

export function widgetProps(sig: ShareSig | null | undefined, name: string, carrier: string | undefined, now: Date): WidgetProps | null {
  const rows = shareRows(sig);
  if (!rows.length) return null;
  const main = rows[0];
  return {
    name: (name || 'راوتري').slice(0, 24),
    carrier: (carrier || '').slice(0, 18),
    tech: rows.map(r => r.tech).join('+'),
    band: rows.map(r => r.band).filter(Boolean).join(' + '),
    rsrp: String(main.rsrp),
    sinr: typeof main.sinr === 'number' && Number.isFinite(main.sinr) ? String(main.sinr) : '—',
    verdict: `إشارة ${main.verdict}`,
    level: main.level,
    at: `آخر قراءة ${clockAr(now)}`,
    empty: false,
  };
}

/** نكتب للويدجت لو تغيّر شي يبان، أو مرّت ١٠ دقايق (عشان «آخر قراءة» يتحدث) */
export function widgetChanged(prev: WidgetProps | null, next: WidgetProps, prevAt: number, now: number): boolean {
  if (!prev) return true;
  if (now - prevAt >= 10 * 60_000) return true;
  return prev.rsrp !== next.rsrp || prev.band !== next.band || prev.verdict !== next.verdict || prev.carrier !== next.carrier || prev.name !== next.name;
}
