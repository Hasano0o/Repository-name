/**
 * «فيه تحديث في المتجر» (٦ ديسمبر — حسن: صفحة أول ما يفتح التطبيق تقول فيه تحديث وتوديهم للمتجر).
 * الإعداد ملف ثابت في الرسيفر: https://has-host.com/dl/bandly-store.json (يكتبه live-server/store-update.sh):
 *   {"android":{"latest":17,"min":0},"ios":{"latest":14,"min":0},"title":"…","body":"…","notes":["…"]}
 * latest = رقم البناء اللي في المتجر (versionCode / CFBundleVersion). min = أقل بناء مسموح (أقل منه = إجباري).
 * ما فيه ملف / رقم بناء الجوال مو معروف ← ما يطلع شي.
 */
export type StoreSide = { latest?: number; min?: number };
export type StoreCfg = { android?: StoreSide; ios?: StoreSide; title?: string; body?: string; notes?: string[]; on?: boolean };
export type StoreAsk = { force: boolean; latest: number; title: string; body: string; notes: string[] };

/** مرة باليوم لنفس البناء (لو مو إجباري) */
export const ASK_EVERY_MS = 24 * 3600_000;

const num = (v: unknown): number => {
  const n = typeof v === 'string' ? parseInt(v, 10) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? Math.floor(n) : 0;
};

export function storeAsk(
  cfg: StoreCfg | null | undefined,
  os: string,
  build: unknown,
  seen: { latest: number; at: number } | null,
  now: number,
): StoreAsk | null {
  if (!cfg || cfg.on === false) return null;
  const side = os === 'ios' ? cfg.ios : os === 'android' ? cfg.android : undefined;
  const mine = num(build);
  const latest = num(side?.latest);
  if (!side || mine <= 0 || latest <= 0 || mine >= latest) return null;
  const force = num(side.min) > mine;
  if (!force && seen && seen.latest === latest && now - seen.at < ASK_EVERY_MS) return null;
  const notes = Array.isArray(cfg.notes) ? cfg.notes.filter(n => typeof n === 'string' && n.trim()).slice(0, 5) : [];
  return {
    force, latest, notes,
    title: (typeof cfg.title === 'string' && cfg.title.trim()) || 'فيه نسخة جديدة من Bandly',
    body: (typeof cfg.body === 'string' && cfg.body.trim()) || 'حدّث من المتجر عشان توصلك آخر المزايا والإصلاحات.',
  };
}

export const PLAY_ID = 'com.hasan.bandly';
export const IOS_ID = '6819877993';
/** روابط المتجر: الأول يفتح تطبيق المتجر، الثاني احتياط بالمتصفح */
export function storeLinks(os: string): string[] {
  return os === 'ios'
    ? [`itms-apps://apps.apple.com/app/id${IOS_ID}`, `https://apps.apple.com/app/id${IOS_ID}`]
    : [`market://details?id=${PLAY_ID}`, `https://play.google.com/store/apps/details?id=${PLAY_ID}`];
}
