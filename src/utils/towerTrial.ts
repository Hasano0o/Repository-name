/**
 * تجربة الأبراج بالدور: نثبّت على كل برج، ننتظر الاتصال، نتأكد إن الراوتر فعلاً عليه،
 * نقيس الإشارة (كم عينة) والبنق، وبعدها نرجّع التثبيت اللي كان — حتى لو انلغى أو صار خطأ.
 *
 * كانت داخل صفحة الأبراج («قيس بنق الأبراج»)، وطلّعناها هنا عشان تحليل الترددات والأبراج يستخدم
 * نفس المحرك بدل نسخة ثانية. الفرق عن قبل:
 * - نسجّل عينات الإشارة (القوة/الجودة/النقاء) وقت التثبيت — قياس فعلي للمستشار.
 * - لو التثبيت فشل بعد ما أرسلنا أمر (مو noChange) نعتبر التقنية «اتلمست» ونرجّعها.
 * - الانتظار يستخدم waitOnline حق القفل الآمن (يكشف «خدمة محدودة» بعد).
 */
import { SavedRouter } from '../store/routers';
import { withSession, withRouterLock, RouterOp } from '../store/sessions';
import { CellLockState, Signal } from '../drivers/types';
import { isNoChange } from '../drivers/noChange';
import { cellLockStat, waitOnline, freeRelease, readSnapOrStop, undoPin } from './safeLock';
import { savePending, clearPending } from '../store/pendingRestore';
import type { LockSnapshot } from '../drivers/lockSnapshot';
import { settleMsFor, quickDecide, DECIDE_MS } from '../drivers/lockSnapshot';
import { measureUrl, regionUrls, selectedRegion, gameScore } from './latency';
import { TowerPing, saveTowerPing, towerPingKey } from '../store/towerPing';
import { quickDownload } from './speedtest';
import { diag } from '../services/diag';

export interface TrialTarget {
  tech: 'LTE' | 'NR';
  band?: number;
  arfcn: string;
  pci: string;
  /** اسم للعرض */
  name: string;
}

export type TrialOutcome = 'measured' | 'rejected' | 'noconn' | 'moved' | 'nointernet' | 'skipped';

export interface TrialRow {
  t: TrialTarget;
  outcome: TrialOutcome;
  ping?: TowerPing;
  rsrp?: number;
  rsrq?: number;
  sinr?: number;
  samples: number;
  movedTo?: string;
  note: string;
}

export interface TrialRun {
  rows: TrialRow[];
  /** رجّعنا التثبيت السابق والراوتر متصل */
  restored: boolean;
  /** اضطرينا نفك كل التثبيتات عشان يلقط أقوى برج */
  freed: boolean;
  cancelled: boolean;
  /** رجّعنا إعدادك من اللقطة وتأكدنا منه بالقراءة */
  exact?: boolean;
  /** الإرجاع انكتب بس هذي ما رجعت كما كانت */
  notRestored?: string[];
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined);

export async function runTowerTrials(r: SavedRouter, targets: TrialTarget[], prev: CellLockState[], o: {
  onStep?: (s: { i: number; n: number; name: string; step: string; /** عداد القرار ينتهي متى */ until?: number }) => void;
  onRow?: (row: TrialRow) => void;
  isCancelled?: () => boolean;
  /** عينات إشارة لكل برج (افتراضي ٣) */
  samples?: number;
  /** عملية شغالة على الراوتر (لو الفحص جزء من عملية أكبر) */
  op?: RouterOp;
  /** نقيس كمان سرعة التحميل (٥ ثواني) على كل برج — لـ«أفضل برج للتحميل» */
  speed?: boolean;
  /** ترددات 4G نفتحها قبل أول برج — لو عندك تثبيت ترددات ما فيه تردد البرج ما يمسك (ترجع مع اللقطة) */
  openBands?: number[];
} = {}): Promise<TrialRun> {
  const cancelled = o.isCancelled ?? (() => false);
  const step = o.onStep ?? (() => {});
  const rows: TrialRow[] = [];
  const touched = new Set<'LTE' | 'NR'>();
  const region = await selectedRegion();
  const quick = quickDecide(r.driverId);
  let freed = false;
  /** القرار السريع: التثبيتات انفكت فعلاً (حتى لو الراوتر لسا يدوّر برج) */
  let released = false;
  let opened = false;
  let restored = true;
  const n = targets.length;
  const push = (row: TrialRow) => { rows.push(row); o.onRow?.(row); diag(`[trial] ${row.t.name}: ${row.outcome} ${row.note}`); };
  let snap: LockSnapshot | null = null;
  let exact: boolean | undefined;
  let notRestored: string[] | undefined;
  /** بدون لقطة (ماركات ثانية): نرجّع تثبيت البرج اللي كان على التقنية أو نفك تثبيتها بس */
  const restoreTechOld = async (tech: 'LTE' | 'NR') => {
    const was = prev.find(l => (l.tech ?? 'LTE') === tech && l.pci);
    await withSession(r, d => (was
      ? d.lockCell!({ tech, band: was.band, arfcn: was.arfcn, pci: was.pci! })
      : d.unlockCell!(tech)), false);
  };
  /** نرجّع إعدادك كما كان: اللقطة (هواوي/ZTE) وإلا الطريقة القديمة لكل تقنية لمسناها */
  const restoreAll = async () => {
    if (snap) {
      const u = await undoPin(r, snap, 'LTE', quick ? 45_000 : 90_000);
      exact = u.exact;
      notRestored = u.items;
      return;
    }
    for (const tech of touched) { try { await restoreTechOld(tech); } catch {} }
  };

  /** ينتظر الاتصال — ٢٠ث بعداد ظاهر (القرار السريع)، أو مهلة الموديل القديمة */
  const waitFor = (s: { i: number; n: number; name: string; step: string }, oldMs: number, stop: () => boolean) => {
    if (!quick) { step(s); return waitOnline(r, oldMs, stop); }
    step({ ...s, until: Date.now() + DECIDE_MS });
    return waitOnline(r, DECIDE_MS, stop, () => step({ ...s, step: 'صفحة الراوتر ما ترد على جوالك — ننتظرها ترجع...' }), undefined, { fast: true, graceMs: 25_000 });
  };
  const freeAll = async (at: { i: number; n: number; name: string }, op: RouterOp) => {
    freed = true;
    try {
      restored = await freeRelease(r, st => step({ ...at, step: st, until: quick && /ننتظر الراوتر|نتأكد من الإشارة/.test(st) ? Date.now() + DECIDE_MS : undefined }), snap ?? undefined, op, quick);
      released = quick;
    } catch { restored = false; }
  };

  await withRouterLock(r, async op => {
    // لقطة إعدادك قبل أول برج — ما قدرنا نقرأها = ما نجرّب ولا نكتب شي
    snap = await readSnapOrStop(r);
    if (snap) await savePending(r.id, snap, 'towers', 'فحص الأبراج');
    try {
      for (let i = 0; i < n; i++) {
        if (cancelled()) break;
        const t = targets[i];
        if (o.openBands?.length && !opened) {
          step({ i: i + 1, n, name: t.name, step: 'نفتح ترددات الأبراج...' });
          touched.add('LTE');
          await withSession(r, d => d.setBand!(o.openBands!, undefined), false);
          opened = true;
        }
        step({ i: i + 1, n, name: t.name, step: 'نثبّت عليه...' });
        try {
          await withSession(r, d => d.lockCell!({ tech: t.tech, band: t.band, arfcn: t.arfcn, pci: t.pci }), false);
          touched.add(t.tech);
        } catch (e) {
          // رفض قبل أي أمر = ما تغيّر شي. غير كذا ممكن الراوتر تغيّر ← نرجّعه في الآخر
          if (!isNoChange(e)) touched.add(t.tech);
          // الراوتر استلم الأمر وأعاد تشغيل اتصاله (هواوي H155/H158 Pro): غالباً تثبّت —
          // نكمّل ننتظره ونقيس، والقياس نفسه يتأكد إنه على البرج المطلوب
          if (!(e as any)?.afterWrite) {
            push({ t, outcome: 'rejected', samples: 0, note: 'ما قبل التثبيت' });
            continue;
          }
        }
        if (!(await waitFor({ i: i + 1, n, name: t.name, step: 'ننتظر الاتصال...' }, 120000, cancelled))) {
          if (!cancelled()) push({ t, outcome: 'noconn', samples: 0, note: quick ? 'ما اتصل خلال ٢٠ ثانية — تركناه' : 'ما اتصل — فكّينا التثبيت' });
          step({ i: i + 1, n, name: t.name, step: 'ما اتصل — نرجّع الخدمة...' });
          try { await restoreAll(); } catch {}
          opened = false; // الإرجاع رجّع الترددات كمان
          touched.clear();
          if (!(await waitFor({ i: i + 1, n, name: t.name, step: 'نرجّعك على برجك...' }, snap ? settleMsFor(r.driverId) : 120000, () => false))) {
            // ولا رجع — نفك كل شي ويلقط أقوى برج، ونوقف التجربة
            await freeAll({ i: i + 1, n, name: t.name }, op);
            touched.clear();
            break;
          }
          continue;
        }
        await sleep(3000);
        // عينات الإشارة — ونتأكد إن الراوتر فعلاً على البرج المطلوب
        const want = o.samples ?? 3;
        const rs: number[] = [], qs: number[] = [], ss: number[] = [];
        let movedTo: string | undefined;
        for (let k = 0; k < want && !cancelled(); k++) {
          step({ i: i + 1, n, name: t.name, step: `نقيس الإشارة (${k + 1} من ${want})...` });
          const s: Signal | null = await withSession(r, async d => (d.getSignal ? d.getSignal() : null), false).catch(() => null);
          const pci = t.tech === 'NR' ? s?.nrPci : s?.pci;
          if (s && pci && String(pci) !== String(t.pci)) { movedTo = String(pci); break; }
          const rsrp = t.tech === 'NR' ? s?.nrRsrp : s?.rsrp;
          const rsrq = t.tech === 'NR' ? s?.nrRsrq : s?.rsrq;
          const sinr = t.tech === 'NR' ? s?.nrSinr : s?.sinr;
          if (rsrp !== undefined) rs.push(rsrp);
          if (rsrq !== undefined) qs.push(rsrq);
          if (sinr !== undefined) ss.push(sinr);
          if (k < want - 1) await sleep(2500);
        }
        if (movedTo) {
          push({ t, outcome: 'moved', samples: 0, movedTo, note: `الراوتر راح لبرج ${movedTo} بداله` });
          continue;
        }
        step({ i: i + 1, n, name: t.name, step: `نقيس البنق لـ${region.name}...` });
        const res = await measureUrl(regionUrls(region), 12);
        const base = { rsrp: avg(rs), rsrq: avg(qs), sinr: avg(ss), samples: rs.length };
        if (!res.samples) {
          push({ t, outcome: 'nointernet', ...base, note: 'ما وصل للإنترنت' });
          continue;
        }
        const ping: TowerPing = { ping: res.median, jitter: res.jitter, loss: res.lossPct, score: gameScore(res), region: region.id, at: Date.now() };
        if (o.speed && !cancelled()) {
          step({ i: i + 1, n, name: t.name, step: 'نقيس سرعة التحميل...' });
          try {
            const d = await quickDownload(5000, () => {}, cancelled);
            ping.mbps = Math.round(d.mbps * 10) / 10;
            ping.mbpsAt = Date.now();
          } catch {}
        }
        await saveTowerPing(r.id, towerPingKey(t.tech, t.pci), ping);
        push({ t, outcome: 'measured', ping, ...base, note: `${res.median}ms${ping.mbps !== undefined ? ` · ⬇️ ${Math.round(ping.mbps)} ميقا` : ''}` });
      }
    } finally {
      // نرجّع التثبيت اللي كان — حتى لو انلغى أو صار خطأ في النص
      if (!freed && touched.size) {
        step({ i: n, n, name: '', step: 'نرجّع إعدادك السابق...' });
        // قبل: فشل الإرجاع ينبلع، ولو الراوتر متصل على برج التجربة يبقى مثبّت عليه
        let back = true;
        try { await restoreAll(); } catch (e) { back = false; diag(`[towers] restore failed: ${String((e as any)?.message ?? e).slice(0, 80)}`); }
        if (snap && !exact) back = false;   // رجع ناقص (notRestored) = ممكن لسا مثبّت على برج التجربة
        if (!back || !(await waitFor({ i: n, n, name: '', step: 'نرجّعك على برجك...' }, snap ? settleMsFor(r.driverId) : 120000, () => false))) {
          // الإرجاع ما رجّع الخدمة — نفك كل شي ويلقط أقوى برج بدل ما يعلق بدون خدمة
          await freeAll({ i: n, n, name: '' }, op);
        }
      }
      // الراوتر رجع على إعداد نهائي (إعدادك أو فك وصار متصل) ← ما فيه شي نكمّله بعدين
      if (restored || released) await clearPending(r.id);
    }
  }, { op: o.op, label: 'فحص الأبراج' });
  for (const tech of ['LTE', 'NR'] as const) if (rows.some(x => x.t.tech === tech && x.outcome === 'measured')) cellLockStat(r, tech, 'ok', 'trial');
  return { rows, restored, freed, cancelled: cancelled(), exact, notRestored };
}
