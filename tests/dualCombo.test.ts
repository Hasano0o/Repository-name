import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dualPlan, dualSeen, dualVerdict } from '../src/utils/dualCombo';

// قراءة حسن ٢٢ ديسمبر: B3+B3 ‎35 ميقا SINR 1 · B1 قناة وحدة · B40+B40 ‎40 ميقا SINR 17 · B41 ما مسك
const rows = [
  { band: 3, count: 2, bw: 35, sinr: 1 }, { band: 1, count: 1, sinr: 1 },
  { band: 40, count: 2, bw: 40, sinr: 17 }, { band: 41, count: 0, sinr: 19 },
];

test('يجمع اللي نجحوا بس، والأنقى أول', () => {
  assert.deepEqual(dualPlan(rows, false), { bands: [40, 3], want: 4 });
});
test('راوتر يدعم الأدوار ← الأضعف ثانوي بس', () => {
  assert.deepEqual(dualPlan(rows, true)?.roles, { lteScell: [3] });
  assert.equal(dualPlan(rows.map(r => ({ ...r, sinr: undefined })), true)?.roles, undefined);
});
test('الأنقى أساسي حتى لو الأضيق', () => {
  assert.deepEqual(dualPlan([{ band: 3, count: 2, bw: 40, sinr: 2 }, { band: 1, count: 2, bw: 20, sinr: 15 }], true),
    { bands: [1, 3], want: 4, roles: { lteScell: [3] } });
});
test('خيار واحد ← ما فيه تجربة ثانية', () => {
  assert.equal(dualPlan(rows.slice(0, 2), true), null);
});
test('نقول الحقيقة: كم قناة مسك ومين الأساسي', () => {
  const s = dualSeen([
    { band: 3, bandwidth: 20, role: 'PCC' }, { band: 40, bandwidth: 20, role: 'SCC' },
    { band: 40, bandwidth: 20, role: 'SCC' }, { band: 1, bandwidth: 10, role: 'SCC' },
  ], [40, 3]);
  assert.deepEqual(s, { count: 3, bw: 60, merged: true, primary: 3, names: 'B3+B40+B40' });
  assert.equal(dualSeen([{ band: 40, role: 'PCC' }, { band: 40, role: 'SCC' }], [40, 3]).merged, false);
});
test('الحكم بالسرعة المقاسة، وبدون قياس ما ننصح', () => {
  assert.equal(dualVerdict(120, [100, 40]), 'better');
  assert.equal(dualVerdict(103, [100, 40]), 'same');
  assert.equal(dualVerdict(70, [100, 40]), 'worse');
  assert.equal(dualVerdict(undefined, [100, 40]), 'unknown');
  assert.equal(dualVerdict(120, [undefined, 40]), 'unknown');
});
