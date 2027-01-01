/**
 * «حارس الدمج» بالخلفية (٥ ديسمبر — أعضاء: «الدمج نايم وما يشتغل إلا إذا فتحت التطبيق»).
 * يشتغل مع مهمة الخلفية (tasks/monitor) — حتى لو تنبيهات المراقبة طافية — ولكل الرواترات اللي تقرأ النواقل (getCarriers).
 * القرار في utils/caGuardCore: تحميل خفيف يصحّي الدمج، ولو عالق ← إعادة اتصال بالشركة (تلقائي) أو تنبيه (خفيف).
 * ما نغيّر أي إعداد في الراوتر — بس قطع البيانات ورجوعها (reconnectData) نفس زر «نشّط الدمج».
 */
import type { SavedRouter } from '../store/routers';
import { listRouters } from '../store/routers';
import { withSession, routerWrite, isRouterBusyAnywhere } from '../store/sessions';
import { getCaGuard, saveCaGuard, getCaGuardMode } from '../store/caGuard';
import { getGameLock } from '../store/gameLock';
import { ipHeld } from '../store/ipGuard';
import { getAutoState } from '../store/automation';
import { caDecide, caAfterBurst, caAfterFix } from '../utils/caGuardCore';
import { burstRead } from './caWake';
import { notify } from '../utils/notify';
import { diag } from './diag';
import { hasProAsync } from '../ui/proGate';
import type { Carrier } from '../drivers/types';
import { realScc } from '../utils/caView';

const BUSY_DOWN_BPS = 250_000;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const dayKey = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
/** أساسي الـ5G في NSA مو دمج — قبل ١٩ ديسمبر كان ينحسب، فالحارس ما يصحّي شي طول ما 5G شغال */
const scc = (l: Carrier[]) => realScc(l).length;
const nsa = (l: Carrier[]) => l.some(c => c.role === 'PCC' && c.tech === 'LTE') && l.some(c => c.tech === 'NR');

async function readCa(r: SavedRouter): Promise<{ scc: number; nsa: boolean; busy: boolean; online: boolean; rc: boolean } | null> {
  return withSession(r, async d => {
    if (!d.getCarriers) return null;
    const [c, tr, net] = await Promise.all([
      d.getCarriers().catch(() => null),
      d.getTraffic ? d.getTraffic().catch(() => null) : Promise.resolve(null),
      d.getNetworkInfo ? d.getNetworkInfo().catch(() => null) : Promise.resolve(null),
    ]);
    if (!c) return null;
    return { scc: scc(c), nsa: nsa(c), busy: !!tr && tr.downBytesPerSec > BUSY_DOWN_BPS, online: net ? net.connected !== false : true, rc: !!d.reconnectData };
  }, false).catch(() => null);
}

/** فحص راوتر واحد — يرجع true لو أرسل تنبيه */
export async function runCaGuard(r: SavedRouter, online = true): Promise<boolean> {
  if (r.host === 'demo' || r.host === 'device') return false;
  const mode = await getCaGuardMode();
  if (mode === 'off' || !online) return false;
  if (!(await hasProAsync())) return false; // Bandly Pro
  if (await isRouterBusyAnywhere(r)) return false;
  const o = await readCa(r);
  if (!o) return false;
  const hold = !!(await getGameLock(r.id).catch(() => null))
    || (await ipHeld(r.id, o.online).catch(() => false))
    || (await getAutoState(r.id).then(a => !!a.pending && Date.now() - a.pending.at < 20 * 60000).catch(() => false));
  const now = Date.now();
  const st0 = await getCaGuard(r.id);
  const { do: act, state } = caDecide(st0, { scc: o.scc, online: o.online, busy: o.busy, canReconnect: o.rc, hold, nsa: o.nsa }, now, dayKey(), mode);
  await saveCaGuard(r.id, state);
  if (act === 'none') return false;

  if (act === 'burst') {
    const w = await burstRead(r, false);
    const n = w ? scc(w.carriers) : 0;
    diag(`[caGuard] تصحية بالخلفية: ${n ? `رجع الدمج (${n} ثانوي)` : 'ما رجع'}`);
    await saveCaGuard(r.id, caAfterBurst(state, n, Date.now()));
    return false;
  }

  if (act === 'warn') {
    diag('[caGuard] الدمج عالق — تنبيه');
    notify('الدمج نايم 💤', `${r.name}: الترددات المدموجة ما رجعت حتى مع التحميل. افتح صفحة الراوتر واضغط «نشّط الدمج».`, r.id);
    return true;
  }

  // reconnect: قطع البيانات ورجوعها (~١٥ ثانية)
  diag('[caGuard] الدمج عالق — نعيد الاتصال بالشركة');
  try {
    await routerWrite(r, d => d.reconnectData!({ holdSecs: 8 }), { label: 'حارس الدمج' });
  } catch (e: any) {
    diag(`[caGuard] إعادة الاتصال فشلت: ${e?.message ?? e}`);
    return false;
  }
  await sleep(12_000);
  const w = await burstRead(r, true);
  const n = w ? scc(w.carriers) : 0;
  await saveCaGuard(r.id, caAfterFix(state, n, Date.now()));
  diag(`[caGuard] بعد إعادة الاتصال: ${n ? `رجع الدمج (${n} ثانوي)` : 'ما رجع'}`);
  notify(n ? 'رجّعنا الدمج ⚡' : 'الدمج نايم 💤',
    n ? `${r.name}: الدمج كان عالق فأعدنا الاتصال بالشركة — رجع ${n + 1} ترددات مدموجة.`
      : `${r.name}: أعدنا الاتصال والدمج ما رجع — غالباً البرج ما يعطي دمج الحين. لو طوّل، أعد تشغيل الراوتر.`, r.id);
  return true;
}

let running = false;
/** كل الرواترات — من مهمة الخلفية لما تنبيهات المراقبة طافية، أو عند فتح التطبيق */
export async function runCaGuardAll(): Promise<boolean> {
  if (running) return false;
  running = true;
  let fired = false;
  try {
    for (const r of await listRouters()) {
      if (await runCaGuard(r).catch(() => false)) fired = true;
    }
  } finally {
    running = false;
  }
  return fired;
}

/**
 * مهمة الخلفية لازم تكون مسجّلة عشان الحارس يشتغل والتطبيق مقفل — حتى لو العضو ما شغّل تنبيهات المراقبة.
 * ينادى عند فتح التطبيق (_layout) ولما يغيّر الإعداد.
 */
export async function ensureCaGuardTask(): Promise<void> {
  try {
    const m = await import('../tasks/monitor');
    const mode = await getCaGuardMode();
    const reg = await m.isMonitorRegistered();
    const { getWatchBg } = await import('../store/lockWatch');
    if ((mode !== 'off' || (await getWatchBg())) && !reg) {
      const { getMonitorSettings } = await import('../store/monitor');
      await m.startMonitor((await getMonitorSettings()).intervalMin || 15);
    }
    // «طافي»: ما نشيل المهمة — ممكن الحارس/التبديل حسب الوقت يحتاجونها، والفحص يطلع بسرعة لو ما فيه شي شغال
  } catch {}
}
