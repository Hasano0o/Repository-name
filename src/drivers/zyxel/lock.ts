/**
 * زيكسل FWA505 (فيرموير أحدث) — تثبيت الخلية + فحص الخلايا + eSIM (٢٦ ديسمبر).
 * كل أمر من app.js لراوترات أعضاء (add-error 1208 و 1223): مكوّنات CellWanLock · CellWanLockNR · CellWanESim.
 * الصفحة تظهر بس لو /getWebGuiFlag فيه supportPciLock / supportPciLockNr / supportQscan / supportESIM — ونفس الشرط هنا.
 * NR5103E / NR5103EV2 / FWA505 القديم (١٠٣١): ما فيها هالأوامر.
 * بدون react-native — ينختبر في node. لسا ما انجرّبت على راوتر حقيقي.
 */
import type { CellLockState, CellLockTarget, CellTower, LabItem, Signal } from '../types';
import { noChange } from '../noChange';
import { bandOfArfcn } from '../../utils/arfcn';
import { nrScs } from '../luci/pro7lock';

export interface ZxLockFlags { lte: boolean; nr: boolean; scan: boolean; esim: boolean }
export interface ZxLockIo {
  get(oid: string): Promise<any>;
  send(method: 'PUT' | 'POST', oid: string, body: unknown): Promise<void>;
  wait(ms: number): Promise<void>;
}

const s = (v: unknown) => (v === undefined || v === null ? '' : String(v).trim());
const on = (v: unknown) => v === true || v === 1 || /^(1|true)$/i.test(s(v));

export function zxLockFlags(f: Record<string, any> | null | undefined): ZxLockFlags {
  return { lte: on(f?.supportPciLock), nr: on(f?.supportPciLockNr), scan: on(f?.supportQscan), esim: on(f?.supportESIM) };
}
export const zxAnyFlag = (f: ZxLockFlags) => f.lte || f.nr || f.scan || f.esim;

interface Row { PhyCellID: number; RFCN: number }
const rows = (o: any): any[] => (Array.isArray(o?.LK_LockedList) ? o.LK_LockedList : []);
/** الصف الفاضي في الصفحة: {PhyCellID:-1, RFCN:0} */
const real = (r: any) => Number(r?.PhyCellID) >= 0 && Number(r?.RFCN) > 0;
const sameRows = (a: Row[], b: any[]) => a.length === b.length && a.every((r, i) => r.PhyCellID === Number(b[i]?.PhyCellID) && r.RFCN === Number(b[i]?.RFCN));

export function zxLocksOut(lte: any, nr: any): CellLockState[] {
  const out: CellLockState[] = [];
  if (on(lte?.LK_Enable)) for (const r of rows(lte).filter(real)) out.push({ tech: 'LTE', pci: s(r.PhyCellID), arfcn: s(r.RFCN), band: bandOfArfcn('LTE', Number(r.RFCN)) });
  if (on(nr?.PCI_Enable)) out.push({ tech: 'NR', pci: s(nr.PCI), arfcn: s(nr.RFCN), band: Number(nr.BAND) || undefined });
  return out;
}

const digits = (v: unknown, max: number, min = 0): number | null => {
  if (!/^\d+$/.test(s(v))) return null;
  const n = Number(s(v));
  return n >= min && n <= max ? n : null;
};

const need = async (io: ZxLockIo, oid: string) => {
  const o = await io.get(oid);
  if (!o) throw noChange('ما قدرنا نقرأ إعداد تثبيت الخلية من راوترك — ما غيّرنا شي.');
  return o;
};

/** نقرأ لين يطابق — الراوتر ممكن يقطع ثواني وهو يعيد الاتصال */
async function confirm(io: ZxLockIo, oid: string, ok: (o: any) => boolean): Promise<boolean> {
  for (let i = 0; i < 5; i++) {
    await io.wait(1500);
    try { if (ok(await io.get(oid))) return true; } catch {}
  }
  return false;
}

export async function zxLock(io: ZxLockIo, f: ZxLockFlags, t: CellLockTarget, tech: string): Promise<void> {
  const nr = t.tech === 'NR';
  if (nr ? !f.nr : !f.lte) throw noChange(`راوترك ما يدعم تثبيت خلية ${nr ? '5G' : '4G'}. ما غيّرنا شي.`);
  const pci = digits(t.pci, nr ? 1007 : 503), arfcn = digits(t.arfcn, 16777216, 1);
  if (pci === null || arfcn === null) throw noChange('رقم القناة أو البرج ناقص — حدّث القائمة وجرّب. ما غيّرنا شي.');
  if (nr) {
    // نفس شرط الصفحة (checkNR5G_SAmode)
    if (tech !== 'NR5G-SA') throw noChange('زيكسل يثبّت خلية 5G بس وأنت على «5G فقط (SA)» — غيّر وضع الشبكة أول. ما غيّرنا شي.');
    const band = t.band ?? bandOfArfcn('NR', arfcn);
    const o = await need(io, 'cellwan_nr_lock');
    // SCS إجباري — نعرفه من التردد، أو من تثبيت سابق على نفس التردد. غيرها ما نخمّن
    const scs = nrScs(band) ?? (Number(o.BAND) === band && on(o.PCI_Enable) ? s(o.SCS) : '');
    if (!band || !scs) throw noChange('هالتردد يحتاج رقم SCS ما نعرفه — ثبّته من صفحة الراوتر. ما غيّرنا شي.');
    const same = (x: any) => on(x?.PCI_Enable) && Number(x.PCI) === pci && Number(x.RFCN) === arfcn && Number(x.BAND) === band;
    if (same(o)) return;
    await io.send('PUT', 'cellwan_nr_lock', { ...o, PCI_Enable: true, RFCN: arfcn, BAND: band, PCI: pci, SCS: Number(scs) });
    if (!(await confirm(io, 'cellwan_nr_lock', same))) {
      await io.send('PUT', 'cellwan_nr_lock', o).catch(() => {});
      throw new Error('الراوتر ما سجّل تثبيت الخلية — رجّعنا إعدادك.');
    }
    return;
  }
  const prev = await need(io, 'cellwan_lock');
  if (rows(prev).length > 1) throw noChange('عندك قائمة خلايا مثبّتة من صفحة الراوتر — خلّ فيها خلية وحدة وجرّب من هنا. ما غيّرنا شي.');
  const want: Row[] = [{ PhyCellID: pci, RFCN: arfcn }];
  const same = (x: any) => on(x?.LK_Enable) && sameRows(want, rows(x));
  if (same(prev)) return;
  let cur = prev;
  try {
    if (!rows(prev).length) {
      // نفس زر «إضافة»: صف فاضي بـ POST، وبعده القيم بـ PUT
      await io.send('POST', 'cellwan_lock', { ...prev, LK_Enable: true, LK_LockedList: [{ PhyCellID: -1, RFCN: 0 }] });
      cur = (await io.get('cellwan_lock')) ?? prev;
      if (rows(cur).length !== 1) throw new Error('الراوتر ما أضاف الخلية');
    }
    await io.send('PUT', 'cellwan_lock', { ...cur, LK_Enable: true, LK_LockedList: [{ ...rows(cur)[0], ...want[0] }] });
    if (await confirm(io, 'cellwan_lock', same)) return;
  } catch (e) {
    await zxLteBack(io, prev);
    throw e;
  }
  const back = await zxLteBack(io, prev);
  throw new Error('الراوتر ما سجّل تثبيت الخلية' + (back ? ' — رجّعنا إعدادك.' : ' — وما قدرنا نتأكد من رجوع إعدادك، افتح «الأبراج» وفك التثبيت.'));
}

/** يرجّع حالة 4G السابقة (الصف اللي انضاف يبقى مطفي — الصفحة نفسها ما تسمح بحذف آخر صف) */
async function zxLteBack(io: ZxLockIo, prev: any): Promise<boolean> {
  try {
    const cur = await io.get('cellwan_lock');
    if (!cur) return false;
    const pr = rows(prev);
    const list = pr.length === rows(cur).length ? pr : rows(cur);
    const enable = on(prev?.LK_Enable) && list === pr;
    if (on(cur.LK_Enable) === enable && JSON.stringify(rows(cur)) === JSON.stringify(list)) return enable === on(prev?.LK_Enable);
    await io.send('PUT', 'cellwan_lock', { ...cur, LK_Enable: enable, LK_LockedList: list });
    return (await confirm(io, 'cellwan_lock', x => on(x?.LK_Enable) === enable)) && enable === on(prev?.LK_Enable);
  } catch { return false; }
}

export async function zxUnlock(io: ZxLockIo, f: ZxLockFlags, tech?: 'LTE' | 'NR'): Promise<void> {
  const miss: string[] = [];
  if (f.lte && tech !== 'NR') {
    const o = await need(io, 'cellwan_lock');
    if (on(o.LK_Enable)) {
      await io.send('PUT', 'cellwan_lock', { ...o, LK_Enable: false });
      if (!(await confirm(io, 'cellwan_lock', x => !!x && !on(x.LK_Enable)))) miss.push('4G');
    }
  }
  if (f.nr && tech !== 'LTE') {
    const o = await need(io, 'cellwan_nr_lock');
    if (on(o.PCI_Enable)) {
      await io.send('PUT', 'cellwan_nr_lock', { ...o, PCI_Enable: false });
      if (!(await confirm(io, 'cellwan_nr_lock', x => !!x && !on(x.PCI_Enable)))) miss.push('5G');
    }
  }
  if (miss.length) throw new Error(`أرسلنا فك تثبيت ${miss.join(' و')} بس الراوتر ما أكّده — شيك «الأبراج».`);
}

export interface ZxLockSnap { lte?: any; nr?: any }
export async function zxLockRead(io: ZxLockIo, f: ZxLockFlags): Promise<ZxLockSnap> {
  return { ...(f.lte ? { lte: await need(io, 'cellwan_lock') } : {}), ...(f.nr ? { nr: await need(io, 'cellwan_nr_lock') } : {}) };
}
/** يرجّع اللقطة — يعيد أسماء اللي ما رجع */
export async function zxLockRestore(io: ZxLockIo, snap: ZxLockSnap): Promise<string[]> {
  const miss: string[] = [];
  if (snap.lte && !(await zxLteBack(io, snap.lte))) miss.push('تثبيت خلية 4G');
  if (snap.nr) {
    const eq = (x: any) => !!x && on(x.PCI_Enable) === on(snap.nr.PCI_Enable) && (!on(snap.nr.PCI_Enable) || (Number(x.PCI) === Number(snap.nr.PCI) && Number(x.RFCN) === Number(snap.nr.RFCN)));
    try {
      if (!eq(await io.get('cellwan_nr_lock'))) {
        await io.send('PUT', 'cellwan_nr_lock', snap.nr);
        if (!(await confirm(io, 'cellwan_nr_lock', eq))) miss.push('تثبيت خلية 5G');
      }
    } catch { miss.push('تثبيت خلية 5G'); }
  }
  return miss;
}

/** نتيجة آخر فحص (cellwan_qscan) + خليتك من القراءة. القائمة فيها كل الشركات ← لو عرفنا شركتك نعرض خلاياها بس */
export function zxScanCells(o: any, sig: Signal | null): CellTower[] {
  const serving: CellTower[] = [];
  if (sig?.pci) serving.push({ kind: 'serving', tech: 'LTE', pci: sig.pci, arfcn: sig.earfcn, band: bandNo(sig.band), rsrp: sig.rsrp, rsrq: sig.rsrq, sinr: sig.sinr, cellId: sig.cellId });
  if (sig?.nrPci) serving.push({ kind: serving.length ? 'secondary' : 'serving', tech: 'NR', pci: sig.nrPci, arfcn: sig.nrArfcn, band: bandNo(sig.nrBand), rsrp: sig.nrRsrp, rsrq: sig.nrRsrq, sinr: sig.nrSinr });
  // SA: الأساسي نفسه 5G (الدرايفر يحط رقمه في pci)
  if (serving.length === 1 && serving[0].tech === 'LTE' && !sig?.band && sig?.nrBand) Object.assign(serving[0], { tech: 'NR', band: bandNo(sig.nrBand) });
  const q: any[] = !on(o?.Enable) && Array.isArray(o?.qList) ? o.qList : [];
  const is = (c: CellTower, x: any) => (c.tech === 'NR') === (x.ACT === 'NR5G') && c.pci === s(x.PhyCellID) && (!c.arfcn || c.arfcn === s(x.RFCN));
  const mine = q.find(x => serving.some(c => is(c, x)));
  const out = [...serving];
  for (const x of q) {
    if (x?.ACT !== 'LTE' && x?.ACT !== 'NR5G') continue;
    if (!(Number(x.RFCN) > 0) || serving.some(c => is(c, x))) continue;
    if (mine && Number(mine.MCC) && (Number(x.MCC) !== Number(mine.MCC) || Number(x.MNC) !== Number(mine.MNC))) continue;
    const tech = x.ACT === 'LTE' ? 'LTE' as const : 'NR' as const;
    const n = (v: unknown) => (Number(v) < 0 ? Number(v) : undefined);
    out.push({ kind: 'neighbor', tech, pci: s(x.PhyCellID), arfcn: s(x.RFCN), band: bandOfArfcn(tech, Number(x.RFCN)), rsrp: n(x.RSRP), rsrq: n(x.RSRQ) });
  }
  return out;
}
const bandNo = (v: unknown) => { const m = s(v).match(/(\d+)/); return m ? Number(m[1]) : undefined; };

// ═══ مزايا تجريبية: زر الفحص + eSIM ═══
export async function zxLockLabs(io: ZxLockIo, f: ZxLockFlags): Promise<LabItem[]> {
  const out: LabItem[] = [];
  if (f.scan) out.push({
    id: 'qscan', group: 'الشبكة', kind: 'action', title: 'امسح الخلايا حولك', cmd: 'cellwan_qscan',
    desc: 'النتيجة تطلع في صفحة الأبراج بعد ما يخلص.', confirm: 'النت بينقطع أثناء البحث (لين ٣ دقايق). نكمل؟',
  });
  const e = f.esim ? await io.get('cellwan_esim').catch(() => null) : null;
  if (e) {
    const lpa = on(e.LpaEnable);
    out.push({ id: 'esim-lpa', group: 'الشريحة', kind: 'toggle', title: 'الشريحة الإلكترونية (eSIM)', cmd: 'cellwan_esim', value: lpa ? '1' : '0',
      desc: 'تحميل شريحة جديدة أو حذفها من صفحة الراوتر.', confirm: 'النت ممكن ينقطع دقيقة. نكمل؟' });
    const l = profiles(e);
    if (lpa && l.length) out.push({
      id: 'esim', group: 'الشريحة', kind: 'choice', title: 'شريحة eSIM المستخدمة', cmd: 'cellwan_esim_profile',
      value: String(l.findIndex(p => on(p.Enable)) + 1),
      options: [{ value: '0', label: 'بدون' }, ...l.map((p, i) => ({ value: String(i + 1), label: s(p.Nickname) || s(p.SPN) || s(p.Name) || `eSIM ${i + 1}` }))],
      confirm: 'النت بينقطع دقيقة لين يتصل على الشريحة الثانية. نكمل؟',
    });
  }
  return out;
}
const profiles = (e: any): any[] => (Array.isArray(e?.profileList) ? e.profileList.slice(0, Number(e.NumberOfEsimProfileList) || 0) : []);

/** undefined = مو من مزايانا */
export async function zxRunLockLab(io: ZxLockIo, id: string, value?: string): Promise<string | undefined> {
  if (id === 'qscan') {
    await io.send('PUT', 'cellwan_qscan', { Enable: true });
    return 'بدأ البحث — افتح «الأبراج» بعد ٢–٣ دقايق تلقى الخلايا.';
  }
  if (id !== 'esim-lpa' && id !== 'esim') return undefined;
  const e = await io.get('cellwan_esim');
  if (!e) throw noChange('ما قدرنا نقرأ الشريحة الإلكترونية من راوترك — ما غيّرنا شي.');
  if (s(e.Status) === 'Setting') throw noChange('الراوتر لسا يجهّز الشريحة — انتظر دقيقة وجرّب. ما غيّرنا شي.');
  if (id === 'esim-lpa') await io.send('PUT', 'cellwan_esim', { ...e, LpaEnable: value === '1' });
  else {
    const l = profiles(e), cur = l.findIndex(p => on(p.Enable)) + 1, want = Number(value);
    if (!Number.isInteger(want) || want < 0 || want > l.length) throw noChange('هالشريحة ما عادت موجودة — حدّث الصفحة. ما غيّرنا شي.');
    if (want === cur) return 'هي المستخدمة الحين.';
    await io.send('PUT', 'cellwan_esim_profile', want ? { Index: want, Profile_Enable: true } : { Index: cur, Profile_Enable: false });
  }
  return 'انحفظ — الراوتر يجهّز الشريحة (دقيقة)، حدّث الصفحة بعدها.';
}
