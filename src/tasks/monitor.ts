import * as TaskManager from 'expo-task-manager';
import * as BackgroundFetch from 'expo-background-fetch';
import { listRouters } from '../store/routers';
import { withSession } from '../store/sessions';
import {
  getMonitorSettings, loadMonStates, saveMonStates, RouterMonState,
} from '../store/monitor';
import { connLevel, LEVEL_LABEL, parseNrBands, Level } from '../utils/signal';
import { notify } from '../utils/notify';
import { Signal, NetworkInfo, Usage, DataPlan } from '../drivers/types';
import { recordUsage } from '../store/usageLog';
import { recordDevUsage } from '../store/devUsageLog';
import { getManualPlan, setManualPlan } from '../store/manualPlan';
import { planStatus, dueAlert } from '../utils/manualPlan';
import { addGameLog, listGameLog } from '../store/gameLog';
import { measureUrl, regionUrls, selectedRegion, gameScore } from '../utils/latency';
import { reportOutage } from '../services/community';
import { buildWeekly, weeklyLines, weeklyDue, markWeeklySent } from '../utils/weekly';
import { runAutomation } from './automation';
import { getAutoState } from '../store/automation';
import { runGuard } from './guard5g';
import { runHealer } from './healer';
import { runLockWatch, runLockWatchAll } from '../services/lockWatch';
import { getWatchBg } from '../store/lockWatch';
import { runCaGuard, runCaGuardAll } from '../services/caGuard';
import { recoverPauses } from '../services/netPause';
import { checkGameLock } from '../services/gameLockGuard';
import { ipHeld } from '../store/ipGuard';
import { pushWidget, noteWidgetTemp } from '../services/widget';

export const MONITOR_TASK = 'bandly-monitor-v1';

const GOOD: Level[] = ['excellent', 'good'];
const BAD: Level[] = ['fair', 'poor'];

/**
 * فحص كل الرواترات المحفوظة ومقارنة حالتها بآخر حالة معروفة، وإرسال تنبيه عند التغيّر.
 * لا يقرأ ولا يخزّن أي كلمات مرور أو بيانات حساسة — فقط الإشارة والاستهلاك.
 * يرجع true لو أرسل أي تنبيه (عشان يبلّغ نظام الخلفية إن فيه بيانات جديدة).
 */
export async function runMonitorCheck(): Promise<boolean> {
  // «إيقاف النت» خلص وقته ← يرجع النت حتى لو تنبيهات المراقبة طافية
  const back = await recoverPauses().catch(() => null);
  if (back) notify('✓ رجع النت', back);
  const settings = await getMonitorSettings();
  // «حارس الدمج» يشتغل حتى لو تنبيهات المراقبة طافية (services/caGuard)
  if (!settings.enabled) {
    // «حارس التثبيت بالخلفية» — اختياري من الإعدادات
    const fixed = (await getWatchBg()) ? (await runLockWatchAll(true).catch(() => [])).length > 0 : false;
    return (await runCaGuardAll().catch(() => false)) || fixed;
  }

  const routers = await listRouters();
  if (!routers.length) return false;

  const states = await loadMonStates();
  const a = settings.alerts;
  let fired = false;

  const AUTH_FAIL_PATTERN = /(كلمة المرور|جلسة عالقة|جلسة أخرى|محاولات كثيرة|تعذّر تسجيل الدخول|108006|108007|108001|108002)/;
  const AUTH_COOLDOWN_MS = 6 * 60 * 60 * 1000; // 6 ساعات
  let bgPinged = false;
  let widgetDone = false;
  for (const r of routers) {
    // ═══ تخطى الراوتر لو فشل الدخول آخر 6 ساعات — يمنع قفل الحساب ═══
    const prev0 = states[r.id] ?? {};
    if (prev0.authFailedAt && Date.now() - prev0.authFailedAt < AUTH_COOLDOWN_MS) {
      continue;
    }
    try {
      const [sig, net, usage, plan] = (await withSession(r, async d => Promise.all([
        d.getSignal ? d.getSignal().catch(() => null) : Promise.resolve(null),
        d.getNetworkInfo ? d.getNetworkInfo().catch(() => null) : Promise.resolve(null),
        d.getUsage ? d.getUsage().catch(() => null) : Promise.resolve(null),
        d.getDataPlan ? d.getDataPlan().catch(() => null) : Promise.resolve(null),
      ]))) as [Signal | null, NetworkInfo | null, Usage | null, DataPlan | null];

      // ويدجت الشاشة الرئيسية (١.١.٣): أول راوتر فيه قراءة
      if (sig && !widgetDone) { widgetDone = true; pushWidget(sig, { id: r.id, name: r.name, carrier: net?.operator, connected: net?.connected !== false }); }
      const prev: RouterMonState = states[r.id] ?? {};
      // الاستهلاك اليومي: كل قراءة بالخلفية تخلي حساب «اليوم» و«الأسبوع» أدق
      if (r.driverId === 'hwwifi') await withSession(r, async d => (d.getDeviceUsage ? d.getDeviceUsage() : null)).then(x => recordDevUsage(r.id, x)).catch(() => null);
      const ulog = await recordUsage(r.id, usage).catch(() => null);
      // «باقتي» (الباقة اليدوية): تنبيه ٨٠٪ و٩٥٪ و١٠٠٪ — مرة لكل عتبة في كل دورة
      if (a.dataPlan && ulog) {
        const mp = await getManualPlan(r.id).catch(() => null);
        if (mp) {
          const st = planStatus(mp, ulog, Date.now());
          const th = dueAlert(mp, st);
          if (th) {
            notify(th === 100 ? 'خلصت باقتك 🚨' : 'تنبيه الباقة 📦',
              th === 100 ? `${r.name}: خلصت باقة ${mp.sizeGB} جيجا حسب عدّاد الراوتر.` : `${r.name}: استهلكت ${st.pct}% من باقة ${mp.sizeGB} جيجا · باقي ${st.daysLeft} يوم للتجديد.`, r.id);
            fired = true;
            await setManualPlan(r.id, { ...mp, alert: { cycle: st.cycle, at: th } }).catch(() => {});
          }
        }
      }

      // ما قدرنا نوصل الراوتر (الجوال بعيد عن الشبكة مثلاً) — نتجاهل، ما نرسل انقطاع
      const reachable = sig !== null || net !== null;
      if (!reachable) {
        states[r.id] = { ...prev, at: Date.now() };
        continue;
      }

      const next: RouterMonState = { ...prev, at: Date.now() };
      const online = net?.connected ?? true;
      next.online = online;

      // ═══ أوقات الزحمة: قياس بنق خفيف (٦ طلبات) لسيرفر اللعبة المختار — مرة كل ٢٥ دقيقة على الأكثر ═══
      // وصلنا الراوتر = الجوال على شبكته، فالقياس يمر من نفس الراوتر (مو من شبكة الجوال)
      if (online && !bgPinged) {
        bgPinged = true;
        try {
          const last = (await listGameLog(r.id)).filter(e => e.src === 'bg').pop();
          if (!last || Date.now() - last.at > 25 * 60_000) {
            const reg = await selectedRegion();
            const res = await measureUrl(regionUrls(reg), 6, 2500);
            if (res.samples >= 3) {
              await addGameLog(r.id, { at: Date.now(), region: reg.id, score: gameScore(res), median: res.median, jitter: res.jitter, lossPct: res.lossPct, src: 'bg' });
            }
          }
        } catch {}
      }

      // ═══ المجتمع: نحفظ البرج، ولما يرجع النت نبلّغ عن فترة الانقطاع ═══
      const tw = sig?.enodebId || sig?.cellId;
      if (tw) { next.tower = String(tw); next.operator = net?.operator ?? prev.operator; }
      // انقطاع بسبب الصيانة الليلية (إعادة تشغيل متعمدة) ما نبلّغ عنه ولا ننبه
      const rebooting = await getAutoState(r.id).then(a => !!a.pending && Date.now() - a.pending.at < 20 * 60000).catch(() => false);
      if (!online && !prev.offlineSince && !rebooting) next.offlineSince = Date.now();
      if (online && prev.offlineSince) {
        const tower = next.tower ?? prev.tower;
        if (tower) await reportOutage({ tower, operator: next.operator ?? prev.operator ?? '' }, prev.offlineSince, Date.now()).catch(() => {});
        next.offlineSince = undefined;
      }

      // انقطاع الاتصال
      if (a.disconnect && prev.online === true && !online && !rebooting) {
        notify('انقطع الاتصال', `راوتر ${r.name} فقد الاتصال بالشبكة.`, r.id);
        fired = true;
      }

      if (online && sig) {
        const level = connLevel(sig);
        next.level = level;
        const hasNr = sig.nrRsrp !== undefined || parseNrBands(sig.nrBand).length > 0;
        next.hadNr = hasNr;

        if (a.signalDrop && prev.level && GOOD.includes(prev.level) && BAD.includes(level)) {
          notify('إشارتك ضعفت 📉', `${r.name}: صارت ${LEVEL_LABEL[level]}. جرّب توجيه الأنتنا أو أفضل تردد.`, r.id);
          fired = true;
        }
        if (a.signalRecover && prev.level && BAD.includes(prev.level) && GOOD.includes(level)) {
          notify('إشارتك تحسّنت 📈', `${r.name}: صارت ${LEVEL_LABEL[level]}.`, r.id);
          fired = true;
        }
        if (a.nr5g && prev.hadNr === false && hasNr) {
          notify('رجعت شبكة 5G ⚡', `${r.name}: تم الاتصال بشبكة 5G.`, r.id);
          fired = true;
        }
      }

      // الحرارة: فوق ٧٥° ننبّه — مرة كل ٦ ساعات بالكثير (ما نزعج كل فحص في الظهر)
      if (a.heat !== false && online) {
        const temps = await withSession(r, async d => (d.getTemps ? d.getTemps() : [])).catch(() => []);
        const max = temps.length ? Math.max(...temps.map(x => x.c)) : 0;
        noteWidgetTemp(r.id, max);
        if (max >= 75 && (!prev.heatAlertAt || Date.now() - prev.heatAlertAt > 6 * 3600_000)) {
          notify('الراوتر حار 🌡️', `${r.name}: وصل ${max}° — بعّده عن الشمس وخلّ حوله تهوية، الحر يخفّض السرعة.`, r.id);
          next.heatAlertAt = Date.now();
          fired = true;
        }
      }

      // استهلاك الباقة
      if (a.dataPlan && plan && plan.limitBytes > 0 && usage) {
        const used = (usage.downloadBytes ?? 0) + (usage.uploadBytes ?? 0);
        const pct = Math.floor((used / plan.limitBytes) * 100);
        const prevBucket = prev.usageBucket ?? 0;
        let bucket = prevBucket;
        for (const th of [70, 90, 100]) {
          if (pct >= th && prevBucket < th) {
            notify(
              th === 100 ? 'انتهت الباقة 🚨' : 'تنبيه استهلاك 📊',
              th === 100 ? `خلصت باقة ${r.name} (${pct}%).` : `استهلكت ${th}% من باقة ${r.name}.`,
              r.id,
            );
            fired = true;
            bucket = th;
          }
        }
        if (pct < 70) bucket = 0; // دورة جديدة — نصفّر
        next.usageBucket = bucket;
      }

      states[r.id] = next;

      // ═══ «ثبّت للعب» — خلص وقته أو النت طاح عليه ← نرجّع إعداد العضو ═══
      // «حماية الآي بي» (بعد آي بي ممتاز): ما نسوي شي يقطع الاتصال والنت شغال
      const held = await ipHeld(r.id, online).catch(() => false);
      if (!rebooting && !held && (await checkGameLock(r, online, true).catch(() => null))) fired = true;

      // ═══ حارس 5G — يرجّع التلقائي لو التركيبة المثبّتة طيّحت النت ═══
      if (!rebooting && !held && (await runGuard(r, sig, online).catch(() => false))) fired = true;

      // ═══ الحارس — يصلّح لحاله بالتدريج (بدون خدمة / إشارة ضعيفة / 5G طاح) ═══
      if (!rebooting && !held && (await runHealer(r, sig, online).catch(() => false))) fired = true;
      // «حارس التثبيت»: التثبيت صار أسوأ من وقت ما انضبط ← نرجّع إعداد العضو (services/lockWatch)
      if (!rebooting && !held && (await runLockWatch(r, true, { sig, online }).catch(() => null))) fired = true;

      // ═══ «حارس الدمج»: الدمج نايم/عالق ← تحميل خفيف يصحّيه، ولو عالق نعيد الاتصال (services/caGuard) ═══
      if (!rebooting && (await runCaGuard(r, online).catch(() => false))) fired = true;

      // ═══ التبديل حسب الوقت والصيانة الليلية ═══
      if (!held && (await runAutomation(r, sig).catch(() => false))) fired = true;

      // ═══ الملخص الأسبوعي — مساءً، مرة بالأسبوع، لو فيه بيانات ═══
      const hr = new Date().getHours();
      if (hr >= 17 && hr <= 23 && (await weeklyDue(r.id))) {
        const w = await buildWeekly(r.id);
        if (w.checks >= 3 || w.sessions >= 1) {
          const lines = weeklyLines(w);
          if (lines.length) {
            notify('📅 أسبوعك مع Bandly', `${r.name}: ${lines.slice(0, 3).join(' · ')}`, r.id);
            fired = true;
          }
          await markWeeklySent(r.id);
        }
      }
    } catch {
      // نتجاهل هذا الراوتر ونكمل الباقي
    }
  }

  await saveMonStates(states);
  return fired;
}

TaskManager.defineTask(MONITOR_TASK, async () => {
  try {
    const changed = await runMonitorCheck();
    return changed
      ? BackgroundFetch.BackgroundFetchResult.NewData
      : BackgroundFetch.BackgroundFetchResult.NoData;
  } catch {
    return BackgroundFetch.BackgroundFetchResult.Failed;
  }
});

export async function isMonitorRegistered(): Promise<boolean> {
  try { return await TaskManager.isTaskRegisteredAsync(MONITOR_TASK); } catch { return false; }
}

export async function startMonitor(intervalMin: number): Promise<void> {
  await BackgroundFetch.registerTaskAsync(MONITOR_TASK, {
    minimumInterval: Math.max(15, intervalMin) * 60,
    stopOnTerminate: false,
    startOnBoot: true,
  });
}

export async function stopMonitor(): Promise<void> {
  try {
    if (await isMonitorRegistered()) await BackgroundFetch.unregisterTaskAsync(MONITOR_TASK);
  } catch {}
}
