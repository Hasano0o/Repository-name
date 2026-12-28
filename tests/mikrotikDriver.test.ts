import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
declare const process: any;
const Module = require('module');
const origLoad = Module._load;
Module._load = function (req: string, ...rest: unknown[]) {
  if (req === '@react-native-async-storage/async-storage') {
    const m = new Map<string, string>();
    return { __esModule: true, default: { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); }, removeItem: async (k: string) => { m.delete(k); } } };
  }
  if (req === 'expo-crypto') return { getRandomBytes: (n: number) => new Uint8Array(n).fill(7) };
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;
const reply = (status: number, body: unknown, url = '') => { const t = typeof body === 'string' ? body : body === undefined ? '' : JSON.stringify(body); return { ok: status < 400, status, url, headers: { get: () => null }, text: async () => t, json: async () => JSON.parse(t) } as any; };
/** MikroTik — راوتر محاكى على شكل توثيق REST الرسمي (كل القيم نصوص) */
const P = require('../src/drivers/mikrotik/parse');
const { MikrotikDriver } = require('../src/drivers/mikrotik/index');
const MACS = ['AA:BB:CC:00:00:01', 'AA:BB:CC:00:00:02'];

function router(o: { lte?: boolean; https?: boolean; v6?: boolean } = {}) {
  let id = 100; const log: string[] = [];
  const db: Record<string, any[]> = {
    'ip/route': [{ '.id': '*1', 'dst-address': '0.0.0.0/0', gateway: '192.168.8.1', 'immediate-gw': '192.168.8.1%ether1', active: 'true' }, { '.id': '*2', 'dst-address': '192.168.88.0/24', gateway: 'bridge', active: 'true' }],
    'ip/address': [{ '.id': '*1', address: '192.168.88.1/24', interface: 'bridge' }, { '.id': '*2', address: '192.168.8.50/24', interface: 'ether1' }],
    interface: [{ '.id': '*1', name: 'ether1', type: 'ether' }, { '.id': '*2', name: 'bridge', type: 'bridge' }],
    'ip/dns': [{ servers: '', 'dynamic-servers': '192.168.8.1' }],
    'ip/dhcp-server/lease': [
      { '.id': '*A', address: '192.168.88.10', 'mac-address': MACS[0], 'active-address': '192.168.88.10', 'active-mac-address': MACS[0], 'host-name': 'phone', status: 'bound', dynamic: 'true' },
      { '.id': '*B', address: '192.168.88.11', 'mac-address': MACS[1], status: 'waiting', dynamic: 'false' }],
    'ip/arp': [], 'queue/simple': [], 'ipv6/firewall/filter': [],
    'ip/firewall/filter': [{ '.id': '*0', chain: 'forward', action: 'passthrough', dynamic: 'true' }, { '.id': '*5', chain: 'forward', action: 'fasttrack-connection', comment: 'defconf: fasttrack' }, { '.id': '*6', chain: 'forward', action: 'accept' }],
    'interface/wifi': [{ '.id': '*W1', name: 'wifi1', 'configuration.ssid': 'Home5', 'channel.band': '5ghz-ax', 'security.authentication-types': 'wpa2-psk,wpa3-psk', disabled: 'false' }, { '.id': '*W2', name: 'wifi2', 'configuration.ssid': 'Home2', disabled: 'false', 'security.authentication-types': 'wpa2-psk' }],
    'interface/wifi/radio': [{ interface: 'wifi2', bands: '2ghz-g:20mhz,2ghz-n:20mhz' }],
    'ip/upnp': [{ enabled: 'false' }], 'ip/upnp/interfaces': [{ interface: 'ether1', type: 'external' }, { interface: 'bridge', type: 'internal' }],
    'system/health': [{ name: 'cpu-temperature', value: '51', type: 'C' }, { name: 'voltage', value: '24', type: 'V' }],
    'interface/lte': o.lte ? [{ '.id': '*L', name: 'lte1', disabled: 'false' }] : [],
  };
  const resource = [{ 'board-name': 'hAP ax2', version: '7.16 (stable)', uptime: '1w2d3h4m5s', 'cpu-load': '3', 'free-memory': '536870912' }];
  (globalThis as any).fetch = async (url: string, init: any = {}) => {
    const u = new URL(url), m = init.method ?? 'GET';
    if (u.pathname === '/') return reply(200, '<html><title>RouterOS</title></html>');
    if (o.https && u.protocol === 'http:') return reply(403, '<html>403 Forbidden</html>');
    if (o.v6) return reply(404, '<html>404</html>');
    const p = decodeURIComponent(u.pathname).replace('/rest/', ''), b = init.body ? JSON.parse(init.body) : undefined;
    log.push(`${m} ${p}`);
    if (init.headers?.Authorization !== 'Basic ' + Buffer.from('admin:pw').toString('base64')) return reply(401, { error: 401, message: 'Unauthorized' });
    if (p === 'system/resource') return reply(200, resource[0]);
    if (m === 'POST') {
      if (p === 'interface/monitor-traffic') return reply(200, [{ name: b.interface, 'rx-bits-per-second': '8000000', 'tx-bits-per-second': '800000' }]);
      if (p === 'interface/lte/monitor') return reply(200, [{ status: 'connected', 'current-operator': 'STC', 'primary-band': 'B3@20Mhz earfcn: 1300 phy-cellid: 480', 'ca-band': 'n78@100Mhz earfcn: 636768 phy-cellid: 12', rsrp: '-97', rsrq: '-9', sinr: '6', 'nr-rsrp': '-90', 'nr-sinr': '15', 'current-cellid': '3103242', 'enb-id': '12122' }]);
      if (p === 'ip/upnp/set') { db['ip/upnp'][0].enabled = b.enabled === 'yes' ? 'true' : 'false'; return reply(200, []); }
      if (p === 'ip/dhcp-server/lease/make-static') { db['ip/dhcp-server/lease'].find(x => x['.id'] === b.numbers)!.dynamic = 'false'; return reply(200, []); }
      if (p === 'system/reboot') return reply(200, []);
    }
    if (m === 'GET') return db[p] ? reply(200, db[p]) : reply(400, { error: 400, message: 'Bad Request', detail: 'no such command or directory' });
    if (m === 'PUT') { const { 'place-before': bf, ...row } = b; const l = db[p]; const at = bf ? l.findIndex(x => x['.id'] === bf) : l.length; if (at < 0) return reply(400, { error: 400 }); l.splice(at, 0, { '.id': `*${id++}`, ...row }); return reply(201, l[at]); }
    const i = p.lastIndexOf('/'), l = db[p.slice(0, i)], k = l?.findIndex(x => x['.id'] === p.slice(i + 1)) ?? -1;
    if (k < 0) return reply(404, { error: 404, message: 'Not Found' });
    if (m === 'DELETE') { l.splice(k, 1); return reply(204, undefined); }
    Object.assign(l[k], b); return reply(200, l[k]);
  };
  return { db, log };
}
const open = async () => { const d = new MikrotikDriver(); assert.equal(await d.detect('192.168.88.1'), true); await d.login('192.168.88.1', '', 'pw'); return d; };

test('MikroTik: دخول وقراءة — الأجهزة والنت والسرعة والحرارة، وبدون إشارة لو ما فيه شريحة', async () => {
  router(); const d = await open();
  assert.equal(d.name, 'MikroTik hAP ax2'); assert.equal(d.getSignal, undefined);
  assert.deepEqual(await d.getDevices(), [{ mac: MACS[0], ip: '192.168.88.10', name: 'phone' }]);
  assert.deepEqual(await d.getUplink(), { access: 'Ethernet', connected: true, wanIp: '192.168.8.50', upstream: '192.168.8.1' });
  const t = await d.getTraffic(); assert.equal(t.downBytesPerSec, 1e6); assert.equal(t.connectedSecs, 788645);
  assert.deepEqual((await d.getTemps()).map((x: any) => x.c), [51]);
  assert.equal((await d.getLabs())[0].kind, 'info');
});
test('MikroTik: رسائل الدخول — كلمة غلط · نظام قديم · https لو http مقفول', async () => {
  router(); await assert.rejects(new MikrotikDriver().login('192.168.88.1', 'admin', 'x'), /كلمة المرور غلط/);
  router({ v6: true }); await assert.rejects(new MikrotikDriver().login('192.168.88.1', 'admin', 'pw'), /أقدم من 7\.9/);
  assert.equal(P.mtPageVersion('<h1>RouterOS v6.48.6</h1>'), '6.48.6'); assert.equal(P.mtPageVersion('<h1>RouterOS <b>v7.8</b></h1>'), '7.8'); assert.equal(P.mtPageVersion('<title>RouterOS</title>'), undefined);
  router({ https: true }); const d = new MikrotikDriver(); await d.login('192.168.88.1', 'admin', 'pw'); assert.equal((d as any).scheme, 'https');
});
test('MikroTik بشريحة: 4G + 5G من monitor', async () => {
  router({ lte: true }); const d = await open(), g = await d.getSignal();
  assert.equal(g.network, '5G NSA'); assert.equal(g.band, 'B3'); assert.equal(g.pci, '480'); assert.equal(g.earfcn, '1300'); assert.equal(g.rsrp, -97);
  assert.equal(g.nrBand, 'n78'); assert.equal(g.nrArfcn, '636768'); assert.equal(g.nrRsrp, -90);
  assert.deepEqual(await d.getNetworkInfo(), { operator: 'STC', mode: '5G NSA', connected: true });
});
test('MikroTik: الحظر قاعدة وحدة فوق FastTrack، والفك يشيل قاعدتنا بس', async () => {
  const { db } = router(); const d = await open(), n = db['ip/firewall/filter'].length;
  await d.blockDevice(MACS[0], true, 'phone "x"; :put 1'); await d.blockDevice(MACS[0], true);
  const f = db['ip/firewall/filter']; assert.equal(f.length, n + 1);
  assert.equal(f[1].action, 'drop'); assert.equal(f[1]['src-mac-address'], MACS[0]); assert.equal(f[2].action, 'fasttrack-connection'); assert.ok(!/[";:]/.test(f[1].comment));
  assert.equal((await d.getDevices()).length, 0); assert.equal((await d.getBlockedDevices())[0].mac, MACS[0]);
  await d.blockDevice(MACS[0], false); assert.equal(f.length, n); assert.equal(db['ipv6/firewall/filter'].length, 0);
});
test('MikroTik: تحديد السرعة — رفع/تنزيل، يستثني الجهاز من FastTrack ويثبّت عنوانه، والإزالة نظيفة', async () => {
  const { db } = router(); const d = await open(), n = db['ip/firewall/filter'].length;
  await d.setSpeedLimit(MACS[0], { downKbps: 5000, upKbps: 1000 });
  assert.equal(db['queue/simple'][0]['max-limit'], '1000k/5000k'); assert.equal(db['queue/simple'][0].target, '192.168.88.10/32');
  assert.equal(db['ip/dhcp-server/lease'][0].dynamic, 'false');
  const f = db['ip/firewall/filter']; assert.equal(f.length, n + 2); assert.ok(f.findIndex(x => x.action === 'fasttrack-connection') > f.findIndex(x => x['dst-address'] === '192.168.88.10'));
  db['queue/simple'][0]['max-limit'] = '1000000/5000000';   // الراوتر يرجّعها بالبت
  assert.deepEqual(await d.getSpeedLimit(MACS[0]), { downKbps: 5000, upKbps: 1000 });
  await d.setSpeedLimit(MACS[0], { downKbps: 0, upKbps: 0 }); assert.equal(db['queue/simple'].length, 0); assert.equal(f.length, n);
  await assert.rejects(d.setSpeedLimit('AA:BB:CC:00:00:99', { downKbps: 1, upKbps: 1 }), /مو في قائمة/); assert.equal(f.length, n);
});
test('MikroTik: مركز التحكم — الشبكات و UPnP، وملف مشترك ما نكتب عليه', async () => {
  const { db, log } = router(); const d = await open(), ex = await d.getExtras();
  assert.deepEqual(ex.bands, [{ band: '2.4', on: true }, { band: '5', on: true }]); assert.equal(ex.upnp, false); assert.equal(ex.wifiNets.length, 2);
  await d.setUpnp(true); assert.equal((await d.getExtras()).upnp, true);
  await d.setBandOn('2.4', false); assert.equal(db['interface/wifi'][1].disabled, 'true'); assert.equal(db['interface/wifi'][0].disabled, 'false');
  await d.setWifiNames([{ index: 'wifi*W1', name: 'New' }], 'newpass99'); assert.equal(db['interface/wifi'][0]['configuration.ssid'], 'New'); assert.equal(db['interface/wifi'][0]['security.passphrase'], 'newpass99');
  db['interface/wifi'][0].security = 'sec1'; const w = log.filter(x => x.startsWith('PATCH')).length;
  await assert.rejects(d.setWifiNames([{ index: 'wifi*W1', name: 'N2' }], 'newpass99'), /WinBox/); assert.equal(log.filter(x => x.startsWith('PATCH')).length, w);
});
test('MikroTik: مدة التشغيل والصفحة', () => { assert.equal(P.mtSecs('5m10ms'), 300); assert.equal(P.mtIsPage('<title>ZTE</title>'), false); });
