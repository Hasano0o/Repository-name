/** «لقينا لك تردد ممتاز» — القراءة والتثبيت. المنطق في utils/bestFindCore، والتخزين في store/bestLocks. */
import type { SavedRouter } from '../store/routers';
import { withSession, isRouterBusyAnywhere } from '../store/sessions';
import { getBestPending, getFind, saveFind, type BestFound } from '../store/bestLocks';
import { getGameLock } from '../store/gameLock';
import { isNoService } from '../utils/signal';
import { servingBands } from '../utils/bandVerify';
import { addSeen, comboKey, pickBest, lockArgs, isUnlocked, COOL_MS } from '../utils/bestFindCore';
import { hasProAsync } from '../ui/proGate';
import { canSaveBest, sigOf, saveCurrentBest, type BestRestore } from './bestLocks';
import { ipHeld } from '../store/ipGuard';
import { diag } from './diag';

/** البيت يحمّل ← ما نثبّت لحالنا الحين (التثبيت يقطع النت ثواني) */
const BUSY_BPS = 250_000;
let running = false;

/** قراءة وحدة من صفحة الراوتر. يرجّع true لو تغيّر شي تعرضه البطاقة */
export async function findBest(r: SavedRouter, stillHere: () => boolean): Promise<boolean> {
  if (running || r.host === 'demo' || r.host === 'device' || !canSaveBest(r)) return false;
  running = true;
  try {
    if (!(await hasProAsync()) || (await getGameLock(r.id)) || (await getBestPending(r.id)) || (await isRouterBusyAnywhere(r))) return false;
    const got = await withSession(r, async d => {
      if (!d.setBand || !d.getBandConfig || !d.getSignal) return null;
      const cfg = await d.getBandConfig();
      if (!isUnlocked(cfg) || (d.getActiveLock && (await d.getActiveLock()))) return null;
      const sig = await d.getSignal();
      const carriers = d.getCarriers ? await d.getCarriers().catch(() => []) : [];
      const tr = d.getTraffic ? await d.getTraffic().catch(() => null) : null;
      return { cfg, sig, carriers, busy: !!tr && tr.downBytesPerSec > BUSY_BPS };
    }, false);
    const f = await getFind(r.id);
    if (!got || isNoService(got.sig)) {
      // العضو ثبّت شي بنفسه ← الاقتراح القديم ما له داعي
      if (!got && f.found && !f.found.locked) { await saveFind(r.id, { ...f, found: undefined }); return true; }
      return false;
    }
    const sv = servingBands(got.sig, got.carriers);
    const bw = got.carriers.reduce((a, c) => a + (c.bandwidth ?? 0), 0) || undefined;
    const cur = { ...sigOf(got.sig), bw };
    const now = Date.now();
    f.seen = addSeen(f.seen, sv, cur, now);
    const hit = pickBest(f.seen, comboKey(sv), cur, f.cool, now);
    const args = hit ? lockArgs(hit.seen, got.cfg) : null;
    if (!hit || !args) { await saveFind(r.id, f); return false; }
    f.found = { key: hit.seen.key, lte: hit.seen.lte, nr: hit.seen.nr, at: now, grade: hit.grade, rsrp: hit.seen.rsrp, sinr: hit.seen.sinr, of: f.seen.length, locked: false };
    await saveFind(r.id, f);
    if (f.auto && !got.busy && stillHere() && !(await ipHeld(r.id, true).catch(() => true))) await lockFound(r, f.found, true);
    return true;
  } catch { return false; } finally { running = false; }
}

/** يثبّت التركيبة بنفس حماية أي تثبيت: نقيس قبل وبعد، ولو أضعف أو ما اتصل نرجّع إعداد العضو */
export async function lockFound(r: SavedRouter, b: BestFound, auto = false): Promise<{ ok: boolean; msg: string }> {
  const cfg = await withSession(r, async d => (d.getBandConfig ? d.getBandConfig() : null), false);
  const args = cfg && lockArgs(b, cfg);
  if (!cfg || !args) return { ok: false, msg: 'راوترك ما يقبل تثبيت هالتركيبة — ما غيّرنا شي.' };
  if (!isUnlocked(cfg)) return { ok: false, msg: 'راوترك مثبّت على إعداد ثاني — ما غيّرنا شي.' };
  const { safeApply } = await import('../utils/safeLock');
  let ok = false;
  let note: string | undefined;
  try {
    const res = await safeApply({
      r, key: `best-find:${b.key}`, label: b.key, withNr: !!args.nr && !auto, // القياس مع 5G ياخذ من الباقة — ما نصرفها والعضو ما ضغط
      apply: d => d.setBand!(args.lte, args.nr),
      revert: d => d.setBand!(args.lte === 'keep' ? 'keep' : [], args.nr ? [] : undefined),
    });
    ok = res.kept;
    note = res.restoreNote;
  } finally {
    const f = await getFind(r.id);
    f.cool[b.key] = Date.now() + COOL_MS;
    f.found = ok ? { ...b, at: Date.now(), locked: true } : undefined;
    await saveFind(r.id, f);
    diag(`[best] ${ok ? 'ثبّتنا الأفضل' : 'ما ثبت الأفضل'}: ${b.key}`);
  }
  return ok ? { ok, msg: `ثبّتنا «${b.key}» ✓` } : { ok, msg: `ما نفع التثبيت على «${b.key}».${note ? `\n${note}` : ''}` };
}

/** «ثبّته واحفظه»: العضو ضغط احفظ وهو على التلقائي ← نثبّت اللي هو عليه (بنفس حماية lockFound) وبعدها نحفظه */
export async function lockAndSave(r: SavedRouter, b: BestFound): Promise<BestRestore> {
  const res = await lockFound(r, b);
  await dismissFound(r); // العضو اختاره بنفسه — ما نعرض «لقينا لك تردد»
  if (!res.ok) return res;
  const s = await saveCurrentBest(r);
  return s.ok ? s : { ok: false, msg: `ثبّتنا «${b.key}» ✓ بس ما قدرنا نحفظه. اضغط «احفظ إعدادي الحين» مرة ثانية.` };
}

/** العضو قفل التنبيه */
export async function dismissFound(r: SavedRouter): Promise<void> {
  const f = await getFind(r.id);
  if (f.found) f.cool[f.found.key] = Date.now() + COOL_MS;
  await saveFind(r.id, { ...f, found: undefined });
}

export async function setAutoBest(r: SavedRouter, auto: boolean): Promise<void> {
  await saveFind(r.id, { ...(await getFind(r.id)), auto });
}
