/**
 * «إعداداتي الممتازة» (١٢ ديسمبر — طلب حسن: «بعض الأعضاء يضبط ترددات وأبراج وما تنحفظ معه… احفظ البرج والتردد
 * ويقدر يرجعها، بشرط ما ينحفظ إلا الممتاز اللي بيستفيد منه فعلاً»). منطق صافي بدون react-native — عليه اختبارات.
 *
 * المسار: تثبيت ينقبل وهو «أفضل» (safeApply) ← مرشّح (pending) فيه لقطة الإعداد الجديد (readLockState) + القراءة قبل وبعد.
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

/** فرق يعتبر «تحسّن حقيقي» — أكبر من تذبذب القراءة */
export const GAIN_SINR = 3;
export const GAIN_RSRP = 5;
export const GAIN_CAP = 0.15;
/** حد أدنى للجودة نفسها — التحسّن من سيء لسيء ما ينحفظ */
export const MIN_SINR = 10;
export const MIN_RSRP = -100;
/** وقت التأكيد: نزول أكثر من كذا عن قراءة التثبيت = ما ثبت */
export const HOLD_DROP_SINR = 4;
export const HOLD_DROP_RSRP = 6;

const n = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** هل الإعداد الجديد ممتاز فعلاً مقارنة باللي قبله؟ يرجّع السبب أو null */
export function excellentWhy(before: BestSig | null | undefined, after: BestSig | null | undefined): string | null {
  if (!after) return null;
  // الجودة نفسها لازم تكون زينة
  if (n(after.sinr) && after.sinr < MIN_SINR) return null;
  if (!n(after.sinr) && !(n(after.rsrp) && after.rsrp >= MIN_RSRP)) return null;
  if (n(after.rsrp) && after.rsrp < MIN_RSRP - 10) return null;
  if (!before) return null;
  const why: string[] = [];
  if (n(before.sinr) && n(after.sinr) && after.sinr - before.sinr >= GAIN_SINR) why.push(`SINR ${Math.round(before.sinr)} ← ${Math.round(after.sinr)}`);
  if (n(before.rsrp) && n(after.rsrp) && after.rsrp - before.rsrp >= GAIN_RSRP) why.push(`RSRP ${Math.round(before.rsrp)} ← ${Math.round(after.rsrp)}`);
  if (n(before.cap) && n(after.cap) && before.cap > 0 && (after.cap - before.cap) / before.cap >= GAIN_CAP) {
    why.push(`السعة +${Math.round(((after.cap - before.cap) / before.cap) * 100)}٪`);
  }
  // ما يصير تحسّن في شي ونزول كبير في الثاني
  if (n(before.sinr) && n(after.sinr) && before.sinr - after.sinr >= GAIN_SINR) return null;
  if (n(before.rsrp) && n(after.rsrp) && before.rsrp - after.rsrp >= GAIN_RSRP * 2) return null;
  return why.length ? why.join(' · ') : null;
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
  if (n(s.rsrp) && s.rsrp >= -85) t.push('strong');
  const sc = scoreOf(s);
  if (all.length > 1 && all.every(o => scoreOf(o) <= sc)) t.push('speed');
  return t;
}

export const TAG_TEXT: Record<BestTag, string> = { game: 'ممتاز للألعاب', speed: 'أعلى سرعة', strong: 'إشارة قوية' };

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
