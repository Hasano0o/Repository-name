import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nsaOnly, realScc, preferWoke, sleepingBands } from '../src/utils/caView';

const c = (tech: string, band: number, role = 'SCC') => ({ tech, band, role }) as any;
const live = [c('LTE', 3, 'PCC'), c('NR', 78)];
const woke = [...live, c('NR', 41), c('LTE', 20), c('LTE', 1)];

test('caView: أساسي الـ5G في NSA مو دمج', () => {
  assert.equal(realScc(live).length, 0);
  assert.deepEqual(realScc(woke).map(x => x.band), [41, 20, 1]);
  assert.equal(realScc([c('NR', 78, 'PCC'), c('NR', 41)]).length, 1);
});
test('caView: قراءة التحميل تنعرض في NSA على نفس الأساسي بس', () => {
  assert.equal(preferWoke(live, woke), true);
  assert.equal(preferWoke(woke, woke), false);
  assert.equal(preferWoke(live, live), false);
  assert.equal(preferWoke(live, null), false);
  assert.equal(preferWoke([c('LTE', 1, 'PCC'), c('NR', 78)], woke), false);
  assert.equal(preferWoke([c('LTE', 3, 'PCC'), c('NR', 77)], woke), false);
  assert.equal(preferWoke([c('LTE', 3, 'PCC')], [c('LTE', 3, 'PCC'), c('LTE', 20)]), true);
});
test('caView: n78 الشغّال ما يطلع «نايم»، والراوتر أولى من آخر دمج', () => {
  assert.deepEqual(sleepingBands(live, [], ['B3', 'n78']), []);
  assert.deepEqual(sleepingBands(live, ['B20', 'B1', 'n41'], ['B3', 'B28']), ['B20', 'B1', 'n41']);
  assert.deepEqual(sleepingBands(live, [], ['B3', 'n78', 'B20']), ['B20']);
  assert.deepEqual(sleepingBands(live, ['B3'], []), ['B3'], 'B3 ثاني بقناة ثانية');
});
test('caView: 4G+5G بدون تردد زيادة = سليم، و4G لحاله أو دمج حقيقي لا', () => {
  assert.equal(nsaOnly(live), true);
  assert.equal(nsaOnly(woke), false);
  assert.equal(nsaOnly([c('LTE', 3, 'PCC')]), false);
  assert.equal(nsaOnly([c('LTE', 3, 'PCC'), c('LTE', 20)]), false);
  assert.equal(nsaOnly([c('NR', 78, 'PCC')]), false);
  assert.equal(nsaOnly([]), false);
});
