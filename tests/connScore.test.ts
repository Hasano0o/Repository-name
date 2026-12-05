/** «اتصالك» — شكوى أعضاء ٥ ديسمبر: الرئيسية ٤٠ من ١٠٠ وصفحة الراوتر «ممتازة». */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connReading, connScore, connLevel, signalScore } from '../src/utils/signalCore';

// صورة حسن: 4G B3 ‎-81 SINR 3.8 RSRQ ‎-15 + 5G n40 ‎-62 SINR 26.5
const sig = { rsrp: -81, sinr: 3.8, rsrq: -15, nrRsrp: -62, nrSinr: 26.5, nrRsrq: -11 };

test('اتصالك: في 5G نقيّم بقراءة 5G (نفس عدّاد صفحة الراوتر)', () => {
  assert.deepEqual(connReading(sig), { rsrp: -62, sinr: 26.5 });
  assert.equal(connLevel(sig), 'excellent');
  assert.ok(connScore(sig) >= 0.8);
  // قبل: كانت الرئيسية تحسب 4G بس ← ٤٠ من ١٠٠
  assert.ok(signalScore(sig) < 0.45);
});

test('اتصالك: بدون قراءة 5G ← 4G', () => {
  assert.deepEqual(connReading({ rsrp: -95, sinr: 5 }), { rsrp: -95, sinr: 5 });
  assert.deepEqual(connReading({ rsrp: -95, sinr: 5, nrRsrp: undefined } as any), { rsrp: -95, sinr: 5 });
  assert.equal(connReading(null), null);
  assert.equal(connLevel(null), 'unknown');
});
