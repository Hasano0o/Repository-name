import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Carrier, RouterDriver, Signal } from '../drivers/types';
import { SavedRouter } from '../store/routers';
import { withSession, withSessionPatient, withRouterLock, dropSession, RouterOp, isRouterBusyAnywhere, reachable, wakeLan } from '../store/sessions';
import { reportError, reportStat } from '../services/errors';
import { diag } from '../services/diag';
import { forgetWoke } from '../services/caWake';
import { getBaseline } from '../store/baseline';
import { driverById } from '../drivers/registry';
import { trafficBurst, burstStuck } from './nrprobe';
import { isNoService } from './signal';
import { progress, Tracker } from '../ui/Progress';
import { runApply, trackWrites } from './applyGuard';
import { pageSig } from '../drivers/pageSig';
import { gapWatch, GAP_MS } from './gapWatch';
import { LockSnapshot, mismatchOf, settleMsFor, quickDecide, DECIDE_MS, CHOSEN_MS } from '../drivers/lockSnapshot';
import { saveReleaseSnap, getReleaseSnap, clearReleaseSnap, releaseNeedsReboot, setReleaseNeedsReboot } from '../store/lockSnap';
import type { BandConfig } from '../drivers/types';
import { savePending, getPending, clearPending, PENDING_MAX_AGE } from '../store/pendingRestore';
import { startWatch } from '../store/lockWatch';
import { noteWin } from '../store/rateAsk';
import { setBestPending } from '../store/bestLocks';
import { excellentWhy, isAutoSummary } from './bestLocksCore';
import { netWatch } from './saTrial';

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
/** إحصائية تثبيت البرج: lock-cell:ok / lock-cell:back — النوع والتقنية بس */
export function cellLockStat(r: SavedRouter, tech: 'LTE' | 'NR', how: 'ok' | 'back', note: string) {
  void reportStat(`lock-cell:${how}`, `${tech === 'NR' ? '5G' : '4G'} · ${note}`, r.driverName);
}
/** يرجّع undefined لو الخطوة طوّلت أكثر من المسموح (بدل ما يعلق المستخدم ٤٠ دقيقة) */
const STEP_TIMEOUT = Symbol('timeout');
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | typeof STEP_TIMEOUT> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => resolve(STEP_TIMEOUT), ms);
    p.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined);

/** لقطة واحدة للوضع: الإشارة + النواقل + سعة تقديرية */
export interface Snapshot {
  rsrp?: number;
  sinr?: number;
  /** مجموع عرض النطاق بالميقاهرتز */
  bw: number;
  carriers: number;
  nr: boolean;
  /** مؤشر سعة نسبي (للمقارنة فقط — مو سرعة حقيقية) */
  cap: number;
  bands: string;
  /** رقم الخلية الأساسية — نكشف فيه هل تغيّر البرج أثناء القياس */
  pci?: string;
  /** rsrp/sinr من 5G لحالها (الراوتر ما عطى أرقام 4G) */
  nrOnly?: boolean;
}

const mhz = (s?: string) => {
  const m = (s ?? '').match(/(\d+(?:\.\d+)?)\s*MHz/i);
  return m ? parseFloat(m[1]) : undefined;
};

/** شانون المبسط: العرض × log2(1+SINR) — نسقف SINR عند 25 لأن الراوتر ما يستفيد فوقها */
const shannon = (bw: number, sinr?: number) => {
  const s = Math.min(25, Math.max(-5, sinr ?? 0));
  return bw * Math.log2(1 + Math.pow(10, s / 10));
};

function capacityOf(sig: Signal, carriers: Carrier[], withNr: boolean) {
  const list = carriers.filter(c => withNr || c.tech === 'LTE');
  if (!list.length) {
    // ما عندنا نواقل — نعتمد على الخلية الأساسية فقط
    // قراءة 5G بس (SA، أو NSA والراوتر يعطي أرقام 5G لحالها — WIS): نحسب على 5G بدل ما نعتبرها «ما فيه إشارة»
    if (sig.rsrp === undefined && sig.nrRsrp !== undefined) {
      const nbw = mhz(sig.nrDlBandwidth) ?? 40;
      return { cap: shannon(nbw, sig.nrSinr), bw: nbw, n: 1, bands: [sig.band ?? '', sig.nrBand ?? ''].filter(Boolean).join(' + ') };
    }
    const bw = mhz(sig.band) ?? mhz(sig.dlBandwidth) ?? 20;
    let cap = shannon(bw, sig.sinr);
    let total = bw;
    let n = 1;
    if (withNr && sig.nrRsrp !== undefined) {
      const nbw = mhz(sig.nrDlBandwidth) ?? 40;
      cap += shannon(nbw, sig.nrSinr);
      total += nbw;
      n++;
    }
    return { cap, bw: total, n, bands: [sig.band ?? '', sig.nrBand ?? ''].filter(Boolean).join(' + ') };
  }
  let cap = 0;
  let bw = 0;
  for (const c of list) {
    const b = c.bandwidth ?? (c.tech === 'NR' ? 40 : 10);
    const pccSinr = c.tech === 'NR' ? sig.nrSinr : sig.sinr;
    cap += shannon(b, c.sinr ?? pccSinr);
    bw += b;
  }
  const bands = list.map(c => (c.tech === 'NR' ? `n${c.band}` : `B${c.band}`)).join(' + ');
  return { cap, bw, n: list.length, bands };
}

/** قراءتين ورا بعض متطابقتين (نفس الخلية والترددات، والسعة بفرق ١٠٪) = ثبتت */
const steady = (a: { cap: number; bands: string; pci?: string }, b: { cap: number; bands: string; pci?: string }) =>
  a.bands === b.bands && a.pci === b.pci && Math.abs(a.cap - b.cap) <= 0.1 * Math.max(a.cap, b.cap, 1);

/** يقيس الوضع كم مرة ويرجع المتوسط. enough: لو آخر قراءتين ثبتوا وهي راضية بالنتيجة ← نوقف بدري بدون باقي القراءات */
export async function snapshot(r: SavedRouter, withNr = false, samples = 3, enough?: (s: Snapshot) => boolean): Promise<Snapshot | null> {
  let prev: { cap: number; bands: string; pci?: string } | null = null;
  const result = (): Snapshot => ({ cap: avg(caps)!, rsrp: avg(rs), sinr: avg(ss), bw, carriers: n, nr, bands, pci, nrOnly: only5g || undefined });
  const caps: number[] = [];
  const rs: number[] = [];
  const ss: number[] = [];
  let bw = 0;
  let n = 0;
  let nr = false;
  let bands = '';
  let pci: string | undefined;
  let only5g = false;
  for (let i = 0; i < samples; i++) {
    try {
      const { sig, carriers } = await withSession(r, async (d: RouterDriver) => {
        const s = d.getSignal ? await d.getSignal() : ({} as Signal);
        const c = d.getCarriers ? await d.getCarriers().catch(() => [] as Carrier[]) : [];
        return { sig: s, carriers: c };
      }, false);
      // قراءة 5G بس (راوتر يعطي أرقام 5G لحالها) = إشارة — قبل كانت تنحسب «ما طلعت إشارة» وترجّع التثبيت
      const nrOnly = sig.rsrp === undefined && sig.nrRsrp !== undefined;
      if (sig.rsrp === undefined && !nrOnly) continue;
      only5g = nrOnly;
      const res = capacityOf(sig, nrOnly ? carriers.filter(c => c.tech === 'NR') : carriers, withNr || nrOnly);
      caps.push(res.cap);
      rs.push(nrOnly ? sig.nrRsrp! : sig.rsrp!);
      const sn = nrOnly ? sig.nrSinr : sig.sinr;
      if (sn !== undefined) ss.push(sn);
      bw = Math.max(bw, res.bw);
      n = Math.max(n, res.n);
      nr = nr || sig.nrRsrp !== undefined || carriers.some(c => c.tech === 'NR');
      bands = res.bands || bands;
      pci = (nrOnly ? sig.nrPci : sig.pci) ?? pci;
      const cur = { cap: res.cap, bands: res.bands, pci };
      if (enough && prev && steady(prev, cur) && enough(result())) break;
      prev = cur;
    } catch { prev = null; }
    if (i < samples - 1) await sleep(2500);
  }
  if (!caps.length) return null;
  return result();
}

/** الجوال نفسه ما وصل صفحة الراوتر (مو «الراوتر بدون نت») — انقطاع الواي فاي بين الجوال والراوتر */
const LAN_LOST = /الراوتر ما رد|تعذر الاتصال بالراوتر|Network request failed|fetch failed|ConnectException|timed? ?out/i;
/** كم نصبر زيادة لو الجوال طلع من واي فاي الراوتر وقت الانتظار */
export const LAN_GRACE_MS = 150_000;
/** الجوال على واي فاي ثاني: قلنا له يرجع — ننتظره دقيقة، وبعدها نوقف وإعداده محفوظ (recoverPending) */
export const FOREIGN_GRACE_MS = 60_000;

/**
 * اللي يرد على عنوان الراوتر جهاز ثاني؟ لكل الأنواع: الدرايفر ما يتعرّف عليه **و**صفحته غير اللي كانت قبل التجربة (sig).
 * واحد منهم لحاله ما يكفي: TP-Link نفس الصفحة بس getGDPRParm ما يرد (أخطاء نوفمبر–ديسمبر) = نفس الراوتر.
 */
async function isOtherDevice(r: SavedRouter, sig: string): Promise<boolean> {
  const now = await pageSig(r.host);
  if (!now || now === sig) return false;
  const d = driverById(r.driverId);
  if (!d?.detect) return false;
  const t0 = Date.now();
  const same = await withTimeout(d.detect(r.host).catch(() => false), 6000);
  // طوّل = راوتر بطيء/يقلع، مو جواب «لا»
  return same === false && Date.now() - t0 < 4000;
}

/**
 * ينتظر الراوتر يرجع على الخدمة.
 * ١٢ ديسمبر (عضو: «إذا أغيّر الترددات وأنا على 5GHz يطفي الراوتر ويرجعني للإعداد السابق، وعلى 2.4GHz طبيعي»):
 * بعض الراوترات تعيد تشغيل الواي فاي مع تغيير التردد، وواي فاي 5GHz يرجع أبطأ بكثير (قنوات DFS لازم تفحص الرادار
 * دقيقة قبل ما تبث) — فالجوال يبقى بدون وصول للراوتر أكثر من ٤٥ث ونحسبها «ما اتصل» ونرجّع إعداد كان شغال.
 * الحين: الوقت اللي الجوال فيه ما يوصل صفحة الراوتر أصلاً ما ينحسب من المهلة (لين LAN_GRACE_MS زيادة).
 */
export async function waitOnline(r: SavedRouter, timeoutMs: number, isCancelled: () => boolean, onLanLost?: (foreign?: boolean) => void, onNet?: (network?: string) => void, out?: { foreign?: boolean; sig?: string | null; fast?: boolean; graceMs?: number }) {
  let deadline = Date.now() + timeoutMs;
  const end0 = deadline;
  const gap = gapWatch();   // التطبيق متجمّد بالخلفية = وقت ما انتظرنا فيه أصلاً
  try {
  let lostSince = 0;
  let lostTotal = 0;
  let foreign = false;
  let pings = 0;   // أول جولتين بعد الانقطاع: نتخلص من الاتصالات الميتة (wakeLan)، وبعدها سؤال عادي
  let odd = 0, hits = 0;   // جولات ورا بعض ما فهمنا فيها الراوتر · مرات تأكدنا إنه جهاز ثاني
  const canPing = r.host !== 'device' && r.host !== 'demo';
  let turn = 0;
  while (Date.now() < deadline + gap.lost() && !isCancelled()) {
    // الراوتر/الواي فاي غايب ← سؤال خفيف كل ثانيتين تقريباً عشان نكمّل أول ما يرجع (مو دخول كامل كل مرة)
    const nap = lostSince || (out?.fast && turn++ > 0) ? 1500 : 3000;   // أول قراءة بعد ٣ث دايماً: هواوي يرجّع قراءته القديمة لحظات بعد الأمر
    await sleep(nap);
    const t0 = Date.now();
    let talked = false, err: any = null;
    try {
      // متأكدين إنه جهاز ثاني ← ما ندخل عليه (كلمة مرور الراوتر ما تنرسل لغيره) لين يرجع الراوتر نفسه
      if (hits >= 2 && out?.sig && await isOtherDevice(r, out.sig)) throw Object.assign(new Error('الراوتر ما رد'), { foreign: true });
      if (!lostSince) pings = 0;
      else if (canPing && !(await (pings++ < 2 && typeof wakeLan === 'function' ? wakeLan(r.host) : reachable(r.host, r.driverId === 'zyxel' ? 8000 : 2500)))) throw new Error('الراوتر ما رد');
      const ask = withSession(r, async d => {
        // الإشارة نفسها هي الحكم: لو فيه قراءة برج والمودم ما يقول «خدمة محدودة» = رجعت
        const s = d.getSignal ? await d.getSignal().catch(e => { if (LAN_LOST.test(String(e?.message ?? e))) throw e; return null; }) : null;
        if (s) { talked = Object.values(s).some(v => v !== undefined); onNet?.(s.network); }
        if (s && (s.rsrp !== undefined || s.nrRsrp !== undefined)) return !isNoService(s);
        if (s && isNoService(s)) return false;
        return d.isConnected ? await d.isConnected() : !d.getSignal;
      }, false);
      // القرار السريع: طلب واحد معلّق (مهلته ١٥ث) ما ياكل الـ٢٠ث كلها
      const ok = out?.fast ? await withTimeout(ask, 6000) : await ask;
      if (ok === STEP_TIMEOUT) throw new Error('الراوتر ما رد');
      if (lostSince && (talked || !foreign)) { diag(`[wait] الجوال رجع يوصل الراوتر بعد ${Math.round((Date.now() - lostSince) / 1000)}ث`); lostSince = 0; }
      if (ok) {
        if (lostTotal) diag(`[wait] رجع — الجوال كان ما يوصل الراوتر ${Math.round(lostTotal / 1000)}ث (ما انحسبت من المهلة)`);
        return true;
      }
    } catch (e: any) { err = e; }
    // ما فهمنا رده مرتين ورا بعض وهو يرد ← نفس الراوتر ولا جهاز ثاني؟ (مرتين تأكيد)
    odd = talked ? 0 : odd + 1;
    if (!err?.foreign) hits = odd >= 2 && out?.sig && canPing && await isOtherDevice(r, out.sig) ? hits + 1 : 0;
    if (hits >= 2) err = Object.assign(new Error('الراوتر ما رد'), { foreign: true });
    if (!err?.foreign) foreign = false;
    if (err) {
      const e = err;
      if (LAN_LOST.test(String(e?.message ?? e))) {
        // جهاز ثاني يرد على عنوان الراوتر = الجوال على واي فاي ثاني (غير «الراوتر لسا يقلع»)
        if (e?.foreign && !foreign) { foreign = true; if (!lostSince) lostSince = t0; diag('[wait] الجوال على شبكة ثانية (جهاز غير الراوتر يرد)'); onLanLost?.(true); }
        if (!lostSince) { lostSince = t0; diag('[wait] الجوال ما يوصل الراوتر (الواي فاي انقطع؟) — نصبر زيادة'); onLanLost?.(); }
        // الوقت الضايع والجوال بدون واي فاي ما ينحسب — نمدّ المهلة بقدره (لين حد أعلى)
        const lost = Date.now() - t0 + nap;
        lostTotal += lost;
        deadline = Math.min(end0 + (foreign ? FOREIGN_GRACE_MS : out?.graceMs ?? LAN_GRACE_MS), deadline + lost);
      }
    }
  }
  if (out) out.foreign = foreign;
  if (lostSince) diag(`[wait] انتهت المهلة والجوال لسا ما يوصل الراوتر (${Math.round((Date.now() - lostSince) / 1000)}ث)`);
  return false;
  } finally { gap.stop(); }
}

/** الراوتر قفل الدخول بسبب محاولات كثيرة؟ ننتظر المدة اللي قالها (أو دقيقتين) بدل ما نزيد القفل */
const LOCKED = /قفل تسجيل الدخول|محاولات كثيرة|108007|locked/i;
/** الدخول فشل لأن الكلمة غلط (مو لأن الراوتر مشغول) — ما نعيد المحاولة */
const WRONG_PW = /كلمة المرور (غلط|غالباً غلط)/;
async function waitIfLocked(e: unknown, say: (s: string) => void): Promise<boolean> {
  const msg = String((e as any)?.message ?? e);
  if (!LOCKED.test(msg)) return false;
  const mins = Number(msg.match(/(\d+)\s*دقيق/)?.[1] ?? 2);
  say(`الراوتر قفل الدخول مؤقتاً — ننتظر ${mins} دقيقة وبعدها نكمّل...`);
  await sleep((mins * 60 + 15) * 1000);
  return true;
}

// ─── الإنقاذ: يرجّع الراوتر لإعداداته الأصلية بدون إعادة ضبط مصنع ───

/** هل نوع هذا الراوتر يدعم «رجّع الإعدادات الأصلية»؟ */
export function canRescue(r: SavedRouter | null | undefined): boolean {
  if (!r) return false;
  const d = driverById(r.driverId);
  return !!d?.restoreAll;
}

/**
 * يفك كل الأقفال ويرجع الإعدادات الأصلية ويعيد التشغيل، وينتظر الراوتر يرجع.
 * يعيد المحاولة لو الراوتر كان في نص إعادة تشغيل. يرجع true لو رجع الاتصال.
 */
async function rescueRouterImpl(r: SavedRouter, say: (s: string) => void, stopped: () => boolean): Promise<boolean> {
  const baseline = await getBaseline(r.id);
  let lastErr: unknown;
  let sent = false;
  for (let i = 0; i < 5 && !sent && !stopped(); i++) {
    if (i) { say('الراوتر ما رد — نعيد المحاولة...'); await sleep(15000); }
    try {
      // نعيد تسجيل الدخول بس بعد فشل — كل دخول زيادة يقرّب الراوتر من قفل الدخول
      if (i) dropSession(r.id);
      say('نفك كل الأقفال ونرجّع الإعدادات الأصلية...');
      await withSession(r, d => {
        if (!d.restoreAll) throw new Error('هذا النوع من الراوترات ما يدعم الإرجاع التلقائي');
        return d.restoreAll(baseline);
      }, false);
      sent = true;
    } catch (e) {
      lastErr = e;
      if (/ما يدعم/.test(String((e as any)?.message))) break;
      // كلمة المرور غلط: إعادة المحاولة بس تحرق محاولات وتقفل الراوتر — نوقف ونقول للمستخدم
      if (WRONG_PW.test(String((e as any)?.message))) break;
      if (await waitIfLocked(e, say)) i--; // القفل ما يحسب محاولة
    }
  }
  if (!sent) throw lastErr ?? new Error('وقفت العملية قبل ما نرسل شي للراوتر');
  dropSession(r.id);
  say('الراوتر يعيد التشغيل — ننتظره يرجع (دقيقتين تقريباً)...');
  return waitAfterBoot(r, stopped);
}

/** بعد إعادة التشغيل: كم نصبر من أول ما الراوتر يرد وهو بدون خدمة */
export const AFTER_BOOT_MS = 90_000;
/**
 * انتظار الرجوع بعد إعادة التشغيل. قبل (٢٧ ديسمبر، تسجيل حسن): ٢٥ث + ٣ دقايق (ولين ٥:٣٠ لو الواي فاي غاب)
 * حتى لو الراوتر رجع يرد من زمان وهو بدون خدمة. الحين المهلة الطويلة لرجوع الراوتر نفسه بس؛
 * رد وبقى بدون خدمة AFTER_BOOT_MS ← ما فيه فايدة من الانتظار.
 */
async function waitAfterBoot(r: SavedRouter, stopped: () => boolean): Promise<boolean> {
  const nap = Date.now() + 25_000;
  while (Date.now() < nap && !stopped()) await sleep(1000);
  let first = 0;
  return waitOnline(r, 180_000, () => stopped() || (first > 0 && Date.now() - first > AFTER_BOOT_MS),
    undefined, () => { first = first || Date.now(); });
}

/** الراوتر لسا مثبّت على خلية؟ (بعد ما حاولنا نفك) — رقمها، أو null لو ما فيه أو ما قدرنا نقرأ */
export async function stuckCell(r: SavedRouter): Promise<string | null> {
  try {
    const got = await withTimeout(withSession(r, async d => (d.getCellLocks ? d.getCellLocks() : []), false), 15_000);
    if (got === STEP_TIMEOUT || !got.length) return null;
    return got.map(c => c.pci).filter(Boolean).join('، ') || '؟';
  } catch { return null; }
}

/**
 * «رجّع الإشارة»: ما نرجع لإعداد سابق (ممكن يكون هو بعد مقفول على برج ميت) —
 * نفك كل التثبيتات ونخلي الراوتر يلقط أقوى برج بنفسه، والمستخدم بعدها يتحكم براحته.
 * ١. فك تثبيت الأبراج + الترددات على التلقائي (بدون إعادة تشغيل — أسرع)
 * ٢. ما رجع؟ الإنقاذ الكامل (الإعدادات الأصلية + إعادة تشغيل) أو إعادة تشغيل عادية
 */
async function freeReleaseImpl(r: SavedRouter, say: (s: string) => void, keep?: LockSnapshot, stopped: () => boolean = () => false, fast = false, count?: (ms: number | null) => void): Promise<boolean> {
  // قبل ما نفك أي شي: نحفظ الإعداد عشان يقدر يرجّعه بضغطة من صفحة الراوتر
  await rememberBeforeRelease(r, keep);
  say('نفك كل التثبيتات عشان الراوتر يلقط أقوى برج...');
  let released = false;
  // «لا قفل = لا أمر»: الكتابة على راوتر نظيف (حتى بنفس القيم) ممكن تطيّحه «بدون خدمة» على ZTE —
  // نكتب بس اللي فعلاً مقفول، ونعرف هل غيّرنا شي عشان نقرر كم ننتظر.
  let wrote = false;
  // الراوتر رفض يفك الخلية (MU5001): انتظار دقيقة ونص «يلقط أقوى برج» ما له معنى وهو لسا مثبّت
  let stuck = false;
  for (let i = 0; i < 3 && !released && !stopped(); i++) {
    if (i) await sleep(8000);
    try {
      if (i) dropSession(r.id);
      await withSessionPatient(r, async d => {
        if (d.wakeRadio) { try { await d.wakeRadio(); } catch {} }
        const cfg0 = d.getBandConfig ? await d.getBandConfig().catch(() => null) : null;
        const cells = d.getCellLocks ? await d.getCellLocks().catch(() => null) : null;
        const kinds = cfg0?.lockKinds;
        const cellLocked = cells === null || cells.length > 0 || (!!kinds && (kinds.lte !== 'none' || kinds.nr !== 'none'));
        if (d.unlockCell && cellLocked) {
          try { await d.unlockCell(); wrote = true; stuck = false; } catch (e) {
            const left = d.getCellLocks ? await d.getCellLocks().catch(() => null) : null;
            stuck = !!left?.length;
            diag(`[release] unlock failed: ${String((e as any)?.message ?? e).slice(0, 60)}${stuck ? ' — لسا مثبّت' : ''}`);
          }
        }
        if (d.setBand && (!cfg0 || bandLocked(cfg0))) {
          try { await d.setBand([], []); wrote = true; } catch {}
        }
        diag(`[release] cell=${cellLocked ? 'locked' : 'clean'} bands=${!cfg0 ? '?' : bandLocked(cfg0) ? 'locked' : 'clean'}`);
        // عالق على 3G/2G (مثل LIMITED_SERVICE_WCDMA): الـ 3G شبه متوقفة عندنا —
        // نخلي الراوتر على 4G + 5G (أو 4G بس) عشان ما يرجع يعلق عليها
        try {
          const sig = d.getSignal ? await d.getSignal().catch(() => null) : null;
          const cfg = wrote && d.getBandConfig ? await d.getBandConfig().catch(() => null) : cfg0;
          const modes = cfg?.modes ?? [];
          if (d.setNetworkMode && cfg?.mode === '08') {
            // «5G فقط (SA)» وبرجك ما يدعمه = بلا خدمة حتى لو فكّينا الترددات — نرجّعه تلقائي
            const pick = ['00', '0803'].find(m => modes.some(x => x.value === m));
            if (pick) { say('الراوتر على «5G فقط» — نرجّعه تلقائي...'); await d.setNetworkMode(pick); wrote = true; }
          } else if (d.setNetworkMode && cfg?.mode && !['00', '0803', '03', '08'].includes(cfg.mode) && /WCDMA|GSM|UMTS/i.test(cfg.mode)) {
            // وضع شبكة 3G/2G فقط (مثلاً علق من تجربة سابقة) = بلا خدمة عندنا — حتى إعادة التشغيل ما تصلحه
            const pick = ['0803', '00', '03'].find(m => modes.some(x => x.value === m));
            if (pick) { say('الراوتر على «3G فقط» — نرجّعه على 4G و 5G...'); await d.setNetworkMode(pick); wrote = true; }
          } else if (d.setNetworkMode && /WCDMA|UMTS|GSM|HSPA|\b[23]G\b/i.test(sig?.network ?? '')) {
            const pick = ['0803', '03'].find(m => modes.some(x => x.value === m));
            if (pick) { say('الراوتر عالق على 3G — نحوّله على 4G و 5G...'); await d.setNetworkMode(pick); wrote = true; }
          }
        } catch {}
      }, 60_000);
      released = true;
    } catch (e) {
      if (WRONG_PW.test(String((e as any)?.message))) throw e;
      if (await waitIfLocked(e, say)) i--;
    }
  }
  if (!released && stopped()) throw new Error('وقفنا قبل ما نتأكد من الفك — شيّك على الإشارة من صفحة الراوتر.');
  const knownBoot = await releaseNeedsReboot(r.id);
  if (released) {
    // كم ننتظر قبل إعادة التشغيل (يرجع أول ما تعود الخدمة):
    // - ما غيّرنا شي (الراوتر نظيف) ← ٢٠ ثانية بس: الانتظار ما بيغيّر شي، والإعادة هي الحل
    // - تعلّمنا إن هالراوتر يحتاج إعادة ← ٣٥ ثانية
    // - غير كذا ← دقيقة ونص عشان المودم يمسح الأبراج
    const waitMs = !wrote || stuck ? 20_000 : knownBoot ? 35_000 : 90_000;
    say(wrote ? 'ننتظر الراوتر يلقط أقوى برج...' : 'ما فيه تثبيت على الراوتر — نتأكد من الإشارة...');
    diag(`[release] wrote=${wrote} knownBoot=${knownBoot} wait=${waitMs / 1000}s`);
    if (fast) {
      // القرار النهائي: فكّينا والراوتر يلقط أقرب برج — ما نعيد تشغيله ولا نحبس العضو
      count?.(DECIDE_MS);
      const on = await waitOnline(r, DECIDE_MS, stopped, () => count?.(null), undefined, { fast: true, graceMs: 25_000 });
      diag(`[release] fast: online=${on}`);
      return on;
    }
    if (await waitOnline(r, waitMs, stopped)) {
      // رجع بدون إعادة تشغيل بعد ما غيّرنا = هالراوتر ما يحتاجها
      if (wrote && knownBoot) await setReleaseNeedsReboot(r.id, false);
      return true;
    }
  }
  if (stopped()) { diag('[release] العضو وقف الانتظار'); return false; }
  if (fast) throw new Error('ما قدرنا نوصل للراوتر عشان نفك التثبيت');
  // التثبيتات انفكّت والراوتر بعده «بدون خدمة» — بعض الموديلات (ZTE MU5001) ما تطلع من هالحالة
  // إلا بإعادة تشغيل. الإعادة ما تغيّر أي إعداد (عكس «الإعدادات الأصلية» اللي تبقى زر يدوي).
  // قبل ١٧ أكتوبر كنا نسويها تلقائي، وشلناها بالغلط — فصار الراوتر يعلق بدون خدمة.
  diag('[release] no service after release — rebooting');
  say('ما رجعت الإشارة — نعيد تشغيل الراوتر...');
  try {
    await withSession(r, async d => { if (d.reboot) await d.reboot(); }, false);
  } catch (e) {
    if (await waitIfLocked(e, say)) {
      try { await withSession(r, async d => { if (d.reboot) await d.reboot(); }, false); } catch {}
    }
  }
  dropSession(r.id);
  const back = await waitAfterBoot(r, stopped);
  // الإعادة هي اللي رجّعته ← المرة الجاية ما ننتظر دقيقة ونص قبلها
  if (back && released && !knownBoot) await setReleaseNeedsReboot(r.id, true);
  return back;
}

/** فيه تثبيت ترددات فعلاً؟ (نفس تعريف الدرايفر لـ «مو مقفول») */
function bandLocked(c: BandConfig): boolean {
  return c.locked.length > 0 || c.nrLocked.length > 0 || !!c.lteScell?.length || !!c.nrScell?.length
    || (!!c.lockKinds && (c.lockKinds.lte === 'band' || c.lockKinds.lte === 'channel' || c.lockKinds.nr === 'band' || c.lockKinds.nr === 'channel'));
}

/** يربط رسائل العملية بنافذة التقدّم: رسائل معروفة تنقل الخطوة، والباقي يطلع كملاحظة */
function tracked(t: Tracker, say: (s: string) => void, map: [RegExp, number | string][]) {
  return (msg: string) => {
    say(msg);
    const hit = map.find(([re]) => re.test(msg));
    if (hit) t.step(hit[1]); else t.note(msg);
  };
}

/** زر الخروج من الانتظار — الأمر اللي انرسل يكمّل، بس ما نحبس العضو في النافذة */
const STOP_LABEL = 'وقّف الانتظار';

/** الإنقاذ: الإعدادات الأصلية + إعادة تشغيل — مع نافذة التقدّم */
export async function rescueRouter(r: SavedRouter, say: (s: string) => void = () => {}, op?: RouterOp): Promise<boolean> {
  return withRouterLock(r, async () => {
    let stop = false;
    const t = progress.start('نرجّع إعدادات الراوتر الأصلية', ['نفك الأقفال ونرجّع الإعدادات', 'الراوتر يعيد التشغيل ويرجع'], 200);
    t.action({ label: STOP_LABEL, onPress: () => { stop = true; t.action(null); t.note('نوقف أول ما يخلص الأمر الحالي...'); } });
    try {
      return await rescueRouterImpl(r, tracked(t, say, [[/نفك كل الأقفال/, 0], [/يعيد التشغيل/, 1]]), () => stop);
    } finally {
      t.end();
    }
  }, { op, label: 'رجّع الإعدادات الأصلية' });
}

/** «رجّع الإشارة» — مع نافذة التقدّم */
/** يحفظ الإعداد قبل الفك: اللقطة اللي عندنا (من قبل التجربة) أو نقرأ الحالي */
async function rememberBeforeRelease(r: SavedRouter, keep?: LockSnapshot) {
  try {
    let s = keep ?? null;
    if (!s) {
      const got = await withTimeout(withSession(r, async d => (d.readLockState ? d.readLockState() : null), false), 30_000);
      s = got === STEP_TIMEOUT ? null : got;
    }
    if (s) {
      await saveReleaseSnap(r.id, s);
      diag(`[release] saved before release: ${s.summary}`);
    }
  } catch (e) {
    diag(`[release] could not save settings: ${String((e as any)?.message ?? e).slice(0, 60)}`);
  }
}

/**
 * keep: إعداد المستخدم من قبل التجربة (يحفظ بدل الحالي — الحالي ممكن يكون إعداد التجربة اللي خرّب).
 */
export async function freeRelease(r: SavedRouter, say: (s: string) => void = () => {}, keep?: LockSnapshot, op?: RouterOp, fast = false): Promise<boolean> {
  return withRouterLock(r, async () => {
    const t = progress.start('نرجّع الإشارة', ['نفك تثبيت الأبراج والترددات', 'ننتظر الراوتر يلقط أقوى برج'], 100);
    let stop = false;
    t.action({ label: STOP_LABEL, onPress: () => { stop = true; t.action(null); t.note('نوقف أول ما يخلص الأمر الحالي...'); } });
    try {
      return await freeReleaseImpl(r, tracked(t, say, [
        [/نفك كل التثبيتات/, 0], [/يلقط أقوى برج\.\.\.|نتأكد من الإشارة/, 1], [/نعيد تشغيل الراوتر/, 'نعيد تشغيل الراوتر'],
      ]), keep, () => stop, fast, ms => t.countdown?.(ms));
    } finally {
      t.end();
    }
  }, { op, label: 'رجّع الإشارة' });
}

/**
 * «رجّع إعدادي اللي قبل الفك» — زر في صفحة الراوتر.
 * يكتب الإعداد المحفوظ ويتأكد منه بالقراءة، وينتظر الخدمة مهلة الموديل. ما يفك شي من نفسه:
 * لو ما رجع النت، المستخدم يقرر (زر «رجّع الإشارة» موجود).
 */
export async function restoreSavedSettings(
  r: SavedRouter,
  say: (s: string) => void = () => {},
): Promise<{ exact: boolean; items?: string[]; online: boolean }> {
  const snap = await getReleaseSnap(r.id);
  if (!snap) throw new Error('ما فيه إعداد محفوظ');
  if (snap.driver !== r.driverId) throw new Error('الإعداد المحفوظ لنوع راوتر ثاني');
  return withRouterLock(r, async () => {
    say('نرجّع إعدادك المحفوظ...');
    let exact = false;
    let items: string[] | undefined;
    try {
      await withSessionPatient(r, d => {
        if (!d.restoreLockState) throw new Error('هذا النوع ما يدعم الإرجاع');
        return d.restoreLockState(snap);
      }, 90_000);
      exact = true;
    } catch (e) {
      items = mismatchOf(e) ?? undefined;
      if (!items) throw e;
    }
    say('ننتظر الراوتر يتصل على إعدادك...');
    const online = await waitOnline(r, exact ? settleMsFor(r.driverId) : 45_000, () => false);
    if (exact) await clearReleaseSnap(r.id);
    diag(`[restore-saved] ${exact ? 'exact' : 'partial ' + (items ?? []).join(',')} online=${online}`);
    return { exact, items, online };
  }, { label: 'رجّع إعدادي السابق' });
}

/**
 * لقطة إعدادك قبل أي تثبيت (هواوي و ZTE).
 * الراوتر يدعمها وما قدرنا نقرأها ← نرمي خطأ «ما غيّرنا شي» (ما نثبّت وإحنا ما نعرف وش نرجّع).
 * الراوتر ما يدعمها ← null (الإرجاع يرجع لفك تثبيت التقنية نفسها بس).
 */
export async function readSnapOrStop(r: SavedRouter): Promise<LockSnapshot | null> {
  const proto = driverById(r.driverId);
  if (!proto?.readLockState || !proto?.restoreLockState) return null;
  let why = '';
  try {
    const got = await withTimeout(withSession(r, d => d.readLockState!(), false), 45_000);
    if (got !== STEP_TIMEOUT) return got;
    why = 'الراوتر ما رد';
  } catch (e) {
    why = String((e as any)?.message ?? e);
  }
  const err = new Error(`ما قدرنا نقرأ إعدادك الحالي من الراوتر (${why.slice(0, 70)}) — فما ثبّتنا ولا غيّرنا أي شي. جرّب مرة ثانية.`);
  (err as any).noChange = true;
  (err as any).reverted = false;
  throw err;
}

/**
 * يرجّع إعدادك بعد سلسلة تجارب (الضبط الشامل / الأبراج) — وما يبلع الفشل.
 * قبل: `restoreLockState(snap).catch(() => {})` ← لو الراوتر مشغول بعد ٦ تغييرات ورا بعض، يبقى على آخر
 * تجربة (تردد لحاله = بدون دمج) والتطبيق يكمّل كأنه رجع.
 * الحين: إرجاع بصبر (٩٠ث) + تأكد بالقراءة + ننتظر الخدمة؛ ما رجع بالضبط أو ما اتصل ← نفك كل التثبيتات
 * (الراوتر يلقط أقوى برج) مع حفظ إعدادك. لازم داخل withRouterLock (op).
 */
export async function restoreOrFree(
  r: SavedRouter, snap: LockSnapshot, say: (s: string) => void, op?: RouterOp,
): Promise<{ exact: boolean; online: boolean; freed: boolean; error?: string }> {
  let exact = false;
  let error: string | undefined;
  try {
    await withSessionPatient(r, d => d.restoreLockState!(snap), 90_000,
      n => n && say('الراوتر مشغول — نحاول ندخل ونرجّع إعدادك...'));
    exact = true;
  } catch (e) {
    let last: unknown = e;
    // ٢ يناير ٢٠٢٧ (0102-084246): الراوتر غاب دقيقة ونص بعد سلسلة تجارب، فخلصت الـ٩٠ث وإعداد العضو ما رجع.
    // ننتظره يرد (لين دقيقتين) ونحاول مرة ثانية — بس لو السبب إنه ما يرد (مو «رجع ناقص» ولا قفل دخول)
    if (!mismatchOf(e) && LAN_LOST.test(String((e as any)?.message ?? e)) && r.host !== 'device' && r.host !== 'demo') {
      say('الراوتر ما يرد للحين — ننتظره يرجع ونرجّع إعدادك...');
      const until = Date.now() + 120_000;
      let back = false;
      while (!back && Date.now() < until) { await sleep(2000); back = await reachable(r.host, 2500); }
      if (back) {
        try {
          await withSessionPatient(r, d => d.restoreLockState!(snap), 60_000);
          exact = true;
        } catch (e2) { last = e2; }
      }
    }
    if (!exact) {
      const items = mismatchOf(last);
      error = items ? `ما رجع: ${items.join('، ')}` : String((last as any)?.message ?? last).slice(0, 100);
      reportError('restore-chain', error, r);
    }
  }
  diag(`[restore-chain] ${exact ? 'exact' : 'failed: ' + error}`);
  let online = await waitOnline(r, exact ? settleMsFor(r.driverId) : 45_000, () => false);
  if (exact && online) { await clearPending(r.id); return { exact, online, freed: false }; }
  say(exact ? 'ما اتصل على إعدادك — نفك التثبيتات عشان يلقط أقوى برج...' : 'ما قدرنا نرجّع إعدادك بالضبط — نفك التثبيتات عشان يلقط أقوى برج...');
  online = await freeRelease(r, say, snap, op).catch(() => false);
  if (online) await clearPending(r.id);
  return { exact, online, freed: true, error };
}

/**
 * «تجربة ما خلصت» (store/pendingRestore): نرجّع إعداد ما قبل التجربة لو لقيناه والتطبيق ما يسوي شي على الراوتر.
 * يرجّع null لو ما فيه شي نسويه أو ما وصلنا للراوتر (تبقى محفوظة للمرة الجاية)،
 * وإلا رسالة للعضو. ما يفك شي من نفسه — لو الإرجاع ما ضبط يخليها للعضو (زر «رجّع الإشارة»).
 */
export async function recoverPending(r: SavedRouter): Promise<{ ok: boolean; label: string; note: string } | null> {
  const p0 = await getPending(r.id);
  if (!p0) return null;
  if (p0.snap.driver !== r.driverId || Date.now() - p0.at > PENDING_MAX_AGE) { await clearPending(r.id); return null; }
  if (await isRouterBusyAnywhere(r)) return null;            // تجربة شغالة الحين — هي تكمّل
  // الجوال على شبكة الراوتر؟ (ما نحاول وإحنا برا — تبقى للمرة الجاية)
  const reach = await withTimeout(withSession(r, d => d.readLockState!(), false), 20_000).catch(() => STEP_TIMEOUT);
  if (reach === STEP_TIMEOUT || !reach) return null;
  return withRouterLock(r, async () => {
    const p = await getPending(r.id);                         // ممكن انمسحت وإحنا ننتظر الحجز
    if (!p) return null;
    diag(`[recover] ${p.key}: ${p.snap.summary}`);
    try {
      await withSessionPatient(r, d => d.restoreLockState!(p.snap), 90_000);
    } catch (e) {
      const items = mismatchOf(e);
      reportError('recover-pending', (items ? `mismatch: ${items.join(',')}` : String((e as any)?.message ?? e)).slice(0, 200), r);
      await saveReleaseSnap(r.id, p.snap);                    // يقدر يرجّعه من زر «رجّع إعدادي»
      return { ok: false, label: p.label, note: `«${p.label}» انقطعت قبل ما تخلص، وحاولنا نرجّع إعدادك اللي كان قبلها بس ما رجع بالضبط${items ? ` (${items.join('، ')})` : ''}. من صفحة الراوتر اضغط «رجّع الإشارة».` };
    }
    await clearPending(r.id);
    await waitOnline(r, settleMsFor(r.driverId), () => false);
    return { ok: true, label: p.label, note: `«${p.label}» انقطعت قبل ما تخلص (التطبيق طلع أو الجوال طلع من شبكة الراوتر) — رجّعنا إعدادك اللي كان قبلها بالضبط ✓` };
  }, { label: 'نرجّع إعدادك (تجربة ما خلصت)' });
}

/**
 * يرجّع اللي كان قبل تثبيت سوّته الشاشة نفسها — وبس:
 * فيه لقطة ← نرجّعها ونتأكد منها (تقنية ثانية وأقفال ترددات/قنوات ما تنلمس إلا لو تغيّرت).
 * ما فيه لقطة (ماركات ثانية) ← نفك تثبيت التقنية اللي ثبّتناها بس، مو الكل.
 * لازم تنادى وهي داخل عملية على الراوتر (withRouterLock).
 */
export async function undoPin(r: SavedRouter, snap: LockSnapshot | null, tech: 'LTE' | 'NR', maxMs = 90_000): Promise<{ exact: boolean; items?: string[] }> {
  if (snap) {
    try {
      await withSessionPatient(r, d => d.restoreLockState!(snap), maxMs);
      return { exact: true };
    } catch (e) {
      const items = mismatchOf(e);
      if (items) return { exact: false, items };
      throw e;
    }
  }
  await withSession(r, d => (d.unlockCell ? d.unlockCell(tech) : Promise.resolve()), false);
  return { exact: false };
}

export type TrialVerdict = 'better' | 'same' | 'worse' | 'noconn';

export interface TrialResult {
  verdict: TrialVerdict;
  kept: boolean;
  before: Snapshot | null;
  after: Snapshot | null;
  /** نسبة التغير في السعة (0.3 = أفضل ٣٠٪) */
  change?: number;
  /** رجّعنا الإعداد لكن الراوتر ما رجع أونلاين — يحتاج تدخّل المستخدم */
  restoreFailed?: boolean;
  /** تغيّر البرج الأساسي أثناء القياس — المقارنة صارت تقديرية */
  towerChanged?: boolean;
  /** ثبتنا الجديد بناءً على طلب المستخدم رغم أنه أسوأ */
  userKeptAnyway?: boolean;
  /** فكّينا كل التثبيتات (الراوتر على التلقائي يلقط أقوى برج) */
  freed?: boolean;
  /** رجّعنا إعدادك وتأكدنا منه بالقراءة من الراوتر */
  exact?: boolean;
  /** الإرجاع انكتب بس هذي ما رجعت كما كانت */
  notRestored?: string[];
  /** جملة جاهزة عن نتيجة الإرجاع */
  restoreNote?: string;
  /** noconn: offline = الراوتر ما اتصل أبد، nosignal = اتصل بس ما طلعت قراءة إشارة على الإعداد الجديد */
  reason?: 'offline' | 'nosignal';
  /** الراوتر لقى البرج بس الشبكة ما سمحت له يسجّل (LIMITED_SERVICE) */
  refused?: boolean;
  /** العضو قال «النت اشتغل عندي — خلّص»: خلّينا الجديد بدون قياس */
  userFinished?: boolean;
}

export interface Trial {
  key: string;
  label: string;
  at: number;
  verdict: TrialVerdict;
  change?: number;
}

/** أقل من كذا نعتبره أسوأ ونرجع — وفوق كذا نعتبره أفضل */
const WORSE = -0.15;
const BETTER = 0.1;

/**
 * يطبق تغيير (قفل تردد/برج) بأمان:
 * يقيس قبل ← يطبق ← ينتظر الاتصال ← يقيس بعد ← لو صار أسوأ يرجع تلقائياً.
 * withNr: نصحّي 5G بتحميل قصير وقت القياس (يستهلك باقة) — للتغييرات اللي تخص 5G.
 */
export interface SafeApplyOpts {
  r: SavedRouter;
  key: string;
  label: string;
  apply: (d: RouterDriver) => Promise<void>;
  revert: (d: RouterDriver) => Promise<void>;
  onStatus?: (s: string) => void;
  isCancelled?: () => boolean;
  withNr?: boolean;
  /** عملية شغالة على الراوتر (فحص فيه كذا تجربة) — التجربة تكمّل جواها بدل ما تنرفض */
  op?: RouterOp;
  /**
   * «نفس الشي» نخليه؟ (الافتراضي إيه — العضو هو اللي طلب التثبيت).
   * التجارب التلقائية (الضبط الشامل) تحط false: تثبيت ما فرق = نرجّع، ما تتراكم التثبيتات على الراوتر.
   */
  keepSame?: boolean;
  /** مهلة الاتصال بعد التغيير (الافتراضي ٤٥ث) — وضع الشبكة ياخذ أطول (modeWaitMs) */
  onlineMs?: number;
  /** تغيير طلبه العضو بنفسه: لو طوّل الانتظار يطلع له زر «النت اشتغل عندي — خلّص» (مو للتجارب المتسلسلة ولا «5G فقط») */
  finishable?: boolean;
}

/** بوابة Bandly Pro — تنحط من app/_layout (setLockGate) عشان هالملف يبقى بدون react-native للاختبارات */
let lockGate: (() => void) | null = null;
export function setLockGate(fn: (() => void) | null) { lockGate = fn; }

/** يطبّق بأمان، ومقفول لكل راوتر عشان ما تشتغل عمليتان معاً */
export function safeApply(o: SafeApplyOpts): Promise<TrialResult> {
  // Bandly Pro: التثبيت من مزايا الاشتراك (الإرجاع والفك ما يمرّون من هنا — يبقون مجانية)
  try { lockGate?.(); } catch (e) { return Promise.reject(e); }
  return withRouterLock(o.r, async op => {
    const t = progress.start(o.label, ['نقيس الوضع الحالي', 'نطبّق التغيير', 'ننتظر الراوتر يتصل', 'نقيس النتيجة'], o.withNr ? 75 : 60);
    const base = o.onStatus ?? (() => {});
    const say = (msg: string) => {
      base(msg);
      if (/ننتظر قرارك/.test(msg)) { t.hide(true); return; }
      t.hide(false);
      if (/نقيس الوضع الحالي/.test(msg)) t.step(0);
      else if (/نطبّق التغيير/.test(msg)) t.step(1);
      else if (/ننتظر الراوتر يتصل/.test(msg)) t.step(2);
      else if (/نتأكد من الإشارة|نقيس بعد التغيير/.test(msg)) t.step(3);
      else if (/نرجع الإعداد السابق|نرجّع إعدادك السابق/.test(msg)) t.step('نرجّع إعدادك السابق');
      else if (/نقرأ إعدادك الحالي/.test(msg)) t.step(0);
      else t.note(msg);
    };
    try {
      return await safeApplyInner({ ...o, op, onStatus: say }, t);
    } finally {
      forgetWoke(o.r.id);
      t.end();
    }
  }, { op: o.op, label: o.label });
}

async function safeApplyInner(o: SafeApplyOpts, track: Tracker = progress.none): Promise<TrialResult> {
  const say0 = o.onStatus ?? (() => {});
  const say = (t: string) => { diag(`[${o.key}] ${t}`); say0(t); };
  diag(`[${o.key}] start: ${o.label}`);
  const cancelled = o.isCancelled ?? (() => false);
  /** «النت اشتغل عندي — خلّص»: نوقف الانتظار والقياس فوراً ونخلي الجديد */
  let finished = false;
  let finish: () => void = () => {};
  const finishP = new Promise<void>(res => { finish = () => { finished = true; res(); }; });
  const orFinish = <T,>(p: Promise<T>): Promise<T | undefined> => {
    p.catch(() => {});
    return o.finishable ? Promise.race([p, finishP.then(() => undefined)]) : p;
  };
  /** enough = نوقف القياس بدري لو ثبت والنتيجة ما فيها شك (الشك ياخذ القياس الكامل مثل قبل) */
  const measureOnce = async (enough: (s: Snapshot) => boolean) => {
    if (!o.withNr) return snapshot(o.r, false, 3, enough);
    let early = false;
    const burst = trafficBurst(11000, 25_000_000, () => early || cancelled());
    await sleep(2500);
    const s = await snapshot(o.r, true, 3, x => (early = enough(x)));
    if (early) { burst.catch(() => 0); return s; }   // التحميل يوقف لحاله بعد القطعة اللي معه
    const stuck0 = burstStuck;
    await burst.catch(() => 0);
    if (burstStuck !== stuck0) diag(`[${o.key}] التحميل علّق — وقّفناه بالحد النهائي وكمّلنا`);
    return s;
  };
  /** قياس بمهلة. العضو طلع من التطبيق وقت القياس (تجمّد) ← المهلة كذّابة: نقيس من جديد بدل «ما طلعت إشارة» */
  const measure = async (enough: (s: Snapshot) => boolean) => {
    for (let i = 0; ; i++) {
      const gap = gapWatch();
      try {
        const m = await withTimeout(measureOnce(enough), 60_000);
        if ((m !== STEP_TIMEOUT && m) || i >= 3 || gap.lost() < GAP_MS) return m;
        diag(`[${o.key}] التطبيق كان بالخلفية ${Math.round(gap.lost() / 1000)}ث وقت القياس — نقيس من جديد`);
      } finally { gap.stop(); }
      await sleep(1500);
    }
  };
  /** لين الإشارة تثبت (قراءتين نفس الخلية وبفرق ٣ dB) — ٦ث بالكثير، وكانت ٦ث ثابتة */
  const settle = async () => {
    let last: { k: string; p: number } | null = null;
    for (const end = Date.now() + 6000; Date.now() < end;) {
      await sleep(1500);
      const s = await withTimeout(withSession(o.r, d => d.getSignal ? d.getSignal() : Promise.resolve(null), false).catch(() => null), Math.max(500, end - Date.now()));
      if (!s || s === STEP_TIMEOUT) { last = null; continue; }
      const p = s.rsrp ?? s.nrRsrp;
      if (p === undefined) { last = null; continue; }
      const k = `${s.pci}|${s.band}|${s.nrPci}`;
      if (last && last.k === k && Math.abs(last.p - p) <= 3) return;
      last = { k, p };
    }
  };

  // ═══ ١. لقطة إعدادك قبل أي شي (هواوي و ZTE) ═══
  // ما قدرنا نقرأها = ما نجرّب: ما نكتب على الراوتر وإحنا ما نعرف وش نرجّع
  const proto = driverById(o.r.driverId);
  const canSnap = !!(proto?.readLockState && proto?.restoreLockState);
  // بصمة صفحة الراوتر قبل التغيير — نعرف بعدين لو الجوال انتقل لواي فاي ثاني على نفس العنوان
  const sig = canSnap && o.r.host !== 'device' && o.r.host !== 'demo' ? await pageSig(o.r.host) : null;
  let snap: LockSnapshot | null = null;
  if (canSnap) {
    say('نقرأ إعدادك الحالي...');
    let why = '';
    try {
      const got = await withTimeout(withSession(o.r, d => d.readLockState!(), false), 45_000);
      if (got === STEP_TIMEOUT) why = 'الراوتر ما رد';
      else snap = got;
    } catch (e) {
      why = String((e as any)?.message ?? e);
    }
    if (!snap) {
      diag(`[${o.key}] snapshot failed: ${why.slice(0, 80)}`);
      const err = new Error(`ما قدرنا نقرأ إعدادك الحالي من الراوتر (${why.slice(0, 70)}) — فما جرّبنا ولا غيّرنا أي شي. تأكد إن جوالك متصل بشبكة الراوتر وجرّب مرة ثانية.`);
      (err as any).noChange = true;
      (err as any).reverted = false;
      throw err;
    }
    diag(`[${o.key}] snapshot: ${snap.summary}`);
  }
  /** تثبيت برج/قناة: ٢٠ث يتصل وإلا نرجّع/نفك (quickDecide) — الترددات ووضع الشبكة على مهلتها */
  const quick = /^(pilot:)?(cell|chan):/.test(o.key) && quickDecide(o.r.driverId);
  /** العضو اختار الخلية بنفسه (مو فحص تلقائي) ← نصبر لين CHOSEN_MS مع زر «رجّعني الحين» — كل الراوترات (حسن ٣٠ ديسمبر) */
  const chosen = /^(cell|chan):/.test(o.key);
  const settleMs = quick && chosen ? CHOSEN_MS : quick ? DECIDE_MS : settleMsFor(o.r.driverId);
  const fastOut = quick ? { fast: true, graceMs: 25_000 } : undefined;

  /**
   * يرجّع إعدادك ويتأكد منه، وبعدها يقرر:
   * - رجع بالضبط ← ننتظر الخدمة مهلة الموديل كاملة (هواوي وZTE دقيقتين — ZTE كانت ٤ ونزلت يوم ١٨ أكتوبر، dd9976b) — التأخر لحاله مو فشل
   * - ما رجع أو رجع ناقص ← ننتظر شوي، ولو النت مقطوع نفك كل شي (النت أهم) مع حفظ إعدادك
   * - ما نفك أي شي والنت شغال
   */
  type Restored = { exact: boolean; sent: boolean; items?: string[]; error?: string; online: boolean; freed: boolean; /** القرار السريع: انفك فعلاً (حتى لو لسا يدوّر برج) */ released?: boolean };
  const restorePrev = async (): Promise<Restored> => {
    track.action(null);
    say('نرجّع إعدادك السابق...');
    // الإرجاع + انتظار الخدمة على إعدادك (لين مهلة الموديل) — التقدير القديم كان ناقص
    track.extend(Math.round(settleMs / 1000) + 30);
    let exact = false;
    let sent = false;
    let items: string[] | undefined;
    let error: string | undefined;
    try {
      await withSessionPatient(
        o.r,
        snap ? d => d.restoreLockState!(snap!) : o.revert,
        90_000,
        n => n && say('الراوتر مشغول — نحاول ندخل ونرجّع إعدادك...'),
      );
      sent = true;
      exact = !!snap;
    } catch (e) {
      items = mismatchOf(e) ?? undefined;
      error = items ? undefined : String((e as any)?.message ?? e);
      reportError(`${o.key}-revert`, (items ? `mismatch: ${items.join(',')}` : `error: ${error}`).slice(0, 200), o.r);
    }
    diag(`[${o.key}] restore: ${exact ? 'exact' : items ? 'partial ' + items.join(',') : error ? 'error' : 'sent (unverified)'}`);
    // ٦ ديسمبر (عضو SRT: «التثبيت يرجع تلقائي») — الإرجاع بعد تجربة أسوأ يوصل الرسيفر بسببه
    if (sent) reportError('auto-revert:trial', `${o.key} · قبل الإرجاع ${snap?.summary ?? ''}`.slice(0, 200), o.r);
    // الإرجاع فشل (الراوتر ما رد / رجع ناقص) ← محاولة ثانية بعد ما يهدأ. تقرير ١٤ نوفمبر ٢٠:٤٤ (هواوي B535،
    // pilot:cell:LTE:233): «restore: error» والنت كان شغال لحظتها ← ما فكّينا شي ومسحنا الحفظ ← الراوتر بقى
    // مثبّت على برج التجربة وبعدين طاح («منقطع — الأبراج طايحة»).
    if (snap && !exact) {
      say('الراوتر ما رد على الإرجاع — ننتظره يهدأ ونحاول مرة ثانية...');
      track.extend(90);
      await sleep(20_000);
      try {
        await withSessionPatient(o.r, d => d.restoreLockState!(snap!), 60_000);
        exact = true; sent = true; items = undefined; error = undefined;
        diag(`[${o.key}] restore (retry): exact`);
      } catch (e) {
        items = mismatchOf(e) ?? items;
        diag(`[${o.key}] restore (retry): ${String((e as any)?.message ?? e).slice(0, 80)}`);
      }
    }
    const good = exact || (sent && !snap);
    say(good ? 'ننتظر الراوتر يتصل على إعدادك...' : 'ننتظر الراوتر يتصل...');
    if (quick && !chosen) track.countdown?.(DECIDE_MS);
    let online = await waitOnline(o.r, good ? settleMs : quick ? DECIDE_MS : 45_000, () => false, () => track.countdown?.(null), undefined, fastOut);
    let freed = false;
    let released = false;
    const free = async () => {
      freed = true;
      try { online = await freeRelease(o.r, say, snap ?? undefined, o.op, quick); released = quick; } catch { online = false; }
    };
    // ما رجع إعدادك بعد محاولتين ← حتى لو النت شغال الحين، تثبيت التجربة لسا على الراوتر: نفكه (يلقط أقوى برج)
    // بدل ما نخليه — إعدادك القديم ينحفظ (freeRelease keep) وتقدر ترجّعه من «رجّع إعدادي».
    if (online && snap && !exact) {
      say('ما قدرنا نرجّع إعدادك بالضبط — نفك تثبيت التجربة عشان ما يبقى الراوتر عليه...');
      track.extend(150);
      await free();
    }
    if (!online && !freed) {
      say('ما رجع — نفك التثبيتات عشان يلقط أقوى برج...');
      track.extend(150);
      await free();
    }
    return { exact, sent, items, error, online, freed, released };
  };
  const restoreText = (rs: Restored): string => {
    const saved = snap ? ' إعدادك اللي كان قبل التجربة محفوظ — تقدر ترجّعه من صفحة الراوتر.' : '';
    if (rs.freed) {
      return rs.online
        ? `↩️ ${rs.exact ? 'رجّعنا إعدادك بس الراوتر ما اتصل عليه' : 'ما قدرنا نرجّع إعدادك بالضبط'}، ففكّينا كل التثبيتات والراوتر رجع يلقط أقوى برج.${saved}`
        : rs.released
        ? `فكّينا كل التثبيتات والراوتر يدوّر أقرب برج الحين. لو ما رجع النت خلال دقيقة، افتح صفحة الراوتر واضغط «رجّع الإشارة».${saved}`
        : `⚠️ ما رجع الاتصال حتى بعد فك التثبيتات — من صفحة الراوتر اضغط «رجّع الإعدادات الأصلية».${saved}`;
    }
    if (rs.exact) return '✓ رجّعنا إعدادك السابق بالضبط (تأكدنا من قراءة الراوتر).';
    if (rs.items?.length) return `⚠️ رجع جزئياً — هذي ما رجعت كما كانت: ${rs.items.join('، ')}. النت شغال.`;
    if (rs.error) return `⚠️ ما قدرنا نرجّع إعدادك (${rs.error.slice(0, 80)}) — النت شغال بس الإعداد مو مثل قبل.`;
    return '✓ أرسلنا للراوتر إعدادك السابق (هالنوع ما نقدر نتأكد منه بالقراءة) — تأكد من الإشارة بعد دقيقة.';
  };
  const restoreFields = (rs: Restored) => ({
    exact: rs.exact, notRestored: rs.items, restoreNote: restoreText(rs), freed: rs.freed, restoreFailed: !rs.online,
  });

  say('نقيس الوضع الحالي...');
  const b0 = await measure(() => true);
  if (b0 === STEP_TIMEOUT) {
    // ما غيّرنا شي للحين — نوقف بأمان بدل ما نعلق
    throw new Error('الراوتر ما رد وقت القياس، وما غيّرنا أي شي. تأكد إن جوالك متصل بشبكة الراوتر وجرّب مرة ثانية.');
  }
  const before = b0;

  say('نطبّق التغيير...');
  // التجربة ممكن تنقطع في النص (التطبيق بالخلفية / الجوال طلع من شبكة الراوتر) — نحفظ إعدادك على الجوال
  // قبل أول أمر، وينمسح بس لما يرجع الراوتر على إعداد نهائي (recoverPending يكمّل لو انقطعت)
  if (snap) await savePending(o.r.id, snap, o.key, o.label);
  // لو الأمر طوّل (مثلاً ZTE يعيد التشغيل بعد تثبيت البرج) ننتظره يخلص بدل ما نرجّع ونفك وهو في النص.
  let wrote = false;
  const applyAt = Date.now();
  const step = await runApply<RouterDriver>({
    session: fn => withSession(o.r, fn, false),
    apply: async d => {
      if (d.verifyLastWrite) d.deferVerify = true;
      try { await o.apply(trackWrites(d, () => { wrote = true; })); } finally { if (d.verifyLastWrite) d.deferVerify = false; }
    },
    changed: () => wrote,
    firstMs: 60_000,
    extraMs: 200_000,
    onLong: () => say('الراوتر لسا يطبّق التغيير (ممكن يعيد التشغيل) — ننتظره يخلص...'),
  });
  if (step.kind === 'stillRunning') {
    // انتهت مهلة الانتظار بس الأمر نفسه لسا شغال على الراوتر — ما نرجّع ولا نفك فوقه.
    // ننتظره يخلص فعلاً (والحجز باقي)، وبعدها نكمّل الفحص.
    diag(`[${o.key}] apply still running after wait — waiting for it to finish`);
    say('الراوتر لسا ينفّذ الأمر — ننتظره يخلص قبل أي خطوة...');
    track.extend(120);
    await step.pending;
    diag(`[${o.key}] late apply finished`);
  }
  if (step.kind === 'failed' && step.skipRevert) {
    // الخطأ صار قبل ما نرسل أي أمر — الراوتر على حاله، فما نرجّع ولا نفك أي تثبيت
    const msg = String((step.error as any)?.message ?? step.error);
    diag(`[${o.key}] stopped before any change: ${msg.slice(0, 80)}`);
    await clearPending(o.r.id);
    const err = new Error(/لم ننفذ|ما غيّرنا/.test(msg) ? msg : `${msg}\n\nما غيّرنا أي شي في الراوتر — إعدادك الحالي على حاله.`);
    (err as any).noChange = true;
    (err as any).reverted = false;
    throw err;
  }
  if (step.kind === 'failed') {
    // الأمر انرفض في النص (ممكن الخطوة الأولى غيّرت شي): نرجّع قبل ما نطلّع الخطأ
    say('الراوتر رفض — نرجّع إعدادك...');
    const msg = String((step.error as any)?.message ?? step.error);
    const rs = await restorePrev();
    if (rs.online || rs.released) await clearPending(o.r.id);
    const err = new Error(`${msg}\n\n${restoreText(rs)}`);
    (err as any).reverted = rs.exact || (rs.sent && !snap) || (rs.freed && rs.online);
    throw err;
  }

  /** العضو يشوف النت شغال وما يبي ينتظر — إعداده القديم يبقى في «رجّع إعدادي» بصفحة الراوتر */
  const doneByUser = async (): Promise<TrialResult> => {
    diag(`[${o.key}] العضو ضغط «خلّص» — خلّينا الجديد بدون قياس`);
    if (snap) await saveReleaseSnap(o.r.id, snap).catch(() => {});
    await clearPending(o.r.id);
    const res: TrialResult = { verdict: 'same', kept: true, before, after: null, userFinished: true, restoreFailed: false };
    await record(o.r.id, o.key, o.label, res);
    return res;
  };
  say('ننتظر الراوتر يتصل...');
  // الأمر نفسه طوّل (الراوتر غاب وما رد)؟ الزر يطلع على طول
  if (o.finishable) track.action({ label: 'النت اشتغل عندي — خلّص', onPress: () => finish(), now: Date.now() - applyAt > 15_000 });
  const net = netWatch();
  if (o.onlineMs) track.extend(Math.max(0, Math.round(o.onlineMs / 1000) - 45));
  // العضو طلب هالبرج بنفسه: لو واي فاي الراوتر نفسه غاب (5GHz) نصبر عليه مثل قبل — الـ٢٠ث للراوتر اللي يرد وهو بدون خدمة
  const seen: { foreign?: boolean; sig?: string | null; fast?: boolean } = { sig, fast: quick };
  if (quick) track.countdown?.(DECIDE_MS);
  let online = await orFinish(waitOnline(o.r, quick || chosen ? DECIDE_MS : o.onlineMs ?? 45000, () => finished || cancelled() || net.giveUp(),
    other => { track.countdown?.(null); track.extend(Math.round((other ? FOREIGN_GRACE_MS : LAN_GRACE_MS) / 1000)); say(other ? 'جوالك انتقل لواي فاي ثاني — افتح إعدادات الواي فاي وارجع لشبكة راوترك، ونكمّل على طول...' : 'صفحة الراوتر ما ترد على جوالك للحين — غالباً واي فاي الراوتر يعيد التشغيل. نكمّل أول ما ترد...'); }, net.see, seen));
  track.countdown?.(null);
  if (!online && chosen && !finished && !cancelled() && !net.giveUp() && !seen.foreign) {
    let back = false;
    diag(`[${o.key}] ما اتصل خلال ${DECIDE_MS / 1000}ث — نكمّل لين ${CHOSEN_MS / 1000}ث`);
    say('الراوتر قبل التثبيت ولسا يدوّر الخلية — نعطيه ٤٠ ثانية زيادة...');
    track.extend(Math.round((CHOSEN_MS - DECIDE_MS) / 1000));
    // الزر يطلع أول ما الراوتر يرد بس: وهو غايب (ZTE يقلع) ما نقدر نرجّع شي، وقطعه في النص يعلّقه
    let shown = false;
    track.action(null);
    const see = (n?: string) => {
      net.see(n);
      if (!shown) { shown = true; track.action({ label: 'ما أبي أنتظر — رجّعني الحين', onPress: () => { back = true; }, now: true }); }
    };
    online = await orFinish(waitOnline(o.r, CHOSEN_MS - DECIDE_MS, () => back || finished || cancelled() || net.giveUp(), undefined, see, seen));
    if (online && o.finishable) track.action({ label: 'النت اشتغل عندي — خلّص', onPress: () => finish() });
  }
  if (finished) return doneByUser();
  if (!online && seen.foreign && snap) {
    // الجوال لسا على شبكة ثانية: الإرجاع والفك ما يوصلون الراوتر أصلاً (كنا نحاول فوق ٥ دقايق على جهاز غلط).
    // إعداده محفوظ (savePending) ويرجع لحاله أول ما يرجع لشبكة راوتره — recoverPending.
    diag(`[${o.key}] stopped: phone is on another network — pending kept`);
    const err = new Error('جوالك على واي فاي ثاني، فما قدرنا نتأكد من النتيجة. ارجع لواي فاي راوترك وافتح التطبيق — نرجّع إعدادك السابق لحالنا، وبعدها جرّب التغيير مرة ثانية.');
    (err as any).reverted = false;
    throw err;
  }
  if (!online) {
    if (net.refused()) diag(`[${o.key}] الشبكة رفضت التسجيل (LIMITED_SERVICE)`);
    say('ما اتصل — نرجّع إعدادك السابق...');
    const rs = await restorePrev();
    if (rs.online || rs.released) await clearPending(o.r.id);
    const res: TrialResult = { verdict: 'noconn', kept: false, before, after: null, reason: 'offline', refused: net.refused(), ...restoreFields(rs) };
    await record(o.r.id, o.key, o.label, res);
    return res;
  }

  say('الراوتر اتصل ✓ — نتأكد من الإشارة...');
  // الراوتر غاب وقت الأمر وما قدرنا نتأكد وقتها (verifyLastWrite) — الحين رجع
  try {
    await orFinish(withSessionPatient(o.r, async d => { await d.verifyLastWrite?.(); }));
  } catch (e) {
    // ما قدرنا نقرأ (شبكة/جلسة) مو دليل إنه ما انحفظ — القياس تحت يحكم
    if (!(e as any)?.mismatch) diag(`[${o.key}] ما قدرنا نتأكد من الحفظ: ${String((e as any)?.message ?? e).slice(0, 80)}`);
    else {
    say('الراوتر ما حفظ التغيير — نرجّع إعدادك...');
    const rs = await restorePrev();
    if (rs.online || rs.released) await clearPending(o.r.id);
    const err = new Error(`${String((e as any)?.message ?? e)}\n\n${restoreText(rs)}`);
    (err as any).reverted = rs.exact;
    throw err;
    }
  }
  await orFinish(settle());
  if (finished) return doneByUser();
  say('نقيس بعد التغيير...');
  // ما نختصر إلا لو الجديد مو أضعف ولا ناقص دمج/5G — غير كذا القياس الكامل (الدمج و5G ممكن يتأخرون ثواني)
  const a0 = await orFinish(measure(s => !before || (s.cap >= before.cap && s.carriers >= before.carriers && (s.nr || !before.nr))));
  if (finished) return doneByUser();
  track.action(null);
  const after = !a0 || a0 === STEP_TIMEOUT ? null : a0;

  const change = before && after && before.cap > 0 ? (after.cap - before.cap) / before.cap : undefined;
  const towerChanged = !!(before?.pci && after?.pci && before.pci !== after.pci);
  let verdict: TrialVerdict = 'same';
  if (!after) verdict = 'noconn';
  else if (change !== undefined && change <= WORSE) verdict = 'worse';
  else if (change !== undefined && change >= BETTER) verdict = 'better';
  let kept = verdict === 'better' || (verdict === 'same' && o.keepSame !== false);
  let userKeptAnyway = false;

  // لو الجديد أسوأ — نسأل المستخدم: يثبت الجديد أم نرجع للسابق؟
  if (verdict === 'worse') {
    say('الجديد أضعف — ننتظر قرارك...');
    const decision = await askUserOnWorse({
      before, after, change, label: o.label,
    });
    if (decision === 'keep') {
      userKeptAnyway = true;
      kept = true;
      say('ثبّتنا الجديد بناءً على طلبك.');
    }
  }

  let extra: Partial<TrialResult> = { restoreFailed: false };
  if (!kept) {
    // خطأ الإرجاع ما ينبلع: النتيجة تقول بالضبط وش رجع ووش ما رجع
    const rs = await restorePrev();
    extra = restoreFields(rs);
    if (rs.online || rs.released) await clearPending(o.r.id);
  } else {
    await clearPending(o.r.id);
    // «حارس التثبيت»: نحفظ القراءة وقت التثبيت + إعدادك قبله — لو صار أسوأ بعد ساعات نرجّعك (services/lockWatch)
    if (after) await startWatch(o.r.id, o.label, { rsrp: after.rsrp, sinr: after.sinr, pci: after.pci, nr: after.nrOnly }, snap).catch(() => {});
    // السرعة وقت التثبيت — بعد دقيقة ونص عشان ما تخرّب قياس الشاشة اللي ثبّتت (لو التطبيق انقفل: تنقاس مع أول فحص للحارس)
    if (after) setTimeout(() => { import('../services/lockWatch').then(m => m?.measureWatchBase(o.r)).catch(() => {}); }, 90_000);
    if (verdict === 'better' && !userKeptAnyway) noteWin().catch(() => {});
    // «إعداداتي الممتازة»: إشارة جيدة/ممتازة وما خرّب ← مرشّح بلقطة الإعداد الجديد؛ ينحفظ لو ثبت ١٠ دقايق (services/bestLocks)
    if ((verdict === 'better' || verdict === 'same') && !userKeptAnyway && o.key !== 'best-restore' && canSnap && after && excellentWhy(before, after)) {
      const st = await withTimeout(withSession(o.r, d => d.readLockState!(), false), 30_000).catch(() => STEP_TIMEOUT);
      if (st && typeof st === 'object' && !isAutoSummary(st.summary)) {
        await setBestPending(o.r.id, { at: Date.now(), label: o.label, state: st, before: before ?? {}, after }).catch(() => {});
        diag(`[best] مرشّح: ${o.label} · ${st.summary}`);
      }
    }
  }

  const res: TrialResult = {
    verdict, kept, before, after, change, towerChanged, userKeptAnyway, ...extra,
    ...(verdict === 'noconn' ? { reason: 'nosignal' as const } : {}),
  };
  await record(o.r.id, o.key, o.label, res);
  // نعرف مين نجح معه تثبيت البرج (كنا نسجّل الفشل بس) — بدون رقم الخلية
  const cell = /^cell:(LTE|NR):(\d+)/.exec(o.key);
  if (cell) cellLockStat(o.r, cell[1] as 'LTE' | 'NR', kept ? 'ok' : 'back', kept && cell[1] === 'LTE' && after?.pci && after.pci !== cell[2] ? verdict + ' · other cell' : verdict);
  return res;
}

/** نص تفصيلي لإشارة الـ snapshot */
function fmtSnapFull(s: Snapshot | null): string {
  if (!s) return '—';
  const parts: string[] = [];
  if (s.rsrp !== undefined) parts.push(`RSRP ${Math.round(s.rsrp)} dBm`);
  if (s.sinr !== undefined) parts.push(`SINR ${Math.round(s.sinr)} dB`);
  parts.push(`${s.carriers} نواقل`);
  if (s.bw) parts.push(`${Math.round(s.bw)} MHz`);
  if (s.bands) parts.push(s.bands);
  return parts.join(' · ');
}

/**
 * يسأل المستخدم لما الجديد يطلع أسوأ:
 *  - «موافق — ثبّت الجديد»  → نخليه (المستخدم يعرف مصلحته)
 *  - «رجّعني للسابق»         → نرجع الإعداد
 */
function askUserOnWorse(info: {
  before: Snapshot | null;
  after: Snapshot | null;
  change?: number;
  label: string;
}): Promise<'keep' | 'revert'> {
  return new Promise(resolve => {
    const pct = info.change !== undefined
      ? `${Math.round(Math.abs(info.change) * 100)}٪`
      : 'أضعف';
    const msg =
      `الجديد أضعف بـ ${pct}.\n\n` +
      `⚪ الحالي (قبل):\n${fmtSnapFull(info.before)}\n\n` +
      `🟣 المختار (بعد):\n${fmtSnapFull(info.after)}\n\n` +
      `وش تبي نسوي؟`;
    Alert.alert(
      `⚠️ ${info.label}`,
      msg,
      [
        {
          text: 'رجّعني للسابق',
          style: 'cancel',
          onPress: () => resolve('revert'),
        },
        {
          text: 'موافق — ثبّت الجديد',
          onPress: () => resolve('keep'),
        },
      ],
      { cancelable: false },
    );
  });
}

// ─── ذاكرة التجارب: نتعلم من اللي جربناه قبل ───

const tKey = (id: string) => `lock-trials:${id}`;

export async function loadTrials(routerId: string): Promise<Trial[]> {
  try {
    const raw = await AsyncStorage.getItem(tKey(routerId));
    return raw ? (JSON.parse(raw) as Trial[]) : [];
  } catch {
    return [];
  }
}

async function record(routerId: string, key: string, label: string, res: TrialResult) {
  try {
    const list = await loadTrials(routerId);
    list.unshift({ key, label, at: Date.now(), verdict: res.verdict, change: res.change });
    await AsyncStorage.setItem(tKey(routerId), JSON.stringify(list.slice(0, 60)));
  } catch {}
}

/** آخر تجربة لنفس التغيير — عشان ننبه قبل ما نعيده */
export async function lastTrial(routerId: string, key: string): Promise<Trial | undefined> {
  return (await loadTrials(routerId)).find(t => t.key === key);
}

const pct = (x: number) => `${Math.round(Math.abs(x) * 100)}٪`;

/** جملة مفهومة عن تجربة سابقة */
export function trialNote(t: Trial): string {
  const days = Math.floor((Date.now() - t.at) / 86400000);
  const when = days <= 0 ? 'اليوم' : days === 1 ? 'أمس' : `قبل ${days} أيام`;
  if (t.verdict === 'worse') return `جربناه ${when} وكان أسوأ${t.change !== undefined ? ` بـ ${pct(t.change)}` : ''} فرجعناه.`;
  if (t.verdict === 'noconn') return `جربناه ${when} وما اتصل الراوتر عليه.`;
  if (t.verdict === 'better') return `جربناه ${when} وكان أفضل${t.change !== undefined ? ` بـ ${pct(t.change)}` : ''}.`;
  return `جربناه ${when} وما فرق كثير.`;
}

const fmtSnap = (s: Snapshot | null) =>
  s
    ? `${s.bands || '—'} · ${s.carriers > 1 ? `${s.carriers} نواقل · ` : ''}${Math.round(s.bw)} MHz` +
      `${s.rsrp !== undefined ? ` · ${Math.round(s.rsrp)} dBm` : ''}${s.sinr !== undefined ? ` · SINR ${Math.round(s.sinr)}` : ''}`
    : 'ما قدرنا نقيس';

/** عنوان ونص رسالة النتيجة */
export function trialMessage(res: TrialResult, label: string): { title: string; body: string } {
  const b = `قبل: ${fmtSnap(res.before)}\nبعد: ${fmtSnap(res.after)}`;
  const warn = res.restoreFailed ? '⚠️ ما قدرنا نتأكد إن الراوتر رجع — لو النت مقطوع، افتح الراوتر في التطبيق واضغط «رجّع الإعدادات الأصلية» (بدون إعادة ضبط مصنع).\n\n' : '';
  const tower = res.towerChanged ? '\n\n(لاحظنا تغيّر البرج أثناء القياس — المقارنة تقديرية)' : '';
  if (res.userFinished) return { title: '✅ خلّينا التغيير', body: `${label}: الأمر انرسل للراوتر وما رجّعناه. ما تأكدنا منه ولا قسنا الفرق لأنك أنهيت الانتظار.\n\nلو النت مو مثل ما تبي: من صفحة الراوتر اضغط «رجّع إعدادي السابق».` };
  switch (res.verdict) {
    case 'better':
      return { title: '✅ صار أفضل', body: `${label} رفع السعة المتوقعة تقريباً ${pct(res.change!)} — خليناه.\n\n${b}${tower}` };
    case 'same':
      return {
        title: '➖ ما فرق كثير',
        body: `${label} ما غيّر شي واضح${res.change !== undefined ? ` (${res.change >= 0 ? '+' : '−'}${pct(res.change)})` : ''} — خليناه، وتقدر تلغيه متى ما بغيت.\n\n${b}`,
      };
    case 'worse':
      if (res.userKeptAnyway) {
        return {
          title: '⚠️ ثبّتنا الجديد (بناءً على طلبك)',
          body: `${label} كان أضعف بـ ${pct(res.change!)} — بس ثبتّناه بأمرك.\n\n${b}${tower}\n\n💡 إذا تبي ترجع للسابق، اذهب لشاشة الأبراج → «رجوع للتلقائي».`,
        };
      }
      return {
        title: res.notRestored?.length ? '⚠️ رجّعنا جزء من إعدادك' : res.freed ? '↩️ فكّينا التثبيتات' : '↩️ رجعنا الإعداد السابق',
        body: `${label} خلّى الاتصال أسوأ بـ ${pct(res.change!)}${res.before && res.after && res.after.carriers < res.before.carriers ? ' — غالباً لأنه أوقف دمج الترددات' : ''}.\n\n${res.restoreNote ?? (warn || 'رجعنا إعدادك.')}\n\n${b}${tower}`,
      };
    default:
      if (res.restoreNote) {
        // الراوتر اتصل بس ما طلعت إشارة على الإعداد الجديد (غالباً البرج مو موجود عندك) ≠ ما اتصل أبد
        const noSig = res.reason === 'nosignal';
        const head = noSig ? 'ما لقينا إشارة عليه' : 'ما اتصل';
        return {
          title: res.exact && !res.freed ? `↩️ ${head} — ورجّعنا إعدادك` : res.freed && !res.restoreFailed ? `↩️ ${head} — ورجّعنا الإشارة` : `⚠️ ${head}`,
          body: (noSig
            ? `ما طلعت إشارة بعد ${label} — غالباً البرج أو التردد مو موجود عندك أو بعيد.`
            : `الراوتر ما اتصل بعد ${label}.`) + `\n\n${res.restoreNote}`,
        };
      }
      if (res.freed && !res.restoreFailed) {
        return { title: '↩️ ما اتصل — ورجّعنا الإشارة', body: `الراوتر ما اتصل بعد ${label}، ففكّينا كل التثبيتات وخليناه يلقط أقوى برج تلقائياً.\n\nالإشارة رجعت — تقدر تجرّب إعداد ثاني براحتك.` };
      }
      return { title: '↩️ ما اتصل', body: `${warn}الراوتر ما اتصل بعد ${label}، فحاولنا نفك كل التثبيتات ونرجّع الإشارة.` };
  }
}
