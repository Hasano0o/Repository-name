/**
 * «لقينا لك تردد ممتاز» (١٩ ديسمبر — طلب حسن: يتعرّف على الأفضل والأقوى ويثبّته وينبّه العضو فوق البطاقة).
 * قراءة بس: الراوتر وهو تلقائي يتنقل بين التركيبات، فنسجّل كل تركيبة شفناها وقوتها. لو اللي هو عليها الحين
 * هي الأقوى وثابتة (٣ قراءات على ١٠ دقايق) ← نقترحها أو نثبّتها لو العضو شغّل «ثبّت الأفضل لحاله».
 * ما نجرّب ترددات ثانية ولا نقطع النت عشان نبحث. منطق صافي — عليه اختبارات.
 */
import { gradeOf, scoreOf, type BestSig } from './bestLocksCore';
import type { BandConfig } from '../drivers/types';
import type { Serving } from './bandVerify';

export interface Seen { key: string; lte: number[]; nr: number[]; n: number; first: number; last: number; rsrp?: number; sinr?: number; bw?: number }

export const MIN_READS = 3;
export const MIN_SPAN_MS = 10 * 60_000;
/** قراءة أقدم من كذا ما تنحسب — الراوتر ممكن انتقل مكان */
export const SEEN_MAX_MS = 3 * 24 * 3600_000;
/** نفس التركيبة ما نقترحها ولا نثبّتها مرة ثانية قبل كذا (العضو فكها / ما نفعت / قفل التنبيه) */
export const COOL_MS = 7 * 24 * 3600_000;

const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b);
export const comboKey = (s: Serving) => [...sorted(s.lte).map(b => 'B' + b), ...sorted(s.nr).map(b => 'n' + b)].join(' + ');

const mix = (old: number | undefined, v: number | undefined, n: number) => (v === undefined ? old : old === undefined ? v : old + (v - old) / Math.min(n, 10));

/** يضيف قراءة للتركيبة الحالية (متوسط متحرك) ويرمي القديم */
export function addSeen(list: Seen[], s: Serving, sig: BestSig, now: number): Seen[] {
  const key = comboKey(s);
  const keep = list.filter(x => now - x.last <= SEEN_MAX_MS);
  if (!key) return keep;
  const o = keep.find(x => x.key === key);
  const n = (o?.n ?? 0) + 1;
  const item: Seen = {
    key, lte: sorted(s.lte), nr: sorted(s.nr), n, first: o?.first ?? now, last: now,
    rsrp: mix(o?.rsrp, sig.rsrp, n), sinr: mix(o?.sinr, sig.sinr, n), bw: sig.bw ?? o?.bw,
  };
  return [item, ...keep.filter(x => x !== o)].slice(0, 12);
}

/** التركيبة الحالية تستاهل؟ الأقوى من اللي شفناه، وثابتة، وإشارتها جيدة أو ممتازة الحين */
export function pickBest(list: Seen[], nowKey: string, cur: BestSig, cool: Record<string, number>, now: number): { seen: Seen; grade: 'excellent' | 'good' } | null {
  const me = list.find(x => x.key === nowKey);
  if (!me || me.n < MIN_READS || me.last - me.first < MIN_SPAN_MS || (cool[nowKey] ?? 0) > now) return null;
  if (!gradeOf(cur)) return null;
  const grade = gradeOf(me);
  if (!grade) return null;
  if (list.some(x => x !== me && x.n >= MIN_READS && gradeOf(x) && scoreOf(x) > scoreOf(me))) return null;
  return { seen: me, grade };
}

/** وش نكتب للراوتر: 4G و5G حسب اللي يقبله. null = ما نقدر نثبّتها بدون ما نخرّب شي */
export function lockArgs(s: { lte: number[]; nr: number[] }, c: BandConfig): { lte: number[] | 'keep'; nr?: number[] } | null {
  if (s.lte.some(b => !c.supported.includes(b))) return null;
  const nrOk = c.nrPreferred ?? c.nrSupported;
  const nr = c.nrLockable !== false && s.nr.length > 0 && s.nr.every(b => nrOk.includes(b)) ? s.nr : undefined;
  if (!s.lte.length) return nr ? { lte: 'keep', nr } : null;
  if (s.nr.length && c.lteLockKills5g) return null;
  return { lte: s.lte, nr };
}

/** الراوتر تلقائي والعضو ضغط «احفظ»: وش نعرض نثبّته؟ اللي هو عليه الحين، وبس اللي نقدر نكتبه فعلاً (الاسم = المكتوب) */
export function lockOffer(s: Serving, c: BandConfig): { key: string; lte: number[]; nr: number[] } | null {
  const a = lockArgs({ lte: sorted(s.lte), nr: sorted(s.nr) }, c);
  if (!a) return null;
  const o = { lte: a.lte === 'keep' ? [] : a.lte, nr: a.nr ?? [] };
  return { key: comboKey(o), ...o };
}

export const isUnlocked = (c: BandConfig): boolean =>
  !c.locked.length && !c.nrLocked.length && !c.lteScell?.length && !c.nrScell?.length
  && (!c.lockKinds || (c.lockKinds.lte === 'none' && c.lockKinds.nr === 'none'));
