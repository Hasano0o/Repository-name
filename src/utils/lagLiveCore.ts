/**
 * كاشف اللاق — حفظ الجلسة الشغالة (عضو ١٢ ديسمبر: «أختار سيرفر إيطاليا وأطلع ألعب، أرجع ألقى التطبيق يعيد من الأول»).
 * أندرويد يقفل التطبيق لما اللعبة تاخذ الذاكرة ← الجلسة كانت بالذاكرة بس فتضيع. الحين تنحفظ كل شوي وترجع لما يفتح.
 * بدون react-native — ينختبر في node.
 */
export interface LiveSample { t: number; ms: number | null }
export interface LiveGap { from: number; to: number }
export interface LagLive<R = unknown> {
  routerId: string; region: string; startedAt: number; savedAt: number;
  pings: LiveSample[]; routers: R[]; gaps: LiveGap[];
}

/** أطول مدة نرجّع فيها جلسة (بعدها نعتبرها انتهت) */
export const LAG_LIVE_MAX_MS = 6 * 3600_000;
/** نحفظ كل كم ثانية */
export const LAG_LIVE_SAVE_MS = 10_000;

/** نص الحفظ — نخلي آخر ساعتين من البنق بس عشان الحجم */
export function packLive<R>(s: LagLive<R>): string {
  return JSON.stringify({ ...s, pings: s.pings.slice(-7200), routers: s.routers.slice(-1500) });
}

/** الجلسة المحفوظة تنفع نكمّلها؟ ← نضيف الفترة اللي التطبيق كان مقفول فيها كفجوة (ما انراقبت) */
export function resumeLive<R>(raw: string | null | undefined, now: number, routerId?: string): LagLive<R> | null {
  if (!raw) return null;
  let s: LagLive<R>;
  try { s = JSON.parse(raw); } catch { return null; }
  if (!s || typeof s.startedAt !== 'number' || typeof s.savedAt !== 'number' || !Array.isArray(s.pings)) return null;
  if (routerId && s.routerId !== routerId) return null;
  if (now - s.savedAt > LAG_LIVE_MAX_MS || now < s.startedAt) return null;
  const lastT = s.pings.length ? s.pings[s.pings.length - 1].t : s.savedAt;
  const gaps = Array.isArray(s.gaps) ? [...s.gaps] : [];
  if (now - lastT > 8000) gaps.push({ from: lastT, to: now });
  return { ...s, routers: Array.isArray(s.routers) ? s.routers : [], gaps };
}
