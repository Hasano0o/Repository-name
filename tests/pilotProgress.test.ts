/** تقدّم «الضبط الشامل»: يزيد مع كل تجربة، ما يوصل ١٠٠٪ قبل النهاية، والنص نظيف */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clock, liveProgress, liveTitle } from '../src/assistant/pilotProgress';

const S = [{ key: 'band', secs: 225 }, { key: 'tower', secs: 180 }, { key: 'final', secs: 25 }];
const at = (sec: number) => 1_000_000 + sec * 1000;

test('النسبة تزيد مع الوقت والتجارب وما ترجع', () => {
  let last = 0;
  for (let i = 1; i <= 5; i++) for (const d of [0, 10, 40, 300]) {
    const p = liveProgress(S, 'band', at(0), at(d), { key: 'band', i, n: 5, at: at(0) });
    assert.ok(p.pct >= last, `${i}/${d}: ${p.pct} < ${last}`); last = p.pct;
  }
  const t = liveProgress(S, 'tower', at(0), at(0), null);
  assert.ok(t.pct >= last); assert.equal(t.index, 1); assert.equal(t.total, 3);
});
test('تجربة مرحلة سابقة ما تنحسب على الجديدة، والعالقة ما توصل ١٠٠', () => {
  assert.equal(liveProgress(S, 'tower', at(0), at(0), { key: 'band', i: 5, n: 5, at: at(0) }).pct, 52);
  const p = liveProgress(S, 'final', at(0), at(9999), { key: 'final', i: 1, n: 1, at: at(0) });
  assert.ok(p.pct <= 98 && p.left >= 0);
  assert.equal(liveProgress([], undefined, 0, 0).pct, 1);
});
test('نص الحالة والساعة', () => {
  assert.equal(liveTitle('تجربة B20 لحاله (1/3) — النت بينقطع شوي'), 'تجربة B20 لحاله');
  assert.equal(liveTitle('1/3 — برج 214 · B3: ننتظر الاتصال'), 'برج 214 · B3: ننتظر الاتصال');
  assert.equal(liveTitle('تجربة قناة 36 (5) — الواي فاي بينقطع ثواني'), 'تجربة قناة 36 (5)');
  assert.equal(liveTitle('B3 أحسن — جاري تثبيته والتأكد…'), 'B3 أحسن — جاري تثبيته والتأكد…');
  assert.equal(clock(0), '0:00'); assert.equal(clock(194), '3:14');
});
