/**
 * «إعداداتي الممتازة» — التأكيد بالخلفية وزر «رجّعه».
 * المرشّح ينزل من safeApply (تحسّن حقيقي)، والتأكيد يمشي مع فحوص حارس التثبيت (runLockWatch): نفس القراءة، بدون طلبات زيادة.
 * «رجّعه» = safeApply بنفس الحماية: نقيس ← نكتب لقطة الإعداد (restoreLockState يقرأ بعدها ويقارن) ← لو أضعف من الحين نرجّعك.
 */
import type { SavedRouter } from '../store/routers';
import type { Signal } from '../drivers/types';
import type { LockSnapshot } from '../drivers/lockSnapshot';
import { getBestLocks, setBestLocks, getBestPending, setBestPending, clearBestPending, getBestSkip, addBestSkip, getFind, saveFind, type BestFound } from '../store/bestLocks';
import { withSession, isRouterBusyAnywhere } from '../store/sessions';
import { getGameLock } from '../store/gameLock';
import { driverById } from '../drivers/registry';
import { isNoService } from '../utils/signal';
import { hasProAsync } from '../ui/proGate';
import { pendingStep, addBest, dropSummary, cellMoved, excellentWhy, gradeOf, isAutoSummary, netAuto, labelOf, type BestLock, type BestPending, type BestSig } from '../utils/bestLocksCore';
import { diag } from './diag';
import { isUnlocked, lockOffer } from '../utils/bestFindCore';
import { servingBands } from '../utils/bandVerify';

/** قراءة الإشارة — راوتر على 5G بس (SA) ما يعطي أرقام 4G، فناخذ أرقام 5G (نفس snapshot في safeLock) */
export const sigOf = (s: Signal): BestSig => (s.rsrp === undefined && s.nrRsrp !== undefined
  ? { rsrp: s.nrRsrp, sinr: s.nrSinr, pci: s.nrPci } : { rsrp: s.rsrp, sinr: s.sinr, pci: s.pci });

/** الراوتر هذا نقدر نحفظ إعداده ونرجّعه؟ (غير كذا البطاقة ما تطلع — ما نوعد بشي ما يصير) */
export function canSaveBest(r: SavedRouter): boolean {
  const d = driverById(r.driverId);
  return !!(d?.readLockState && d?.restoreLockState);
}

let checking = false;
/**
 * فحص من صفحة الراوتر وهي مفتوحة (قراءة بس): المرشّح يكمّل بدون ما ينتظر مهمة الخلفية،
 * والعضو اللي مثبّت من قبل (وإشارته جيدة) يصير إعداده مرشّح لحاله. يرجّع true لو تغيّر شي.
 */
export async function checkBest(r: SavedRouter): Promise<boolean> {
  if (checking || r.host === 'demo' || r.host === 'device' || !canSaveBest(r)) return false;
  checking = true;
  try {
    if (!(await hasProAsync()) || (await getGameLock(r.id)) || (await isRouterBusyAnywhere(r))) return false;
    const p = await getBestPending(r.id);
    const got = await withSession(r, async d => {
      const sig = d.getSignal ? await d.getSignal().catch(() => null) : null;
      const active = !p && d.getActiveLock ? await d.getActiveLock().catch(() => null) : null;
      if (!p && !active) return null;
      return { sig, state: d.readLockState ? await d.readLockState().catch(() => null) : null };
    }, false);
    // تجربة بدأت وإحنا نقرأ ← القراءة ممكن تكون لإعداد التجربة
    if (!got || (await isRouterBusyAnywhere(r))) return false;
    if (p) {
      await stepBestPending(r, p, got.sig, !got.sig || !isNoService(got.sig), got.state?.summary);
      return true;
    }
    const st = got.state;
    if (!got.sig || !st || isAutoSummary(st.summary)) return false;
    const cur = sigOf(got.sig);
    if (isNoService(got.sig) || !excellentWhy(null, cur)) return false;
    if ((await getBestLocks(r.id)).some(b => b.state.summary === st.summary && b.state.driver === st.driver)) return false;
    if ((await getBestSkip(r.id)).includes(st.summary)) return false;
    const label = labelOf(st.summary);
    await setBestPending(r.id, { at: Date.now(), label, state: st, before: {}, after: cur });
    diag(`[best] مرشّح (مثبّت من قبل): ${st.summary}`);
    return true;
  } catch { return false; } finally { checking = false; }
}

/** فحص المرشّح مع قراءة الحارس */
export async function stepBestPending(r: SavedRouter, p: BestPending, sig: Signal | null, online: boolean, summary: string | undefined): Promise<void> {
  const st = pendingStep(p, sig ? sigOf(sig) : null, online, summary, Date.now());
  // العضو ثبّت شي ثاني وإحنا نقرأ ← المرشّح الجديد ما نلمسه
  const fresh = await getBestPending(r.id);
  if (fresh?.at !== p.at) return;
  p = fresh; // العضو ممكن حدد المكان وإحنا نقرأ
  if (st.do === 'wait') { if (st.badAt !== p.badAt) await setBestPending(r.id, { ...p, badAt: st.badAt }); return; }
  await clearBestPending(r.id);
  if (st.do === 'drop') { await clearFound(r.id); diag(`[best] ما انحفظ «${p.label}»: ${st.why}`); return; }
  await setBestLocks(r.id, addBest(await getBestLocks(r.id), p, st.held, Date.now()));
  diag(`[best] انحفظ «${p.label}» · ${p.state.summary}`);
}

/** حارس التثبيت رجّع إعداد (صار أضعف) ← ما يبقى في الممتازة */
export async function forgetBestState(r: SavedRouter, summary: string | undefined): Promise<void> {
  await clearBestPending(r.id);
  await clearFound(r.id);
  if (!summary) return;
  await addBestSkip(r.id, summary);
  const l = await getBestLocks(r.id);
  const n = dropSummary(l, summary);
  if (n.length !== l.length) { await setBestLocks(r.id, n); diag(`[best] انشال (الحارس رجّعه): ${summary}`); }
}

/** الإعداد ما عاد مثبّت ← «لقينا لك تردد وثبّتناه» ما عاد صحيح */
async function clearFound(id: string): Promise<void> {
  const f = await getFind(id);
  if (f.found) await saveFind(id, { ...f, found: undefined });
}

/** مكان الإعداد (الصالة، الدوام…) — للمحفوظ، أو للي نراقبه (id فاضي) */
export async function setBestPlace(r: SavedRouter, id: string | null, place: string | undefined): Promise<void> {
  if (id === null) {
    const p = await getBestPending(r.id);
    if (p) await setBestPending(r.id, { ...p, place });
    return;
  }
  await setBestLocks(r.id, (await getBestLocks(r.id)).map(b => (b.id === id ? { ...b, place } : b)));
}

export async function deleteBest(r: SavedRouter, id: string): Promise<void> {
  const l = await getBestLocks(r.id);
  const gone = l.find(b => b.id === id);
  if (gone) await addBestSkip(r.id, gone.state.summary);
  await setBestLocks(r.id, l.filter(b => b.id !== id));
}

/**
 * «احفظ إعدادي الحين» (٢١ ديسمبر — حسن: «اضغطها ما يظهر شي… كيف نرجّعها بعدين؟»): العضو يحفظ اللي مثبّت عليه الحين بضغطة،
 * بدون ما ينتظر الحفظ التلقائي (١٠ دقايق وإشارة جيدة وصفحة مفتوحة). قراءة بس — ما نكتب على الراوتر شي.
 */
export async function saveCurrentBest(r: SavedRouter): Promise<BestSave> {
  if (r.host === 'demo' || r.host === 'device' || !canSaveBest(r)) return { ok: false, msg: 'راوترك ما يدعم حفظ الإعداد وإرجاعه.' };
  if (await isRouterBusyAnywhere(r)) return { ok: false, msg: 'الراوتر مشغول بتجربة الحين — جرّب بعد شوي.' };
  const got = await withSession(r, async d => ({
    sig: d.getSignal ? await d.getSignal().catch(() => null) : null,
    state: d.readLockState ? await d.readLockState().catch(() => null) : null,
    cfg: d.getBandConfig ? await d.getBandConfig().catch(() => null) : null,
    carriers: d.setBand && d.getCarriers ? await d.getCarriers().catch(() => []) : [],
    canLock: !!d.setBand,
  }), false).catch(() => null);
  const st = got?.state;
  if (!st) return { ok: false, msg: 'ما قدرنا نقرأ إعداد الراوتر — تأكد إنك على شبكته وجرّب مرة ثانية.' };
  // ٢١ ديسمبر: ZTE يعدّد ٨ ترددات بدل «تلقائي» وانحفظ كأنه تثبيت — الترددات مو مقفولة والشبكة تلقائي = تلقائي
  if (isAutoSummary(st.summary) || (got.cfg && isUnlocked(got.cfg) && netAuto(st.summary))) {
    // هواوي: القفل موجود وما قدرنا نقرأه ← ما نقول «تلقائي» والعضو مثبّت
    if (st.unread) {
      diag(`[best] احفظ الحين: القفل ما انقرأ · ${st.unread}`);
      return { ok: false, msg: `ما قدرنا نقرأ التثبيت من راوترك، فما نعرف هو مثبّت أو تلقائي.\n${st.unread}` };
    }
    // على التلقائي ← بدل ما نوقفه، نعرض نثبّت له اللي هو عليه الحين ونحفظه
    const offer = got.canLock && got.cfg && isUnlocked(got.cfg) && got.sig && !isNoService(got.sig) ? lockOffer(servingBands(got.sig, got.carriers), got.cfg) : null;
    diag(`[best] احفظ الحين: تلقائي · ${st.summary} · نعرض ${offer?.key ?? 'لا شي'}`);
    if (offer && got.sig) {
      const cur = sigOf(got.sig);
      return { ok: false, msg: '', offer: { ...offer, at: Date.now(), grade: gradeOf(cur) ?? 'good', rsrp: cur.rsrp, sinr: cur.sinr, of: 1, locked: false } };
    }
    return { ok: false, msg: 'راوترك الحين على التلقائي — ما فيه تردد ولا برج مثبّت تحفظه.\nثبّت تردد أو برج أول (من «الترددات» أو «الأبراج»)، وبعدها ارجع هنا واضغط «احفظ إعدادي الحين».' };
  }
  const cur = got.sig && !isNoService(got.sig) ? sigOf(got.sig) : {};
  const now = Date.now();
  const p: BestPending = { at: now, label: labelOf(st.summary), state: st, before: {}, after: cur };
  const pend = await getBestPending(r.id);
  if (pend?.state.summary === st.summary) { p.place = pend.place; await clearBestPending(r.id); }
  await setBestLocks(r.id, addBest(await getBestLocks(r.id), p, cur, now));
  diag(`[best] انحفظ يدوي «${p.label}» · ${st.summary}`);
  const weak = !excellentWhy(null, cur);
  return { ok: true, msg: weak
    ? `انحفظ «${p.label}» ✓\nإشارته الحين مو قوية، بس تقدر ترجّعه متى ما بغيت من «رجّعه».`
    : `انحفظ «${p.label}» ✓\nمتى ما تغيّر الراوتر أو فك التثبيت، اضغط «رجّعه» ويرجع.` };
}

export interface BestRestore { ok: boolean; msg: string }
/** offer = الراوتر تلقائي، وهذا اللي هو عليه الحين ونقدر نثبّته ونحفظه */
export interface BestSave extends BestRestore { offer?: BestFound }

/** «رجّعه» — يكتب الإعداد المحفوظ ويتأكد إنه رجع فعلاً */
export async function restoreBest(r: SavedRouter, b: BestLock, onStatus?: (s: string) => void): Promise<BestRestore> {
  if (b.state.driver !== r.driverId) return { ok: false, msg: 'هذا الإعداد انحفظ لنوع راوتر ثاني — احذفه.' };
  const { safeApply } = await import('../utils/safeLock');
  const res = await safeApply({
    r, key: 'best-restore', label: `رجّع «${b.label}»`, onStatus,
    apply: async d => {
      if (!d.restoreLockState) throw Object.assign(new Error('راوترك ما يدعم الإرجاع — ما غيّرنا شي.'), { noChange: true });
      await d.restoreLockState(b.state as LockSnapshot);
    },
    revert: async () => {},
  });
  if (!res.kept) {
    return { ok: false, msg: res.verdict === 'noconn' ? 'الراوتر ما اتصل بالإعداد المحفوظ — رجّعناك لإعدادك.' : `الإعداد المحفوظ الحين أضعف من اللي عندك (البرج تغيّر أو زحمة) — رجّعناك لإعدادك.${res.restoreNote ? `\n${res.restoreNote}` : ''}` };
  }
  const l = await getBestLocks(r.id);
  await setBestLocks(r.id, l.map(x => (x.id === b.id ? { ...x, uses: (x.uses ?? 0) + 1 } : x)));
  const moved = cellMoved(b.held, res.after);
  return { ok: true, msg: moved ? `رجع «${b.label}» ✓ — بس الخلية تغيّرت (${b.held.pci} ← ${res.after?.pci})، فالبرج نفسه ما رجع.` : `رجع «${b.label}» ✓ وقرينا الراوتر بعده وتأكدنا.` };
}
