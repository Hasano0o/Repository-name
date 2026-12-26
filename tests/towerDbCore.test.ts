import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roundGrid, enbFromCellId, obsCells, heardCell, dirOf, radarXY, fmtKm } from '../src/utils/towerDbCore';
import type { CellTower } from '../src/drivers/types';

test('roundGrid ~٢٢٠م', () => {
  assert.equal(roundGrid(17.46731), 17.468);
  assert.equal(roundGrid(47.1161), 47.116);
});

test('enbFromCellId عشري/هكس + NR', () => {
  assert.equal(enbFromCellId('LTE', String(39751 * 256 + 3)), 39751);
  assert.equal(enbFromCellId('LTE', (39751 * 256 + 3).toString(16).toUpperCase()), 39751);
  assert.equal(enbFromCellId('NR', String(1000 * 4096 + 5)), 1000);
  assert.equal(enbFromCellId('LTE', ''), undefined);
  assert.equal(enbFromCellId('LTE', '12'), undefined);
});

test('obsCells: بس اللي فيها PCI+EARFCN+RSRP، بدون تكرار، والأساسية تاخذ رقم البرج', () => {
  const cells: CellTower[] = [
    { kind: 'serving', tech: 'LTE', pci: '21', arfcn: '1300', rsrp: -88 },
    { kind: 'neighbor', tech: 'LTE', pci: '20', arfcn: '1300', rsrp: -95 },
    { kind: 'neighbor', tech: 'LTE', pci: '20', arfcn: '1300', rsrp: -96 },
    { kind: 'neighbor', tech: 'LTE', pci: '99', rsrp: -96 },
    { kind: 'secondary', tech: 'NR', pci: '650', arfcn: '636666', rsrp: -91, cellId: String(77 * 4096) },
  ];
  const o = obsCells(cells, 39751);
  assert.deepEqual(o, [
    { tech: 'LTE', earfcn: '1300', pci: '21', enb: 39751, rsrp: -88 },
    { tech: 'LTE', earfcn: '1300', pci: '20', rsrp: -95 },
    { tech: 'NR', earfcn: '636666', pci: '650', enb: 77, rsrp: -91 },
  ]);
});

test('heardCell', () => {
  const cells: CellTower[] = [{ kind: 'neighbor', tech: 'LTE', pci: '20', arfcn: '1300', rsrp: -95 }];
  assert.equal(heardCell({ tech: 'LTE', cells: [{ earfcn: '1300', pci: '20' }] }, cells)?.pci, '20');
  assert.equal(heardCell({ tech: 'LTE', cells: [{ earfcn: '6300', pci: '20' }] }, cells), undefined);
  assert.equal(heardCell({ tech: 'NR', cells: [{ earfcn: '1300', pci: '20' }] }, cells), undefined);
  assert.equal(heardCell({ tech: 'LTE', cells: [] }, cells), undefined);
});

test('dirOf + radarXY (الشمال فوق)', () => {
  assert.equal(dirOf(0), 'الشمال');
  assert.equal(dirOf(44), 'الشمال الشرقي');
  assert.equal(dirOf(359), 'الشمال');
  const n = radarXY({ km: 5, bearing: 0 }, 10, 100, 100, 80);
  assert.ok(Math.abs(n.x - 100) < 0.01 && Math.abs(n.y - 60) < 0.01);
  const e = radarXY({ km: 20, bearing: 90 }, 10, 100, 100, 80);
  assert.ok(Math.abs(e.x - 180) < 0.01 && Math.abs(e.y - 100) < 0.01);
});

test('fmtKm', () => {
  assert.equal(fmtKm(0.43), '450 م');
  assert.equal(fmtKm(4.26), '4.3 كم');
  assert.equal(fmtKm(23.4), '23 كم');
});

test('أقرب برج لكل شركة: المعروف مكانه بس، والأقرب أول · برج شركة ثانية ما ينطابق مع راوترك', () => {
  const { nearestByOp, isOtherOp } = require('../src/utils/towerDbCore');
  const t = (op: string, km: number, located = true) => ({ op, km, located, cells: [] });
  assert.deepEqual(nearestByOp([t('stc', 5), t('zain', 2), t('stc', 1, false), t('stc', 3)]).map((x: any) => [x.op, x.km]), [['zain', 2], ['stc', 3]]);
  assert.equal(isOtherOp({ op: 'zain' }, 'stc'), true);
  assert.equal(isOtherOp({ op: 'stc' }, 'stc'), false);
  assert.equal(isOtherOp({ op: 'stc' }, null), true, 'شركتنا مو معروفة ← ما نقول يوصل راوترك');
});
