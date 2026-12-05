/**
 * «قيّم Bandly» في لحظة نجاح (٥ ديسمبر — التقييمات ترفع الترتيب في المتجر): بدل الزر المخفي بالإعدادات،
 * بطاقة صغيرة في صفحة الراوتر بعد تثبيت نجح وتحسّنت فيه الإشارة. منطق صافي (tests/rateAsk.test.ts).
 * بدون مكافأة ولا فلترة (نفس الرابط لكل أحد) — حسب شروط آبل وجوجل.
 */
export type RateState = { first: number; wins: number; lastAsk: number; asks: number; done: boolean };

export const RATE_MIN_WINS = 2;
export const RATE_MIN_AGE = 3 * 86400_000;
export const RATE_GAP = 45 * 86400_000;
export const RATE_MAX_ASKS = 3;

export const freshRate = (now: number): RateState => ({ first: now, wins: 0, lastAsk: 0, asks: 0, done: false });

export function addWin(st: RateState): RateState { return { ...st, wins: st.wins + 1 }; }

/** نطلب التقييم؟ عضو له ٣ أيام+، نجح معه تثبيتين+، ما قيّم، وآخر طلب قبل ٤٥ يوم، وبالكثير ٣ مرات. */
export function shouldAsk(st: RateState, now: number): boolean {
  return !st.done && st.asks < RATE_MAX_ASKS && st.wins >= RATE_MIN_WINS
    && now - st.first >= RATE_MIN_AGE && (st.lastAsk === 0 || now - st.lastAsk >= RATE_GAP);
}

/** العضو شاف البطاقة: rated = ضغط «قيّم» (ما نسأله ثاني) · غيره ← ننتظر الفترة. */
export function asked(st: RateState, now: number, rated: boolean): RateState {
  return { ...st, lastAsk: now, asks: st.asks + 1, wins: 0, done: st.done || rated };
}

export function parseRate(raw: string | null, now: number): RateState {
  try {
    const o = raw ? JSON.parse(raw) : null;
    if (o && typeof o.first === 'number') return { ...freshRate(now), ...o };
  } catch {}
  return freshRate(now);
}
