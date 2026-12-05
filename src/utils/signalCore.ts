/**
 * درجة الإشارة و«اتصالك» — منطق صافي بدون react-native (tests/connScore.test.ts). signal.ts يعيد تصديرها.
 */
type Sig = { rsrp?: number; sinr?: number; nrRsrp?: number; nrSinr?: number };
const clamp = (v: number) => Math.max(0, Math.min(1, v));
export type Level = 'excellent' | 'good' | 'fair' | 'poor' | 'unknown';

type Reading = { rsrp?: number; rsrq?: number; sinr?: number } | null | undefined;

/** درجة الاتصال ٠–١: القوة (RSRP) + النظافة (SINR) + الجودة (RSRQ إن وجدت) — الأضعف يوزن أكثر */
export function signalScore(s?: Reading): number {
  if (!s) return 0;
  const parts: number[] = [];
  if (s.rsrp !== undefined) parts.push(clamp((s.rsrp + 120) / 45));
  if (s.sinr !== undefined) parts.push(clamp((s.sinr + 5) / 25));
  if (s.rsrq !== undefined) parts.push(clamp((s.rsrq + 20) / 12));
  if (!parts.length) return 0;
  const avg = parts.reduce((a, b) => a + b, 0) / parts.length;
  return Math.min(...parts) * 0.6 + avg * 0.4;
}

/** تحويل الدرجة لمستوى — نفس الحدود للرقم (٠–١٠٠) والكلمة */
export function scoreLevel(score: number): Level {
  if (score >= 0.8) return 'excellent';
  if (score >= 0.6) return 'good';
  if (score >= 0.4) return 'fair';
  return 'poor';
}

/** التقييم العام للاتصال أو لأي برج */
export function overallLevel(s?: Reading): Level {
  if (!s || (s.rsrp === undefined && s.sinr === undefined)) return 'unknown';
  return scoreLevel(signalScore(s));
}

/**
 * قراءة «الاتصال» (٥ ديسمبر — أكثر شكوى: الرئيسية تقول ٤٠ من ١٠٠ والاتصال ممتاز داخل صفحة الراوتر):
 * في 5G (NSA/SA) البيانات تمشي على 5G أغلبها ← نقيّم بقراءة 5G، نفس عدّاد صفحة الراوتر.
 * بدون قراءة 5G ← 4G. **كل شاشة تعرض «اتصالك» تستخدم هذي** (الرئيسية، صفحة الراوتر، التفاصيل، المراقبة).
 */
export function connReading(s?: Sig | null): { rsrp?: number; sinr?: number } | null {
  if (!s) return null;
  if (typeof s.nrRsrp === 'number') return { rsrp: s.nrRsrp, sinr: s.nrSinr };
  return { rsrp: s.rsrp, sinr: s.sinr };
}
export const connScore = (s?: Parameters<typeof connReading>[0]) => signalScore(connReading(s));
export const connLevel = (s?: Parameters<typeof connReading>[0]) => overallLevel(connReading(s));

