/**
 * «حارس الدمج» (٥ ديسمبر — شكوى أعضاء: «الدمج نايم وما يشتغل إلا إذا فتحت التطبيق»).
 * السبب: الراوتر يفصل النواقل الثانوية وقت الخمول، وأحياناً يعلق وما يرجّعها حتى مع التحميل.
 * فتح التطبيق كان يصحّيه لأن صفحة الراوتر تسوي تحميل قصير (services/caWake).
 * الحين نفس الشي بالخلفية مع المراقبة (tasks/monitor) — منطق صافي هنا (tests/caGuard.test.ts):
 *  ١) الراوتر ما دمج ولا مرة آخر ١٤ يوم ← ما نسوي شي (البرج ما يدمج هنا — ما نحرق باقة).
 *  ٢) فيه دمج ← نسجّل وبس.
 *  ٣) ما فيه دمج والبيت خامل ← تحميل خفيف (~٥ ميقا) يصحّيه — مرة كل ٢٥ دقيقة، ١٠ باليوم بالكثير.
 *  ٤) التحميل ما رجّعه مرتين ورا بعض، أو البيت يحمّل فعلاً والدمج طافي فحصين ← عالق:
 *     «تلقائي» يعيد الاتصال بالشركة (النت ينقطع ~١٥ ثانية) — مرتين باليوم بالكثير وبينهم ٣ ساعات؛
 *     «خفيف» ينبّه بس (مرة باليوم).
 */
export type CaGuardMode = 'auto' | 'light' | 'off';

export interface CaGuardState {
  /** آخر مرة شفنا فيها نواقل ثانوية */
  seenAt?: number;
  /** أكثر عدد نواقل ثانوية شفناه */
  maxScc?: number;
  /** فحوصات ورا بعض والدمج طافي رغم التحميل (حقنا أو حق البيت) */
  stuck?: number;
  /** آخر تحميل تصحية */
  burstAt?: number;
  /** آخر إعادة اتصال / تنبيه */
  fixAt?: number;
  day?: string;
  bursts?: number;
  fixes?: number;
  warned?: boolean;
}

export interface CaObs {
  scc: number;
  online: boolean;
  /** البيت يحمّل الحين (traffic) */
  busy: boolean;
  canReconnect: boolean;
  /** «ثبّت للعب» / حماية الآي بي / صيانة — ما نقطع النت */
  hold: boolean;
  /** 5G شغال مع 4G: النت سريع أصلاً ← نصحّي بتحميل خفيف بس، ما نقطع ولا ننبّه */
  nsa?: boolean;
}

export type CaAction = 'none' | 'burst' | 'reconnect' | 'warn';

export const SEEN_DAYS = 14;
export const BURST_GAP = 25 * 60_000;
export const MAX_BURSTS = 10;
export const FIX_GAP = 3 * 3600_000;
export const MAX_FIXES = 2;
/** فحوصات عالقة قبل ما نصلّح */
export const STUCK_N = 2;

const DAY = 86_400_000;

/** يصفّر عدّادات اليوم لو تغيّر اليوم */
function today(s: CaGuardState, day: string): CaGuardState {
  return s.day === day ? s : { ...s, day, bursts: 0, fixes: 0, warned: false };
}

/** بعد قراءة النواقل (قبل أي تحميل منّا): وش نسوي؟ */
export function caDecide(s0: CaGuardState, o: CaObs, now: number, day: string, mode: CaGuardMode): { do: CaAction; state: CaGuardState } {
  let s = today(s0, day);
  if (mode === 'off' || !o.online) return { do: 'none', state: s };
  if (o.scc > 0) {
    return { do: 'none', state: { ...s, seenAt: now, maxScc: Math.max(s.maxScc ?? 0, o.scc), stuck: 0 } };
  }
  // ما دمج هنا من قبل ← البرج ما يعطي دمج، نخليه
  if (!s.seenAt || now - s.seenAt > SEEN_DAYS * DAY) return { do: 'none', state: s };

  // البيت يحمّل والدمج طافي = نفس «التحميل ما رجّعه»
  if (o.busy) s = { ...s, stuck: (s.stuck ?? 0) + 1 };

  if ((s.stuck ?? 0) >= STUCK_N && !o.nsa) {
    const fixOk = !s.fixAt || now - s.fixAt >= FIX_GAP;
    if (mode === 'auto' && o.canReconnect && !o.hold && fixOk && (s.fixes ?? 0) < MAX_FIXES) {
      return { do: 'reconnect', state: { ...s, fixAt: now, fixes: (s.fixes ?? 0) + 1, stuck: 0 } };
    }
    if (!s.warned && fixOk) return { do: 'warn', state: { ...s, warned: true, fixAt: now } };
    return { do: 'none', state: s };
  }
  if (o.busy) return { do: 'none', state: s };

  if ((s.bursts ?? 0) < MAX_BURSTS && (!s.burstAt || now - s.burstAt >= BURST_GAP)) {
    return { do: 'burst', state: { ...s, burstAt: now, bursts: (s.bursts ?? 0) + 1 } };
  }
  return { do: 'none', state: s };
}

/** نتيجة تحميل التصحية: رجع الدمج ← طبيعي (نوم عادي)؛ ما رجع ← عدّاد العالق */
export function caAfterBurst(s: CaGuardState, scc: number, now: number): CaGuardState {
  if (scc > 0) return { ...s, seenAt: now, maxScc: Math.max(s.maxScc ?? 0, scc), stuck: 0 };
  return { ...s, stuck: (s.stuck ?? 0) + 1 };
}

/** نتيجة إعادة الاتصال */
export function caAfterFix(s: CaGuardState, scc: number, now: number): CaGuardState {
  return scc > 0 ? { ...s, seenAt: now, maxScc: Math.max(s.maxScc ?? 0, scc), stuck: 0 } : s;
}
