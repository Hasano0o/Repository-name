/**
 * قفل المكان من الشركة (Operator cell lock) — مو تثبيت البرج حقنا.
 * ٣٠ نوفمبر (عضو زين H155-381: «إذا حددت خلية معيّنة يطفي، وما يشتغل إلا أوتو»):
 * فيرموير هواوي (main.js حق H155-381: ntwkCelllock = /api/ntwk/celllock وسبب الانقطاع DIS_CELLLOCK = "celllock")
 * فيه قفل تحطه الشركة يخلي الراوتر يشتغل بس على «الأبراج الموثوقة» اللي سجّلها في مكانه (trust_list في صفحة celllock).
 * لو ثبّتنا خلية مو منها ← الراوتر يقطع (سبب الانقطاع celllock) لين يرجع تلقائي.
 * حالات celllockStatus من صفحة الراوتر: 0 غير مفعّل · 1 مفعّل · 2 مقفول · 3 فشل التفعيل · 4 جاري التفعيل.
 */
const tag = (xml: string, t: string) =>
  xml.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`))?.[1];

export type OpCellLock = { enabled: boolean; status: string; active: boolean };

export function parseOpCellLock(xml: string): OpCellLock | null {
  if (!xml || /<error>/i.test(xml)) return null;
  const en = (tag(xml, 'celllockEnable') ?? '').trim();
  const st = (tag(xml, 'celllockStatus') ?? '').trim();
  if (!en && !st) return null;
  const enabled = en === '1';
  return { enabled, status: st, active: enabled && (st === '1' || st === '2' || st === '4') };
}

export const OP_CELL_LOCK_MSG =
  'راوترك عليه «قفل المكان» من الشركة: يشتغل بس على الأبراج المسجّلة لعنوانك، ولو ثبّتنا خلية ثانية يقطع النت لين يرجع تلقائي — ' +
  'فما ثبّتنا شي. خله على التلقائي أو ثبّت التردد بس (الترددات تشتغل عادي).';
