/**
 * «وش أسوي؟» أول صفحة الأبراج (٢٦ ديسمبر — حسن: «احس محد استفاد منها كثير»): جملة وحدة + زر واحد بدل الأرقام.
 * منطق صافي (tests/towerAdvice.test.ts). كل زر يفتح شي موجود أصلاً بحمايته (onLock / الفحص / التوجيه) — ما فيه أمر جديد للراوتر.
 */
import type { Trial } from './safeLock';
import type { TowerPing } from '../store/towerPing';
import type { TowerGroup } from './towers';
import type { CellLockState } from '../drivers/types';
import { bandName, isLowBand, rankScore } from './towers';
import { loadLevel } from './congestion';

export type AdviceAction =
  | { kind: 'lock'; key: string; label: string }
  | { kind: 'unlock'; tech: 'LTE' | 'NR'; label: string }
  | { kind: 'aim' | 'scan' | 'nr' | 'bands'; label: string };
export interface Advice { tone: 'ok' | 'try' | 'warn'; icon: string; title: string; why: string; action?: AdviceAction }

export interface AdviceInput {
  primary?: TowerGroup;
  others: TowerGroup[];
  /** تثبيتات خليتها ما ظهرت في القراءة */
  orphanLocks: CellLockState[];
  canPin: boolean;
  /** يقدر يفحص الأبراج بالدور (تثبيت خلية) وفيه مرشحين */
  canScan: boolean;
  canBands: boolean;
  pingOf: (g: TowerGroup) => TowerPing | undefined;
  /** زحمة البرج ٠–١ (undefined = ما نقدر نحكم) */
  load?: number;
  nrAvailable: boolean;
  nrActive: boolean;
  trials: Trial[];
  now: number;
}

const DAY = 86_400_000;
const cellTxt = (g: TowerGroup) => `خلية ${g.pci}`;

/** خلايا جربناها آخر أسبوع وطلعت أسوأ أو ما اتصل عليها — ما نرجع ننصح فيها («TECH:PCI») */
export function badCells(trials: Trial[], now: number): Set<string> {
  const last = new Map<string, Trial>();
  for (const t of [...trials].sort((a, b) => b.at - a.at)) {
    const m = /^cell:(LTE|NR):([^:]+):/.exec(t.key);
    if (m && !last.has(`${m[1]}:${m[2]}`)) last.set(`${m[1]}:${m[2]}`, t);
  }
  return new Set([...last].filter(([, t]) => now - t.at < 7 * DAY && (t.verdict === 'worse' || t.verdict === 'noconn')).map(([k]) => k));
}

export function towerAdvice(i: AdviceInput): Advice | null {
  const p = i.primary;
  if (!p) return null;
  const { rsrp, sinr } = p.best;
  // بدون قراءة قوة ما نقول «وضعك زين» ولا غيره
  if (rsrp === undefined) return null;
  const bad = badCells(i.trials, i.now);
  const cands = i.others.filter(g => !!g.pci && !bad.has(`${g.tech}:${g.pci}`));

  // ١) مثبّت على خلية ما يسمعها الراوتر (5G ينام وهو خامل ← ما نحكم عليه إلا لو هو الأساسي)
  const lost = i.orphanLocks.find(l => l.tech === p.tech);
  if (lost?.tech) {
    return {
      tone: 'warn', icon: '📌', title: `مثبّت على خلية ${lost.pci ?? ''} وما تظهر الحين`.replace('  ', ' '),
      why: 'ممكن البرج طافي أو الإشارة تغيّرت. لو نتك تعبان، فك التثبيت وخل الراوتر يختار بنفسه.',
      action: { kind: 'unlock', tech: lost.tech, label: 'فك التثبيت' },
    };
  }

  // ٢) قسناها فعلاً آخر يوم وطلعت أحسن للعب — القياس أصدق من قوة الإشارة
  const cur = i.pingOf(p);
  const fresh = (x?: TowerPing) => (x && i.now - x.at < DAY ? x : undefined);
  if (i.canPin && fresh(cur)) {
    const m = cands.filter(g => fresh(i.pingOf(g))).sort((a, b) => i.pingOf(b)!.score - i.pingOf(a)!.score)[0];
    const mp = m && i.pingOf(m)!;
    if (m && mp && mp.score >= cur!.score + 10 && mp.ping < cur!.ping) {
      return {
        tone: 'try', icon: '🎮', title: `${cellTxt(m)} أحسن لك في الألعاب`,
        why: `قسناها: بنق ${mp.ping}ms بدل ${cur!.ping}ms على خليتك الحالية.`,
        action: { kind: 'lock', key: m.key, label: 'جرّبها' },
      };
    }
  }

  // ٣) خلية إشارتها وجودتها أعلى بوضوح
  const top = [...cands].sort((a, b) => b.score - a.score)[0];
  if (top && top.score > rankScore(p.best) + 0.08) {
    if (i.canPin) {
      return {
        tone: 'try', icon: '⭐', title: `فيه خلية أحسن: ${top.pci}`,
        why: `إشارتها وجودتها أعلى (${bandName(top.best)}).${isLowBand(top.best) ? ' بس ترددها بعيد المدى، فممكن السرعة تقل.' : ''} نقيس قبل وبعد، ولو صار أسوأ نرجّع إعدادك.`,
        action: { kind: 'lock', key: top.key, label: 'جرّبها بأمان' },
      };
    }
    return {
      tone: 'try', icon: '🧭', title: 'فيه برج أحسن حولك',
      why: 'راوترك ما يسمح نثبّت عليه من التطبيق، بس تقدر تحرّك الراوتر أو توجّه الأنتنا لين ينتقل له.',
      action: { kind: 'aim', label: 'وجّه الأنتنا' },
    };
  }

  // ٤) إشارة ضعيفة وما فيه بديل ← المكان
  if (rsrp <= -108) {
    return {
      tone: 'warn', icon: '📶', title: 'إشارتك ضعيفة في هالمكان',
      why: 'ما لقينا خلية أقوى، فتغيير المكان ينفعك أكثر من الإعدادات. قرّب الراوتر من الشباك أو وجّه الأنتنا.',
      action: { kind: 'aim', label: 'دوّر أقوى مكان' },
    };
  }
  // ٥) قوية بس مشوّشة
  if (sinr !== undefined && sinr < 5) {
    return {
      tone: 'warn', icon: '🌫️', title: 'إشارتك توصل بس فيها تشويش',
      why: 'أبراج ثانية تتداخل مع برجك وتبطّئ النت. لف الراوتر أو الأنتنا شوي شوي لين يرتفع النقاء.',
      action: { kind: 'aim', label: 'قلّل التشويش' },
    };
  }
  // ٦) زحمة
  if (i.load !== undefined && (loadLevel(i.load) === 'busy' || loadLevel(i.load) === 'packed')) {
    return {
      tone: 'warn', icon: '👥', title: 'شكل برجك مزحوم الحين',
      why: `إشارتك زينة، فالبطء غالباً من الزحمة مو من راوترك.${i.canScan ? ' نقدر نقيس الأبراج الثانية ونشوف الأسرع.' : i.canBands ? ' جرّب تردد ثاني.' : ' جرّب بعد وقت الذروة.'}`,
      action: i.canScan ? { kind: 'scan', label: 'قيس الأبراج الثانية' } : i.canBands ? { kind: 'bands', label: 'جرّب تردد ثاني' } : undefined,
    };
  }
  // ٧) 5G متوفر ونايم
  if (i.nrAvailable && !i.nrActive) {
    return {
      tone: 'try', icon: '🛰️', title: 'برجك يدعم 5G',
      why: 'مو شغال الحين، وهذا عادي وأنت ما تحمّل. نقدر نصحّيه ونتأكد إنه يوصلك.',
      action: { kind: 'nr', label: 'تأكد من 5G' },
    };
  }
  return {
    tone: 'ok', icon: '✅', title: 'وضعك زين، لا تغيّر شي',
    why: i.others.length ? 'ما لقينا حولك خلية أحسن بوضوح من خليتك.' : 'إشارتك كافية، والراوتر ما يشوف أبراج ثانية نقارن فيها.',
  };
}
