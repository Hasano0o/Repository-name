/**
 * «كاشف تقييد السرعة» (١٩ ديسمبر — طلب حسن، FUP الاستخدام العادل) — صافي، tests/fupCore.test.ts.
 * ما فيه أحد غير الشركة يعرف ١٠٠٪، فنجمع أدلة:
 *   ١) السرعة أقل بكثير من المعتاد عندك (أو من اللي تسمح فيه إشارتك)
 *   ٢) ثابتة كأنها خط مستقيم — الزحمة تطلع وتنزل، والتقييد سقف ثابت
 *   ٣) نفس الرقم بالضبط في وقت ثاني (بعد ٣ ساعات+) — الزحمة تتغيّر بالوقت، والسقف لا
 * «غالباً مقيّدة» ما نقولها إلا بالثلاثة.
 */
export interface FupLog { at: number; down: number; cv: number; flat: boolean; verdict: FupVerdict }
export type FupVerdict = 'clear' | 'likely' | 'maybe' | 'busy' | 'signal' | 'home' | 'unsure';
export interface FupInput {
  down: number; rates: number[]; now: number; log: FupLog[];
  /** سرعات قديمة لنفس الراوتر (ميقابت) */
  past: number[];
  /** المتوقع من الإشارة (loadProbe.expectedMbps) */
  expected?: number;
  /** الراوتر يحمّل لأجهزة ثانية (ميقابت) قبل الفحص */
  othersMbps?: number;
}
export interface FupResult { verdict: FupVerdict; title: string; why: string; steps: string[]; cv: number; flat: boolean; usual?: number }

export const FLAT_CV = 0.12;
const REPEAT_GAP = 3 * 3600_000;
const REPEAT_TOL = 0.15;

/** التذبذب النسبي (الانحراف ÷ المتوسط) */
export function cvOf(rates: number[]): number {
  if (rates.length < 4) return 1;
  const m = rates.reduce((a, b) => a + b, 0) / rates.length;
  if (m <= 0) return 1;
  return Math.sqrt(rates.reduce((a, b) => a + (b - m) ** 2, 0) / rates.length) / m;
}
/** المعتاد: وسيط أعلى نصف القياسات القديمة (٣ قياسات على الأقل) */
export function usualMbps(past: number[]): number | undefined {
  const v = past.filter(x => Number.isFinite(x) && x > 0).sort((a, b) => b - a);
  if (v.length < 3) return undefined;
  const top = v.slice(0, Math.ceil(v.length / 2));
  return top[Math.floor(top.length / 2)];
}

export function judgeFup(i: FupInput): FupResult {
  const cv = cvOf(i.rates), flat = cv <= FLAT_CV, usual = usualMbps(i.past);
  const r = (verdict: FupVerdict, title: string, why: string, steps: string[] = []): FupResult => ({ verdict, title, why, steps, cv, flat, usual });
  if ((i.othersMbps ?? 0) > Math.max(2, i.down * 0.5)) {
    return r('home', 'فيه جهاز ثاني يحمّل الحين', 'السرعة مقسومة بينك وبين أجهزة ثانية في البيت، فالنتيجة ما تنفع.', ['وقّف التحميل في الأجهزة الثانية وأعد الفحص']);
  }
  // المرجع: المعتاد عندك أولى من حساب الإشارة
  const ref = usual ?? (i.expected !== undefined ? i.expected * 0.4 : undefined);
  if (i.expected !== undefined && i.expected < 8 && i.down < 10) {
    return r('signal', 'البطء من الإشارة', 'إشارتك الحين ما تسمح بسرعة أعلى، وهذا مو تقييد من الشركة.', ['حسّن مكان الراوتر أو وجّه الأنتنا، ثم أعد الفحص']);
  }
  if (ref === undefined) {
    return i.down >= 25
      ? r('clear', 'ما فيه علامة تقييد', 'السرعة جيدة.')
      : r('unsure', 'نحتاج قياسات أكثر', 'ما عندنا سرعتك المعتادة عشان نقارن.', ['أعد الفحص في أوقات مختلفة، وبعد ٣ قياسات نعرف المعتاد عندك']);
  }
  const ratio = i.down / ref;
  if (ratio >= 0.5) return r('clear', 'ما فيه علامة تقييد', usual ? 'سرعتك قريبة من المعتاد عندك.' : 'سرعتك معقولة لإشارتك.');
  if (ratio < 0.25 && flat) {
    const same = i.log.some(l => l.flat && i.now - l.at >= REPEAT_GAP && Math.abs(l.down - i.down) <= i.down * REPEAT_TOL);
    if (same) {
      return r('likely', 'غالباً سرعتك مقيّدة', 'السرعة نازلة كثير عن المعتاد، وثابتة على نفس الرقم في أكثر من وقت. الزحمة تتغيّر، والتقييد يبقى ثابت.',
        ['شوف استهلاكك: غالباً تعدّيت حد الاستخدام العادل في باقتك', 'اسأل الشركة: «هل خطي عليه تقييد سرعة؟ ومتى يتجدد؟»', 'تغيير البرج أو الآي بي غالباً ما يفيد في هالحالة']);
    }
    return r('maybe', 'احتمال تقييد', 'السرعة نازلة كثير وثابتة كأن لها سقف. نحتاج قياس ثاني في وقت مختلف عشان نتأكد.', ['أعد الفحص بعد ٣ ساعات أو أكثر. لو طلع نفس الرقم فهو غالباً تقييد']);
  }
  if (ratio < 0.25) return r('busy', 'أقرب لزحمة البرج', 'السرعة نازلة بس تطلع وتنزل، وهذا شكل الزحمة مو التقييد.', ['جرّب وقت ثاني مثل الفجر، أو برج ثاني من شاشة الأبراج']);
  return r('unsure', 'أبطأ من المعتاد شوي', 'الفرق ما يكفي عشان نقول إنه تقييد.', ['أعد الفحص في وقت ثاني']);
}
