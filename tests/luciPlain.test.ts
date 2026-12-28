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
/** OpenWrt حديث بدون شريحة (KT/LG المعدّلة) — ubus بنفس شكل LuCI */
const { LuciDriver } = require('../src/drivers/luci/index');
const MAC = 'AA:BB:CC:00:00:01';
function router(o: { proto?: string; ap?: boolean } = {}) {
  const st: any = { staged: null, confirmed: 0, log: [] as string[], rules: {} as Record<string, any>, rb: null as any,
    wl: { radio0: { band: '2g', channel: 'auto' }, radio1: { band: '5g', channel: '36' }, w0: { ssid: 'Home2', key: 'oldpass1' }, w1: { ssid: 'Home5', key: 'oldpass1' } } as Record<string, any> };
  (globalThis as any).fetch = async (url: string, init: any = {}) => {
    const u = new URL(url);
    if (u.pathname !== '/ubus') return init.method === 'POST' ? reply(200, '<title>KT - LuCI</title>{"ubuspath":"/ubus/","sessionid":"' + 'a'.repeat(32) + '"}', url) : reply(200, '<input name="luci_username" value="root"><input name="luci_password">', url);
    const [, obj, m, p] = JSON.parse(init.body).params; st.log.push(`${obj}.${m}`);
    const ok = (x: any) => reply(200, { jsonrpc: '2.0', id: 1, result: x === undefined ? [0] : [0, x] }), no = (c = 4) => reply(200, { jsonrpc: '2.0', id: 1, result: [c] });
    const net = (radio: string, sec: string, ifname: string) => ({ disabled: st.wl[radio].disabled === '1', config: { ...st.wl[radio] }, interfaces: [{ section: sec, ifname, config: { mode: 'ap', ssid: st.wl[sec].ssid, encryption: 'psk2' } }] });
    switch (`${obj}.${m}`) {
      case 'network.interface.dump': return ok({ interface: [{ interface: 'lan', up: true, proto: 'static', l3_device: 'br-lan' }, { interface: 'wan', up: true, proto: o.proto ?? 'dhcp', l3_device: 'eth0', uptime: 500, 'ipv4-address': [{ address: '192.168.8.20' }], 'dns-server': ['1.1.1.1'], route: [{ target: '0.0.0.0', mask: 0, nexthop: '192.168.8.1' }] }] });
      case 'system.board': return ok({ model: 'KT GiGA WiFi KM08-708H', system: 'MediaTek MT7621', release: { version: '24.10', description: 'OpenWrt 24.10' } });
      case 'system.info': return ok({ uptime: 3725 });
      case 'network.device.status': return ok({ statistics: { rx_bytes: 1000, tx_bytes: 100 } });
      case 'luci-rpc.getDHCPLeases': return ok({ dhcp_leases: [{ macaddr: MAC.toLowerCase(), hostname: 'phone', ipaddr: '192.168.1.5' }] });
      case 'luci-rpc.getHostHints': return ok({ 'AA:BB:CC:00:00:02': { name: 'tv', ipaddrs: ['192.168.1.6'] } });
      case 'luci-rpc.getWirelessDevices': return ok({ radio0: net('radio0', 'w0', 'phy0-ap0'), radio1: net('radio1', 'w1', 'phy1-ap0') });
      case 'iwinfo.assoclist': return ok({ results: p.device === 'phy1-ap0' ? [{ mac: 'AA:BB:CC:00:00:02' }] : [] });
      case 'iwinfo.freqlist': return ok({ results: (p.device === 'radio0' ? [1, 6, 11] : [36, 149]).map(c => ({ channel: c, restricted: false })) });
      case 'uci.get': return p.config === 'firewall' ? ok({ values: { z1: { '.type': 'zone', name: 'lan' }, ...(o.ap ? {} : { z2: { '.type': 'zone', name: 'wan' } }), ...st.rules } }) : no();
      case 'uci.set': st.staged = [...(st.staged ?? []), () => Object.assign(st.wl[p.section], p.values)]; return ok(undefined);
      case 'uci.add': st.staged = [() => { st.rules.r9 = { '.type': p.type, ...p.values }; }]; return ok({ section: 'r9' });
      case 'uci.delete': st.staged = [() => { delete st.rules[p.section]; }]; return ok(undefined);
      case 'uci.apply': st.staged?.forEach((f: any) => f()); st.staged = null; st.rb = p.rollback; return ok(undefined);
      case 'uci.confirm': st.confirmed++; return ok(undefined);
    }
    return no();
  };
  return st;
}
const open = async () => { const d = new LuciDriver(); await d.login('192.168.1.1', 'root', 'pw'); return d; };

test('OpenWrt بدون شريحة: يطلع راوتر واي فاي (بدون إشارة) + النت والأجهزة من DHCP والواي فاي', async () => {
  router(); const d = await open();
  assert.equal(d.name, 'KT GiGA WiFi KM08-708H (OpenWrt)');
  for (const k of ['getSignal', 'setBand', 'lockCell', 'getBandConfig', 'readLockState']) assert.equal(d[k], undefined, k);
  assert.deepEqual(await d.getUplink(), { access: 'Ethernet', connected: true, wanIp: '192.168.8.20', upstream: '192.168.8.1' });
  assert.deepEqual(await d.getDevices(), [{ mac: MAC, ip: '192.168.1.5', name: 'phone' }, { mac: 'AA:BB:CC:00:00:02', ip: '192.168.1.6', name: 'tv' }]);
  const ex = await d.getExtras(); assert.equal(ex.uptime, '1:02:05'); assert.equal(ex.wifiNets.length, 2);
  await d.login('192.168.1.1', 'root', 'pw'); assert.equal(d.getSignal, undefined, 'تجديد الجلسة يبقيه بدون شريحة');
});
test('OpenWrt بمودم (qmi): ما نلمس شي — يبقى راوتر شريحة', async () => {
  router({ proto: 'qmi' }); const d = await open(); assert.equal(typeof d.getSignal, 'function'); assert.equal(d.blockDevice, undefined);
  router(); await d.login('192.168.1.1', 'root', 'pw'); assert.equal(d.getSignal, undefined);
  router({ proto: 'qmi' }); await d.login('192.168.1.1', 'root', 'pw'); assert.equal(typeof d.getSignal, 'function'); assert.deepEqual(d.capabilities, ['signal', 'cells', 'bandLock']);
});
test('OpenWrt: الحظر بقاعدة Bandly مع رجوع تلقائي وتأكيد، والفك يشيلها', async () => {
  const st = router(); const d = await open();
  await d.blockDevice(MAC, true); assert.equal(st.rb, true); assert.equal(st.confirmed, 1); assert.equal(st.rules.r9.target, 'REJECT'); assert.deepEqual(st.rules.r9.src_mac, [MAC]);
  assert.equal((await d.getBlockedDevices())[0].mac, MAC); assert.equal((await d.getDevices()).some((x: any) => x.mac === MAC), false);
  await d.blockDevice(MAC, false); assert.deepEqual(st.rules, {});
  router({ ap: true }); assert.equal((await open()).blockDevice, undefined, 'نقطة وصول بدون wan ← بدون حظر');
});
test('OpenWrt: الواي فاي — الاسم والكلمة والقناة وإطفاء الشبكة', async () => {
  const st = router(); const d = await open();
  await d.setWifiNames([{ index: 'w1', name: 'New5' }], 'newpass99'); assert.equal(st.wl.w1.ssid, 'New5'); assert.equal(st.wl.w1.key, 'newpass99'); assert.equal(st.wl.w0.key, 'oldpass1'); assert.equal(st.rb, false);
  assert.deepEqual((await d.getWifiRadios()).map((r: any) => [r.band, r.channel]), [['2.4', '0'], ['5', '36']]);
  await d.setWifiChannel('2.4', '6'); assert.equal(st.wl.radio0.channel, '6'); await d.setWifiChannel('2.4', '0'); assert.equal(st.wl.radio0.channel, 'auto'); await assert.rejects(d.setWifiChannel('5', '13'), /مو في قائمة/);
  await d.setBandOn('2.4', false); assert.equal(st.wl.radio0.disabled, '1'); assert.equal((await d.getExtras()).bands[0].on, false);
});
