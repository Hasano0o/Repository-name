import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scanPasses, sameHost, orderHits, SCAN_FIRST } from '../src/utils/routerScanCore';

const ALL = ['192.168.8.1', '192.168.0.1', '192.168.1.1', '192.168.100.1', '192.168.31.1', '192.168.3.1', '192.168.225.1', '10.0.0.1'];

test('scanPasses: المشهورة أول والباقي بعدين', () => {
  const [a, b] = scanPasses(ALL);
  assert.deepEqual(a, SCAN_FIRST);
  assert.deepEqual(b, ['192.168.100.1', '10.0.0.1']);
});

test('scanPasses: العنوان المعروف يتجرّب أول وما يتكرر', () => {
  const [a, b] = scanPasses(ALL, '192.168.0.1');
  assert.equal(a[0], '192.168.0.1');
  assert.equal(a.filter(h => h === '192.168.0.1').length, 1);
  const [c, d] = scanPasses(ALL, '10.0.0.1');
  assert.equal(c[0], '10.0.0.1');
  assert.ok(!d.includes('10.0.0.1'));
});

test('sameHost: تحويل هواوي لعنوان ثاني = مو راوتر هنا', () => {
  assert.equal(sameHost('192.168.1.1', '192.168.8.1'), false);
  assert.equal(sameHost('192.168.0.1', '192.168.0.1'), true);
  assert.equal(sameHost('192.168.1.1', 'router.local'), true);
  assert.equal(sameHost('192.168.1.1', null), false);
});

test('orderHits: بترتيب القائمة', () => {
  assert.deepEqual(orderHits(['a', 'b', 'c'], [null, 'c', 'b'].map((x, i) => (x ? ['a', 'b', 'c'][i] : null))), ['b', 'c']);
  assert.deepEqual(orderHits(['x', 'y'], [null, null]), []);
});
