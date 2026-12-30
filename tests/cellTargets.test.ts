/** خلية مجاورة بدون قناة (E6888-982، ٣٠ ديسمبر) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cellTargets } from '../src/utils/cellTargets';

const serving: any = { kind: 'serving', tech: 'LTE', pci: '84', arfcn: '1450', band: 3 };
const nb: any = { kind: 'neighbor', tech: 'LTE', pci: '500' };
test('ما شفناها قبل ← قناة خليتك الحالية', () => {
  assert.deepEqual(cellTargets(nb, [], [serving, nb]), [{ tech: 'LTE', pci: '500', arfcn: '1450', band: 3, from: 'current' }]);
});
test('شفناها قبل ← قنواتها الأحدث أول، وبدون تكرار', () => {
  const seen = [
    { tech: 'LTE', pci: '500', arfcn: '124', lastSeen: 1 }, { tech: 'LTE', pci: '500', arfcn: '1450', lastSeen: 5 },
    { tech: 'LTE', pci: '85', arfcn: '3000', lastSeen: 9 }, { tech: 'NR', pci: '500', arfcn: '640704', lastSeen: 9 }];
  assert.deepEqual(cellTargets(nb, seen, [serving, nb]).map(x => `${x.arfcn}/${x.band}/${x.from}`), ['1450/3/seen', '124/1/seen']);
});
test('ما نعرف أي قناة ← فاضي (تطلع الرسالة الصحيحة)', () => {
  assert.deepEqual(cellTargets(nb, [], [{ ...serving, arfcn: undefined }, nb]), []);
  assert.deepEqual(cellTargets({ tech: 'NR', pci: '500' }, [], [serving]), []);
});
