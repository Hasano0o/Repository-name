import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDevReadings, devReport, emptyDevLog } from '../src/utils/devUsage';
import { hostUsageOf } from '../src/drivers/hwwifi/parse';

const at = (d: number, h: number) => new Date(2026, 11, d, h).getTime();
const A = 'AA:BB:CC:DD:EE:01', B = 'AA:BB:CC:DD:EE:02';

test('HostInfo: الكيلوبايت نص، والمفصول ينحسب، ونقطة الـ mesh لا', () => {
  const l = hostUsageOf([
    { MACAddress: 'aa:bb:cc:dd:ee:01', HostName: 'iPhone', TxKBytes: '100', RxKBytes: '300', Active: false },
    { MACAddress: 'aa:bb:cc:dd:ee:02', TxKBytes: '1000', RxKBytes: '3000' },
    { MACAddress: 'aa:bb:cc:dd:ee:03', IsSlave: true, TxKBytes: '9', RxKBytes: '9' },
    { MACAddress: 'aa:bb:cc:dd:ee:04' },
  ])!;
  assert.deepEqual(l.map(x => [x.mac, x.total]), [[B, 4000 * 1024], [A, 400 * 1024]]);
  assert.equal(hostUsageOf([{ MACAddress: 'x' }]), null);
});

test('أول قراءة بداية بس، وبعدها الفرق، والترتيب من الأعلى', () => {
  let l = addDevReadings(emptyDevLog(), [{ mac: A, name: 'جوال', total: 5000 }, { mac: B, total: 100 }], at(19, 10));
  assert.equal(devReport(l, 'day', at(19, 10)).rows.length, 0);
  l = addDevReadings(l, [{ mac: A, total: 5300 }, { mac: B, total: 1100 }], at(19, 11));
  l = addDevReadings(l, [{ mac: A, total: 5310 }, { mac: B, total: 1100 }], at(20, 11));
  const d = devReport(l, 'week', at(20, 12));
  assert.deepEqual(d.rows.map(x => [x.mac, x.bytes]), [[B, 1000], [A, 310]]);
  assert.equal(d.rows[1].name, 'جوال');
  assert.equal(d.short, true);
  const today = devReport(l, 'day', at(20, 12));
  assert.equal(today.rows.length, 1);
  assert.equal(today.rows[0].mac, A);
  assert.equal(today.short, false);
});

test('العدّاد تصفّر (إعادة تشغيل) ← نحسب اللي بعده وما يطلع سالب', () => {
  let l = addDevReadings(emptyDevLog(), [{ mac: A, total: 9000 }], at(20, 9));
  l = addDevReadings(l, [{ mac: A, total: 70 }], at(20, 10));
  assert.equal(devReport(l, 'day', at(20, 11)).sum, 70);
});

test('السجل ما يكبر بلا حد', () => {
  let l = emptyDevLog();
  for (let i = 0; i < 100; i++) l = addDevReadings(l, [{ mac: 'M' + i, total: 1 }], at(20, 1) + i * 1000);
  assert.equal(Object.keys(l.devs).length, 80);
  assert.ok(l.devs.M99 && !l.devs.M0);
});
