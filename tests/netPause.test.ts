import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPauses, clock12, DEFAULT_SLOTS, dueSlot, expired, mergeSlots, pausable, shiftTime } from '../src/utils/netPauseCore';

const at = (h: number, m: number) => new Date(2026, 11, 19, h, m);
test('الوقت: ± وحول منتصف الليل وصيغة ١٢', () => {
  assert.equal(shiftTime('00:00', -5), '23:55'); assert.equal(shiftTime('23:55', 10), '00:05');
  assert.deepEqual(['00:05', '12:00', '15:15'].map(clock12), ['12:05 ص', '12:00 م', '3:15 م']);
});
test('الموعد الحالي: الشغال بس، وداخل مدته، ويعدّي منتصف الليل', () => {
  const s = DEFAULT_SLOTS.map(x => ({ ...x, on: x.id === 'asr' || x.id === 'sleep', time: x.id === 'sleep' ? '23:40' : x.time }));
  assert.equal(dueSlot(s, at(15, 14)), undefined);
  assert.equal(dueSlot(s, at(15, 15))?.id, 'asr');
  assert.equal(dueSlot(s, at(15, 45)), undefined);
  assert.equal(dueSlot(s, at(0, 20))?.id, 'sleep');
  assert.equal(dueSlot(s, at(12, 5)), undefined, 'الظهر طافي');
});
test('الخالص: المفتوح (0) ما يرجع لحاله، والتمديد ما يكرر الجهاز', () => {
  const l = [{ mac: 'A', name: 'a', until: 10 }, { mac: 'B', name: 'b', until: 0 }, { mac: 'C', name: 'c', until: 99 }];
  assert.deepEqual(expired(l, 50).map(p => p.mac), ['A']);
  assert.deepEqual(addPauses(l, [{ mac: 'A', name: 'a', until: 200 }]).map(p => [p.mac, p.until]), [['B', 0], ['C', 99], ['A', 200]]);
});
test('جوالك والمحظور من قبل ما ينلمسون، واللي وقّفناه يتمدّد', () => {
  const w = ['ME', 'OLD', 'OURS', 'NEW'].map(mac => ({ mac }));
  const r = pausable(w, ['OLD', 'OURS'], [{ mac: 'OURS', name: '', until: 5 }], 'ME');
  assert.deepEqual([r.ok.map(x => x.mac), r.skipped.map(x => x.mac)], [['OURS', 'NEW'], ['ME', 'OLD']]);
});
test('المواعيد المحفوظة: التالف يرجع افتراضي، وكلها طافية أول مرة', () => {
  assert.ok(mergeSlots(null).every(x => !x.on));
  const m = mergeSlots([{ id: 'asr', time: 'xx', mins: 7, on: true }, { id: 'fajr', time: '05:00', mins: 20, on: false }]);
  assert.deepEqual([m[2].time, m[2].mins, m[2].on, m[0].time, m[0].mins], ['15:15', 30, true, '05:00', 20]);
});
