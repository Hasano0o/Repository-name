/**
 * لقطة إعدادات القفل قبل أي تجربة (ترددات، أبراج، قنوات، وضع الشبكة) — عشان الإرجاع
 * يرجّع اللي كان على الراوتر **بالضبط** بدل تخمين («فك» أو «تلقائي»).
 *
 * كل درايفر يحفظ بياناته الخام في data (شكلها يخصه)، والإرجاع يكتبها ويقرأ بعدها ويقارن.
 * لو بقى فرق، يرمي خطأ فيه قائمة الأشياء اللي ما رجعت (mismatch) — ما ندّعي نجاح.
 *
 * ملف صافي بدون react-native — عشان الاختبارات تشتغل في Node.
 */
export interface LockSnapshot {
  /** رقم الدرايفر اللي قرأها (huawei / zte) — الإرجاع يرفض لقطة من نوع ثاني */
  driver: string;
  /** وقت القراءة (ms) */
  at: number;
  /** وصف مختصر للمستخدم: «4G: B1+B3 · 5G: تلقائي · 4G + 5G» */
  summary: string;
  /** البيانات الخام — يفهمها الدرايفر نفسه بس */
  data: unknown;
  /** فيه قفل ممكن يكون شغّال وما قدرنا نقرأه (السبب جاهز للعرض) ← ما نقول «تلقائي» */
  unread?: string;
}

export interface RestoreMismatchError extends Error {
  /** الأشياء اللي ما رجعت كما كانت (بالعربي، جاهزة للعرض) */
  mismatch: string[];
}

/** الكتابة انقبلت بس القراءة بعدها تختلف عن اللقطة */
export function restoreMismatch(items: string[]): RestoreMismatchError {
  const e = new Error(`ما رجع كل شي كما كان: ${items.join('، ')}`) as RestoreMismatchError;
  e.mismatch = items;
  return e;
}

/** قائمة اللي ما رجع — أو null لو الخطأ مو من نوع «ما تطابق» */
export function mismatchOf(e: unknown): string[] | null {
  const m = e && typeof e === 'object' ? (e as any).mismatch : undefined;
  return Array.isArray(m) ? m : null;
}

/** أقصى وقت ننتظر فيه الخدمة بعد إرجاع متحقق منه، قبل ما نفك كل شي (حسب نوع الراوتر) */
export const SETTLE_MS: Record<string, number> = {
  'huawei-lte': 2 * 60_000,
  zte: 2 * 60_000,
};
/**
 * قرار البرج (حسن ٢٧ ديسمبر): البرج عنده ٢٠ث يتصل، وإلا نفكه — كانت دقيقتين للاتصال ودقيقتين للإرجاع.
 * سجلات هواوي ٢٦–٢٧ ديسمبر: اللي يمسك يتصل خلال ثواني (٧–١٥ث)، واللي ما يمسك ما نفعته دقيقتين.
 * ZTE مستثنى: قفل/فك البرج عنده يحتاج إعادة تشغيل (أكثر من دقيقة)، والقطع في نصها يعلّقه.
 */
export const DECIDE_MS = 20_000;
/**
 * الخلية اللي العضو اختارها بنفسه: بعد الـ٢٠ث نكمّل لين دقيقة لو الراوتر يرد وقابل القفل (زر «رجّعني الحين» لمن ما يبي ينتظر).
 * ٣٠ ديسمبر: عضو E6888-982 «ما يثبت مثل أول» (خلية 84 قناة 124: القفل انحفظ ورجّعناه عند ٢٠ث، وكانت ٤٥ث قبل ٢٧ ديسمبر)،
 * وهواوي ثاني نفس اليوم أخذ ٢٥–٢٨ث لين رجعت الخدمة بعد تثبيت B1 وبعد التلقائي. الفحص التلقائي للأبراج باقي على ٢٠ث.
 */
export const CHOSEN_MS = 60_000;
export const quickDecide = (driverId: string) => driverId !== 'zte' && driverId !== 'zte-ng' && driverId !== 'zlt-tozed';
export const settleMsFor = (driverId: string) => SETTLE_MS[driverId] ?? 2 * 60_000;
