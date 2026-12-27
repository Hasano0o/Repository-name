/**
 * «الدمج يرجع وقت التحميل» — الحل (حسن ٩ نوفمبر: «تضايق الصراحة»):
 * الراوتر ما يضيف النواقل الثانوية إلا وفيه بيانات ماشية. فلما الشاشة تشوف ناقل واحد والراوتر مثبّت على أكثر
 * (أو دمج قبل)، نحمّل بالخلفية ٤ ثواني بس (حد ٥ ميقا) ونقرأ النواقل وقتها — ونعرض الدمج الحقيقي بألوانه
 * في صفحة الراوتر و«الأساسي والثانوي». مرة كل ١٠ دقايق كحد أقصى لكل راوتر (ونص ساعة لو ما لقينا دمج مرتين)،
 * والتطبيق قدّام. قراءة بس — ما نغيّر أي إعداد في الراوتر.
 */
import { AppState } from 'react-native';
import { SavedRouter } from '../store/routers';
import { withSession, isRouterBusy } from '../store/sessions';
import { trafficBurst } from '../utils/nrprobe';
import type { Carrier, Signal } from '../drivers/types';
import { noteCaSeen } from '../store/caGuard';
import { realScc } from '../utils/caView';
import { diag } from './diag';

export interface WokeCa { carriers: Carrier[]; signal: Signal | null; at: number }

const cache = new Map<string, WokeCa>();
const lastTry = new Map<string, number>();
const running = new Set<string>();
const subs = new Set<(id: string) => void>();
const MIN_GAP = 10 * 60_000;
/** ما لقينا دمج مرتين ورا بعض ← نوقف نص ساعة (البرج ما يدمج هنا — ما نحرق باقة) */
const misses = new Map<string, number>();
const MISS_GAP = 30 * 60_000;
export const WOKE_FRESH = 10 * 60_000;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export function getWoke(id: string): WokeCa | null {
  const w = cache.get(id);
  return w && Date.now() - w.at < WOKE_FRESH ? w : null;
}
/** تثبيت جديد انطبق ← قراءة الدمج القديمة ما عاد تنطبق */
export function forgetWoke(id: string): void {
  if (!cache.delete(id)) return;
  subs.forEach(f => { try { f(id); } catch {} });
}
export function onWoke(fn: (id: string) => void): () => void {
  subs.add(fn);
  return () => { subs.delete(fn); };
}

/**
 * دمج شفناه شغّال من أي قراءة (البطاقة، قياس السرعة) ← ينعرض ١٠ دقايق مثل قراءة التحميل.
 * (عضو فايبرهوم ٢٧ ديسمبر: سوّى سبيد تست وما طلعت أرقام الثانوي — كنا نقرا مرة وقت فتح الشاشة بس)
 */
export function noteCarriers(id: string, carriers: Carrier[], signal: Signal | null = null): boolean {
  const n = realScc(carriers).length;
  if (!n) return false;
  const old = getWoke(id);
  if (old && realScc(old.carriers).length > n && samePcc(old.carriers, carriers)) return true;
  misses.delete(id);
  cache.set(id, { carriers, signal: signal ?? old?.signal ?? null, at: Date.now() });
  noteCaSeen(id, n).catch(() => {});
  subs.forEach(f => { try { f(id); } catch {} });
  return true;
}
const samePcc = (a: Carrier[], b: Carrier[]) => {
  const x = a.find(c => c.role === 'PCC'), y = b.find(c => c.role === 'PCC');
  return !!x && !!y && x.tech === y.tech && x.band === y.band;
};

const scc = (l: Carrier[]) => l.filter(c => c.role === 'SCC').length;

/**
 * heavy = زر «نشّط الدمج» (طلب عضو ٢٢ نوفمبر: الراوتر يفصل الدمج وقت الخمول وأحياناً ما يرجع إلا بإعادة تشغيل):
 * تحميل أطول (٨ ثواني، حد ١٥ ميقا) عشان البرج يرجّع النواقل الثانوية — برضو قراءة بس.
 */
export async function wakeCa(r: SavedRouter, force = false, heavy = false): Promise<WokeCa | null> {
  if (running.has(r.id) || AppState.currentState !== 'active' || isRouterBusy(r)) return getWoke(r.id);
  const gap = (misses.get(r.id) ?? 0) >= 2 ? MISS_GAP : MIN_GAP;
  if (!force && Date.now() - (lastTry.get(r.id) ?? 0) < gap) return getWoke(r.id);
  await burstRead(r, heavy);
  return getWoke(r.id);
}

/**
 * التحميل والقراءة نفسها — يرجّع أكثر قراءة فيها نواقل (أو null لو ما وصلنا الراوتر).
 * «حارس الدمج» (services/caGuard) يستخدمها بالخلفية مباشرة (بدون شرط التطبيق قدّام).
 */
export async function burstRead(r: SavedRouter, heavy = false): Promise<WokeCa | null> {
  if (running.has(r.id) || isRouterBusy(r)) return null;
  running.add(r.id);
  lastTry.set(r.id, Date.now());
  try {
    let stop = false;
    const burst = (heavy ? trafficBurst(8000, 15_000_000, () => stop) : trafficBurst(4500, 5_000_000, () => stop)).catch(() => 0);
    let best: WokeCa | null = null;
    for (const wait of heavy ? [2200, 1800, 1800, 1600] : [1800, 1400, 1200]) {
      await sleep(wait);
      const got = await withSession(r, async d => {
        const [c, s] = await Promise.all([
          d.getCarriers ? d.getCarriers().catch(() => [] as Carrier[]) : Promise.resolve([] as Carrier[]),
          d.getSignal ? d.getSignal().catch(() => null) : Promise.resolve(null),
        ]);
        return { carriers: c, signal: s, at: Date.now() } as WokeCa;
      }, false).catch(() => null);
      if (got && (!best || scc(got.carriers) > scc(best.carriers))) best = got;
    }
    stop = true;
    const used = await burst;
    diag(`[cawake] نواقل وقت التحميل: ${best ? best.carriers.map(c => (c.tech === 'NR' ? 'n' : 'B') + c.band).join('+') || '—' : 'ما وصلنا'} · ${Math.round(used / 1e5) / 10}MB`);
    if (best && scc(best.carriers) > 0) {
      misses.delete(r.id);
      if (hasCa(best)) noteCaSeen(r.id, realScc(best.carriers).length).catch(() => {});
      cache.set(r.id, best);
      subs.forEach(f => { try { f(r.id); } catch {} });
    } else misses.set(r.id, (misses.get(r.id) ?? 0) + 1);
    return best;
  } finally {
    running.delete(r.id);
  }
}

/** في دمج الحين (قراءة قصيرة بعد التحميل)؟ أساسي الـ5G في NSA مو دمج (utils/caView) */
export const hasCa = (w: WokeCa | null) => !!w && realScc(w.carriers).length > 0;
