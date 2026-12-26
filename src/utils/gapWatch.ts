/**
 * كم وقت كان التطبيق متجمّد (العضو طلع منه / قفل الشاشة)؟ الجوال يوقف المؤقتات والطلبات، ولما يرجع تنتهي كل المهل مرة وحدة.
 * auto-revert-1226-221957 (هواوي أندرويد): طلب مهلته ٨ث خلص بعد ٦١ث وقت «نقيس بعد التغيير» ← حسبناها «ما طلعت إشارة»
 * ورجّعنا إعداد شغال. الوقت المتجمّد ما ينحسب من أي مهلة.
 */
export const GAP_MS = 6000;
export interface GapWatch { lost: () => number; stop: () => void }

export function gapWatch(now: () => number = Date.now, every = 1000): GapWatch {
  let last = now(), sum = 0;
  const tick = () => { const t = now(), g = t - last; if (g > GAP_MS) sum += g - every; last = t; };
  const h = setInterval(tick, every);
  // lost() يحسب الفجوة المفتوحة كمان: بعد الرجوع مهلة ثانية ممكن تشتغل قبل نبضتنا
  return { lost: () => { tick(); return sum; }, stop: () => clearInterval(h) };
}
