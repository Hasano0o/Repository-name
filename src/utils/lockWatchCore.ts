/**
 * «حارس التثبيت» (٢٨ نوفمبر — شكوى عضو: «أضبط أفضل إعداد والبنق ينزل، بس بعد ١٠ ساعات يثقل ودروبات وأضطر أسوي رسيت»).
 * السبب الغالب: التثبيت على برج/تردد يكون الأفضل وقت الضبط، وبعد ساعات البرج يزحم أو يضعف والراوتر ما يقدر ينتقل.
 * الحارس يحفظ القراءة والسرعة وقت ما العضو ثبّت، ويقارن فيها بعدين:
 *  • النت طاح فحصين ورا بعض ← يرجّع إعداده اللي كان قبل التثبيت (أو يسأله).
 *  • الإشارة أو ضغط البرج (RSRQ) أسوأ ٣ فحوصات ← اختبار سرعة قصير، وما يرجّع إلا لو السرعة نزلت ٣٠٪ فعلاً
 *    (تقييم قوقل بلاي ٢٨ ديسمبر: «يربط على أعلى إشارة دون التحقق من ضغط البرج أو السرعة»).
 * منطق صافي — عليه اختبارات.
 */
export interface WatchSig { rsrp?: number; rsrq?: number; sinr?: number; pci?: string; /** الأرقام من 5G لحالها (ما فيه 4G) */ nr?: boolean }
/** القراءة وقت التثبيت. rsrq و mbps تنقاس والنت هادي (بعد التثبيت بشوي) — ممكن ما تكون موجودة */
export interface WatchBase extends WatchSig { mbps?: number }

/** فرق يعتبر «أسوأ بوضوح» — أكبر من تذبذب القراءة العادي */
export const SINR_DROP = 6;
export const RSRP_DROP = 8;
/** ضغط البرج: RSRQ نزل كذا وصار تحت الحد (‎-11 = برج مليان، شف utils/congestion) */
export const RSRQ_DROP = 3;
export const RSRQ_BUSY = -11;
/** ما نحكم قبل كذا بعد التثبيت (الإشارة تستقر) */
export const SETTLE_MS = 20 * 60_000;
/** كم فحص سيء ورا بعض قبل ما نقيس السرعة · وكم فحص والنت طايح قبل ما نرجّع */
export const BAD_NEEDED = 3;
export const DOWN_NEEDED = 2;
/** فتح التطبيق مرتين بدقيقة = فحص واحد */
export const BAD_GAP_MS = 5 * 60_000;
export const MAX_PER_DAY = 2;
/** السرعة نزلت ٣٠٪ أو أكثر (وفرق ٢ ميقا على الأقل — الخطوط البطيئة تتذبذب) */
export const SPEED_DROP = 0.3;
const SPEED_MIN_DIFF = 2;
/** حماية الباقة: اختبار كل ساعتين بالكثير، و٣ باليوم */
export const SPEED_GAP_MS = 2 * 3600_000;
export const SPEED_PER_DAY = 3;

/** أرقام 4G، أو أرقام 5G لو الراوتر على 5G لحالها (نفس اختيار safeLock.snapshot) */
export function watchSig(s: { rsrp?: number; rsrq?: number; sinr?: number; pci?: string; nrRsrp?: number; nrRsrq?: number; nrSinr?: number; nrPci?: string } | null): WatchSig | null {
  if (!s) return null;
  if (s.rsrp === undefined && s.nrRsrp !== undefined) return { rsrp: s.nrRsrp, rsrq: s.nrRsrq, sinr: s.nrSinr, pci: s.nrPci, nr: true };
  return { rsrp: s.rsrp, rsrq: s.rsrq, sinr: s.sinr, pci: s.pci };
}

export type WatchVerdict = { kind: 'ok' } | { kind: 'worse' | 'down'; reason: string };

/** idle = البيت ما يحمّل الحين: تحميل العضو نفسه ينزّل RSRQ فما نحسبه ضغط برج */
export function watchVerdict(base: WatchBase, cur: WatchSig | null, online: boolean, idle = true): WatchVerdict {
  if (!online) return { kind: 'down', reason: 'النت طاح وهو مثبّت' };
  // 4G ما تنقارن بـ5G
  if (!cur || cur.rsrp === undefined || !!base.nr !== !!cur.nr) return { kind: 'ok' };
  if (base.rsrp !== undefined && base.rsrp - cur.rsrp >= RSRP_DROP) return { kind: 'worse', reason: 'الإشارة ضعفت' };
  if (base.sinr !== undefined && cur.sinr !== undefined && base.sinr - cur.sinr >= SINR_DROP && cur.sinr < 10) {
    return { kind: 'worse', reason: 'البرج مزحوم أو عليه تداخل' };
  }
  if (idle && base.rsrq !== undefined && cur.rsrq !== undefined && base.rsrq - cur.rsrq >= RSRQ_DROP && cur.rsrq <= RSRQ_BUSY) {
    return { kind: 'worse', reason: 'البرج مزحوم' };
  }
  return { kind: 'ok' };
}

/** السرعة نزلت فعلاً؟ يرجع جملة للعضو، أو null لو السرعة باقية زينة */
export function speedDropped(baseMbps: number, curMbps: number): string | null {
  if (curMbps > baseMbps * (1 - SPEED_DROP) || baseMbps - curMbps < SPEED_MIN_DIFF) return null;
  const f = (n: number) => String(n < 10 ? Math.round(n * 10) / 10 : Math.round(n));
  return `السرعة نزلت من ${f(baseMbps)} إلى ${f(curMbps)} ميقا`;
}

export interface WatchState {
  at: number;
  label: string;
  base: WatchBase;
  /** إعداد الراوتر قبل أول تثبيت (LockSnapshot) — اللي نرجّعه. null = نفك للتلقائي */
  prev: unknown | null;
  /** ملخص الإعداد المثبّت (readLockState.summary) — لو تغيّر = العضو غيّره بنفسه ← ننسى */
  applied?: string;
  /** فحوصات سيئة ورا بعض (إشارة/ضغط) ووقت آخر واحد انحسب · وفحوصات والنت طايح */
  bad?: number;
  badAt?: number;
  downs?: number;
  day?: string;
  acts?: number;
  /** آخر اختبار سرعة، وكم اختبار اليوم */
  testAt?: number;
  tests?: number;
  /** آخر سؤال للعضو (وضع «اسألني») — ما نكرره قبل ساعتين */
  askedAt?: number;
}

export type WatchStep =
  | { do: 'none'; state: WatchState }
  | { do: 'forget' }
  /** الإشارة أو الضغط أسوأ ← نقيس السرعة قبل ما نقرر */
  | { do: 'speed'; reason: string; state: WatchState }
  | { do: 'act'; reason: string; state: WatchState };

const newDay = (s: WatchState, day: string): WatchState => (s.day === day ? s : { ...s, day, acts: 0, tests: 0 });

/** نقدر نختبر السرعة الحين (بدون ما ناكل الباقة)؟ */
export function canTest(w: WatchState, now: number, day: string): boolean {
  const s = newDay(w, day);
  return (s.tests ?? 0) < SPEED_PER_DAY && (s.testAt === undefined || now - s.testAt >= SPEED_GAP_MS);
}
export function noteTest(w: WatchState, now: number, day: string): WatchState {
  const s = newDay(w, day);
  return { ...s, testAt: now, tests: (s.tests ?? 0) + 1 };
}

/** القرار لكل فحص — بدون أي شبكة */
export function watchStep(w: WatchState, v: WatchVerdict, now: number, day: string, appliedNow?: string): WatchStep {
  if (appliedNow !== undefined && w.applied !== undefined && appliedNow !== w.applied) return { do: 'forget' };
  let s: WatchState = newDay({ ...w, applied: w.applied ?? appliedNow }, day);
  if (now - s.at < SETTLE_MS) return { do: 'none', state: s };
  if (v.kind === 'ok') return { do: 'none', state: { ...s, bad: 0, badAt: undefined, downs: 0 } };
  const spent = (s.acts ?? 0) >= MAX_PER_DAY;
  if (v.kind === 'down') {
    s = { ...s, downs: (s.downs ?? 0) + 1 };
    return s.downs! < DOWN_NEEDED || spent ? { do: 'none', state: s } : { do: 'act', reason: v.reason, state: s };
  }
  s = { ...s, downs: 0 };
  if (s.badAt === undefined || now - s.badAt >= BAD_GAP_MS) s = { ...s, bad: (s.bad ?? 0) + 1, badAt: now };
  // ما نعرف السرعة وقت التثبيت ← ما نقدر نثبت إنها نزلت، فما نلمس إعداد العضو
  if ((s.bad ?? 0) < BAD_NEEDED || spent || s.base.mbps === undefined || !canTest(s, now, day)) return { do: 'none', state: s };
  return { do: 'speed', reason: v.reason, state: s };
}
