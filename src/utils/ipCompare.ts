/**
 * «قِس قبل وبعد» في آي بي جديد (حسن ٤ ديسمبر — تغريدة أداة تجديد الاتصال):
 * نقيس السرعة كاملة قبل تغيير الآي بي وبعده ونعرض جدول مقارنة + حكم صريح.
 * بدون react-native (tests/ipCompare.test.ts).
 */
export interface NetSnap { ping?: number; loaded?: number; down?: number; up?: number; mb?: number }

export type Dir = 'better' | 'worse' | 'same' | 'na';
export interface CmpRow { key: 'ping' | 'loaded' | 'down' | 'up'; label: string; unit: string; before?: number; after?: number; dir: Dir }

/** البنق: أقل = أحسن، والفرق لازم ≥٣ms و≥١٠٪ · السرعة: أعلى = أحسن، والفرق ≥١٠٪ (تذبذب القياس العادي أقل من كذا) */
export function cmpDir(key: CmpRow['key'], b?: number, a?: number): Dir {
  if (b === undefined || a === undefined || !(b > 0) || !(a > 0)) return 'na';
  const rel = Math.abs(a - b) / b;
  if (key === 'ping' || key === 'loaded') {
    if (Math.abs(a - b) < 3 || rel < 0.1) return 'same';
    return a < b ? 'better' : 'worse';
  }
  if (rel < 0.1) return 'same';
  return a > b ? 'better' : 'worse';
}

export function compareRows(b: NetSnap, a: NetSnap): CmpRow[] {
  const row = (key: CmpRow['key'], label: string, unit: string): CmpRow =>
    ({ key, label, unit, before: b[key], after: a[key], dir: cmpDir(key, b[key], a[key]) });
  return [
    row('ping', 'البنق', 'ms'),
    row('loaded', 'البنق وقت التحميل', 'ms'),
    row('down', 'التحميل', 'Mbps'),
    row('up', 'الرفع', 'Mbps'),
  ];
}

/**
 * الحكم: للألعاب البنق أهم، للتحميل السرعة أهم — فلو اختلفوا نقولها «مختلط» بصراحة بدل ما نختار عنه.
 * better = تحسّن شي وما ساء شي · worse = العكس · mixed = تحسّن وساء · same = ما تغيّر شي واضح.
 */
export type Verdict = 'better' | 'worse' | 'mixed' | 'same' | 'na';
export function compareVerdict(rows: CmpRow[]): Verdict {
  const known = rows.filter(r => r.dir !== 'na');
  if (!known.length) return 'na';
  const up = known.some(r => r.dir === 'better');
  const down = known.some(r => r.dir === 'worse');
  return up && down ? 'mixed' : up ? 'better' : down ? 'worse' : 'same';
}

/** لو مختلط: وش اللي تحسّن (للجملة تحت الجدول) — البنق أو السرعة */
export function mixedHint(rows: CmpRow[]): 'ping' | 'speed' | null {
  const pingBetter = rows.some(r => (r.key === 'ping' || r.key === 'loaded') && r.dir === 'better');
  const speedBetter = rows.some(r => (r.key === 'down' || r.key === 'up') && r.dir === 'better');
  if (pingBetter && !speedBetter) return 'ping';
  if (speedBetter && !pingBetter) return 'speed';
  return null;
}

/** عرض الرقم: سرعة فوق ١٠٠ بدون فواصل، والبنق رقم صحيح */
export const fmtCmp = (v: number | undefined, unit: string) =>
  v === undefined ? '—' : unit === 'ms' ? String(Math.round(v)) : v >= 100 ? String(Math.round(v)) : v.toFixed(1);
