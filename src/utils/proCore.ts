/**
 * Bandly Pro — المنطق الصافي (١٣ ديسمبر ٢٠٢٦، قرارات حسن: claude/bandly-subscriptions-plan.md).
 *
 * الإعداد ملف ثابت في الرسيفر: https://has-host.com/dl/bandly-pro.json (يكتبه live-server/pro.sh):
 *   {"on":true,"launchAt":"2026-12-20T00:00:00+03:00","giftDays":7,
 *    "rc":{"ios":"appl_…","android":"goog_…"}}
 * on=false أو ما فيه ملف ← كل شي مجاني مثل قبل (هذا هو التراجع: pro.sh --off).
 *
 * - مجاني دايماً: القراءات · توجيه الأنتنا · الأبراج · الأجهزة المتصلة.
 * - Pro: الميزات في PRO_FEATURES.
 * - هدية الأعضاء الحاليين: جهاز شفناه قبل launchAt ← Pro مجاناً لين launchAt + giftDays (٧ أيام).
 * - الأعضاء الجدد: أسبوع تجربة من المتجر نفسه (عرض تمهيدي في آبل/قوقل — مو هنا).
 */

export type ProCfg = {
  on?: boolean;
  /** بداية الاشتراكات — ISO أو ms */
  launchAt?: string | number;
  giftDays?: number;
  /** مفاتيح RevenueCat العامة (public SDK keys) */
  rc?: { ios?: string; android?: string };
  /** معرّف الاستحقاق في RevenueCat */
  entitlement?: string;
};

export type ProFeature =
  | 'lock' | 'lockWatch' | 'best' | 'games' | 'caGuard' | 'widget' | 'techVideo' | 'ipSchedule';

/** أسماء مزايا Pro (تطلع في شاشة الاشتراك) */
export const PRO_FEATURES: { id: ProFeature; icon: string; title: string }[] = [
  { id: 'lock', icon: 'tower', title: 'تثبيت البرج والخلية والترددات' },
  { id: 'caGuard', icon: 'spark', title: 'تشغيل الدمج بالخلفية' },
  { id: 'lockWatch', icon: 'lock', title: 'حارس التثبيت' },
  { id: 'best', icon: 'star', title: 'إعداداتي الممتازة' },
  { id: 'games', icon: 'game', title: 'مُحسّن الألعاب و«جهّزني للعب»' },
  { id: 'widget', icon: 'grid', title: 'الويدجت على الشاشة الرئيسية' },
  { id: 'techVideo', icon: 'video', title: 'وضع الفني بالفيديو' },
  { id: 'ipSchedule', icon: 'refresh', title: 'آي بي جديد المجدول' },
];

/** الشاشات اللي تحتاج Pro (أول جزء من المسار) */
export const PRO_ROUTES: Record<string, ProFeature> = {
  ping: 'games',
  gameboost: 'games',
};

export const DEFAULT_ENTITLEMENT = 'pro';
export const DEFAULT_GIFT_DAYS = 7;
const DAY = 24 * 3600_000;

export function toMs(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim()) {
    const n = Date.parse(v);
    if (Number.isFinite(n)) return n;
  }
  return 0;
}

export type ProWhy = 'off' | 'sub' | 'link' | 'gift' | 'free';
export type ProState = {
  /** الاشتراكات شغالة (الإعداد on + وصلنا launchAt) */
  active: boolean;
  /** يقدر يستخدم مزايا Pro */
  pro: boolean;
  why: ProWhy;
  /** أيام الهدية الباقية (لو why=gift) */
  giftLeft: number;
  /** نهاية الهدية (ms) — 0 لو ما فيه */
  giftEnd: number;
};

/**
 * firstSeen = أول مرة شفنا الجهاز (bandly.pro.firstSeen). entitled = RevenueCat قال عنده الاستحقاق.
 * الاشتراكات ما تبدأ قبل launchAt — قبله كل شي مفتوح.
 */
export function proState(cfg: ProCfg | null | undefined, firstSeen: number, entitled: boolean, now: number, linkedUntil = 0): ProState {
  const launch = toMs(cfg?.launchAt);
  if (!cfg || cfg.on !== true || !launch || now < launch) return { active: false, pro: true, why: 'off', giftLeft: 0, giftEnd: 0 };
  if (entitled) return { active: true, pro: true, why: 'sub', giftLeft: 0, giftEnd: 0 };
  if (linkedUntil > now) return { active: true, pro: true, why: 'link', giftLeft: 0, giftEnd: 0 };
  const days = Number.isFinite(cfg.giftDays as number) && (cfg.giftDays as number) >= 0 ? Math.floor(cfg.giftDays as number) : DEFAULT_GIFT_DAYS;
  const giftEnd = launch + days * DAY;
  if (firstSeen > 0 && firstSeen < launch && now < giftEnd && days > 0) {
    return { active: true, pro: true, why: 'gift', giftLeft: Math.max(1, Math.ceil((giftEnd - now) / DAY)), giftEnd };
  }
  return { active: true, pro: false, why: 'free', giftLeft: 0, giftEnd: firstSeen > 0 && firstSeen < launch ? giftEnd : 0 };
}

export function rcKey(cfg: ProCfg | null | undefined, os: string): string | null {
  const k = os === 'ios' ? cfg?.rc?.ios : os === 'android' ? cfg?.rc?.android : undefined;
  return typeof k === 'string' && /^(appl|goog)_[A-Za-z0-9]{8,}$/.test(k) ? k : null;
}

/** أول جزء من المسار (/ping/abc ← ping) */
export function routeFeature(path: string): ProFeature | null {
  const head = String(path || '').replace(/^\/+/, '').split(/[/?#]/)[0];
  return PRO_ROUTES[head] ?? null;
}

/** سعر شهري تقريبي من السنوي («يعادل X بالشهر») */
export function perMonth(yearly: number): number {
  return Math.round((yearly / 12) * 100) / 100;
}

/** خصم السنوي مقابل ١٢ شهر (٪) */
export function yearlySave(monthly: number, yearly: number): number {
  if (!(monthly > 0) || !(yearly > 0)) return 0;
  return Math.max(0, Math.round((1 - yearly / (monthly * 12)) * 100));
}

/** «اربط جهاز ثاني»: بدون نت نكمّل على آخر تأكيد ٧ أيام بالكثير، وما نتعدّى نهاية الاشتراك */
export const LINK_OFFLINE_MS = 7 * DAY;
export function linkUntil(serverUntil: unknown, now: number): number {
  return typeof serverUntil === 'number' && serverUntil > now ? Math.min(serverUntil, now + LINK_OFFLINE_MS) : 0;
}

/** الكود من الخانة: أرقام عربية/فارسية ← إنجليزية، و٦ أرقام بالكثير */
export function cleanCode(v: string): string {
  return String(v ?? '')
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x6f0))
    .replace(/\D/g, '').slice(0, 6);
}

export function linkErrText(status: number): string {
  return status === 404 || status === 400 ? 'الكود غلط أو انتهى وقته. اطلب كود جديد من الجهاز المشترك.'
    : status === 402 ? 'ما لقينا اشتراك شغال على الجهاز الأول.'
    : status === 409 ? 'وصلت الحد: جهازين مربوطة. فك واحد من الجهاز المشترك وجرّب نفس الكود.'
    : status === 429 ? 'محاولات كثيرة. انتظر ١٠ دقايق وجرّب.'
    : 'ما قدرنا نتأكد الحين. شيّك على النت وجرّب بعد شوي.';
}

/** سعر المتجر بأرقام مثل باقي التطبيق: «٧٩٫٩٩ ر.س.» ← «79.99 ر.س.» — القيمة والعملة كما هي */
export const priceText = (p: string) =>
  p.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/(\d)٬(?=\d)/g, '$1,').replace(/(\d)٫(?=\d)/g, '$1.');
