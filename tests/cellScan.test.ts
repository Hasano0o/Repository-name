import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeScan, estimateKm, fmtDistance, haversineKm, bearingDeg, fingerprint, scanKey, ScanHit, servingFromSignal } from '../src/utils/cellScan';
import type { CellTower } from '../src/drivers/types';

const c = (pci: string, rsrp: number, kind: CellTower['kind'] = 'neighbor', arfcn = '1300'): CellTower =>
  ({ kind, tech: 'LTE', band: 3, arfcn, pci, rsrp });

test('mergeScan: يجمع الخلايا ويحفظ أقوى قراءة والخدمة تغلب', () => {
  const acc = new Map<string, ScanHit>();
  assert.deepEqual(mergeScan(acc, [c('20', -95), c('21', -88, 'serving')], 1), [scanKey(c('20', 0)), scanKey(c('21', 0))]);
  assert.deepEqual(mergeScan(acc, [c('20', -90), c('312', -101)], 2), [scanKey(c('312', 0))]);
  assert.equal(acc.size, 3);
  assert.equal(acc.get(scanKey(c('20', 0)))!.cell.rsrp, -90);
  assert.equal(acc.get(scanKey(c('20', 0)))!.hits, 2);
  mergeScan(acc, [c('21', -92, 'neighbor')], 3);
  assert.equal(acc.get(scanKey(c('21', 0)))!.cell.kind, 'serving');
  assert.equal(acc.get(scanKey(c('21', 0)))!.cell.rsrp, -88);
  mergeScan(acc, [{ kind: 'neighbor', tech: 'LTE', rsrp: -80 }], 4); // بدون PCI ما ينحسب
  assert.equal(acc.size, 3);
});

test('estimateKm: أقوى = أقرب، والتردد المنخفض يوصل أبعد، ومدى معقول', () => {
  const a = estimateKm(-80, 'LTE', 3)!;
  const b = estimateKm(-100, 'LTE', 3)!;
  assert.ok(a.km < b.km);
  assert.ok(a.min < a.km && a.km < a.max);
  const lo = estimateKm(-100, 'LTE', 20)!;
  assert.ok(lo.km > b.km, 'B20 بنفس القوة أبعد من B3');
  const mid = estimateKm(-90, 'LTE', 3)!;
  assert.ok(mid.km > 0.3 && mid.km < 3, `‎-90 على 1800 ≈ كيلو (${mid.km})`);
  assert.ok(estimateKm(-91, 'NR', 78));
  assert.equal(estimateKm(undefined, 'LTE', 3), undefined);
  assert.equal(estimateKm(0, 'LTE', 3), undefined);
});

test('fmtDistance', () => {
  assert.equal(fmtDistance({ min: 0.4, max: 1.6 }), '400 م – 1.6 كم');
  assert.equal(fmtDistance({ min: 0.01, max: 12.4 }), '50 م – 12 كم');
});

test('haversine + الاتجاه', () => {
  const sh = { lat: 17.4667, lon: 47.1167 };
  const north = { lat: 17.4757, lon: 47.1167 };
  assert.ok(Math.abs(haversineKm(sh, north) - 1) < 0.02);
  assert.ok(Math.abs(bearingDeg(sh, north)) < 0.5 || Math.abs(bearingDeg(sh, north) - 360) < 0.5);
  assert.ok(Math.abs(bearingDeg(sh, { lat: 17.4667, lon: 47.13 }) - 90) < 1);
});

test('fingerprint: الجديدة والمختفية', () => {
  const now = 10 * 86400_000;
  const before = [
    { tech: 'LTE', pci: '20', arfcn: '1300', lastSeen: now - 3600_000, times: 5 },
    { tech: 'LTE', pci: '99', arfcn: '1300', lastSeen: now - 3600_000, times: 4 },   // اختفت
    { tech: 'LTE', pci: '77', arfcn: '1300', lastSeen: now - 3600_000, times: 1 },   // مرة وحدة — ما نقول اختفت
    { tech: 'LTE', pci: '55', arfcn: '1300', lastSeen: now - 9 * 86400_000, times: 9 }, // قديمة
  ];
  const r = fingerprint(before, [c('20', -90), c('312', -100)], now);
  assert.deepEqual([...r.fresh], ['LTE:312:1300']);
  assert.deepEqual(r.gone.map(g => g.pci), ['99']);
});

test('servingFromSignal: راوتر بدون قائمة خلايا ← خليتك من القراءة', () => {
  assert.deepEqual(servingFromSignal(null), []);
  assert.deepEqual(servingFromSignal({ rsrp: -90 }), []);
  const l = servingFromSignal({ pci: '199', earfcn: '1850', band: 'B3', cellId: '33830147', rsrp: -93, sinr: 4, nrPci: '501', nrBand: 'n78', nrRsrp: -100 });
  assert.equal(l.length, 2);
  assert.deepEqual([l[0].kind, l[0].tech, l[0].pci, l[0].band, l[0].arfcn, l[0].rsrp], ['serving', 'LTE', '199', 3, '1850', -93]);
  assert.deepEqual([l[1].kind, l[1].tech, l[1].pci, l[1].band], ['secondary', 'NR', '501', 78]);
});
