/** زيكسل EX3301-T0 (بدون شريحة) — الحقول من app.js في صفحته. البيانات مصطنعة */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zxStatus, zxwWlanPayload, zxwExtras, zxwDevices, zxwBlocked, zxwBlockPayload, zxWiredWritable } from '../src/drivers/zyxel/wired';
import { lineVerdict, lineUpText } from '../src/utils/lineInfo';

const wan = (x: any = {}) => ({ X_ZYXEL_Type: 'WAN', Enable: true, LinkType: 'ETH', Status: 'Up', X_ZYXEL_DefaultGatewayIface: true, Encapsulation: 'PPPoE', pppoeConnectionUpTime: 90061,
  IPv4Address: [{ IPAddress: '203.0.113.7', Status: 'Enabled', AddressingType: 'IPCP' }], dnsv4Server: [{ DNSServer: '192.0.2.1,192.0.2.2' }], ...x });
const st = (w: any[], port: any = { Status: 'Up', MaxBitRate: 1000, DuplexMode: 'Full', X_ZYXEL_LanPort: 'ETHWAN' }) => ({ DeviceInfo: { ModelName: 'EX3301-T0', SoftwareVersion: 'V1' }, X_ZYXEL_InterfaceUpTime: 50,
  LanPortInfo: [{ Status: 'Down' }, { Status: 'Up', MaxBitRate: 100, X_ZYXEL_LanPort: 'LAN2' }, {}, {}, port], WanLanInfo: [{ X_ZYXEL_Type: 'LAN', Enable: true, IPv4Address: [{ IPAddress: '192.168.1.1', Status: 'Enabled' }] }, ...w], OptIntfInfo: [{ Status: '' }] });

test('زيكسل EX: حالة الخط — سرعة منفذ WAN (مو LAN) والآي بي والمدة، وبدون أي قراءة ضوء', () => {
  const r = zxStatus(st([wan()]))!;
  assert.equal(r.connected, true); assert.equal(r.uplink.wanIp, '203.0.113.7'); assert.equal(r.model, 'EX3301-T0');
  assert.deepEqual(r.uplink.line, { kind: 'eth', cable: true, mbps: 1000, half: undefined, upSecs: 90061, ppp: true });
  assert.equal(r.uplink.upstream, undefined);
  const off = zxStatus(st([wan({ Status: 'LowerLayerDown', IPv4Address: [] })], { Status: 'Down', X_ZYXEL_LanPort: 'ETHWAN' }))!;
  assert.equal(off.connected, false); assert.equal(off.uplink.line!.cable, false); assert.equal(off.uplink.line!.upSecs, undefined);
  assert.equal(zxStatus({}), null); assert.equal(zxStatus(st([]))!.connected, undefined);
  const nat = zxStatus(st([wan({ Encapsulation: 'IPoE', IPv4Address: [{ IPAddress: '192.168.100.5', Status: 'Enabled' }], dnsv4Server: [{ DNSServer: '192.168.100.1' }] })]))!;
  assert.equal(nat.uplink.upstream, '192.168.100.1'); assert.equal(nat.uplink.line!.upSecs, 50);
});

const w = (n: number, x: any = {}) => ({ SSID: `S${n}`, wlEnable: true, SecurityMode: 'WPA3-Personal-Transition', encryp: 'aes', PskDisplay: `oldpass${n}`, AutoGenPSK: true, wlHide: false, bandwidth: '80MHz', channel: 36, ...x });
const list = (x: any = {}) => [w(1, x), w(2, { wlEnable: false, ...x }), w(3), w(4), w(5), w(6, { wlEnable: false }), w(7)];

test('زيكسل EX: حفظ الواي فاي بصيغة صفحته — WPA3 المختلط يبقى، والباقي ما يتغيّر', () => {
  const [a, b, ...rest] = zxwWlanPayload(list(), 4, { five: { name: 'N', pass: 'newpass12' } }) as any[];
  assert.equal(rest.length, 0);
  assert.equal(a.Index, 1); assert.equal(a.SSID, 'S1'); assert.equal(a.psk_value, 'oldpass1'); assert.equal(a.AutoGenPSK, true); assert.equal(a.wpaMode, 'wpa2pskwpa3sae');
  assert.equal(b.Index, 5); assert.equal(b.SSID, 'N'); assert.equal(b.psk_value, 'newpass12'); assert.equal(b.AutoGenPSK, false); assert.equal(b.securityLevel, 'MoreSecure');
  // شبكة وحدة: البيانات كلها في عنصر 5G
  const one = zxwWlanPayload(list({ bandstreeringEnable: true }), 4, { five: { name: 'One' } }) as any[];
  assert.deepEqual(one[0], { Index: 1, wlEnable: true }); assert.equal(one[1].SSID, 'One'); assert.equal(one[1].oneSsidEnable, true);
  // الضيوف 2 و 6
  const g = zxwWlanPayload(list(), 4, { two: { on: true }, five: { on: true } }, true) as any[];
  assert.deepEqual(g.map(x => [x.Index, x.wlEnable, x.bandwidth, x.channel]), [[2, true, '80MHz', 36], [6, true, '80MHz', 36]]);
  // حماية ما نعرفها ← ما نكتب (الصفحة ترسل NoSecurity وتفتح الشبكة)
  assert.equal(zxwWlanPayload(list({ SecurityMode: 'WPA2-Enterprise' }), 4, {}), null);
  assert.equal((zxwWlanPayload([w(1, { SecurityMode: 'None' }), w(2), w(3), w(4), w(5), w(6)], 4, {}) as any[])[0].securityLevel, 'NoSecurity');
});
test('زيكسل EX: مركز التحكم — الشبكات والضيوف', () => {
  const ex = zxwExtras(list(), 4);
  assert.deepEqual(ex.wifiNets!.map(n => [n.index, n.name, n.secured]), [['1', 'S1', true], ['5', 'S5', true]]);
  assert.deepEqual(ex.guest, { on: false, name: 'S2', open: false, offHours: 0, noTimer: true });
  assert.equal(zxwExtras(list({ oneSsidEnable: true }), 4).wifiNets!.length, 1);
});
test('زيكسل EX: إيقاف النت عن جهاز — ٤ حقول الصفحة بس', () => {
  const o = { lanhosts: [{ PhysAddress: 'aa:bb:cc:00:00:01', IPAddress: '192.168.1.5', DeviceName: 'tv', curHostName: 'TV', icon: 'itv', Active: true, Internet_Blocking_Enable: false },
    { PhysAddress: 'aa:bb:cc:00:00:02', DeviceName: 'phone', curHostName: '', icon: 'x', Active: true, Internet_Blocking_Enable: true }, { PhysAddress: 'aa:bb:cc:00:00:03', DeviceName: 'old', Active: false }] };
  assert.deepEqual(zxwDevices(o).map(d => d.name), ['TV']); assert.deepEqual(zxwBlocked(o).map(d => d.mac), ['AA:BB:CC:00:00:02']);
  assert.deepEqual(zxwBlockPayload(o, 'AA:BB:CC:00:00:01', true), { HostName: 'TV', DeviceIcon: 'itv', MacAddress: 'aa:bb:cc:00:00:01', Internet_Blocking_Enable: true });
  assert.equal(zxwBlockPayload(o, 'AA:BB:CC:00:00:09', true), null);
  assert.equal(zxWiredWritable('EX3301-T0'), true); assert.equal(zxWiredWritable('DX3301-T0'), false);
});
test('بطاقة خط الإنترنت: الحكم والمدة', () => {
  assert.equal(lineVerdict({ kind: 'eth', cable: false }, false).level, 'bad');
  assert.equal(lineVerdict({ kind: 'eth', cable: true, mbps: 100 }, true).level, 'ok');
  assert.equal(lineVerdict({ kind: 'eth', cable: true, mbps: 1000 }, true).level, 'good');
  assert.equal(lineUpText(90061), '1 يوم 1 س');
});
