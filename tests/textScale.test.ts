import { test } from 'node:test';
import assert from 'node:assert/strict';
import { factorFor, fitMin, isGlyph, parseSize, scaleOf, scaleText, TEXT_SIZES } from '../src/utils/textScaleCore';

test('المحفوظ الخربان ← عادي، والعادي ما يغيّر شي', () => {
  for (const v of [null, '', 'xx', 5]) assert.equal(parseSize(v), 'normal');
  const st = { fontSize: 12, lineHeight: 18 };
  assert.equal(scaleText(st, scaleOf('normal')), st);
});
test('النص الصغير يكبر كامل، والعنوان أقل، والرقم الكبير يبقى', () => {
  assert.equal(factorFor(12, 1.26), 1.26);
  assert.ok(factorFor(22, 1.26) < 1.26 && factorFor(22, 1.26) > 1);
  assert.equal(factorFor(40, 1.26), 1);
  assert.deepEqual(scaleText({ fontSize: 12, lineHeight: 18, color: 'x' }, 1.26), { fontSize: 15, lineHeight: 22.5, color: 'x' });
  assert.equal(scaleText({ fontSize: 12 }, 0.9).fontSize, 11);
});
test('ترتيب الأحجام ما ينقلب بعد التكبير (العنوان يبقى أكبر من اللي تحته)', () => {
  for (const { k } of TEXT_SIZES) for (let s = 9; s < 60; s++) assert.ok(s * factorFor(s, k) <= (s + 1) * factorFor(s + 1, k) + 1e-9, `${s} ${k}`);
});
test('النص اللي له سقف (مكتوب فوق صورة) ما يتعداه', () => {
  assert.equal(factorFor(12, 1.26, 1), 1);
  assert.equal(factorFor(12, 1.26, 1.1), 1.1);
  assert.equal(factorFor(12, 0.9, 1), 0.9);
});
test('الرموز أيقونات ما تتأثر، والنص والأرقام تتأثر', () => {
  for (const g of ['⭐', '🎯', '›', '✕', ['⚡', null]]) assert.equal(isGlyph(g), true, String(g));
  for (const g of ['قسم', '-84', 'B3', '⭐ قيّم', '', [1, '⚡'], undefined]) assert.equal(isGlyph(g), false, String(g));
});
test('ضيق المكان يرجّع النص لحجمه الأصلي وما ينقص عنه', () => {
  assert.equal(1.26 * fitMin(1.26), 1);
  assert.equal(fitMin(0.9), 1);
  assert.ok(Math.abs(1.26 * fitMin(1.26, 0.6) - 0.6) < 1e-9);
});
