/** آخر قراءة لكل تردد (E6888-982، ٢ يناير) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agoText, bandLastFor, mergeBandLast, BAND_LAST_TTL } from '../src/utils/bandLastCore';

const T = 1_800_000_000_000;
const pcc = (band: number, rsrp: number, sinr = 5) => ({ tech: 'LTE' as const, band, role: 'PCC' as const, rsrp, sinr });
const scc = (band: number) => ({ tech: 'LTE' as const, band, role: 'SCC' as const });

test('B1 أساسي ثم ثانوي ← آخر قراءة له بوقتها', () => {
  const a = mergeBandLast({}, [pcc(1, -95), scc(3)], T);
  const b = mergeBandLast(a, [pcc(3, -103, -4), scc(1)], T + 600_000);
  assert.deepEqual(bandLastFor(b, scc(1), T + 600_000), { rsrp: -95, sinr: 5, at: T });
  assert.equal(agoText(T, T + 600_000), 'قبل 10 دقيقة');
  assert.equal(bandLastFor(b, scc(20), T), undefined);
});
test('القراءة الحية ما تنستبدل أبداً', () => {
  const a = mergeBandLast({}, [pcc(1, -95)], T);
  assert.equal(bandLastFor(a, pcc(1, -80), T), undefined);
  assert.equal(bandLastFor(a, { ...scc(1), sinr: 3 }, T), undefined);
});
test('تختفي بعد ٢٤ ساعة، وB1 غير n1', () => {
  const a = mergeBandLast({}, [pcc(1, -95)], T);
  assert.equal(bandLastFor(a, scc(1), T + BAND_LAST_TTL), undefined);
  assert.equal(bandLastFor(a, { ...scc(1), tech: 'NR' }, T), undefined);
  assert.deepEqual(Object.keys(mergeBandLast(a, [pcc(3, -90)], T + BAND_LAST_TTL)), ['LTE:3']);
});
test('قراءة غلط أو نفسها ← ما نكتب', () => {
  const a = mergeBandLast({}, [pcc(1, -95)], T);
  assert.equal(mergeBandLast(a, [pcc(1, 0)], T + 1), a);
  assert.equal(mergeBandLast(a, [pcc(1, -95)], T + 8000), a);
  assert.ok(mergeBandLast(a, [pcc(1, -96)], T + 8000) !== a);
});
