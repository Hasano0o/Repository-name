/**
 * «حارس التثبيت» — يشتغل مع مهمة المراقبة بالخلفية وعند فتح التطبيق (_layout).
 * بعد ما العضو يثبّت برج/تردد (safeApply kept ← startWatch) نقارن الإشارة بالقراءة وقت التثبيت:
 * لو الإشارة أو ضغط البرج أسوأ ٣ فحوصات والسرعة نزلت ٣٠٪ فعلاً (أو النت طاح وهو مثبّت) ← نرجّع إعداده اللي كان قبل التثبيت
 * (restoreLockState) أو نفك للتلقائي لو ما عندنا لقطة. الوضع «اسألني» يرسل تنبيه بدل ما يرجّع.
 * قواعد: ما نحكم أول ٢٠ دقيقة · مرتين باليوم بالكثير · ما نقطع والبيت يحمّل · ما نلمس «ثبّت للعب» ولا عملية ثانية.
 * العضو غيّر الإعداد بنفسه (أو سوّى رسيت) ← ننسى بدون ما نلمس شي.
 */
import type { SavedRouter } from '../store/routers';
import { listRouters } from '../store/routers';
import { withSession, withSessionPatient, withRouterLock, isRouterBusyAnywhere } from '../store/sessions';
import { getWatch, saveWatch, clearWatch, getWatchMode } from '../store/lockWatch';
import { getGameLock } from '../store/gameLock';
import { ipHeld } from '../store/ipGuard';
import { getAutoState } from '../store/automation';
import { getBestPending } from '../store/bestLocks';
import { stepBestPending, forgetBestState } from './bestLocks';
import { watchVerdict, watchStep, watchSig, speedDropped, canTest, noteTest, SETTLE_MS, type WatchState } from '../utils/lockWatchCore';
import { lightDownload } from '../utils/speedtest';
import { isNoService } from '../utils/signal';
import { notify } from '../utils/notify';
import { diag } from './diag';
import type { LockSnapshot } from '../drivers/lockSnapshot';
import type { Signal } from '../drivers/types';
import { hasProAsync } from '../ui/proGate';

const BUSY_DOWN_BPS = 250_000;
const dayKey = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

const measuring = new Set<string>();
/** اختبار سرعة قصير. null = ما قدرنا نقيس (أو العضو غيّر شي وقت القياس) فما نحكم */
async function testSpeed(r: SavedRouter, w: WatchState): Promise<number | null> {
  if (measuring.has(r.id)) return null;
  measuring.add(r.id);
  try {
    const mbps = await lightDownload().catch(() => null);
    const now = await getWatch(r.id);
    if (!now || now.at !== w.at || (await isRouterBusyAnywhere(r))) return null;
    return mbps && mbps > 0 ? mbps : null;
  } finally { measuring.delete(r.id); }
}

/** السرعة وقت التثبيت (اللي نقارن فيها بعدين) — مرة وحدة، والنت هادي والإشارة مثل وقت التثبيت */
async function saveBaseSpeed(r: SavedRouter, w: WatchState): Promise<void> {
  const s = noteTest(w, Date.now(), dayKey());
  await saveWatch(r.id, s);
  const mbps = await testSpeed(r, s);
  if (mbps === null) return;
  await saveWatch(r.id, { ...s, base: { ...s.base, mbps } });
  diag(`[lockWatch] السرعة وقت التثبيت: ${Math.round(mbps)} ميقا`);
}

/** بعد التثبيت بشوي (utils/safeLock) — نفس فحص الحارس، وأول ٢٠ دقيقة ما يرجّع شي */
export async function measureWatchBase(r: SavedRouter): Promise<void> {
  if (r.host === 'demo' || r.host === 'device') return;
  const w = await getWatch(r.id);
  const age = w ? Date.now() - w.at : 0;
  // التثبيت أحدث من كذا = فيه تجارب ورا بعض، وكل تثبيت له مؤقته · والمؤقت ممكن يتأخر لو التطبيق نام
  if (w && w.base.mbps === undefined && age >= 80_000 && age < SETTLE_MS) await runLockWatch(r, false);
}

export interface WatchOutcome { msg: string; ask?: () => Promise<string> }

/** يرجّع العضو لإعداده قبل التثبيت — يرجع جملة للعضو */
export async function restoreBeforeLock(r: SavedRouter): Promise<string> {
  const w = await getWatch(r.id);
  if (!w) return 'ما فيه إعداد محفوظ';
  const prev = w.prev as LockSnapshot | null;
  if (prev && prev.driver === r.driverId) {
    await withRouterLock(r, () => withSessionPatient(r, d => {
      if (!d.restoreLockState) throw new Error('هذا النوع ما يدعم الإرجاع');
      return d.restoreLockState(prev);
    }, 90_000), { label: 'حارس التثبيت' });
  } else {
    const { freeRelease } = await import('../utils/safeLock');
    await freeRelease(r);
  }
  await clearWatch(r.id);
  return prev ? `رجّعنا إعدادك اللي كان قبل «${w.label}»` : 'رجّعنا الراوتر يختار أقوى برج بنفسه';
}

export async function runLockWatch(r: SavedRouter, background: boolean, pre?: { sig: Signal | null; online: boolean }): Promise<WatchOutcome | null> {
  const w = await getWatch(r.id);
  const bp = await getBestPending(r.id);
  if (!w && !bp) return null;
  if (!(await hasProAsync())) return null; // Bandly Pro: حارس التثبيت
  const mode = await getWatchMode();
  if (mode === 'off' && !bp) return null;
  if (await getGameLock(r.id)) return null;
  if (await isRouterBusyAnywhere(r)) return null;

  const data = await withSession(r, async d => {
    const sig = pre ? pre.sig : d.getSignal ? await d.getSignal().catch(() => null) : null;
    let online = pre?.online;
    if (online === undefined) {
      const net = d.getNetworkInfo ? await d.getNetworkInfo().catch(() => null) : null;
      online = net ? net.connected !== false : d.isConnected ? await d.isConnected().catch(() => true) : true;
    }
    const active = d.getActiveLock ? await d.getActiveLock().catch(() => undefined) : undefined;
    const summary = d.readLockState ? (await d.readLockState().catch(() => null))?.summary : undefined;
    const tr = d.getTraffic ? await d.getTraffic().catch(() => null) : null;
    return { sig, online: !!online && !isNoService(sig ?? undefined, !!online), active, summary, busy: !!tr && tr.downBytesPerSec > BUSY_DOWN_BPS };
  }, false).catch(() => null);
  if (!data) return null;

  // «إعداداتي الممتازة»: نفس القراءة تأكّد المرشّح أو تشيله (المقارنة بالملخص — active فاضي مع وضع الشبكة وهواوي القديم)
  if (bp) await stepBestPending(r, bp, data.sig, data.online, data.summary).catch(() => {});
  if (!w || mode === 'off') return null;

  // الراوتر ما عاد مثبّت (العضو فك أو سوّى رسيت) ← ننسى
  if (data.active === null) { await clearWatch(r.id); return null; }

  const sig = watchSig(data.sig);
  const v = watchVerdict(w.base, sig, data.online, !data.busy);
  const step = watchStep(w, v, Date.now(), dayKey(), data.summary);
  if (step.do === 'forget') { diag('[lockWatch] الإعداد تغيّر — ننسى'); await clearWatch(r.id); return null; }
  if (step.do === 'none') {
    let s = step.state;
    const fresh = v.kind === 'ok' && !data.busy && sig?.rsrp !== undefined && !!s.base.nr === !!sig.nr;
    if (fresh && s.base.rsrq === undefined && sig!.rsrq !== undefined) s = { ...s, base: { ...s.base, rsrq: sig!.rsrq } };
    if (fresh && s.base.mbps === undefined && canTest(s, Date.now(), dayKey())) await saveBaseSpeed(r, s);
    else await saveWatch(r.id, s);
    return null;
  }

  // البيت يحمّل والنت شغال ← ما نقطعه الحين، نشوف الفحص الجاي
  if (data.busy && v.kind !== 'down') { await saveWatch(r.id, step.state); return null; }

  let state = step.state;
  let reason = step.reason;
  if (step.do === 'speed') {
    state = noteTest(state, Date.now(), dayKey());
    await saveWatch(r.id, state);
    const mbps = await testSpeed(r, state);
    if (mbps === null) return null;
    const drop = speedDropped(state.base.mbps!, mbps);
    if (!drop) {
      diag(`[lockWatch] ${reason} بس السرعة زينة (${Math.round(state.base.mbps!)} ← ${Math.round(mbps)}) — نخلي التثبيت`);
      await saveWatch(r.id, { ...state, bad: 0, badAt: undefined });
      return null;
    }
    reason = `${reason}، ${drop}`;
  }

  const why = `${r.name}: الإعداد المثبّت («${w.label}») صار أضعف من وقت ما ثبّته — ${reason}`;
  diag(`[lockWatch] ${why}`);

  if (mode === 'ask') {
    if (w.askedAt && Date.now() - w.askedAt < 2 * 3600_000) { await saveWatch(r.id, state); return null; }
    await saveWatch(r.id, { ...state, askedAt: Date.now() });
    if (background) notify('🛡️ حارس التثبيت', `${why}. افتح Bandly ورجّع إعدادك.`, r.id);
    return { msg: why, ask: () => restoreBeforeLock(r) };
  }

  await saveWatch(r.id, { ...state, acts: (state.acts ?? 0) + 1 });
  try {
    await forgetBestState(r, state.applied ?? data.summary).catch(() => {});
    const done = await restoreBeforeLock(r);
    try { void (await import('./errors')).reportError('auto-revert:lockWatch', why.slice(0, 200), r); } catch {}
    const msg = `${why}.\n${done} ✓`;
    if (background) notify('🛡️ حارس التثبيت', msg, r.id);
    return { msg };
  } catch (e: any) {
    diag(`[lockWatch] الإرجاع فشل: ${String(e?.message ?? e).slice(0, 80)}`);
    return null;
  }
}

let running = false;
/** كل الرواترات اللي عليها حارس — عند فتح التطبيق، أو بالخلفية لو العضو شغّل خيارها (tasks/monitor) */
export async function runLockWatchAll(background = false): Promise<WatchOutcome[]> {
  if (running) return [];
  running = true;
  try {
    const out: WatchOutcome[] = [];
    for (const r of await listRouters()) {
      if (r.host === 'demo' || r.host === 'device') continue;
      if (!(await getWatch(r.id)) && !(await getBestPending(r.id))) continue;
      // نفس شروط مهمة المراقبة: «حماية الآي بي» والصيانة الليلية ما نقطع عليهم
      if (background && ((await ipHeld(r.id).catch(() => false))
        || (await getAutoState(r.id).then(a => !!a.pending && Date.now() - a.pending.at < 20 * 60_000).catch(() => false)))) continue;
      const o = await runLockWatch(r, background).catch(() => null);
      if (o) out.push(o);
    }
    return out;
  } finally {
    running = false;
  }
}
