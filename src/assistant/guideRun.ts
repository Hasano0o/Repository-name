/**
 * تشغيل خطوات «مساعد Bandly» — كله عبر محركات مجرّبة، ما فيه أمر جديد للراوتر:
 *  • الفحص = scanPlan (قراءة بس) · التردد/البرج/القناة = runAutopilot بخطوة وحدة (يحفظ ويقارن ويرجّع)
 *  • لو الأرقام صارت أسوأ ← revertPilot لحاله · لو الراوتر بقى بلا شبكة ← freeRelease لحاله
 *  • النتيجة نقولها كما هي — «رجعت» ما تنقال إلا بعد قراءة تأكدها.
 */
import type { SavedRouter } from '../store/routers';
import { withSession } from '../store/sessions';
import { driverById } from '../drivers/registry';
import { isDemoHost } from '../drivers/demo';
import { freeRelease } from '../utils/safeLock';
import { measureWifi } from '../utils/latency';
import { scanPlan, runAutopilot, revertPilot, measureNow, choiceFromPlan, Measure } from './autopilot';
import { signalLevel, PilotPlan, PlanKey } from './pilotPlan';
import { buildGuide, compare, Guide, GuideCtx, ProblemId, Reading, Row } from './guide';

const err = (e: unknown) => String((e as any)?.message ?? e ?? '').slice(0, 140);

const NO_CELL = 'راوترك ما فيه شريحة، فما فيه إشارة أحسّنها. لو النت مقطوع شيك «خط الإنترنت» في صفحة الراوتر، ولو بطيء جرّب «الواي فاي بالغرف».';

/** الراوتر يرد؟ وماسك شبكة؟ */
async function link(r: SavedRouter): Promise<'up' | 'down' | 'away' | 'nocell'> {
  try {
    const on = await withSession(r, async d => {
      // راوتر بدون شريحة (زيكسل EX): كان ينحسب «مو ماسك شبكة» ويطلب من العضو يعيد تشغيله وهو شغّال (٢٦ ديسمبر)
      if (!d.isConnected && !d.getSignal) return null;
      if (d.isConnected) return d.isConnected();
      const s = d.getSignal ? await d.getSignal() : null;
      return !!s && (s.rsrp !== undefined || s.nrRsrp !== undefined);
    }, false);
    return on === null ? 'nocell' : on ? 'up' : 'down';
  } catch { return 'away'; }
}

async function readTemp(r: SavedRouter): Promise<number | undefined> {
  return withSession(r, async d => {
    const t = d.getTemps ? await d.getTemps().catch(() => []) : [];
    if (t.length) return Math.max(...t.map(x => x.c));
    return d.getExtras ? (await d.getExtras().catch(() => null))?.health?.tempC : undefined;
  }, false).catch(() => undefined);
}

export type Scan =
  | { ok: true; guide: Guide; before: Reading; plan: PilotPlan | null }
  | { ok: false; why: 'away' | 'error'; msg: string };

export async function startGuide(r: SavedRouter, problem: ProblemId, say: (s: string) => void): Promise<Scan> {
  const proto = driverById(r.driverId);
  const can: GuideCtx['can'] = {
    reboot: !!proto?.reboot,
    free: !!(proto?.setBand || proto?.unlockCell),
    bands: !!proto?.getBandConfig,
    restore: !!(proto?.readLockState && proto?.restoreLockState),
  };
  say('أتأكد من الراوتر…');
  const l = await link(r);
  if (l === 'away') return { ok: false, why: 'away', msg: '' };
  if (l === 'nocell') return { ok: false, why: 'error', msg: NO_CELL };
  if (l === 'down') {
    // مهما كانت الشكوى: بدون شبكة ما ينفع نجرّب شي قبل ما ترجع
    return { ok: true, guide: buildGuide('dead', { level: 'weak', m: {}, plan: null, can }), before: {}, plan: null };
  }
  let plan: PilotPlan | null = null, before: Measure;
  try {
    const s = await scanPlan(r, say);
    plan = s.plan; before = s.before;
  } catch (e) { return { ok: false, why: 'error', msg: err(e) }; }
  say('أشيك على الواي فاي والحرارة…');
  const [wifi, tempC, nrAvailable] = await Promise.all([
    isDemoHost(r.host) || r.host === 'device' ? Promise.resolve(null) : measureWifi(r.host).catch(() => null),
    readTemp(r),
    withSession(r, async d => (d.getSignal ? !!(await d.getSignal())?.nrAvailable : false), false).catch(() => false),
  ]);
  const sa = before.rsrp === undefined;
  const level = signalLevel(sa ? before.nrRsrp : before.rsrp, sa ? before.nrSinr : before.sinr);
  // «النت مقطوع» والراوتر ماسك شبكة: لو البنق يرد فالنت شغال ← نعاملها «يقطع»
  const p: ProblemId = problem === 'dead' ? 'drops' : problem;
  const guide = buildGuide(p, { level, m: before, wifi, tempC, nrAvailable, plan, can });
  if (problem === 'dead') guide.say.unshift(before.ping !== undefined ? 'الراوتر ماسك الشبكة والنت يرد الحين. ممكن طاح ورجع.' : 'الراوتر ماسك الشبكة بس النت ما يرد. تأكد من الباقة، وكمّل معي.');
  return { ok: true, guide, before: { ...before, lan: wifi?.samples ? wifi.min : undefined }, plan };
}

export interface StepOut {
  status: 'better' | 'same' | 'done' | 'fail' | 'skip';
  text: string[];
  rows: Row[];
  after?: Measure;
}

/** تردد / برج / قناة — خطوة وحدة، والإرجاع كله تلقائي */
export async function runPilotStep(
  r: SavedRouter, k: PlanKey, plan: PilotPlan, before: Measure | undefined,
  say: (s: string) => void, isCancelled: () => boolean,
): Promise<StepOut> {
  const choice = choiceFromPlan(plan, { band: k === 'band', tower: k === 'tower', wifi: k === 'wifi' });
  const rep = await runAutopilot(r, { onSteps: () => {}, onStatus: say, isCancelled, choice, before });
  const st = rep.steps.find(s => s.key === k), fin = rep.steps.find(s => s.key === 'final');
  const text: string[] = [];
  if (st?.note) text.push(st.note);

  // صار أسوأ بعد ما ثبّت ← نرجّعه لحالنا
  if (rep.worse) {
    say('الأرقام صارت أسوأ، أرجّع إعدادك…');
    try {
      const back = await revertPilot(r, rep, say);
      text.push(`الأرقام نزلت (${rep.worse}) فرجّعت إعدادك بنفسي.`, back);
    } catch (e) { text.push(`الأرقام نزلت وما قدرت أرجّع إعدادك: ${err(e)}`); }
  }
  // آخر حماية: الراوتر بقى بلا شبكة
  const l = await link(r);
  if (l === 'away') {
    text.push('ما أوصل للراوتر الحين. تأكد إن جوالك على واي فاي الراوتر. إعدادك محفوظ، ولو التجربة انقطعت أكمّل إرجاعه أول ما تتصل وتفتح التطبيق.');
    return { status: 'fail', text, rows: [] };
  }
  if (l === 'down') {
    say('الإشارة طاحت، أرجّعها لك الحين…');
    const back = await freeRelease(r, say).catch(() => false);
    text.push(back ? 'طاحت الإشارة، ففكّيت التثبيت ورجعت الشبكة ✓' : 'الإشارة ما رجعت للحين. اختر «النت مقطوع» ونكمّل بالترتيب.');
    return { status: back ? 'same' : 'fail', text, rows: [] };
  }
  if (isCancelled()) return { status: 'skip', text: text.length ? text : ['وقّفناها.'], rows: [] };
  if (rep.worse) return { status: 'same', text, rows: [] };
  if (st?.status === 'fail') return { status: 'fail', text, rows: [] };
  if (st?.status === 'ok') {
    const c = compare(rep.before, rep.after);
    if (fin?.status === 'fail' && fin.note) text.push(fin.note);
    return { status: rep.changed.length ? 'better' : 'same', text, rows: c.rows, after: rep.after };
  }
  return { status: st?.status === 'skip' ? 'skip' : 'same', text, rows: [], after: rep.after };
}

/** «رجّع الإشارة» */
export async function runFreeStep(r: SavedRouter, say: (s: string) => void): Promise<StepOut> {
  const ok = await freeRelease(r, say).catch(() => false);
  return ok
    ? { status: 'better', text: ['رجعت الإشارة ✓ الراوتر لقط أقوى برج لحاله.'], rows: [] }
    : { status: 'fail', text: ['ما رجعت للحين. نكمّل للخطوة اللي بعدها.'], rows: [] };
}

/** بعد خطوة يدوية: قراءة ثانية ومقارنة */
export async function remeasure(r: SavedRouter, wifi = false): Promise<{ link: 'up' | 'down' | 'away'; m?: Reading }> {
  const l = await link(r);
  if (l !== 'up') return { link: l === 'nocell' ? 'away' : l };
  const m = await measureNow(r).catch(() => undefined);
  const w = wifi && !isDemoHost(r.host) && r.host !== 'device' ? await measureWifi(r.host).catch(() => null) : null;
  return { link: l, m: m && { ...m, lan: w?.samples ? w.min : undefined } };
}
