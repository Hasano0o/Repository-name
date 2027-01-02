/** «فحص شريحتي»: الحكم والنصيحة */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fiveLine, judgeSim, readyLine } from '../src/utils/simCheckCore';

const lat = (o = {}): any => ({ median: 45, min: 40, jitter: 4, lossPct: 0, samples: 25, ...o });
const good = { rsrp: -80, sinr: 18 };

test('كل شي تمام', () => assert.deepEqual(judgeSim({ sig: good, lat: lat(), down: 60 }), { net: 'good', game: 'good', video: 'good', tip: 'كل شي تمام. العب وشاهد براحتك.' }));
test('إشارة زينة ونت بطيء ← مو «ضعف إشارة»', () => {
  const v = judgeSim({ sig: good, lat: lat(), down: 3 });
  assert.equal(v.net, 'mid'); assert.equal(v.video, 'bad'); assert.match(v.tip, /زحمة/);
});
test('إشارة ضعيفة ← غيّر مكانك', () => {
  const v = judgeSim({ sig: { rsrp: -118, sinr: -3 }, lat: lat(), down: 4 });
  assert.equal(v.net, 'bad'); assert.match(v.tip, /الشباك/);
});
test('آيفون بدون إشارة ← من السرعة، وما نقول شي عن الإشارة', () => {
  assert.equal(judgeSim({ sig: null, lat: lat(), down: 40 }).net, 'good');
  assert.ok(!/إشارتك/.test(judgeSim({ sig: null, lat: lat(), down: 3 }).tip));
});
test('ما فيه نت', () => assert.match(judgeSim({ sig: good, lat: lat({ samples: 0, lossPct: 100 }), down: null }).tip, /ما فيه نت/));
test('التحميل ما انقاس بس البنق شغال ← «ما انقاس» مو «ضعيف»', () => assert.equal(judgeSim({ sig: good, lat: lat(), down: null }).video, 'none'));
test('بنق يتذبذب', () => {
  const v = judgeSim({ sig: good, lat: lat({ median: 90, jitter: 40, lossPct: 4 }), down: 60 });
  assert.ok(v.game !== 'good'); assert.match(v.tip, /البنق/);
  assert.equal(readyLine(lat({ median: 200, jitter: 60, lossPct: 10 })).grade, 'bad');
});
test('5G: شغال بدون رقم · متاح · مو شغال · آيفون', () => {
  assert.match(fiveLine({ ...good, nrActiveFromStatus: true })!, /ما يعطي قوته/);
  assert.equal(fiveLine({ ...good, nrRsrp: -88 }), 'شغال');
  assert.match(fiveLine({ ...good, nrAvailable: 3 })!, /متاح/);
  assert.equal(fiveLine(null), undefined);
});
