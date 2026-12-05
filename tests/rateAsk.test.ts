/** طلب التقييم بلحظة نجاح */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshRate, addWin, shouldAsk, asked, parseRate, RATE_GAP } from '../src/utils/rateAsk';

const D = 86400_000;

test('ما نسأل عضو جديد ولا قبل تثبيتين ناجحين', () => {
  let st = freshRate(0);
  st = addWin(addWin(st));
  assert.equal(shouldAsk(st, 1 * D), false);
  assert.equal(shouldAsk(addWin(freshRate(0)), 5 * D), false);
  assert.equal(shouldAsk(st, 4 * D), true);
});

test('بعد ما يشوفها: ننتظر ٤٥ يوم + نجاحين جدد، ولو قيّم ما نسأله أبد', () => {
  let st = addWin(addWin(freshRate(0)));
  st = asked(st, 4 * D, false);
  st = addWin(addWin(st));
  assert.equal(shouldAsk(st, 10 * D), false);
  assert.equal(shouldAsk(st, 4 * D + RATE_GAP), true);
  const done = addWin(addWin(asked(st, 50 * D, true)));
  assert.equal(shouldAsk(done, 200 * D), false);
});

test('بالكثير ٣ مرات، والتخزين التالف يبدأ من جديد', () => {
  let st = freshRate(0);
  for (let i = 0; i < 3; i++) st = asked(addWin(addWin(st)), (i + 1) * 100 * D, false);
  assert.equal(shouldAsk(addWin(addWin(st)), 1000 * D), false);
  assert.equal(parseRate('{x', 7).first, 7);
});
