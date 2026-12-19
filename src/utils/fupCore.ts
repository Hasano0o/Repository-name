/**
 * «كاشف تقييد السرعة» (١٩ ديسمبر — طلب حسن، FUP الاستخدام العادل) — صافي، tests/fupCore.test.ts.
 * ما فيه أحد غير الشركة يعرف ١٠٠٪، فنجمع أدلة:
 *   ١) السرعة أقل بكثير من المعتاد عندك (أو من اللي تسمح فيه إشارتك)
 *   ٢) ثابتة كأنها خط مستقيم — الزحمة تطلع وتنزل، والتقييد سقف ثابت
 *   ٣) نفس الرقم بالضبط في وقت ثاني (بعد ٣ ساعات+) — الزحمة تتغيّر بالوقت، والسقف لا
 * «غالباً مقيّدة» ما نقولها إلا بالثلاثة.
 * «زحمة البرج» ما نقولها إلا لو نعرف المعتاد (٣ قياسات): المتوقع من الإشارة رقم نظري عالي (حسن ١٩ ديسمبر: 49 ← «زحمة» بالغلط).
 */
export interface FupLog { at: number; /** المتوسط والقمة — للعرض */ avg?: number; peak?: number; down: number; cv: number; flat: boolean; verdict: FupVerdict }
export type FupVerdict = 'clear' | 'likely' | 'maybe' | 'busy' | 'signal' | 'home' | 'unsure' | 'swing';
export interface FupInput {
  /** السرعة اللي يثبت عليها الخط (مثل شاشة السرعة) — نقارنها بالمعتاد */
  down: number;
  /** متوسط الفحص وأعلى ثانية */
  avg?: number; peak?: number;
  rates: number[]; now: number; log: FupLog[];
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
/** القمة ÷ المتوسط: فوقها ما فيه سقف ثابت */
export const SWING = 1.8;
/** آخر ٤ ثواني ثابتة ← الخط استقر على رقم، حتى لو البداية أسرع */
const SETTLED_CV = 0.18;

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
  const fewRates = i.rates.length < 4;
  const avg = i.avg ?? i.down;
  // ما نقولها لو السرعة ثابتة بعد البداية: بعض الشركات تعطي دفعة سريعة أول ثواني ثم تقفل السقف
  const tail = i.rates.slice(-4), settled = !fewRates && cvOf(tail) <= SETTLED_CV;
  const burst = settled && !flat && (i.peak ?? 0) >= SWING * (tail.reduce((a, b) => a + b, 0) / tail.length);
  const swings = !settled && !fewRates && !flat && i.peak !== undefined && avg > 0 && i.peak >= avg * SWING;
  const swing = () => r('swing', 'ما فيه علامة تقييد، والسرعة متذبذبة', 'وصلت لسرعة أعلى بكثير من المتوسط، فما فيه سقف ثابت على خطك. التذبذب غالباً من الإشارة أو الضغط على البرج.',
    ['قرّب جوالك من الراوتر وأعد الفحص', 'جرّب وقت ثاني وقارن المتوسط']);
  const burstR = () => r('unsure', 'بدت سريعة ثم نزلت وثبتت', 'ممكن يكون سقف من الشركة، وممكن ضغط على البرج. فحص واحد ما يفرّق بينهم.',
    ['أعد الفحص بعد ٣ ساعات أو أكثر. لو ثبتت على نفس الرقم فالتقييد أقرب']);
  // المرجع: المعتاد عندك أولى من حساب الإشارة
  const ref = usual ?? (i.expected !== undefined ? i.expected * 0.4 : undefined);
  if (i.expected !== undefined && i.expected < 8 && i.down < 10) {
    return r('signal', 'البطء من الإشارة', 'إشارتك الحين ما تسمح بسرعة أعلى، وهذا مو تقييد من الشركة.', ['حسّن مكان الراوتر أو وجّه الأنتنا، ثم أعد الفحص']);
  }
  if (ref === undefined) {
    if (i.down < 25 && swings) return swing();
    if (i.down < 25 && burst) return burstR();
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
  // نعرف المعتاد وحتى القمة بعيدة عنه ← زحمة أوضح من «متذبذبة»
  const farPeak = usual !== undefined && ratio < 0.25 && (i.peak ?? 0) < usual * 0.5;
  if (swings && !farPeak) return swing();
  if (burst) return burstR();
  if (usual === undefined) {
    return r('unsure', 'نحتاج قياسات أكثر', 'السرعة أقل من اللي تسمح فيه إشارتك على الورق، وهذا وحده ما يكفي. ما عندنا سرعتك المعتادة عشان نقارن.', ['أعد الفحص في أوقات مختلفة، وبعد ٣ قياسات نعرف المعتاد عندك']);
  }
  if (ratio < 0.25 && !fewRates) return r('busy', 'أقرب لزحمة البرج', 'السرعة نازلة بس تطلع وتنزل، وهذا شكل الزحمة مو التقييد.', ['جرّب وقت ثاني مثل الفجر، أو برج ثاني من شاشة الأبراج']);
  return r('unsure', 'أبطأ من المعتاد شوي', 'الفرق ما يكفي عشان نقول إنه تقييد.', ['أعد الفحص في وقت ثاني']);
}
