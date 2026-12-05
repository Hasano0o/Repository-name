/**
 * «شارك قراءتي» — نص وصورة قراءة الراوتر عليها اسم Bandly ورابط التحميل (٥ ديسمبر — تسويق من الأعضاء نفسهم في القروبات).
 * منطق صافي (اختبارات tests/shareReading.test.ts) — الصورة في src/ui/ShareReading.tsx.
 */
export const SHARE_LINKS = {
  site: 'https://bandly.store',
  ios: 'https://apps.apple.com/sa/app/id6819877993',
  android: 'https://play.google.com/store/apps/details?id=com.hasan.bandly',
};

export type ShareSig = {
  band?: string; rsrp?: number; sinr?: number;
  nrBand?: string; nrRsrp?: number; nrSinr?: number;
};
export type ShareRow = { tech: '4G' | '5G'; band: string; rsrp?: number; sinr?: number; verdict: string; level: 0 | 1 | 2 | 3 };

const ok = (n?: number) => typeof n === 'number' && Number.isFinite(n) && n !== 0;

/** نفس حكم بطاقة الإشارة في صفحة الراوتر (rsrpLevel في utils/signal.ts: ‎-80/‎-90/‎-100) عشان الصورة ما تناقض الشاشة. */
export function verdictOf(rsrp?: number): { verdict: string; level: 0 | 1 | 2 | 3 } {
  if (!ok(rsrp)) return { level: 0, verdict: 'ما فيه قراءة' };
  const level = (rsrp! >= -80 ? 3 : rsrp! >= -90 ? 2 : rsrp! >= -100 ? 1 : 0) as 0 | 1 | 2 | 3;
  return { level, verdict: ['ضعيفة', 'متوسطة', 'جيدة', 'ممتازة'][level] };
}

function bandLabel(b: string | undefined, tech: '4G' | '5G'): string {
  const v = (b || '').trim();
  if (!v) return '';
  if (/^[bn]\d+/i.test(v)) return v.replace(/^b/i, 'B').replace(/^n/i, 'n');
  return /^\d+$/.test(v) ? (tech === '5G' ? 'n' : 'B') + v : v;
}

export function shareRows(sig?: ShareSig | null): ShareRow[] {
  if (!sig) return [];
  const rows: ShareRow[] = [];
  if (ok(sig.rsrp)) rows.push({ tech: '4G', band: bandLabel(sig.band, '4G'), rsrp: sig.rsrp, sinr: sig.sinr, ...verdictOf(sig.rsrp) });
  if (ok(sig.nrRsrp)) rows.push({ tech: '5G', band: bandLabel(sig.nrBand, '5G'), rsrp: sig.nrRsrp, sinr: sig.nrSinr, ...verdictOf(sig.nrRsrp) });
  return rows;
}

/** النص اللي يروح مع الصورة (أو لحاله لو الصورة ما انحفظت). */
export function shareText(rows: ShareRow[], carrier?: string): string {
  const lines = ['📶 قراءة راوتري' + (carrier ? ` — ${carrier}` : '')];
  for (const r of rows) {
    const parts = [`${r.tech}${r.band ? ' ' + r.band : ''}`];
    if (ok(r.rsrp)) parts.push(`RSRP ${r.rsrp}`);
    if (typeof r.sinr === 'number' && Number.isFinite(r.sinr)) parts.push(`SINR ${r.sinr}`);
    parts.push(r.verdict);
    lines.push(parts.join(' · '));
  }
  lines.push('', 'قستها بتطبيق Bandly — يثبّت أقوى برج وتردد لراوترك بضغطة:',
    `آيفون: ${SHARE_LINKS.ios}`, `أندرويد: ${SHARE_LINKS.android}`);
  return lines.join('\n');
}
