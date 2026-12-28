/** حظر هواوي: التأكد من الفلتر الجديد (‎-ex) ومن إن الجهاز انفصل. الردود مصطنعة على خانات الصفحة */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hwExBlocked, hwHostKind, hwStillOn, hwStillText } from '../src/drivers/huawei/macBlock';

const A = 'AA:BB:CC:00:00:01', B = 'AA:BB:CC:00:00:02';
const ex = (en: string, st: string, mac = '') => `<response><enable>${en}</enable><wifimacfilterstatus>${st}</wifimacfilterstatus><Ssids><Ssid><wifimacwhitelist><WifiMacFilterMac0>${B}</WifiMacFilterMac0></wifimacwhitelist><wifimacblacklist><WifiMacFilterMac0>${mac}</WifiMacFilterMac0></wifimacblacklist></Ssid></Ssids></response>`;
test('هواوي ‎-ex: محظور بس لو الفلتر شغال وسوداء والجهاز فيها', () => {
  assert.equal(hwExBlocked(ex('1', '2', A), A.toLowerCase()), true);
  assert.equal(hwExBlocked(ex('0', '2', A), A), false);
  assert.equal(hwExBlocked(ex('1', '1', A), A), false);
  assert.equal(hwExBlocked(ex('1', '2', A), B), false);
  assert.equal(hwExBlocked('<response></response>', A), null);
});
test('هواوي: اللي انفصل يروح، واللي لسا متصل يرجع بسببه', async () => {
  const hosts = JSON.stringify([{ MACAddress: B, InterfaceType: 'Ethernet', Active: true }]);
  assert.equal(hwHostKind(hosts, B), 'wired'); assert.equal(hwHostKind('<x>', B), null);
  let n = 0; const waits: number[] = [];
  const io = { devices: async () => (++n < 2 ? [{ mac: A }, { mac: B }] : [{ mac: B }]), hosts: async () => hosts };
  assert.deepEqual(await hwStillOn([A, B], io, async ms => { waits.push(ms); }), [{ mac: B, why: hwStillText('wired') }]);
  assert.equal(waits.length, 3);
  // ما قدرنا نقرأ ← ما نقول «لسا متصل»
  assert.deepEqual(await hwStillOn([A], { devices: async () => { throw new Error('x'); }, hosts: async () => '' }, async () => {}), []);
});
