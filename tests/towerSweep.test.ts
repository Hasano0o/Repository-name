import { test } from 'node:test';
import assert from 'node:assert/strict';
import { notePeaks, coverage, sweepArrows, CellPeak } from '../src/utils/towerSweepCore';
import type { RealTower } from '../src/utils/towerDbCore';
import type { CellTower } from '../src/drivers/types';

const cell = (pci: string, rsrp: number, kind: CellTower['kind'] = 'neighbor'): CellTower => ({ kind, tech: 'LTE', pci, arfcn: '1300', rsrp });
const tower = (enb: number, bearing: number, km: number, pci: string, located = true): RealTower => ({
  src: 'bandly', tech: 'LTE', enb, lat: 0, lon: 0, km, bearing, points: 5, devs: 2, conf: 'mid', located, cells: [{ earfcn: '1300', pci }],
});

test('notePeaks: أقوى اتجاه لكل خلية، والتذبذب تحت ١ dB ما يغيّره', () => {
  const m = new Map<string, CellPeak>();
  notePeaks(m, [cell('21', -100, 'serving'), cell('40', -110)], 0);
  notePeaks(m, [cell('21', -92, 'serving'), cell('40', -110.5)], 90);
  notePeaks(m, [cell('21', -91.5, 'serving'), cell('40', -103)], 200);
  const a = m.get('LTE:21:1300')!;
  assert.equal(a.deg, 90); assert.equal(a.best, -92); assert.equal(a.worst, -100); assert.equal(a.serving, true);
  assert.equal(m.get('LTE:40:1300')!.deg, 200);
});

test('coverage: جهات مختلفة من ٢٤', () => {
  assert.equal(coverage([0, 3, 7, 15, 30, 359]), 3);
  assert.equal(coverage(Array.from({ length: 36 }, (_, i) => i * 10)), 24);
});

test('sweepArrows: الخريطة أول، والمتعلّمة بس لو لفّ ١٢٠° وبدون تكرار', () => {
  const m = new Map<string, CellPeak>();
  notePeaks(m, [cell('21', -100, 'serving'), cell('40', -110), cell('77', -108)], 0);
  notePeaks(m, [cell('21', -90, 'serving'), cell('40', -101), cell('77', -99)], 120);
  const cells = [cell('21', -90, 'serving'), cell('40', -101), cell('77', -99)];
  const real = [tower(500, 45, 2.4, '40'), tower(600, 300, 9, '88'), tower(700, 10, 1, '9', false)];

  const few = sweepArrows({ real, peaks: m, cells, turned: 5, tech: 'LTE' });
  assert.deepEqual(few.map(a => a.title), ['البرج 500', 'البرج 600']);
  assert.equal(few[0].heard?.pci, '40');

  const all = sweepArrows({ real, peaks: m, cells, turned: 10, servingGeo: { bearing: 130, km: 3 }, servingEnb: 111, tech: 'LTE' });
  assert.equal(all[0].title, 'البرج 111'); assert.equal(all[0].serving, true); assert.equal(all[0].heard?.pci, '21');
  // 40 محسوبة على البرج 500، 21 على برجك ← المتعلّمة 77 بس
  assert.deepEqual(all.map(a => a.title), ['البرج 111', 'البرج 500', 'البرج 600', 'خلية 77']);
  assert.equal(all[3].src, 'sweep'); assert.equal(all[3].bearing, 120); assert.equal(all[3].sure, true);
});

test('sweepArrows: خليتين بنفس الاتجاه = سهم واحد، والحد ٦', () => {
  const m = new Map<string, CellPeak>();
  notePeaks(m, [cell('1', -110), cell('2', -110)], 0);
  notePeaks(m, [cell('1', -100), cell('2', -101)], 90);
  const out = sweepArrows({ real: [], peaks: m, cells: [], turned: 12, tech: 'LTE' });
  assert.equal(out.length, 1);
  const many = Array.from({ length: 9 }, (_, i) => tower(i + 1, i * 40, i + 1, String(i)));
  assert.equal(sweepArrows({ real: many, peaks: new Map(), cells: [], turned: 0, tech: 'LTE' }).length, 6);
});
