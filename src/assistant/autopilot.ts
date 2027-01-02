/**
 * «الضبط الشامل» — المساعد يدير الراوتر بنفسه خطوة خطوة، بمحركات Bandly الموجودة:
 *   ١) فحص «قبل»  ٢) أفضل تردد 4G  ٣) أفضل برج  ٤) أفضل قناة واي فاي  ٥) فحص «بعد» + تقرير
 *
 * قواعد الأمان (ما تنكسر):
 *  • كل الشغل داخل قفل الراوتر (withRouterLock) — ما يتداخل مع أي أداة ثانية.
 *  • قبل أي تغيير ناخذ لقطة الإعداد (readLockState) ونرجّعها بعد التجارب — وبعدها التثبيت النهائي
 *    عبر safeApply: يقيس قبل وبعد، ولو صار أسوأ يرجّع لحاله.
 *  • الأبراج: نحترم cellLockRisk (ZTE) — نتخطاها ونقول ليش.
 *  • ما فيه ضبط مصنع ولا تغيير كلمات مرور. الإلغاء يوقف ويرجّع.
 */
import { SavedRouter } from '../store/routers';
import { withSession, withSessionPatient, withRouterLock, RouterOp } from '../store/sessions';
import { driverById } from '../drivers/registry';
import type { RouterDriver, CellTower, CellLockState, BandConfig, Signal, WifiRadio } from '../drivers/types';
import type { LockSnapshot } from '../drivers/lockSnapshot';
import { dropBody } from '../utils/drain';
import { readSnapOrStop, safeApply, waitOnline, snapshot, restoreOrFree } from '../utils/safeLock';
import { savePending, clearPending } from '../store/pendingRestore';
import { measureUrl, regionUrls, selectedRegion, gameScore, gamingGrade, LatencyResult } from '../utils/latency';
import { runTowerTrials, TrialTarget } from '../utils/towerTrial';
import { groupTowers, loadConfirmed, bandName } from '../utils/towers';
import { bandLabel } from '../utils/bands';
import { operatorBands, seenOperatorBands } from '../store/operator';
import { servingBands, verifyServing, knownBands } from '../utils/bandVerify';
import { bandCandidates, anchoredSets, towerOpenBands, safeTowerTargets, pickTower } from './pilotPlan';
import { getTowerTry } from '../store/towerTry';
import { saveReleaseSnap } from '../store/lockSnap';
import { loadTrials } from '../utils/safeLock';
import type { Carrier } from '../drivers/types';
import { buildPlan, PilotPlan, PlanTarget, worseAfter } from './pilotPlan';
import { fetchCombos, reportObs, comboKey, getConsent, TowerRef, TowerCombos } from '../services/community';

export type StepKey = 'check' | 'band' | 'tower' | 'wifi' | 'final';
export type StepStatus = 'wait' | 'run' | 'done' | 'ok' | 'same' | 'skip' | 'fail';
export interface PilotStep { key: StepKey; title: string; status: StepStatus; note?: string }

export interface Measure {
  rsrp?: number; sinr?: number; nrRsrp?: number; nrSinr?: number;
  band?: string; nrBand?: string;
  ping?: number; jitter?: number; game?: number;
}
export interface PilotReport {
  before?: Measure; after?: Measure; steps: PilotStep[]; changed: string[];
  /** الأرقام بعد التغيير أسوأ بوضوح — وصف (والشاشة تعرض «رجّع إعدادي») */
  worse?: string;
  /** للإرجاع: إعداد الترددات/الأبراج قبل أي تغيير + قناة الواي فاي الأصلية */
  startSnap?: LockSnapshot;
  wifiOrig?: { band: '2.4' | '5'; channel: string };
}

/** «رجّع إعدادي» بعد «الضبط الشامل»: القناة الأصلية + الترددات/الأبراج زي ما كانت (بتأكد) */
export async function revertPilot(r: SavedRouter, rep: PilotReport, onStatus: (s: string) => void): Promise<string> {
  const done: string[] = [];
  if (rep.wifiOrig) {
    const w = rep.wifiOrig;
    onStatus(`إرجاع قناة الواي فاي ${w.channel === '0' ? 'تلقائي' : w.channel}…`);
    await withSession(r, d => d.setWifiChannel!(w.band, w.channel), false).catch(e => {
      if (!/network|abort|timeout|مهلة|ما رد/i.test(errText(e))) throw e;
    });
    await afterChannelChange(r.host, () => false);
    done.push('قناة الواي فاي');
  }
  const snap = rep.startSnap;
  if (snap && rep.changed.some(c => !c.startsWith('قناة الواي فاي'))) {
    onStatus('إرجاع الترددات والبرج زي ما كانت…');
    const back = await withRouterLock(r, op => restoreOrFree(r, snap, onStatus, op), { label: 'رجّع إعدادي (الضبط الشامل)' });
    done.push(back.freed ? 'الترددات (فكّينا التثبيت — الراوتر يختار أقوى برج)' : 'الترددات والبرج');
  }
  onStatus('');
  return done.length ? `رجع: ${done.join('، ')}` : 'ما فيه شي يرجع';
}

/** القياس الأخير بعد ما الشبكة تستقر: نقيس، ولو طلع أسوأ ننتظر ونقيس مرة ثانية وناخذ الأفضل */
async function measureSettled(r: SavedRouter, before: Measure | undefined, onStatus: (s: string) => void): Promise<Measure> {
  await sleep(8000);
  const m1 = await measureNow(r);
  if (!worseAfter(before, m1)) return m1;
  onStatus('القراءة الأولى أسوأ — انتظار استقرار الشبكة وقياس ثاني…');
  await sleep(12000);
  const m2 = await measureNow(r);
  const score = (m: Measure) => (m.game ?? 0) * 2 - (m.ping ?? 999) / 10 - (m.jitter ?? 99) / 5;
  return score(m2) >= score(m1) ? m2 : m1;
}

export const STEP_TITLES: Record<StepKey, string> = {
  check: 'نفحص اتصالك الحين',
  band: 'أفضل تردد',
  tower: 'أفضل برج',
  wifi: 'أفضل قناة واي فاي',
  final: 'نفحص مرة ثانية ونقارن',
};
export const freshSteps = (): PilotStep[] =>
  (Object.keys(STEP_TITLES) as StepKey[]).map(key => ({ key, title: STEP_TITLES[key], status: 'wait' }));

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const errText = (e: unknown) => String((e as any)?.message ?? e ?? '').slice(0, 140);

async function readSig(r: SavedRouter): Promise<Signal | null> {
  return withSession(r, async d => (d.getSignal ? d.getSignal() : null), false).catch(() => null);
}
async function latency(n = 8): Promise<LatencyResult | null> {
  const reg = await selectedRegion();
  return measureUrl(regionUrls(reg), n).catch(() => null);
}
export async function measureNow(r: SavedRouter): Promise<Measure> {
  // إحماء: أول طلبات بعد فتح الشاشة فيها DNS واتصال جديد — كانت تطلع بنق ١٧٠ وتذبذب ١٤٥ وهي وهم
  await latency(3).catch(() => null);
  const [s, l] = await Promise.all([readSig(r), latency(12)]);
  return {
    rsrp: s?.rsrp, sinr: s?.sinr, nrRsrp: s?.nrRsrp, nrSinr: s?.nrSinr, band: s?.band, nrBand: s?.nrBand,
    ping: l?.samples ? Math.round(l.median) : undefined,
    jitter: l?.samples ? Math.round(l.jitter) : undefined,
    game: l?.samples ? gameScore(l) : undefined,
  };
}

// ═══ قناة الواي فاي (نفس منطق شاشة «قناة الواي فاي») ═══
function wifiCandidates(r: WifiRadio): string[] {
  if (r.band === '2.4') {
    const ok = r.allowed?.length ? r.allowed.filter(c => c !== '0') : ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13'];
    return ['1', '6', '11'].filter(c => ok.includes(c));
  }
  if (r.allowed?.length) {
    const ok = r.allowed.filter(c => c !== '0');
    const pref = ['36', '44', '149', '157'].filter(c => ok.includes(c));
    return (pref.length >= 2 ? pref : ok.filter(c => Number(c) < 52 || Number(c) > 144)).slice(0, 3);
  }
  return ['36', '44', '149'];
}
async function lanPing(host: string): Promise<number | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 1500);
  const t0 = Date.now();
  try { const r = await fetch(`http://${host}/favicon.ico?_=${t0}`, { signal: ctrl.signal, cache: 'no-store' } as any); const ms = Date.now() - t0; dropBody(r); return ms; }
  catch { return null; } finally { clearTimeout(t); }
}
async function lanQuality(host: string, n = 20): Promise<number | null> {
  const xs: number[] = []; let lost = 0;
  for (let i = 0; i < n; i++) { const v = await lanPing(host); if (v === null) lost++; else xs.push(v); await sleep(120); }
  if (xs.length < n / 3) return null;
  const s = [...xs].sort((a, b) => a - b);
  let j = 0; for (let i = 1; i < xs.length; i++) j += Math.abs(xs[i] - xs[i - 1]);
  return s[Math.floor(s.length / 2)] + (xs.length > 1 ? j / (xs.length - 1) : 0) * 1.5 + (lost / n) * 100 * 4;
}
/** بعد تغيير القناة: هل الجوال انقطع؟ (يعني هو على هالشبكة) + ننتظر يرجع */
async function afterChannelChange(host: string, cancelled: () => boolean): Promise<{ wasOn: boolean; back: boolean }> {
  let dropped = false;
  const watchEnd = Date.now() + 9000;
  while (Date.now() < watchEnd && !cancelled()) { if ((await lanPing(host)) === null) { dropped = true; break; } await sleep(400); }
  if (!dropped) return { wasOn: false, back: true };
  const deadline = Date.now() + 120000; let ok = 0;
  while (Date.now() < deadline && !cancelled()) {
    ok = (await lanPing(host)) !== null ? ok + 1 : 0;
    if (ok >= 3) { await sleep(3000); return { wasOn: true, back: true }; }
    await sleep(1000);
  }
  return { wasOn: true, back: false };
}

/** الأبراج المرشحة للتجربة (مو اللي عليه الحين) — نفس اللي يجرّبه المحرك */
function towerTargetsFrom(cells: CellTower[], confirmed: Set<string>): PlanTarget[] {
  const out: PlanTarget[] = [];
  for (const g of groupTowers(cells, confirmed).filter(g => !g.inUse && g.pci && g.cells.some(c => c.arfcn)).slice(0, 3)) {
    const cell = g.cells.find(c => c === g.best && c.arfcn) ?? g.cells.find(c => c.arfcn)!;
    out.push({ tech: cell.tech, band: cell.band, arfcn: cell.arfcn!, pci: g.pci!, name: `برج ${g.pci} · ${bandName(cell)}`, rsrp: cell.rsrp });
  }
  return out;
}

/**
 * المرحلة الأولى: فحص صامت — **قراءة بس**، ما يرسل أي أمر تغيير للراوتر.
 * يرجّع التقرير (وش نقترح نجرّب وليش وكم بينقطع النت) + قياس «قبل» عشان التجارب ما تعيده.
 */
/**
 * تثبيت البرج يُسأل عنه الدرايفر المتصل، مو الخام: زين SRT858M و Zyxel تنضاف لهم الدوال بعد الدخول
 * (الراوتر نفسه يقول يدعم أو لا) — كنا نشيك الخام فتطلع «غير متاح» حتى للي راوتره يقبلها.
 */
export interface TowerPin { ok: boolean; note?: string }
const pinOf = (d: RouterDriver): TowerPin => ({ ok: !!(d.lockCell && d.readLockState), note: d.cellLockNote });
export async function towerPin(r: SavedRouter): Promise<TowerPin | null> {
  return withSession(r, async d => pinOf(d), false).catch(() => null);
}

export async function scanPlan(r: SavedRouter, onStatus?: (s: string) => void): Promise<{ plan: PilotPlan; before: Measure; tower: TowerRef | null; consent: 'on' | 'off' | null; towerAsk: 'on' | 'off' | null }> {
  const proto = driverById(r.driverId);
  onStatus?.('قراءة الإشارة وقياس البنق…');
  const before = await measureNow(r);
  if (before.rsrp === undefined && before.nrRsrp === undefined) throw new Error('تعذّرت القراءة من الراوتر — تأكد إن جوالك على واي فاي الراوتر');
  onStatus?.('فحص الترددات والأبراج حولك…');
  const rd = await withSession(r, async d => {
    const sig = d.getSignal ? await d.getSignal().catch(() => null) : null;
    const cfg = d.getBandConfig ? await d.getBandConfig().catch(() => null) : null;
    const cells = d.getCells ? await d.getCells().catch(() => [] as CellTower[]) : [];
    const carriers = d.getCarriers ? await d.getCarriers().catch(() => [] as Carrier[]) : [];
    const net = d.getNetworkInfo ? await d.getNetworkInfo().catch(() => null) : null;
    const dev = d.getDeviceDetails ? await d.getDeviceDetails().catch(() => null) : null;
    // ZTE: الموديل ينعرف بعد الدخول — MU5001 يقبل تثبيت خلية 4G، فما نحكم من الدرايفر الخام
    const locks = d.getCellLocks ? await d.getCellLocks().catch(() => [] as CellLockState[]) : [];
    return { sig, cfg, cells, carriers, net, dev, locks, risk: d.cellLockRisk, pin: pinOf(d) };
  }, false);
  // البرج = رقم الموقع (eNodeB) أو رقم الخلية — نفس مفتاح «مجتمع Bandly»
  const tw = rd.sig?.enodebId || rd.sig?.cellId;
  const tower: TowerRef | null = tw ? { tower: String(tw), operator: rd.net?.operator ?? rd.dev?.operator ?? '' } : null;
  const combo = comboOf(rd.carriers, rd.sig);
  const ask = !!proto?.cellLockRisk && !rd.risk && !!proto.lockCell && !!proto.readLockState;
  const asked = ask && await getTowerTry(r.id);
  onStatus?.('مقارنة نتائج الأعضاء على نفس برجك…');
  const [seen, trials, confirmed, community] = await Promise.all([
    seenOperatorBands(r.id).catch(() => null), loadTrials(r.id), loadConfirmed(r.id),
    tower ? fetchCombos(tower).catch(() => null) : Promise.resolve(null as TowerCombos | null),
  ]);
  if (tower && combo) {
    reportObs(tower, {
      combo, carriers: Math.max(1, rd.carriers.length), model: rd.dev?.model ?? r.driverName, src: 'scan',
      rsrp: before.rsrp, sinr: before.sinr, nrRsrp: before.nrRsrp, ping: before.ping, jitter: before.jitter, score: before.game,
    }).catch(() => {});
  }
  const local = r.host === 'demo' || r.host === 'device';
  const plan = buildPlan({
    now: Date.now(),
    sig: {
      rsrp: before.rsrp, sinr: before.sinr, nrRsrp: before.nrRsrp, nrSinr: before.nrSinr,
      band: before.band ?? rd.sig?.band, nrBand: before.nrBand ?? rd.sig?.nrBand, rsrq: rd.sig?.rsrq, pci: rd.sig?.pci,
    },
    ping: before.ping !== undefined ? { median: before.ping, jitter: before.jitter ?? 0 } : undefined,
    carriers: rd.carriers.length ? rd.carriers.map(c => ({ tech: c.tech, band: c.band })) : carriersFromSig(rd.sig),
    bandCfg: rd.cfg,
    cells: rd.cells,
    // المعروفة بس (المتصل الحين + اللي انشافت على شبكتك) — مو القائمة الثابتة
    opLte: knownBands(servingBands(rd.sig, rd.carriers), seen).lte,
    trials,
    caps: {
      band: !!(proto?.setBand && proto.readLockState && proto.restoreLockState),
      tower: rd.pin.ok,
      towerNote: rd.pin.note,
      towerRisk: ask ? undefined : proto?.cellLockRisk,
      towerAsk: ask ? (asked ? 'on' : 'off') : undefined,
      wifi: !!(proto?.getWifiRadios && proto.setWifiChannel) && !local,
    },
    anchor: proto?.cellLockRisk ? rd.locks.find(l => l.tech === 'LTE')?.band : undefined,
    towerTargets: ask ? safeTowerTargets(towerTargetsFrom(rd.cells, confirmed), rd.cfg?.supported ?? []) : towerTargetsFrom(rd.cells, confirmed),
    community: community ? { users: community.users, combos: community.combos } : null,
  });
  onStatus?.('');
  return { plan, before, tower, consent: await getConsent(), towerAsk: ask ? (asked ? 'on' : 'off') : null };
}

/** راوترات ما تعطي النواقل (getCarriers) ← الأساسي من قراءة الإشارة */
function carriersFromSig(sig: Signal | null): { tech: 'LTE' | 'NR'; band: number }[] {
  const n = (v?: string) => Number(String(v ?? '').match(/\b(?:band\s*|B|n)(\d+)/i)?.[1] ?? String(v ?? '').match(/^\s*(\d+)\s*$/)?.[1] ?? NaN);
  const out: { tech: 'LTE' | 'NR'; band: number }[] = [];
  if (sig && Number.isFinite(n(sig.band))) out.push({ tech: 'LTE', band: n(sig.band) });
  if (sig && Number.isFinite(n(sig.nrBand)) && (sig.nrRsrp !== undefined || sig.nrActiveFromStatus)) out.push({ tech: 'NR', band: n(sig.nrBand) });
  return out;
}
function comboOf(carriers: Carrier[], sig: Signal | null): string {
  return comboKey(carriers.length ? carriers.map(c => ({ tech: c.tech, band: c.band })) : carriersFromSig(sig));
}

/** بعد «الضبط الشامل»: قراءة برجك وتجميعتك الحين (بموافقتك) — تبني توصيات الأعضاء الثانيين */
async function observeAfter(r: SavedRouter, m: Measure, kept: boolean): Promise<void> {
  if ((await getConsent()) !== 'on') return;
  const rd = await withSession(r, async d => ({
    sig: d.getSignal ? await d.getSignal().catch(() => null) : null,
    carriers: d.getCarriers ? await d.getCarriers().catch(() => [] as Carrier[]) : [],
    net: d.getNetworkInfo ? await d.getNetworkInfo().catch(() => null) : null,
  }), false).catch(() => null);
  const tw = rd?.sig?.enodebId || rd?.sig?.cellId;
  const combo = rd ? comboOf(rd.carriers, rd.sig) : '';
  if (!rd || !tw || !combo) return;
  await reportObs({ tower: String(tw), operator: rd.net?.operator ?? '' }, {
    combo, carriers: Math.max(1, rd.carriers.length), model: r.driverName, src: kept ? 'kept' : 'after',
    rsrp: m.rsrp, sinr: m.sinr, nrRsrp: m.nrRsrp, ping: m.ping, jitter: m.jitter, score: m.game,
  });
}

/** اللي وافق عليه المستخدم من التقرير — null = ما اختارها (نتخطاها) */
export interface PilotChoice {
  band: number[] | null;
  /** تجميعة أعضاء برجك — نجرّبها كدمج بنفسها */
  prefer?: number[];
  tower: TrialTarget[] | null;
  wifi: boolean;
}
export function choiceFromPlan(plan: PilotPlan, on: Partial<Record<'band' | 'tower' | 'wifi', boolean>>): PilotChoice {
  const it = (k: 'band' | 'tower' | 'wifi') => plan.items.find(i => i.key === k);
  const pick = (k: 'band' | 'tower' | 'wifi') => !!it(k) && (on[k] ?? it(k)!.on);
  return {
    band: pick('band') ? it('band')!.bands ?? null : null,
    prefer: pick('band') ? it('band')!.prefer : undefined,
    tower: pick('tower') ? (it('tower')!.targets ?? []).map(({ rsrp: _r, ...t }) => t) : null,
    wifi: pick('wifi'),
  };
}

export interface PilotOpts {
  onSteps: (s: PilotStep[]) => void;
  onStatus: (s: string) => void;
  onMeasure?: (which: 'before' | 'after', m: Measure) => void;
  /** بدأت التجربة i من n في المرحلة — لبطاقة التقدّم (ui/PilotLive) */
  onTry?: (k: StepKey, i: number, n: number) => void;
  isCancelled: () => boolean;
  /** من التقرير: نجرّب اللي وافق عليه بس (بدونها = الكل مثل قبل) */
  choice?: PilotChoice;
  /** قياس «قبل» من الفحص الصامت (لو حديث ما نعيده) */
  before?: Measure;
}

export async function runAutopilot(r: SavedRouter, o: PilotOpts): Promise<PilotReport> {
  const steps = freshSteps();
  const changed: string[] = [];
  const set = (k: StepKey, status: StepStatus, note?: string) => {
    const i = steps.findIndex(x => x.key === k);
    steps[i] = { ...steps[i], status, note };
    o.onSteps([...steps]);
  };
  const cancelled = o.isCancelled;
  const proto = driverById(r.driverId);
  const report: PilotReport = { steps, changed };

  // ═══ ١) قبل ═══
  set('check', 'run');
  o.onStatus('قراءة الإشارة وقياس البنق…');
  const before = o.before ?? await measureNow(r);
  report.before = before;
  o.onMeasure?.('before', before);
  if (before.rsrp === undefined && before.nrRsrp === undefined) {
    set('check', 'fail', 'تعذّرت القراءة من الراوتر — تأكد إنك على شبكته');
    for (const k of ['band', 'tower', 'wifi', 'final'] as StepKey[]) set(k, 'skip');
    return report;
  }
  set('check', 'done', `${before.rsrp !== undefined ? `4G ${Math.round(before.rsrp)}` : ''}${before.nrRsrp !== undefined ? ` · 5G ${Math.round(before.nrRsrp)}` : ''}${before.ping !== undefined ? ` · بنق ${before.ping}ms` : ''}`);

  /** إعدادك قبل أي تغيير — لو الشبكة طاحت بالآخر نرجّعه */
  let startSnap: LockSnapshot | null = null;
  await withRouterLock(r, async (op: RouterOp) => {
    // ═══ ٢) أفضل تردد 4G ═══
    if (cancelled()) return;
    if (o.choice && !o.choice.band) set('band', 'skip', 'ما اخترتها في التقرير');
    else if (!proto?.setBand || !proto.readLockState || !proto.restoreLockState) set('band', 'skip', 'راوترك ما يدعم تثبيت الترددات من التطبيق');
    else {
      set('band', 'run');
      try {
        o.onStatus('حفظ إعدادك الحالي…');
        const snap = await readSnapOrStop(r) as LockSnapshot;
        startSnap = snap;
        report.startSnap = snap;
        // لو انقطعت التجارب في النص (التطبيق بالخلفية / الجوال طلع من الشبكة) نرجّعه أول ما يرجع (recoverPending)
        await savePending(r.id, snap, 'pilot:band', 'الضبط الشامل');
        const [cfg, cells, nowSig, nowCar, locks] = await withSession(r, async d => Promise.all([
          d.getBandConfig ? d.getBandConfig() : Promise.resolve(null as BandConfig | null),
          d.getCells ? d.getCells().catch(() => [] as CellTower[]) : Promise.resolve([] as CellTower[]),
          d.getSignal ? d.getSignal().catch(() => null) : Promise.resolve(null),
          d.getCarriers ? d.getCarriers().catch(() => [] as Carrier[]) : Promise.resolve([] as Carrier[]),
          proto?.cellLockRisk && d.getCellLocks ? d.getCellLocks().catch(() => [] as CellLockState[]) : Promise.resolve([] as CellLockState[]),
        ]), false);
        /** مثبّت على خلية 4G (ZTE): كل توليفة لازم فيها ترددها */
        const anchor = locks.find(l => l.tech === 'LTE')?.band;
        // المرشحين: ترددات 4G اللي لها أبراج حولك فعلاً (الأقوى أول)، وبعدها المعروفة لمنطقتك
        // (المتصل الحين + اللي انشافت شغالة على شبكتك) — ٢١ نوفمبر: كانت تكمّل من القائمة الثابتة (B40…)
        const known = knownBands(servingBands(nowSig, nowCar), await seenOperatorBands(r.id).catch(() => null));
        let cands = bandCandidates(cells, cfg?.supported ?? [], known.lte, 4);
        // من التقرير: نفس الترددات اللي شافها المستخدم ووافق عليها (لو لسا مدعومة)
        if (o.choice?.band?.length) cands = o.choice.band.filter(b => cfg?.supported.includes(b)).slice(0, 4);
        if (cands.length < 2) set('band', 'same', 'ما شفت عندك إلا تردد واحد شغال — ما فيه شي نجرّبه');
        else {
          // الحكم بالسعة (عرض النطاق × الصفاء = السرعة الفعلية) + البنق — مو القوة بس:
          // تردد لحاله نظيف ممكن يغلب دمج مشوّش، ودمج ترددين ممكن يغلب الاثنين
          const judge = async (): Promise<{ score: number; cap: number; carriers: number } | null> => {
            const [sn, l] = await Promise.all([snapshot(r, false, 2).catch(() => null), latency(6)]);
            if (!sn) return null;
            const lag = l?.samples ? gamingGrade(l).score : 0.6; // ٠..١
            return { score: sn.cap * (0.55 + 0.45 * lag), cap: sn.cap, carriers: sn.carriers };
          };
          const base = await judge();
          const label = (bs: number[]) => bs.map(b => bandLabel('LTE', b)).join(' + ');
          const tried: { bands: number[]; score: number; carriers: number }[] = [];
          // العدد المتوقع: كل تردد لحاله + الدمج (ترددين · ثلاثة · تجميعة أعضاء برجك)
          const pre = o.choice?.prefer?.filter(b => cfg?.supported.includes(b)) ?? [];
          const total = anchor ? anchoredSets(anchor, cands).length : cands.length + 1 + (cands.length >= 3 ? 1 : 0) + (pre.length >= 2 ? 1 : 0);
          let nth = 0;
          const tryBands = async (bands: number[], what: string) => {
            if (cancelled()) return;
            o.onTry?.('band', ++nth, Math.max(nth, total));
            o.onStatus(`${what} — النت بينقطع شوي`);
            try {
              await withSession(r, d => d.setBand!(bands, undefined), false);
              if (!(await waitOnline(r, 120_000, cancelled))) return;
              // نتأكد إن الراوتر فعلاً انتقل (بعضها يتجاهل التثبيت ويبقى على تردده ← كنا ننسب نتيجته للتردد الجديد)
              const sv = await withSession(r, async d => servingBands(
                d.getSignal ? await d.getSignal().catch(() => null) : null,
                d.getCarriers ? await d.getCarriers().catch(() => [] as Carrier[]) : [],
              ), false).catch(() => null);
              const v = sv ? verifyServing({ lte: bands }, sv) : { ok: true };
              if (!v.ok) { o.onStatus(v.why ?? ''); return; }
              const j = await judge();
              if (j) tried.push({ bands, score: j.score, carriers: j.carriers });
            } catch {}
          };
          if (anchor) {
            const sets = anchoredSets(anchor, cands);
            for (const [i, bs] of sets.entries()) await tryBands(bs, `تجربة ${label(bs)} (${i + 1}/${sets.length})`);
          }
          // ١) كل تردد لحاله
          if (!anchor) for (const [i, b] of cands.entries()) await tryBands([b], `تجربة ${bandLabel('LTE', b)} لحاله (${i + 1}/${cands.length})`);
          // ٢) دمج أفضل ترددين (وأفضل ثلاثة) — الراوتر يدمجها لو البرج يدعم
          const singles = [...tried].sort((a, b) => b.score - a.score).map(x => x.bands[0]);
          if (!anchor && singles.length >= 2) await tryBands(singles.slice(0, 2), `تجربة الدمج ${label(singles.slice(0, 2))}`);
          if (!anchor && singles.length >= 3) await tryBands(singles.slice(0, 3), `تجربة الدمج ${label(singles.slice(0, 3))}`);
          // تجميعة أعضاء برجك (لو ما جرّبناها بنفسها فوق)
          const pref = o.choice?.prefer?.filter(b => cfg?.supported.includes(b));
          const key = (bs: number[]) => [...bs].sort((a, b) => a - b).join('+');
          if (!anchor && pref && pref.length >= 2 && !tried.some(t => key(t.bands) === key(pref))) {
            await tryBands(pref, `تجربة ${label(pref)} (اللي نجحت عند أعضاء برجك)`);
          }
          const best = [...tried].sort((a, b) => b.score - a.score)[0];
          o.onStatus('إرجاع إعدادك قبل الاختيار…');
          // قبل: الإرجاع ينبلع لو فشل ← الراوتر يبقى على آخر تجربة (بدون دمج) — تعليقات الأعضاء ٦ نوفمبر
          const back = await restoreOrFree(r, snap, o.onStatus, op);
          if (back.freed) {
            set('band', 'fail', back.online
              ? 'تعذّر إرجاع إعدادك بالضبط بعد التجارب، فانفكّت التثبيتات والراوتر رجع يلقط أقوى برج (إعدادك القديم محفوظ في صفحة الراوتر)'
              : 'ما رجع الاتصال بعد التجارب — من صفحة الراوتر اضغط «رجّع الإشارة»');
            return;
          }
          if (cancelled()) { set('band', 'skip', 'توقف — ورجع إعدادك'); return; }
          if (best && (!base || best.score >= base.score * 1.12)) {
            const name = label(best.bands);
            const merged = best.carriers >= 2;
            o.onStatus(`${name} أحسن — جاري تثبيته والتأكد…`);
            const res = await safeApply({
              r, key: `pilot:band:${best.bands.join('+')}`, label: `تثبيت ${name}`, op,
              apply: d => d.setBand!(best.bands, undefined),
              revert: d => d.restoreLockState!(snap),
              onStatus: o.onStatus, isCancelled: cancelled, keepSame: false,
            });
            if (res.kept) {
              set('band', 'ok', `ثبّتت ${name}${merged ? ` · مدموج (${best.carriers} نواقل)` : best.bands.length > 1 ? ' · البرج ما دمجها الحين' : ' · لحاله أنظف من الدمج'}`);
              changed.push(`التردد ${name}`);
            } else set('band', 'same', 'الأفضل ما فرق — ورجع إعدادك');
          } else set('band', 'same', `إعدادك الحالي هو الأفضل${base && base.carriers >= 2 ? ` (مدموج ${base.carriers} نواقل)` : ''}`);
        }
      } catch (e) { set('band', 'fail', errText(e)); }
    }

    // ═══ ٣) أفضل برج ═══
    if (cancelled()) return;
    if (o.choice && !o.choice.tower) set('tower', 'skip', 'ما اخترتها في التقرير');
    else if (proto?.cellLockRisk && !(await getTowerTry(r.id) && await withSession(r, async d => { await d.getSignal?.(); return !d.cellLockRisk; }, false).catch(() => false))) {
      set('tower', 'skip', 'نوع راوترك يطيح لو ثبّتناه على برج — تخطيناها لسلامتك');
    }
    else if (!(await towerPin(r))?.ok) set('tower', 'skip', 'راوترك ما يدعم التثبيت على برج');
    else {
      set('tower', 'run');
      try {
        o.onStatus('فحص الأبراج حولك…');
        /** راوتر ممكن يرفض الفك (انفتحت بموافقة العضو): خلايا 4G واضحة بس، والرجوع = خليته الأصلية */
        const gated = !!proto?.cellLockRisk;
        const [cells, prev, cfg, sig0] = await withSession(r, async d => Promise.all([
          d.getCells ? d.getCells().catch(() => [] as CellTower[]) : Promise.resolve([] as CellTower[]),
          d.getCellLocks ? d.getCellLocks().catch(() => [] as CellLockState[]) : Promise.resolve([] as CellLockState[]),
          gated && d.getBandConfig ? d.getBandConfig().catch(() => null) : Promise.resolve(null as BandConfig | null),
          d.getSignal ? d.getSignal().catch(() => null) : Promise.resolve(null),
        ]), false);
        // من التقرير: نفس الأبراج اللي وافق عليها (لو لسا يشوفها الراوتر) — وإلا اللي حوله الحين
        const near = towerTargetsFrom(cells, await loadConfirmed(r.id));
        const fresh: TrialTarget[] = (gated ? safeTowerTargets(near, cfg?.supported ?? []) : near).map(({ rsrp: _r, ...t }) => t);
        const targets: TrialTarget[] = o.choice?.tower?.length
          ? o.choice.tower.filter(t => cells.some(c => c.tech === t.tech && String(c.pci) === t.pci))
          : fresh;
        if (!targets.length) set('tower', 'same', 'ما فيه أبراج ثانية حولك — برجك الحالي هو المتاح');
        else {
          const snap = await readSnapOrStop(r) as LockSnapshot;
          if (!startSnap) { startSnap = snap; report.startSnap = snap; }
          const openBands = gated ? towerOpenBands(cfg?.locked ?? [], targets, prev.find(l => l.tech === 'LTE')?.band) : undefined;
          const cur = await latency(8);
          const curScore = cur?.samples ? gameScore(cur) : 0;
          const run = await runTowerTrials(r, targets, prev, {
            op, isCancelled: cancelled, samples: gated ? 2 : 1, openBands,
            onStep: st => { if (st.n && st.i) o.onTry?.('tower', st.i, st.n); o.onStatus(`${st.n ? `${st.i}/${st.n} — ` : ''}${st.name}: ${st.step}`); },
          });
          if (cancelled()) { set('tower', 'skip', 'توقف — ورجع إعدادك'); return; }
          const ok = run.rows.filter(x => x.ping && x.ping.score > 0).sort((a, b) => b.ping!.score - a.ping!.score);
          const top = gated ? pickTower(ok, curScore, sig0?.sinr) : ok[0];
          if (top && (gated || top.ping!.score >= curScore + 8)) {
            o.onStatus(`${top.t.name} أفضل — جاري تثبيته والتأكد…`);
            const t = top.t;
            const res = await safeApply({
              r, key: `pilot:cell:${t.tech}:${t.pci}`, label: `التثبيت على ${t.name}`, op, withNr: t.tech === 'NR',
              apply: async d => {
                if (openBands) await d.setBand!(openBands, undefined);
                await d.lockCell!({ tech: t.tech, band: t.band, arfcn: t.arfcn, pci: t.pci });
              },
              revert: d => d.restoreLockState!(snap),
              onStatus: o.onStatus, isCancelled: cancelled, keepSame: false,
            });
            if (res.kept) { set('tower', 'ok', `ثبّتت ${t.name} (بنق ${top.ping!.ping}ms)`); changed.push(t.name); if (gated && startSnap) await saveReleaseSnap(r.id, startSnap); }
            else set('tower', 'same', 'الأفضل ما فرق — ورجع إعدادك');
          } else set('tower', 'same', ok.length ? 'برجك الحالي هو الأفضل' : 'الأبراج الثانية ما اشتغلت كويس — خليت برجك');
        }
      } catch (e) { set('tower', 'fail', errText(e)); }
    }

    // ═══ ٤) أفضل قناة واي فاي ═══
    if (cancelled()) return;
    if (o.choice && !o.choice.wifi) set('wifi', 'skip', 'ما اخترتها في التقرير');
    else if (!proto?.getWifiRadios || !proto.setWifiChannel || r.host === 'demo' || r.host === 'device') set('wifi', 'skip', 'راوترك ما يسمح بتغيير القناة من التطبيق');
    else {
      set('wifi', 'run');
      try {
        const radios = (await withSession(r, d => d.getWifiRadios!(), false)).filter(x => x.writable);
        if (!radios.length) { set('wifi', 'skip', 'راوترك ما يسمح بتغيير القناة من التطبيق'); }
        else {
          // نبدأ بـ 5 (أغلب الجوالات عليه) — لو الجوال مو عليه نعرف لما ما ينقطع، ونرجّع ونجرب 2.4
          const order = [...radios].sort((a, b) => (a.band === '5' ? -1 : 1) - (b.band === '5' ? -1 : 1));
          let done = false;
          for (const rad of order) {
            if (done || cancelled()) break;
            const orig = rad.channel;
            const list = wifiCandidates(rad).filter(c => c !== orig);
            if (!list.length) continue;
            o.onStatus(`قياس الواي فاي (${rad.band})…`);
            const base = await lanQuality(r.host);
            if (base === null) { set('wifi', 'skip', 'جوالك مو متصل بواي فاي الراوتر'); done = true; break; }
            // بنق الإنترنت قبل — القناة تنحكم كمان بالإنترنت، مو بس بسرعة الوصول للراوتر
            await latency(3).catch(() => null);
            const netBase = await latency(10);
            const tried: { ch: string; q: number }[] = [{ ch: orig, q: base }];
            let current = orig;
            let onThis = true;
            for (const [i, ch] of list.entries()) {
              if (cancelled()) break;
              o.onTry?.('wifi', i + 1, list.length);
              o.onStatus(`تجربة قناة ${ch} (${rad.band}) — الواي فاي بينقطع ثواني`);
              await withSession(r, d => d.setWifiChannel!(rad.band, ch), false).catch(e => {
                if (!/network|abort|timeout|مهلة|ما رد/i.test(errText(e))) throw e;
              });
              current = ch;
              const w = await afterChannelChange(r.host, cancelled);
              if (i === 0 && !w.wasOn) { onThis = false; break; } // الجوال مو على هالشبكة
              if (!w.back) throw new Error('الواي فاي ما رجع خلال دقيقتين — اتصل بشبكة الراوتر من إعدادات الجوال');
              const q = await lanQuality(r.host);
              if (q !== null) tried.push({ ch, q });
            }
            const bestCh = tried.reduce((a, x) => (x.q < a.q ? x : a), tried[0]);
            const keep = onThis && bestCh.ch !== orig && (1 - bestCh.q / base) >= 0.15;
            const target = keep ? bestCh.ch : orig;
            if (current !== target) {
              o.onStatus(keep ? `تثبيت قناة ${target}` : 'إرجاع قناتك الأصلية');
              await withSession(r, d => d.setWifiChannel!(rad.band, target), false).catch(() => {});
              if (onThis) await afterChannelChange(r.host, () => false);
              else await sleep(4000);
            }
            if (!onThis) continue;
            done = true;
            if (keep && netBase?.samples) {
              o.onStatus(`أتأكد إن الإنترنت ما ساء على قناة ${target}…`);
              await sleep(5000);
              await latency(3).catch(() => null);
              const netNew = await latency(10);
              if (netNew?.samples && netNew.median > netBase.median * 1.3 && netNew.median - netBase.median >= 15) {
                o.onStatus('إرجاع قناتك الأصلية');
                await withSession(r, d => d.setWifiChannel!(rad.band, orig), false).catch(() => {});
                await afterChannelChange(r.host, () => false);
                set('wifi', 'same', `قناة ${target} أنظف للراوتر بس بنق الإنترنت صار أسوأ (${Math.round(netBase.median)}←${Math.round(netNew.median)}ms) — ورجعت قناتك`);
                continue;
              }
            }
            if (keep) report.wifiOrig = { band: rad.band, channel: orig };
            if (keep) { set('wifi', 'ok', `ثبّتت قناة ${target} (${rad.band}) — أنظف بحوالي ${Math.round((1 - bestCh.q / base) * 100)}٪`); changed.push(`قناة الواي فاي ${target}`); }
            else set('wifi', 'same', `قناتك (${orig === '0' ? 'تلقائي' : orig}) هي الأفضل`);
          }
          if (!done && !cancelled()) set('wifi', 'same', 'ما فيه قناة أنظف من الحالية');
        }
      } catch (e) { set('wifi', 'fail', errText(e)); }
    }
  }, { label: 'الضبط الشامل' }).catch(e => {
    for (const st of steps) if (st.status === 'wait' || st.status === 'run') set(st.key, 'fail', errText(e));
  });

  for (const st of steps) if (st.status === 'wait' && st.key !== 'final') set(st.key, 'skip', cancelled() ? 'وقّفته' : undefined);

  // ═══ ٥) بعد ═══
  set('final', 'run');
  o.onStatus(changed.length ? 'انتظار استقرار الشبكة وقياس ثاني…' : 'قياس ثاني…');
  let after = changed.length ? await measureSettled(r, report.before, o.onStatus) : (await sleep(3000), await measureNow(r));
  // ═══ حماية أخيرة: لو الشبكة طاحت بعد التغييرات (تقرير MU5001: ثبّت B7 وبعد دقيقة صار «بدون خدمة»)
  // ننتظر شوي، ولو ما رجعت نرجّع إعدادك الأصلي بالضبط ونتأكد
  const down = async () => {
    const ok = await withSession(r, d => (d.isConnected ? d.isConnected() : Promise.resolve(true)), false).catch(() => true);
    return !ok;
  };
  if (startSnap && changed.length && await down()) {
    o.onStatus('الشبكة طاحت بعد التغيير — انتظار شوي…');
    await sleep(30000);
    if (await down()) {
      o.onStatus('إرجاع إعدادك الأصلي…');
      try {
        const snap0 = startSnap as LockSnapshot;
        await withRouterLock(r, async () => {
          await withSessionPatient(r, d => d.restoreLockState!(snap0), 90_000);
          await waitOnline(r, 120_000, () => false).catch(() => false);
        }, { label: 'رجّع إعدادي (الضبط الشامل)' });
        changed.splice(0, changed.length);
        after = await measureNow(r);
        report.after = after;
        o.onMeasure?.('after', after);
        set('final', 'fail', 'الشبكة طاحت بعد التغيير — ورجع إعدادك الأصلي');
        o.onStatus('');
        return report;
      } catch (e) {
        set('final', 'fail', 'الشبكة طاحت وتعذّر إرجاع إعدادك — اضغط «رجّع الإشارة» في صفحة الراوتر');
        o.onStatus('');
        return report;
      }
    }
    after = await measureNow(r);
  }
  report.after = after;
  o.onMeasure?.('after', after);
  // الصدق: «تحسّن» بس لو الأرقام ما ساءت — مو لأننا غيّرنا شي
  const worse = changed.length ? worseAfter(report.before, after) : null;
  if (worse) report.worse = worse;
  observeAfter(r, after, changed.length > 0 && !worse).catch(() => {});
  if (worse) set('final', 'fail', `تغيّر: ${changed.join('، ')} — بس الأرقام صارت أسوأ (${worse}). اضغط «رجّع إعدادي»`);
  else set('final', changed.length ? 'ok' : 'same', changed.length ? `تغيّر: ${changed.join('، ')}` : 'ما يحتاج تغيير — إعدادك الحالي هو الأفضل');
  o.onStatus('');
  return report;
}
