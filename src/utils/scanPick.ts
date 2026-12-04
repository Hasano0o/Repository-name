/**
 * «إضافة راوتر» لقت أكثر من جهاز (٤ ديسمبر — أغلب أعضاء حسن: شريحة في أنتينا «ماكس سيقنال» (WIS على 192.168.225.1)
 * وراها راوتر واي فاي): الأنتينا/راوتر الشريحة أولى لأن الإشارة والترددات فيه، والثاني يطلع خيار.
 */
export interface ScanHit { host: string; label: string; cell: boolean }
/** عناوين تنمسح مع المشهورة في أول جولة: هواوي واي فاي + أنتينات Quectel (ماكس سيقنال / WIS / صحون 5G) */
export const FIRST_EXTRA = ['192.168.3.1', '192.168.225.1'];

export function pickScan(hits: ScanHit[]): { main: ScanHit; other?: ScanHit } | null {
  if (!hits.length) return null;
  const main = hits.find(h => h.cell) ?? hits[0];
  const other = hits.find(h => h !== main && h.cell !== main.cell);
  return { main, other };
}
