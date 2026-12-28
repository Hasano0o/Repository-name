/** شريط الإشارة الضوئية في صفحة الفايبر */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fiberLevel } from '../src/utils/fiberAdvice';
import { fiberAxis, gaugePos, fiberLine, fiberPos, fiberAgo, FIBER_ZONES, FIBER_MIN, FIBER_MAX } from '../src/utils/fiberBar';

test('الشريط: المناطق متصلة من البداية للنهاية، والمؤشر محصور', () => {
  assert.equal(FIBER_ZONES[0].from, FIBER_MIN);
  assert.equal(FIBER_ZONES[FIBER_ZONES.length - 1].to, FIBER_MAX);
  for (let i = 1; i < FIBER_ZONES.length; i++) assert.equal(FIBER_ZONES[i].from, FIBER_ZONES[i - 1].to);
  assert.equal(fiberPos(-40), 0);
  assert.equal(fiberPos(0), 1);
  assert.ok(fiberPos(-18.4) > fiberPos(-24) && fiberPos(-18.4) < fiberPos(-8));
});

test('آخر تحديث', () => {
  const now = 1_000_000_000;
  assert.equal(fiberAgo(undefined, now), '—');
  assert.equal(fiberAgo(now - 10_000, now), 'الحين');
  assert.equal(fiberAgo(now - 60_000, now), 'منذ دقيقة');
  assert.equal(fiberAgo(now - 5 * 60_000, now), 'منذ 5 دقيقة');
  assert.equal(fiberAgo(now - 2 * 3600_000, now), 'منذ ساعتين');
});

test('خط القراءات: تذبذب بسيط ما يبان نزول، والمعتاد داخل المدى', () => {
  assert.equal(fiberLine([-20]), null);
  const a = fiberLine([-20, -20.1, -20], -20)!;
  assert.ok(a.max - a.min >= 3 - 1e-9 && a.pts.every(p => Math.abs(p.y - 0.5) < 0.05));
  const b = fiberLine([-19, -19, -25], -19)!;
  assert.equal(b.pts[2].y, 1); assert.equal(b.usualY, 0); assert.equal(b.pts[2].x, 1);
});

test('العدّاد: ربع القوس يطابق كلمة fiberLevel', () => {
  const q: Record<string, number> = { poor: 0, fair: 1, good: 2, excellent: 3 };
  for (let v = -31.9; v < -8; v += 0.3) {
    const p = gaugePos(v), i = q[fiberLevel(v)];
    assert.ok(p >= i / 4 - 1e-9 && p <= (i + 1) / 4 + 1e-9, `${v} ${p}`);
  }
  assert.equal(gaugePos(-60), 0);
  assert.equal(gaugePos(-3), 1);
  assert.equal(gaugePos(-24), 0.5);
});

test('محور القراءات: يحيط بكل القراءات بأرقام صحيحة', () => {
  assert.equal(fiberAxis([]), null);
  for (const xs of [[-18.4], [-18.2, -18.7], [-18, -18], [-18, -26.4], [-9.1, -40], [-22.9, -19.1, -21]]) {
    const a = fiberAxis(xs, -18.4)!;
    assert.ok(a.min <= Math.min(...xs, -18.4) && a.max >= Math.max(...xs, -18.4), JSON.stringify([xs, a]));
    assert.ok(a.max - a.min >= 4 && a.ticks.length === 5 && a.ticks[0] === a.max && a.ticks[4] === a.min && a.ticks.every(Number.isInteger));
  }
});
