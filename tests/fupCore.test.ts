import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judgeFup, cvOf, usualMbps } from '../src/utils/fupCore';
import { windowRates } from '../src/utils/speedCore';

const T = 1_800_000_000_000, H = 3600_000;
const flat = (v: number) => [v, v * 1.02, v * 0.98, v, v * 1.01, v];
const wavy = (v: number) => [v * 0.4, v * 1.6, v, v * 0.5, v * 1.5, v];
const past = [90, 80, 85, 20];
const base = { now: T, log: [] as any[], past, expected: 200 };

test('تقييد السرعة: طبيعي / زحمة / إشارة / جهاز ثاني', () => {
  assert.equal(judgeFup({ ...base, down: 70, rates: flat(70) }).verdict, 'clear');
  assert.equal(judgeFup({ ...base, down: 8, rates: wavy(8) }).verdict, 'busy');
  assert.equal(judgeFup({ ...base, down: 4, rates: flat(4), expected: 5 }).verdict, 'signal');
  assert.equal(judgeFup({ ...base, down: 5, rates: flat(5), othersMbps: 40 }).verdict, 'home');
  assert.equal(judgeFup({ ...base, down: 35, rates: flat(35) }).verdict, 'unsure');
});
test('تقييد السرعة: «غالباً» بس لو تكرر نفس الرقم بعد ٣ ساعات', () => {
  const i = { ...base, down: 5, rates: flat(5) };
  assert.equal(judgeFup(i).verdict, 'maybe');
  const l = (h: number, down: number, f = true) => ({ at: T - h * H, down, cv: 0.02, flat: f, verdict: 'maybe' as const });
  assert.equal(judgeFup({ ...i, log: [l(1, 5)] }).verdict, 'maybe');
  assert.equal(judgeFup({ ...i, log: [l(5, 9)] }).verdict, 'maybe');
  assert.equal(judgeFup({ ...i, log: [l(5, 5, false)] }).verdict, 'maybe');
  assert.equal(judgeFup({ ...i, log: [l(5, 5.3)] }).verdict, 'likely');
});
test('تقييد السرعة: بدون مرجع ما نتهم الشركة', () => {
  assert.equal(judgeFup({ now: T, log: [], past: [], down: 3, rates: flat(3) }).verdict, 'unsure');
  assert.equal(judgeFup({ now: T, log: [], past: [], down: 60, rates: flat(60) }).verdict, 'clear');
  assert.equal(usualMbps([10, 20]), undefined);
  assert.equal(cvOf([1, 1]), 1, 'قياس قصير ما ينحسب ثابت');
});
test('windowRates: سرعة كل ثانية بدون الناقصة', () => {
  const w = windowRates([{ t0: 0, t1: 5500, bytes: 5500 * 125 }], 0, 2000);
  assert.deepEqual(w.map(x => Math.round(x * 10) / 10), [1, 1, 1]);
});
