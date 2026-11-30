/** قفل المكان من الشركة (هواوي /api/ntwk/celllock) — عضو زين H155-381 ٣٠ نوفمبر */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseOpCellLock } from '../src/drivers/huawei/opCellLock';

const x = (en: string, st: string) => `<?xml version="1.0"?><response><celllockEnable>${en}</celllockEnable><celllockStatus>${st}</celllockStatus></response>`;

test('مفعّل ومقفول/مفعّل/جاري ← active', () => {
  for (const st of ['1', '2', '4']) assert.equal(parseOpCellLock(x('1', st))?.active, true, st);
});
test('مطفي أو ما تفعّل أو فشل ← نكمّل التثبيت عادي', () => {
  assert.equal(parseOpCellLock(x('0', '2'))?.active, false);
  assert.equal(parseOpCellLock(x('1', '0'))?.active, false);
  assert.equal(parseOpCellLock(x('1', '3'))?.active, false);
});
test('الراوتر ما فيه الميزة (خطأ/فاضي) ← null', () => {
  assert.equal(parseOpCellLock('<error><code>100002</code></error>'), null);
  assert.equal(parseOpCellLock('<response></response>'), null);
  assert.equal(parseOpCellLock(''), null);
});
