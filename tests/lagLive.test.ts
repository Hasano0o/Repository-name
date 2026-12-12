/** كاشف اللاق: الجلسة ترجع بعد ما أندرويد يقفل التطبيق (عضو ١٢ ديسمبر) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packLive, resumeLive, LAG_LIVE_MAX_MS } from '../src/utils/lagLiveCore';

const base = { routerId: 'r1', region: 'it', startedAt: 1000, savedAt: 60_000, pings: [{ t: 59_000, ms: 40 }], routers: [], gaps: [] };

test('ترجع الجلسة مع فجوة وقت ما كان التطبيق مقفول', () => {
  const s = resumeLive(packLive(base), 600_000, 'r1')!;
  assert.equal(s.region, 'it');
  assert.equal(s.pings.length, 1);
  assert.deepEqual(s.gaps, [{ from: 59_000, to: 600_000 }]);
});

test('ما ترجع: راوتر ثاني · قديمة · خربانة · فاضية', () => {
  assert.equal(resumeLive(packLive(base), 600_000, 'r2'), null);
  assert.equal(resumeLive(packLive(base), 60_000 + LAG_LIVE_MAX_MS + 1, 'r1'), null);
  assert.equal(resumeLive('{x', 70_000), null);
  assert.equal(resumeLive(null, 70_000), null);
});

test('بدون فجوة لو رجع بسرعة', () => {
  assert.deepEqual(resumeLive(packLive(base), 62_000)!.gaps, []);
});
