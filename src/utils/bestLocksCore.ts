/**
 * «إعداداتي الممتازة» (١٢ ديسمبر — طلب حسن: «بعض الأعضاء يضبط ترددات وأبراج وما تنحفظ معه… احفظ البرج والتردد
 * ويقدر يرجعها، بشرط ما ينحفظ إلا الممتاز اللي بيستفيد منه فعلاً»). منطق صافي بدون react-native — عليه اختبارات.
 *
 * المسار: تثبيت ينقبل (safeApply — أفضل أو نفس الشي) وإشارته جيدة أو ممتازة ← مرشّح (pending) فيه لقطة الإعداد الجديد (readLockState) + القراءة قبل وبعد.
 * فحوص الخلفية/فتح التطبيق (مع حارس التثبيت) ← بعد ٣٠ دقيقة لو الإعداد نفسه باقي والإشارة ما نزلت ← ينحفظ.
 * نزلت/طاح النت/العضو غيّر الإعداد/الحارس رجّعه ← المرشّح ينشال (والمحفوظ بنفس الإعداد ينشال لو الحارس رجّعه).
 */
export interface BestSig { rsrp?: number; sinr?: number; cap?: number; bw?: number; carriers?: number; bands?: string; pci?: string }

export interface BestPending {
  at: number;
  label: string;
  /** لقطة الإعداد المثبّت (LockSnapshot) — اللي نكتبه وقت «رجّعه» */
  state: { driver: string; summary: string; at: number; data: unknown };
  before: BestSig;
  after: BestSig;
}

export interface BestLock {
  id: string;
  /** وقت ما انحفظ (بعد ما ثبت) */
  at: number;
  label: string;
  state: BestPending['state'];
  before: BestSig;
  after: BestSig;
  /** آخر قراءة وقت التأكيد */
  held: BestSig;
  score: number;
  tags: BestTag[];
  uses?: number;
}

export type BestTag = 'game' | 'speed' | 'strong';

/** مدة الثبات قبل الحفظ */
export const HOLD_MS = 30 * 60_000;
/** مرشّح أقدم من كذا بدون تأكيد ← ينشال */
export const PENDING_MAX_MS = 12 * 3600_000;
export const MAX_SAVED = 5;

/** ١٣ ديسمبر (حسن: «تشتغل إذا صارت الإشارة جيدة وممتازة»): الشرط صار درجة الإشارة نفسها مو حجم التحسّن.
 * نفس حدود بطاقة الإشارة (rsrpLevel في utils/signal.ts): ممتازة من ‎-80، جيدة من ‎-90 — اللي يشوفه العضو هو اللي ينحفظ. */
export const EXC_RSRP = -80;
export const GOOD_RSRP = -90;
/** حد أدنى للنقاء — «جيدة» بالقوة بس SINR تحت ١٠ يعني تشويش ودروبات، ما ينفع يتحفظ */
export const MIN_SINR = 10;
/** بدون RSRP: نحكم بالنقاء (sinrLevel: جيد من ١٣) */
export const GOOD_SINR = 13;
/** نزول عن اللي قبل التثبيت يلغي الحفظ — ما نحفظ إعداد خرّب الإشارة حتى لو بقت «جيدة» */
export const GAIN_SINR = 3;
export const GAIN_RSRP = 5;
/** وقت التأكيد: نزول أكثر من كذا عن قراءة التثبيت = ما ثبت */
export const HOLD_DROP_SINR = 4;
export const HOLD_DROP_RSRP = 6;

const n = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** درجة الإشارة مثل البطاقة: ممتازة / جيدة / null (أقل من كذا أو تشويش) */
export function gradeOf(sig: BestSig | null | undefined): 'excellent' | 'good' | null {
  if (!sig) return null;
  if (n(sig.sinr) && sig.sinr < MIN_SINR) return null;
  if (n(sig.rsrp)) return sig.rsrp >= EXC_RSRP ? 'excellent' : sig.rsrp >= GOOD_RSRP ? 'good' : null;
  if (n(sig.sinr)) return sig.sinr >= 20 ? 'excellent' : sig.sinr >= GOOD_SINR ? 'good' : null;
  return null;
}

/** ينفع ينحفظ؟ الإشارة جيدة أو ممتازة، وما نزلت عن اللي قبل التثبيت. يرجّع السبب أو null */
export function excellentWhy(before: BestSig | null | undefined, after: BestSig | null | undefined): string | null {
  const g = gradeOf(after);
  if (!g || !after) return null;
  if (before) {
    if (n(before.sinr) && n(after.sinr) && before.sinr - after.sinr >= GAIN_SINR) return null;
    if (n(before.rsrp) && n(after.rsrp) && before.rsrp - after.rsrp >= GAIN_RSRP * 2) return null;
  }
  const parts = [g === 'excellent' ? 'إشارة ممتازة' : 'إشارة جيدة'];
  if (n(after.rsrp)) parts.push(`RSRP ${Math.round(after.rsrp)}`);
  if (n(after.sinr)) parts.push(`SINR ${Math.round(after.sinr)}`);
  return parts.join(' · ');
}

export type PendingStep = { do: 'wait' } | { do: 'drop'; why: string } | { do: 'save'; held: BestSig };

/** كل فحص: نكمّل ننتظر، ننسى المرشّح، أو نحفظه */
export function pendingStep(p: BestPending, cur: BestSig | null, online: boolean, summaryNow: string | undefined, now: number): PendingStep {
  if (summaryNow !== undefined && summaryNow !== p.state.summary) return { do: 'drop', why: 'الإعداد تغيّر' };
  if (now - p.at > PENDING_MAX_MS) return { do: 'drop', why: 'قديم' };
  if (!online) return { do: 'drop', why: 'النت طاح وهو مثبّت' };
  if (!cur || (!n(cur.rsrp) && !n(cur.sinr))) return { do: 'wait' };
  if (n(p.after.sinr) && n(cur.sinr) && p.after.sinr - cur.sinr >= HOLD_DROP_SINR) return { do: 'drop', why: `SINR نزل ${Math.round(p.after.sinr)} ← ${Math.round(cur.sinr)}` };
  if (n(p.after.rsrp) && n(cur.rsrp) && p.after.rsrp - cur.rsrp >= HOLD_DROP_RSRP) return { do: 'drop', why: `RSRP نزل ${Math.round(p.after.rsrp)} ← ${Math.round(cur.rsrp)}` };
  if (now - p.at < HOLD_MS) return { do: 'wait' };
  // لازم وقت التأكيد يبقى ممتاز مقارنة باللي قبل التثبيت
  const held: BestSig = { ...p.after, rsrp: cur.rsrp ?? p.after.rsrp, sinr: cur.sinr ?? p.after.sinr };
  if (!excellentWhy(p.before, held)) return { do: 'drop', why: 'ما بقى أحسن من قبل' };
  return { do: 'save', held };
}

/** درجة للترتيب: شانون مبسّط (العرض × log2(1+SINR)) مع أثر بسيط للقوة */
export function scoreOf(s: BestSig): number {
  const sinr = Math.min(25, Math.max(-5, n(s.sinr) ? s.sinr : 0));
  const bw = n(s.bw) && s.bw > 0 ? s.bw : 20;
  const base = bw * Math.log2(1 + Math.pow(10, sinr / 10));
  const r = n(s.rsrp) ? Math.min(1.15, Math.max(0.7, 1 + (s.rsrp + 90) / 100)) : 1;
  return Math.round(base * r * 10) / 10;
}

export function tagsOf(s: BestSig, all: BestSig[] = []): BestTag[] {
  const t: BestTag[] = [];
  if (n(s.sinr) && s.sinr >= 18) t.push('game');
  if (gradeOf(s) === 'excellent') t.push('strong');
  const sc = scoreOf(s);
  if (all.length > 1 && all.every(o => scoreOf(o) <= sc)) t.push('speed');
  return t;
}

export const TAG_TEXT: Record<BestTag, string> = { game: 'ممتاز للألعاب', speed: 'أعلى سرعة', strong: 'إشارة ممتازة' };

/** يضيف المحفوظ الجديد: نفس الإعداد (summary) ينستبدل، الترتيب بالدرجة، والحد ٥ */
export function addBest(list: BestLock[], p: BestPending, held: BestSig, now: number, max = MAX_SAVED): BestLock[] {
  const old = list.find(b => b.state.summary === p.state.summary && b.state.driver === p.state.driver);
  const item: BestLock = {
    id: old?.id ?? now.toString(36) + Math.random().toString(36).slice(2, 6),
    at: now, label: p.label, state: p.state, before: p.before, after: p.after, held,
    score: scoreOf(held), tags: [], uses: old?.uses,
  };
  const rest = list.filter(b => b !== old);
  const all = [item, ...rest].sort((a, b) => b.score - a.score).slice(0, max);
  const sigs = all.map(b => b.held);
  return all.map(b => ({ ...b, tags: tagsOf(b.held, sigs) }));
}

/** حارس التثبيت رجّع هالإعداد (صار أضعف) ← ينشال من الممتازة */
export function dropSummary(list: BestLock[], summary: string | undefined): BestLock[] {
  if (!summary) return list;
  return list.filter(b => b.state.summary !== summary);
}

/** الخلية المحفوظة غير الخلية الحين بعد «رجّعه» */
export function cellMoved(saved: BestSig, now: BestSig | null | undefined): boolean {
  return !!(saved.pci && now?.pci && saved.pci !== now.pci);
}
