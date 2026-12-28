/**
 * متى يتطبّق التحديث النازل لحاله (حسن ٢٨ ديسمبر: «البعض يتجاهل التحديث»). منطق صافي — العرض في ui/UpdateBanner.tsx.
 * ما نعيد تشغيل التطبيق وهو في شاشة فيها كتابة أو قياس أو تجربة: بس الرئيسية وصفحة الراوتر وصفحات القراءة.
 */
export const AUTO_SECONDS = 5;
export const AWAY_MS = 30_000;

export function safeToReload(path: string): boolean {
  return path === '/' || path === '' || /^\/(settings|features)$/.test(path) || /^\/(router|features)\/[^/]+$/.test(path);
}

export type AutoState = { path: string; busy: boolean; typing: boolean; triedId: string | null; id: string | null };

/** نفس التحديث ما نطبّقه لحاله إلا مرة: لو انكسر ورجع التطبيق للقديم ما ندخل في حلقة إعادة تشغيل */
export function canAuto(s: AutoState): boolean {
  return !!s.id && s.id !== s.triedId && !s.busy && !s.typing && safeToReload(s.path);
}

/** رجع للتطبيق بعد غياب ← نطبّقه بدون نافذة */
export const applyOnReturn = (s: AutoState, awayMs: number) => awayMs > AWAY_MS && canAuto(s);
