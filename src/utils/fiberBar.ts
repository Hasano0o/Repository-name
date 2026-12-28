/**
 * شريط الإشارة الضوئية (صفحة الفايبر — تصميم حسن ١٥ نوفمبر): من اليسار ضعيف ← لليمين قوي.
 * المناطق من صفحة الجهاز نفسها: أقل من −27 عطل · −27 إلى −24 مقبول · −24 إلى −8 ممتاز · فوق −8 قوي زيادة.
 * صافي (ينختبر).
 */
export const FIBER_MIN = -32;
export const FIBER_MAX = -4;
export const FIBER_ZONES: { from: number; to: number; tone: 'poor' | 'fair' | 'good' }[] = [
  { from: FIBER_MIN, to: -27, tone: 'poor' },
  { from: -27, to: -24, tone: 'fair' },
  { from: -24, to: -8, tone: 'good' },
  { from: -8, to: FIBER_MAX, tone: 'fair' },
];
/** مكان المؤشر ٠–١ */
export function fiberPos(rx: number): number {
  return Math.max(0, Math.min(1, (rx - FIBER_MIN) / (FIBER_MAX - FIBER_MIN)));
}
/** «منذ دقيقة» */
export function fiberAgo(at: number | undefined, now = Date.now()): string {
  if (!at) return '—';
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 45) return 'الحين';
  const m = Math.round(s / 60);
  if (m < 60) return m <= 1 ? 'منذ دقيقة' : m === 2 ? 'منذ دقيقتين' : `منذ ${m} دقيقة`;
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? 'منذ ساعة' : h === 2 ? 'منذ ساعتين' : `منذ ${h} ساعة`;
  const d = Math.round(h / 24);
  return d === 1 ? 'منذ يوم' : d === 2 ? 'منذ يومين' : `منذ ${d} أيام`;
}

/**
 * نقاط خط «آخر القراءات» ٠–١ (x = الترتيب، y = ٠ فوق/أقوى). المدى ٣ dB على الأقل عشان تذبذب عُشر ما يبان نزول،
 * والمعتاد داخل المدى. أقل من قراءتين ← null.
 */
export function fiberLine(rx: number[], usual?: number): { pts: { x: number; y: number }[]; usualY?: number; min: number; max: number } | null {
  if (rx.length < 2) return null;
  const all = usual === undefined ? rx : [...rx, usual];
  let min = Math.min(...all), max = Math.max(...all);
  if (max - min < 3) { const c = (max + min) / 2; min = c - 1.5; max = c + 1.5; }
  const y = (v: number) => (max - v) / (max - min);
  return { pts: rx.map((v, i) => ({ x: i / (rx.length - 1), y: y(v) })), usualY: usual === undefined ? undefined : y(usual), min, max };
}

/**
 * العدّاد (تصميم حسن ٢٨ ديسمبر): أربع درجات بنفس حدود fiberLevel، وكل درجة ربع القوس — عشان الإبرة ولونها ما يخالفون الكلمة.
 * الأرقام للألياف (−8 إلى −27)، مو أرقام إشارة الجوال.
 */
export const FIBER_STEPS = [-32, -27, -24, -20, -8] as const;
/** مكان المؤشر على القوس ٠–١ (٠ أحمر · ١ أخضر) */
export function gaugePos(rx: number): number {
  const S = FIBER_STEPS;
  if (rx <= S[0]) return 0;
  for (let i = 1; i < S.length; i++) if (rx <= S[i]) return (i - 1 + (rx - S[i - 1]) / (S[i] - S[i - 1])) / 4;
  return 1;
}
/** محور «آخر القراءات»: أرقام صحيحة تحيط بالقراءات والمعتاد، ٤ خطوات، ومدى ٤ dB على الأقل */
export function fiberAxis(rx: number[], usual?: number): { min: number; max: number; ticks: number[] } | null {
  const all = (usual === undefined ? rx : [...rx, usual]).filter(Number.isFinite);
  if (!all.length) return null;
  const lo = Math.min(...all), hi = Math.max(...all);
  const step = Math.max(1, Math.ceil((Math.ceil(hi) - Math.floor(lo)) / 4));
  const max = Math.min(Math.ceil(hi) + Math.max(0, Math.floor((step * 4 - (Math.ceil(hi) - Math.floor(lo))) / 2)), Math.floor(lo) + step * 4);
  return { min: max - step * 4, max, ticks: [0, 1, 2, 3, 4].map(i => max - step * i) };
}
