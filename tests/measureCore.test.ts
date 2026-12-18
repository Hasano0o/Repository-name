import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcRssi, lteOf, nrOf, compare, measureText, pushMeasure, MAX_MEASURES, Measure } from '../src/utils/measureCore';

const NSA = { rsrp: -92, rsrq: -10, sinr: 16, rssi: -65, band: 'B3', earfcn: '1850', pci: '120', cellId: '276845', tac: '1850', nrRsrp: -82, nrRsrq: -9, nrSinr: 20, nrBand: 'n78', nrArfcn: '638016', nrPci: '120' };

test('RSSI الراوتر يطلع كما هو، والمحسوب عليه علامة', () => {
  assert.equal(lteOf(NSA)!.rssi, -65);
  assert.equal(lteOf(NSA)!.rssiCalc, false);
  const c = lteOf({ ...NSA, rssi: undefined, dlBandwidth: '20MHz' })!;
  assert.equal(c.rssi, -62); assert.equal(c.rssiCalc, true);
  assert.equal(lteOf({ ...NSA, rssi: undefined })!.rssi, undefined);
  assert.equal(calcRssi(-82, -9, 20), -60);
});
test('NSA: رقم الخلية والمنطقة حق 4G ما ينكتبون على 5G. SA: ينكتبون', () => {
  assert.equal(nrOf(NSA)!.cell, undefined);
  assert.equal(nrOf({ nrRsrp: -80, cellId: '99', tac: '7' })!.cell, '99');
  assert.equal(nrOf({ rsrp: -90 }), undefined);
  assert.equal(lteOf({ nrRsrp: -80 }), undefined);
  assert.equal(lteOf(null), undefined);
});
test('المقارنة: أعلى أحسن، وفرق أقل من ١ = ما تغيّر، وقراءة ناقصة بدون فرق', () => {
  const r = compare({ rsrp: -95, sinr: 10, rsrq: -11 }, { rsrp: -84, sinr: 10.5 });
  assert.deepEqual(r.map(x => [x.key, x.d, x.better]), [['rsrp', 11, true], ['rsrq', undefined, undefined], ['sinr', 0.5, undefined]]);
  assert.equal(compare({ rsrp: -80 }, { rsrp: -90 })[0].better, false);
});
test('نص العميل: فيه القراءات وما فيه رقم الخلية', () => {
  const m: Measure = { id: '1', at: 0, place: 'السطح', router: 'x', operator: 'stc', lte: lteOf(NSA), nr: nrOf(NSA) };
  const t = measureText(m, 'ممتاز', 'سالم');
  assert.match(t, /RSRP -82 dBm/); assert.match(t, /السطح/); assert.match(t, /الفني: سالم/);
  assert.ok(!/276845|undefined|null|false/.test(t));
});
test('السجل: الأحدث أول وله حد', () => {
  let l: Measure[] = [];
  for (let i = 0; i < MAX_MEASURES + 5; i++) l = pushMeasure(l, { id: String(i), at: i, place: '', router: '' });
  assert.equal(l.length, MAX_MEASURES); assert.equal(l[0].id, String(MAX_MEASURES + 4));
});
