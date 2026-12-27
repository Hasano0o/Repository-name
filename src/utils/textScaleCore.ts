/**
 * حجم الخط في التطبيق (٢٨ ديسمبر ٢٠٢٦ — طلب حسن: تكبير وتصغير بدون ما تتأثر الأيقونات) — منطق صافي (tests/textScale.test.ts).
 * الأيقونات SVG ما تمر من هنا أصلاً. والرموز المكتوبة كنص (⭐ 🎯 ›) نستثنيها.
 */
export type TextSize = 'small' | 'normal' | 'large' | 'xlarge';
export const TEXT_SIZES: { id: TextSize; k: number; name: string }[] = [
  { id: 'small', k: 0.9, name: 'صغير' }, { id: 'normal', k: 1, name: 'عادي' }, { id: 'large', k: 1.13, name: 'كبير' }, { id: 'xlarge', k: 1.26, name: 'كبير جداً' },
];
export const parseSize = (v: unknown): TextSize => (TEXT_SIZES.some(t => t.id === v) ? (v as TextSize) : 'normal');
export const scaleOf = (id: TextSize) => TEXT_SIZES.find(t => t.id === id)!.k;

/** الصغير ياخذ التكبير كامل، والعناوين أقل، والأرقام الكبيرة (٣٠+) تبقى — هي واضحة أصلاً وتخرب تصميمها. max = maxFontSizeMultiplier للنص */
export function factorFor(size: number, k: number, max?: number | null): number {
  const w = size <= 16 ? 1 : size >= 30 ? 0 : (30 - size) / 14;
  const f = 1 + (k - 1) * w;
  return max != null && max >= 1 && f > max ? max : f;
}
const half = (n: number) => Math.round(n * 2) / 2;
export function scaleText<T extends { fontSize?: any; lineHeight?: any }>(st: T, k: number, max?: number | null): T {
  if (k === 1 || typeof st?.fontSize !== 'number') return st;
  const f = factorFor(st.fontSize, k, max);
  if (f === 1) return st;
  return { ...st, fontSize: half(st.fontSize * f), ...(typeof st.lineHeight === 'number' ? { lineHeight: half(st.lineHeight * f) } : null) };
}
/** نص كله رموز (بدون حرف ولا رقم) = أيقونة */
export function isGlyph(children: any): boolean {
  if (typeof children === 'string') return !!children.trim() && !/[A-Za-z0-9\u0600-\u06FF]/.test(children);
  return Array.isArray(children) && children.length > 0 && children.every(c => c == null || c === false || isGlyph(c));
}
/** أقل تصغير مسموح لما المكان ما يكفي: يرجع لحجمه الأصلي وما ينقص عنه */
export const fitMin = (k: number, own?: number) => (own ?? 1) / Math.max(1, k);
