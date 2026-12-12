import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  norm, diff, midDeg, scoreOf, dirName, stageOf, turnOf, roundDeg, polar, unwrap,
  heatLevel, binStats, frac, litSegments, stackMarkers, tagAnchor,
} from '../src/utils/huntCore';

const near = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} ≉ ${b}`);

test('norm/diff: الالتفاف عند 0/360', () => {
  assert.equal(norm(-10), 350);
  assert.equal(norm(370), 10);
  assert.equal(diff(10, 350), 20);
  assert.equal(diff(350, 10), -20);
  assert.equal(diff(90, 70), 20);
  assert.equal(diff(180, 0), -180);
  // نفس صيغة الشاشة في مداها (0..360)
  const old = (to: number, from: number) => ((to - from + 540) % 360) - 180;
  for (let t = 0; t < 360; t += 7) for (let f = 0; f < 360; f += 11) assert.equal(diff(t, f), old(t, f));
  assert.equal(diff(10, 720), 10, 'زاوية متصلة');
});

test('midDeg: بين 350 و 10 = 0', () => {
  near(diff(midDeg(350, 10), 0), 0, 1e-6);
  near(midDeg(80, 100), 90, 1e-9);
});

test('scoreOf + dirName (مطابقة للشاشة)', () => {
  assert.equal(scoreOf(-90, 10), -85);
  assert.equal(scoreOf(undefined, 10), undefined);
  assert.equal(dirName(0), 'شمال');
  assert.equal(dirName(44), 'شمال شرق');
  assert.equal(dirName(359), 'شمال');
  assert.equal(dirName(225), 'جنوب غرب');
});

test('stageOf: الحدود 12/30/60 + found يحتاج ثبات', () => {
  assert.equal(stageOf(undefined), 'waiting');
  assert.equal(stageOf(5), 'hot', 'قراءة وحدة ≤12 = حار، مو لقيناه');
  assert.equal(stageOf(5, { stable: true }), 'found');
  assert.equal(stageOf(-12, { stable: true }), 'found');
  assert.equal(stageOf(13, { stable: true }), 'hot');
  assert.equal(stageOf(30), 'hot');
  assert.equal(stageOf(-31), 'warm');
  assert.equal(stageOf(60), 'warm');
  assert.equal(stageOf(61), 'cold');
  assert.equal(stageOf(40, { wasFound: true }), 'lost');
  assert.equal(stageOf(20, { wasFound: true }), 'hot');
});

test('turnOf: موجب يمين، سالب يسار، ±12 ثابت', () => {
  assert.equal(turnOf(20), 'right');
  assert.equal(turnOf(-20), 'left');
  assert.equal(turnOf(12), null);
  assert.equal(turnOf(-12), null);
  assert.equal(turnOf(undefined), null);
});

test('roundDeg: أقرب 5', () => {
  assert.equal(roundDeg(22), 20);
  assert.equal(roundDeg(-23), 25);
  assert.equal(roundDeg(2), 0);
});

test('polar: 0 فوق، 90 يمين', () => {
  const n = polar(150, 150, 100, 0); near(n.x, 150); near(n.y, 50);
  const e = polar(150, 150, 100, 90); near(e.x, 250); near(e.y, 150);
  const s = polar(150, 150, 100, 180); near(s.x, 150); near(s.y, 250);
});

test('unwrap: أقصر طريق للدوران', () => {
  assert.equal(unwrap(359, 1), 361);
  assert.equal(unwrap(361, 355), 355);
  assert.equal(unwrap(720, 10), 730);
});

test('heatLevel', () => {
  assert.equal(heatLevel(null, -110, -90), null);
  assert.equal(heatLevel(-110, -110, -90), 0);
  assert.equal(heatLevel(-90, -110, -90), 6);
  assert.equal(heatLevel(-100, -110, -90), 3);
  assert.equal(heatLevel(-95, -95, -95), 6, 'كل الخانات نفس القوة = أعلى');
  assert.equal(heatLevel(-200, -110, -90), 0);
});

test('binStats', () => {
  assert.deepEqual(binStats([null, null]), { min: 0, max: 0, best: -1, scanned: 0 });
  assert.deepEqual(binStats([null, -100, -90, null, -95]), { min: -100, max: -90, best: 2, scanned: 3 });
});

test('frac/litSegments: -120..-70', () => {
  assert.equal(frac(undefined), undefined);
  assert.equal(frac(-120), 0);
  assert.equal(frac(-70), 1);
  assert.equal(frac(-50), 1);
  assert.equal(litSegments(-95, 20), 10);
  assert.equal(litSegments(undefined, 20), 0);
});

test('stackMarkers: القريبين يتراصّون', () => {
  assert.deepEqual(stackMarkers([90, 93, 200, 358, 2]), [0, 1, 0, 0, 1]);
});

test('tagAnchor', () => {
  assert.deepEqual(tagAnchor(45), { h: 'right', v: 'top' });
  assert.deepEqual(tagAnchor(315), { h: 'left', v: 'top' });
  assert.deepEqual(tagAnchor(150), { h: 'right', v: 'bottom' });
  assert.deepEqual(tagAnchor(-90), { h: 'left', v: 'middle' });
});
