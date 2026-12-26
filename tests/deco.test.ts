/** TP-Link Deco (BE65 / X50-5G) — راوتر محاكى بنفس تشفير tpEncrypt.js من صفحة العضو (٢٦ ديسمبر) */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
declare const process: any;
const Module = require('module');
const origLoad = Module._load;
const store = new Map<string, string>();
Module._load = function (req: string, ...rest: unknown[]) {
  if (req === '@react-native-async-storage/async-storage') {
    return { default: { getItem: async (k: string) => store.get(k) ?? null, setItem: async (k: string, v: string) => { store.set(k, v); }, removeItem: async (k: string) => { store.delete(k); } } };
  }
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;
const nc = require('node:crypto');
const P = require('../src/drivers/deco/parse');
const { TplinkDecoDriver } = require('../src/drivers/deco/index');

const hex = (b: string) => Buffer.from(b, 'base64url').toString('hex');
function rsa(bits: number) {
  const { privateKey } = nc.generateKeyPairSync('rsa', { modulusLength: bits });
  const jwk = privateKey.export({ format: 'jwk' });
  const n = BigInt('0x' + hex(jwk.n)), d = BigInt('0x' + hex(jwk.d)), w = bits / 8;
  const open = (h: string) => {
    let out = '';
    for (let i = 0; i < h.length; i += w * 2) {
      let base = BigInt('0x' + h.slice(i, i + w * 2)) % n, e = d, r = 1n;
      while (e > 0n) { if (e & 1n) r = (r * base) % n; base = (base * base) % n; e >>= 1n; }
      const b = Buffer.from(r.toString(16).padStart(w * 2, '0'), 'hex');
      assert.equal(b[0], 0); assert.equal(b[1], 2);
      out += b.subarray(b.indexOf(0, 2) + 1).toString();
    }
    return out;
  };
  return { pub: [hex(jwk.n).padStart(w * 2, '0'), '010001'], open };
}
const PWK = rsa(1024), SGK = rsa(512);
const DEVS = { device_list: [
  { role: 'slave', nickname: 'kitchen', group_status: 'connected', inet_status: 'online', signal_level: { band2_4: '3', band5: '2' }, device_model: 'BE65' },
  { role: 'master', nickname: 'bedroom', group_status: 'connected', inet_status: 'online', device_model: 'BE65', hardware_ver: '1.0', software_ver: '1.2.3', mac: 'AA-00-00-00-00-09' }] };
const CL = { client_list: [
  { mac: 'cf-51-c9-04-e1-02', up_speed: 17, down_speed: 3, online: true, ip: '192.168.68.101', name: 'd2lyZWxlc3Mx' },
  { mac: '92-28-a8-b7-d5-e6', up_speed: 5, down_speed: 5, online: false, ip: '192.168.68.102', name: 'eA==' },
  { mac: '', online: true, ip: 'UNKNOWN', name: 'eA==' }] };
const WAN = { wan: { ip_info: { ip: '192.168.1.11', gateway: '192.168.1.1' }, dial_type: 'dynamic_ip' } };

function router(o: { pw?: string; cpe?: any; archer?: boolean } = {}) {
  const pw = o.pw ?? 'Secret#1', seq = 5000;
  const st = { logins: 0, stok: '', key: '', iv: '' };
  const aes = (enc: boolean, t: string) => {
    const c = enc ? nc.createCipheriv('aes-128-cbc', st.key, st.iv) : nc.createDecipheriv('aes-128-cbc', st.key, st.iv);
    return enc ? c.update(t, 'utf8', 'base64') + c.final('base64') : c.update(t, 'base64', 'utf8') + c.final('utf8');
  };
  const res = (status: number, b: unknown) => ({ ok: status < 400, status, headers: { get: () => null }, url: '', text: async () => (typeof b === 'string' ? b : JSON.stringify(b)) } as any);
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    if (u.pathname === '/') return res(200, '<meta http-equiv="refresh" content="0; URL=/webpages/index.html" />');
    const m = /^\/cgi-bin\/luci\/;stok=([^/]*)\/(.+)$/.exec(u.pathname + u.search);
    if (!m) return res(404, '');
    const [, stok, path] = m;
    if (path === P.DECO_PATH.keys) return res(200, o.archer ? { success: true, data: { password: PWK.pub } } : { error_code: 0, result: { username: '', password: PWK.pub } });
    if (path === P.DECO_PATH.auth) return res(200, { error_code: 0, result: { key: SGK.pub, seq } });
    const f = new URLSearchParams(init.body), data = f.get('data')!, sign = SGK.open(f.get('sign')!);
    const q = new URLSearchParams(sign);
    assert.equal(Number(q.get('s')), seq + data.length);
    assert.equal(q.get('h'), nc.createHash('md5').update('admin' + (path === P.DECO_PATH.login ? lastPw.v : pw)).digest('hex'));
    if (path === P.DECO_PATH.login) {
      st.logins++; st.key = q.get('k')!; st.iv = q.get('i')!;
      const b = JSON.parse(aes(false, data));
      assert.equal(b.operation, 'login');
      if (PWK.open(b.params.password) !== pw) return res(200, { data: aes(true, JSON.stringify({ error_code: -5002, result: { attemptsAllowed: 9 } })) });
      st.stok = nc.randomBytes(8).toString('hex');
      return res(200, { data: aes(true, JSON.stringify({ error_code: 0, result: { stok: st.stok } })) });
    }
    if (stok !== st.stok) return res(403, '');
    const b = JSON.parse(aes(false, data));
    assert.equal(b.operation, 'read');
    const R: Record<string, any> = { [P.DECO_PATH.devices]: DEVS, [P.DECO_PATH.clients]: CL, [P.DECO_PATH.wan]: WAN, [P.DECO_PATH.perf]: { cpu_usage: 0.1, mem_usage: 0.43 },
      [P.DECO_PATH.internet]: o.cpe ? { mobile_cpe: o.cpe } : {} };
    return res(200, { data: aes(true, JSON.stringify(R[path] ? { error_code: 0, result: R[path] } : { error_code: -1 })) });
  };
  return st;
}
const lastPw = { v: '' };
const login = (d: any, host: string, pw: string, opts?: any) => { lastPw.v = pw; return d.login(host, 'admin', pw, opts); };

test('BE65: التعرّف والدخول المشفّر والقراءة', async () => {
  const st = router();
  const d = new TplinkDecoDriver();
  assert.equal(await d.detect('192.168.8.1'), true);
  await login(d, '192.168.8.1', 'Secret#1');
  assert.equal(d.name, 'TP-Link Deco BE65');
  assert.equal(d.getSignal, undefined);
  assert.deepEqual(await d.getDevices(), [{ mac: 'CF:51:C9:04:E1:02', ip: '192.168.68.101', name: 'wireless1' }]);
  assert.deepEqual(await d.getTraffic(), { downBytesPerSec: 3 * 1024, upBytesPerSec: 17 * 1024, connectedSecs: 0 });
  assert.deepEqual(await d.getUplink(), { access: 'Ethernet', connected: true, wanIp: '192.168.1.11', upstream: '192.168.1.1' });
  assert.equal((await d.getDeviceDetails()).software, '1.2.3');
  const l = await d.getLabs();
  assert.deepEqual(l[0].rows, [{ label: 'bedroom · الأساسي', value: 'متصل ✓' }, { label: 'kitchen', value: 'متصل · الإشارة 3' }]);
  // نسخة ثانية ← نفس الجلسة
  const d2 = new TplinkDecoDriver();
  await login(d2, '192.168.8.1', 'Secret#1');
  assert.equal(st.logins, 1);
  assert.equal(d2.name, 'TP-Link Deco BE65');
  // تطبيق Deco طلّعنا ← دخول جديد مرة وحدة
  st.stok = 'other';
  assert.equal((await d2.getDevices()).length, 1);
  assert.equal(st.logins, 2);
  assert.ok(!/bedroom|AA-00/.test((await d2.fetchAuthPage('/_bandly/deco/device_device_list.txt')).text));
});

test('كلمة غلط: رسالة واضحة وما نعيدها', async () => {
  const st = router();
  const d = new TplinkDecoDriver();
  await assert.rejects(login(d, '192.168.68.1', 'wrong'), /كلمة المرور غلط.*باقي 9/);
  await assert.rejects(login(d, '192.168.68.1', 'wrong'), /رفضها الراوتر قبل/);
  assert.equal(st.logins, 1);
});

test('Archer بنفس شكل الصفحة ما يتعرّف كـ Deco', async () => {
  router({ archer: true });
  assert.equal(await new TplinkDecoDriver().detect('192.168.0.1'), false);
});

test('X50-5G: الإشارة تنضاف لو فيه شريحة', async () => {
  router({ cpe: { sim_status: 'ready', dial_status: 'connected', network_type: 'lte_plus', rsrp: -91, rsrq: -9, snr: 7.2, rssi: -83 } });
  const d = new TplinkDecoDriver();
  await login(d, '192.168.68.2', 'Secret#1');
  assert.deepEqual(await d.getSignal(), { network: '4G+', rsrp: -91, rsrq: -9, sinr: 7.2, rssi: -83 });
  assert.deepEqual(await d.getNetworkInfo(), { mode: '4G+', connected: true });
  assert.deepEqual(P.decoSignal({ mobile_cpe: { sim_status: 'ready', network_type: '5g_sa', rsrp: -80, rsrq: -11, snr: 12 } }), { network: '5G SA', nrRsrp: -80, nrRsrq: -11, nrSinr: 12 });
  assert.equal(P.decoSignal({ mobile_cpe: { sim_status: 'absent', rsrp: 0, snr: 0 } }).sinr, undefined);
});
