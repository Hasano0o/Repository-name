import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cmpDir, compareRows, compareVerdict, mixedHint, fmtCmp } from '../src/utils/ipCompare';

test('البنق: أقل = أحسن، والفرق الصغير = نفسه', () => {
  assert.equal(cmpDir('loaded', 207, 91), 'better');
  assert.equal(cmpDir('ping', 22, 28), 'worse');
  assert.equal(cmpDir('ping', 22, 24), 'same'); // ٢ms
  assert.equal(cmpDir('ping', 100, 95), 'same'); // ٥٪
});

test('السرعة: أعلى = أحسن، و±١٠٪ = نفسه', () => {
  assert.equal(cmpDir('down', 230, 170), 'worse');
  assert.equal(cmpDir('up', 18, 28), 'better');
  assert.equal(cmpDir('down', 100, 105), 'same');
  assert.equal(cmpDir('down', undefined, 100), 'na');
  assert.equal(cmpDir('down', 0, 100), 'na');
});

test('مثال التغريدة: البنق تحسّن والسرعة نزلت ← مختلط (البنق)', () => {
  const rows = compareRows({ ping: 28, loaded: 207, down: 230, up: 28 }, { ping: 22, loaded: 91, down: 170, up: 18 });
  assert.equal(compareVerdict(rows), 'mixed');
  assert.equal(mixedHint(rows), 'ping');
});

test('الحكم: أحسن / أسوأ / نفسه / ما فيه قياس', () => {
  assert.equal(compareVerdict(compareRows({ ping: 40, down: 50 }, { ping: 25, down: 52 })), 'better');
  assert.equal(compareVerdict(compareRows({ ping: 25, down: 50 }, { ping: 40, down: 50 })), 'worse');
  assert.equal(compareVerdict(compareRows({ ping: 25, down: 50 }, { ping: 26, down: 51 })), 'same');
  assert.equal(compareVerdict(compareRows({}, {})), 'na');
});

test('العرض', () => {
  assert.equal(fmtCmp(undefined, 'ms'), '—');
  assert.equal(fmtCmp(91.4, 'ms'), '91');
  assert.equal(fmtCmp(230.6, 'Mbps'), '231');
  assert.equal(fmtCmp(18.25, 'Mbps'), '18.3');
});
