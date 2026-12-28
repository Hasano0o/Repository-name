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
/** شاومي — صفحة الدخول بنفس شكل ملف العضو (Mi Router 4C)، والردود بنفس خانات ملفات hass-miwifi (RA67) */
const nc = require('node:crypto');
const { MiwifiDriver } = require('../src/drivers/miwifi/index');
const KEY = '0123456789abcdef0123456789abcdef', MAC = 'AA:BB:CC:00:00:01';
const PAGE = `<link href="/xiaoqiang/web/css/bc.css"><script>var Encrypt = { key: '${KEY}', nonceCreat: function(){ var deviceId = '16:4b:d6:00:00:01'; } }; '/cgi-bin/luci/api/xqsystem/login'</script>`;
function router(o: { sha256?: boolean; bsd?: number } = {}) {
  const st = { logins: 0, tok: '', log: [] as string[], led: 1, wan: 1, wifi: [
    { ifname: 'wl1', channelInfo: { channel: 2, bandwidth: '20' }, encryption: 'psk2', bandwidth: '20', status: '1', ssid: 'Home2', hidden: '0', password: 'oldpass1', channel: '2', txpwr: 'max', txbf: '3' },
    { ifname: 'wl0', channelInfo: { channel: 149, bandwidth: '80' }, encryption: 'psk2', bandwidth: '0', status: '1', ssid: 'Home5', hidden: '0', password: 'oldpass1', channel: '0', txpwr: 'max', txbf: '3' }] as any[] };
  const H = (t: string) => nc.createHash(o.sha256 ? 'sha256' : 'sha1').update(t).digest('hex');
  (globalThis as any).fetch = async (url: string, init: any = {}) => {
    const u = new URL(url), f = new URLSearchParams(init.body ?? '');
    if (u.pathname === '/cgi-bin/luci/web') return reply(200, PAGE);
    if (u.pathname.endsWith('/api/xqsystem/init_info')) return reply(200, { code: 0, inited: 1, hardware: 'RA67', romversion: '3.0.34', routername: 'x', ...(o.sha256 ? { newEncryptMode: 1 } : {}) });
    if (u.pathname.endsWith('/api/xqsystem/login')) { st.logins++; const ok = f.get('password') === H(f.get('nonce') + H('pw' + KEY)) && /^0_16:4b:d6:00:00:01_\d+_\d+$/.test(f.get('nonce')!); if (ok) st.tok = 'tok' + st.logins; return reply(200, ok ? { code: 0, token: st.tok, url: '/x' } : { code: 401, msg: 'not auth' }); }
    const m = u.pathname.match(/;stok=(\w*)\/api\/(.+)/);
    if (!m) return reply(404, '');
    st.log.push(m[2]);
    if (m[1] !== st.tok) return reply(200, { code: 401, msg: 'Invalid token' });
    switch (m[2]) {
      case 'misystem/devicelist': return reply(200, { code: 0, list: [{ mac: MAC, name: 'Phone', isap: 0, online: 1, authority: { wan: st.wan }, ip: [{ ip: '192.168.31.2', active: 1 }] }, { mac: 'AA:BB:CC:00:00:09', name: 'Mesh', isap: 8, online: 1 }] });
      case 'xqsystem/set_mac_filter': assert.equal(u.searchParams.get('mac'), MAC); st.wan = Number(u.searchParams.get('wan')); return reply(200, { code: 0 });
      case 'xqnetwork/wan_info': return reply(200, { code: 0, info: { status: 1, details: { wanType: 'dhcp', ipaddr: '192.168.15.2' }, gateWay: '192.168.15.1', dnsAddrs: '8.8.8.8', ipv4: [{ ip: '192.168.15.2' }] } });
      case 'misystem/status': return reply(200, { code: 0, upTime: '3725.5', temperature: 0, wan: { downspeed: '225064', upspeed: '19276', download: '10', upload: '5' }, dev: [{ mac: MAC, devname: 'Phone', download: '10', upload: '5' }] });
      case 'misystem/led': if (u.searchParams.has('on')) st.led = Number(u.searchParams.get('on')); return reply(200, { code: 0, status: st.led });
      case 'xqnetwork/wifi_detail_all': return reply(200, { code: 0, bsd: o.bsd ?? 0, info: st.wifi });
      case 'xqnetwork/avaliable_channels': return reply(200, { code: 0, list: (u.searchParams.get('wifiIndex') === '1' ? [0, 1, 6, 11] : [0, 36, 149]).map(c => ({ c: String(c) })) });
      case 'xqnetwork/set_wifi': { const w = st.wifi[Number(f.get('wifiIndex')) - 1]; assert.equal(f.get('txpwr'), 'max'); assert.equal(u.search, ''); w.ssid = f.get('ssid'); w.password = f.get('pwd'); w.channel = f.get('channel'); w.status = f.get('on'); return reply(200, { code: 0 }); }
    }
    return reply(200, { code: 1523, msg: 'no' });
  };
  return st;
}
for (const sha256 of [false, true]) test(`شاومي: دخول ${sha256 ? 'SHA256' : 'SHA1'} بمفتاح الصفحة + القراءة`, async () => {
  router({ sha256 }); const d = new MiwifiDriver();
  assert.equal(await d.detect('192.168.31.1'), true); await d.login('192.168.31.1', '', 'pw', { fresh: true });
  assert.equal(d.name, 'Xiaomi RA67'); assert.equal((d as any).getSignal, undefined);
  assert.deepEqual(await d.getDevices(), [{ mac: MAC, ip: '192.168.31.2', name: 'Phone' }]);
  assert.deepEqual(await d.getUplink(), { access: 'Ethernet', connected: true, wanIp: '192.168.15.2', upstream: '192.168.15.1' });
  assert.equal((await d.getTraffic()).downBytesPerSec, 225064); assert.deepEqual(await d.getTemps(), []); assert.equal((await d.getDeviceUsage()).list[0].total, 15);
});
test('شاومي: كلمة غلط ما تنعاد بالخلفية، والجلسة المنتهية تتجدد لحالها', async () => {
  const st = router(); const d = new MiwifiDriver();
  await assert.rejects(d.login('192.168.31.9', '', 'bad', { fresh: true }), /كلمة المرور غلط/);
  await assert.rejects(d.login('192.168.31.9', '', 'bad'), /رفضها الراوتر قبل/); assert.equal(st.logins, 1);
  await d.login('192.168.31.9', '', 'pw'); st.tok = 'other';
  assert.equal((await d.getDevices()).length, 1); assert.equal(st.logins, 3);
});
test('شاومي: الحظر والأنوار مع تأكيد بالقراءة', async () => {
  router(); const d = new MiwifiDriver(); await d.login('192.168.31.1', '', 'pw', { fresh: true });
  await d.blockDevice(MAC.toLowerCase(), true); assert.equal((await d.getDevices()).length, 0); assert.equal((await d.getBlockedDevices())[0].mac, MAC);
  await d.blockDevice(MAC, false); assert.equal((await d.getDevices()).length, 1);
  await d.setLed(false); assert.equal((await d.getExtras()).led, false);
});
test('شاومي: الواي فاي — الباقي يبقى كما هو والقناة التلقائية ما تتثبت، والدمج الذكي ما نكتب عليه', async () => {
  const st = router(); const d = new MiwifiDriver(); await d.login('192.168.31.1', '', 'pw', { fresh: true });
  await d.setWifiNames([{ index: '2', name: 'بيتي' }]); assert.equal(st.wifi[1].ssid, 'بيتي'); assert.equal(st.wifi[1].password, 'oldpass1'); assert.equal(st.wifi[1].channel, '0'); assert.equal(st.wifi[0].ssid, 'Home2');
  await d.setWifiChannel('2.4', '6'); assert.equal(st.wifi[0].channel, '6'); await assert.rejects(d.setWifiChannel('2.4', '13'), /مو في قائمة/);
  await d.setBandOn('2.4', false); assert.equal(st.wifi[0].status, '0');
  const b = router({ bsd: 1 }); const e = new MiwifiDriver(); await e.login('192.168.31.1', '', 'pw', { fresh: true });
  await assert.rejects(e.setWifiNames([{ index: '1', name: 'x' }]), /الدمج الذكي/); assert.ok(!b.log.includes('xqnetwork/set_wifi')); assert.equal((await e.getExtras()).bands, undefined);
});
