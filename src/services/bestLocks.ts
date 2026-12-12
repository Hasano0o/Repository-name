/**
 * «إعداداتي الممتازة» — التأكيد بالخلفية وزر «رجّعه».
 * المرشّح ينزل من safeApply (تحسّن حقيقي)، والتأكيد يمشي مع فحوص حارس التثبيت (runLockWatch): نفس القراءة، بدون طلبات زيادة.
 * «رجّعه» = safeApply بنفس الحماية: نقيس ← نكتب لقطة الإعداد (restoreLockState يقرأ بعدها ويقارن) ← لو أضعف من الحين نرجّعك.
 */
import type { SavedRouter } from '../store/routers';
import type { Signal } from '../drivers/types';
import type { LockSnapshot } from '../drivers/lockSnapshot';
import { getBestLocks, setBestLocks, getBestPending, clearBestPending } from '../store/bestLocks';
import { pendingStep, addBest, dropSummary, cellMoved, type BestLock, type BestPending } from '../utils/bestLocksCore';
import { diag } from './diag';

/** فحص المرشّح مع قراءة الحارس */
export async function stepBestPending(r: SavedRouter, p: BestPending, sig: Signal | null, online: boolean, summary: string | undefined): Promise<void> {
  const st = pendingStep(p, sig ? { rsrp: sig.rsrp, sinr: sig.sinr, pci: sig.pci } : null, online, summary, Date.now());
  if (st.do === 'wait') return;
  await clearBestPending(r.id);
  if (st.do === 'drop') { diag(`[best] ما انحفظ «${p.label}»: ${st.why}`); return; }
  await setBestLocks(r.id, addBest(await getBestLocks(r.id), p, st.held, Date.now()));
  diag(`[best] انحفظ «${p.label}» · ${p.state.summary}`);
}

/** حارس التثبيت رجّع إعداد (صار أضعف) ← ما يبقى في الممتازة */
export async function forgetBestState(r: SavedRouter, summary: string | undefined): Promise<void> {
  await clearBestPending(r.id);
  if (!summary) return;
  const l = await getBestLocks(r.id);
  const n = dropSummary(l, summary);
  if (n.length !== l.length) { await setBestLocks(r.id, n); diag(`[best] انشال (الحارس رجّعه): ${summary}`); }
}

export async function deleteBest(r: SavedRouter, id: string): Promise<void> {
  await setBestLocks(r.id, (await getBestLocks(r.id)).filter(b => b.id !== id));
}

export interface BestRestore { ok: boolean; msg: string }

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
