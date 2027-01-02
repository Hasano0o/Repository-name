/** TP-Link Archer AX/BE/C6 — راوتر محاكى بنفس تشفير صفحة BE3600 (٣٠ ديسمبر) */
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
const nc = require('crypto');
const P = require('../src/drivers/tpax/parse');
const { TplinkAxDriver } = require('../src/drivers/tpax/index');
const { TplinkDecoDriver } = require('../src/drivers/deco/index');

const hex = (b: string) => Buffer.from(b, 'base64url').toString('hex');
/** node نفسه يفك — تأكيد مستقل عن كودنا */
function rsa(bits: number) {
  const { privateKey } = nc.generateKeyPairSync('rsa', { modulusLength: bits });
  const jwk = privateKey.export({ format: 'jwk' }), w = bits / 8;
  const n = BigInt('0x' + hex(jwk.n)), d = BigInt('0x' + hex(jwk.d));
  const v15 = (h: string) => {
    let base = BigInt('0x' + h) % n, e = d, r = 1n;
    while (e > 0n) { if (e & 1n) r = (r * base) % n; base = (base * base) % n; e >>= 1n; }
    const b = Buffer.from(r.toString(16).padStart(w * 2, '0'), 'hex');
    if (b[0] !== 0 || b[1] !== 2) throw new Error('padding');
    return b.subarray(b.indexOf(0, 2) + 1).toString();
  };
  const oaep = (h: string) => nc.privateDecrypt({ key: privateKey, padding: nc.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha1' }, Buffer.from(h, 'hex')).toString();
  const open = (h: string, pad: 'v15' | 'oaep' = 'v15') => (h.match(new RegExp(`.{${w * 2}}`, 'g')) ?? []).map(pad === 'v15' ? v15 : oaep).join('');
  return { pub: [hex(jwk.n).padStart(w * 2, '0'), '010001'], open };
}
const PWK = rsa(1024), SGK = rsa(512);
const ALL = {
  wan_ipv4_ipaddr: '192.168.1.20', wan_ipv4_gateway: '192.168.1.1', lan_macaddr: 'AA-BB-CC-00-00-01',
  access_devices_wired: [{ wire_type: 'wired', macaddr: 'AA-BB-CC-00-00-02', ipaddr: '192.168.0.10', hostname: 'PC' }],
  access_devices_wireless_host: [{ wire_type: '5G', macaddr: 'AA-BB-CC-00-00-03', ipaddr: '192.168.0.11', hostname: 'Phone' }, { wire_type: '2.4G', macaddr: 'AA-BB-CC-00-00-04', ipaddr: '0.0.0.0', hostname: 'UNKNOWN' }],
};
type Mode = 'plain' | 'classic' | 'gdpr' | 'sg';
const CERT: Record<Mode, string[] | null> = { plain: ['FCC'], classic: null, gdpr: ['EU CE RED'], sg: ['SG CLS L1 STAGE2'] };
const sha = (a: string, t: string) => nc.createHash(a).update(t).digest('hex');

function router(o: { mode?: Mode; cert?: string[] | null; page?: string; https?: boolean; loginErr?: any; all?: any; set?: Record<string, any> } = {}) {
  const mode: Mode = o.mode ?? 'classic', pw = 'Secret#1', seq = 700;
  const cert = o.cert === undefined ? CERT[mode] : o.cert;
  const st = { logins: 0, wrong: 0, stok: '', key: '', iv: '', ops: [] as string[], wrote: [] as string[] };
  const aes = (enc: boolean, t: string) => {
    const c = enc ? nc.createCipheriv('aes-128-cbc', st.key, st.iv) : nc.createDecipheriv('aes-128-cbc', st.key, st.iv);
    return enc ? c.update(t, 'utf8', 'base64') + c.final('base64') : c.update(t, 'base64', 'utf8') + c.final('utf8');
  };
  const res = (status: number, b: unknown) => ({ ok: status < 400, status, headers: { get: () => null }, url: '', text: async () => (typeof b === 'string' ? b : JSON.stringify(b)) } as any);
  const say = (j: any) => res(200, mode === 'plain' ? j : { data: aes(true, JSON.stringify(j)) });
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    if (o.https && u.protocol === 'http:' && u.pathname !== '/') throw new Error('refused');
    if (u.pathname === '/') return res(200, o.page ?? '<meta http-equiv="refresh" content="0; URL=/webpages/index.html" />');
    if (u.pathname === '/webpages/index.html') return res(200, '<meta name="version" content="AX23v2_1.13.0_x">');
    const m = /^\/cgi-bin\/luci\/;stok=([^/]*)\/(.+)$/.exec(u.pathname + u.search);
    if (!m) return res(404, '');
    const [, stok, path] = m;
    if (path === 'login?form=keys') return res(200, { success: true, data: { password: PWK.pub, mode: 'router' } });
    if (path === 'login?form=auth') return res(200, { success: true, data: { key: SGK.pub, seq } });
    if (path === 'device_config?form=config') return cert ? res(200, { success: true, data: { certification: cert } }) : res(404, '');
    const login = path === 'login?form=login';
    const f = new URLSearchParams(init.body);
    let body = init.body as string;
    if (mode === 'plain') { if (f.get('sign')) return res(200, { success: false, errorcode: 'no such callback' }); }
    else {
      const data = f.get('data'), sign = f.get('sign');
      if (!data || !sign) return res(200, { success: false, errorcode: 'no such callback' });
      if (login) {
        let q: URLSearchParams;
        try { q = new URLSearchParams(SGK.open(sign, mode === 'sg' ? 'oaep' : 'v15')); } catch { return res(403, ''); }
        st.key = q.get('k')!; st.iv = q.get('i')!;
        body = aes(false, data);
        const typed = PWK.open(new URLSearchParams(body).get('password')!);
        if (q.get('h') !== sha(mode === 'classic' ? 'md5' : 'sha256', 'admin' + typed)) return res(403, '');
        assert.equal(Number(q.get('s')), seq + data.length);
      } else {
        body = aes(false, data);
        const h = mode === 'classic' ? sha('md5', 'admin' + pw) : mode === 'gdpr' ? sha('sha256', 'admin' + pw) : sha('sha256', data);
        const t = `h=${h}&s=${seq + data.length}`;
        if (mode === 'classic') assert.equal(SGK.open(sign), t);
        else assert.equal(sign, (t.match(/.{1,53}/g) ?? []).map(c => nc.createHmac('sha256', `k=${st.key}&i=${st.iv}`).update(c).digest('hex')).join(''));
      }
    }
    const b = new URLSearchParams(body);
    st.ops.push(b.get('operation')!);
    if (login) {
      st.logins++;
      if (o.loginErr) return say(o.loginErr);
      if (PWK.open(b.get('password')!) !== pw) { st.wrong++; return say({ success: false, errorcode: 'login failed', data: { failureCount: 1, attemptsAllowed: 9 } }); }
      st.stok = nc.randomBytes(8).toString('hex');
      return say({ success: true, data: { stok: st.stok } });
    }
    if (stok !== st.stok) return res(403, '');
    if (path === 'admin/status?form=all') return say({ success: true, data: { ...ALL, ...o.all } });
    const cur = o.set?.[path];
    if (cur && b.get('operation') === 'write') { b.forEach((v, k) => { if (k !== 'operation') cur[k] = v; }); st.wrote.push(body); return say({ success: true, data: cur }); }
    if (cur) return say({ success: true, data: cur });
    if (path === 'admin/firmware?form=upgrade') return say({ success: true, data: { model: 'Archer AX23', hardware_version: 'Archer AX23 v2', firmware_version: '1.13.0' } });
    return say({ success: false, errorcode: 'x' });
  };
  return st;
}

let ipN = 10;
for (const mode of ['plain', 'classic', 'gdpr', 'sg'] as Mode[]) {
  test(`${mode}: التعرّف والدخول والقراءة`, async () => {
    const st = router({ mode }), host = `192.168.0.${ipN++}`, d = new TplinkAxDriver();
    assert.equal(await d.detect(host), true);
    assert.equal(d.name, 'TP-Link Archer AX23');
    await d.login(host, 'admin', 'Secret#1');
    assert.deepEqual(await d.getDevices(), [
      { mac: 'AA:BB:CC:00:00:02', ip: '192.168.0.10', name: 'PC', wifi: 'wired' },
      { mac: 'AA:BB:CC:00:00:03', ip: '192.168.0.11', name: 'Phone', wifi: '5' },
      { mac: 'AA:BB:CC:00:00:04', ip: undefined, name: undefined, wifi: '2.4' }]);
    assert.deepEqual(await d.getUplink(), { access: 'Ethernet', connected: true, wanIp: '192.168.1.20', upstream: '192.168.1.1' });
    assert.equal((await d.getDeviceDetails()).software, '1.13.0');
    assert.equal(st.logins, 1);
    assert.ok(st.ops.every(x => x === 'login' || x === 'read'), 'قراءة بس');
    const d2 = new TplinkAxDriver();
    await d2.login(host, 'admin', 'Secret#1');
    assert.equal(st.logins, 1, 'نفس الجلسة');
    st.stok = 'other'; // Tether طلّعنا
    assert.equal((await d2.getDevices()).length, 3);
    assert.equal(st.logins, 2);
  });
  test(`${mode}: كلمة غلط ← محاولة وحدة وما تنعاد`, async () => {
    const st = router({ mode }), host = `192.168.0.${ipN++}`;
    await assert.rejects(new TplinkAxDriver().login(host, 'admin', 'nope'), /كلمة المرور غلط.*باقي 9/);
    assert.equal(st.wrong, 1);
    await assert.rejects(new TplinkAxDriver().login(host, 'admin', 'nope'), /رفضها الراوتر قبل/);
    assert.equal(st.logins, 1);
  });
}

test('شهادة ما تطابق الصيغة ← ينتقل للصيغة الصح بدون ما يحسب كلمة غلط', async () => {
  for (const [mode, cert] of [['sg', ['FCC']], ['classic', ['FCC']], ['sg', null], ['plain', ['EU CE RED']]] as [Mode, string[] | null][]) {
    const st = router({ mode, cert }), d = new TplinkAxDriver();
    await d.login(`192.168.0.${ipN++}`, 'admin', 'Secret#1');
    assert.equal((await d.getDevices()).length, 3);
    assert.equal(st.wrong, 0);
  }
});
test('https بس ← فورم عادي', async () => {
  router({ mode: 'plain', cert: ['EU CE RED'], https: true });
  const d = new TplinkAxDriver(), host = `192.168.0.${ipN++}`;
  assert.equal(await d.detect(host), true);
  await d.login(host, 'admin', 'Secret#1');
  assert.equal((await d.getDevices()).length, 3);
});
test('مقفول / أحد داخل ← رسالة واضحة، والكلمة ما تنحسب غلط', async () => {
  const host = `192.168.0.${ipN++}`;
  router({ loginErr: { success: false, errorcode: 'exceeded max attempts', data: { attemptsAllowed: 0 } } });
  await assert.rejects(new TplinkAxDriver().login(host, 'admin', 'Secret#1'), /قفل الدخول مؤقتاً/);
  router({ loginErr: { success: false, errorcode: 'user conflict' } });
  await assert.rejects(new TplinkAxDriver().login(host, 'admin', 'Secret#1'), /جهاز ثاني/);
  router();
  await new TplinkAxDriver().login(host, 'admin', 'Secret#1');
});
test('التعرّف: صفحة قصيرة مجهولة بالمفتاح، وما يتلخبط مع Deco ولا مع راوتر ثاني', async () => {
  router({ page: '<html>' + ' '.repeat(1440) + '</html>' });
  assert.equal(await new TplinkAxDriver().detect('192.168.0.1'), true);
  assert.equal(await new TplinkDecoDriver().detect('192.168.0.1'), false);
  (globalThis as any).fetch = async (u: string) => ({ ok: true, status: 200, headers: { get: () => null }, url: u, text: async () => '<html>ZTE</html>' } as any);
  assert.equal(await new TplinkAxDriver().detect('192.168.0.1'), false);
});
test('نقطة وصول بدون WAN ما تنعرض مفصولة', () => {
  assert.equal(P.axUplink({ lan_ipv4_ipaddr: '192.168.0.2' }), null);
  assert.equal(P.axUplink({ wan_ipv4_ipaddr: '0.0.0.0' }).connected, false);
});

/* ═══ ٣ يناير — AX12: مركز التحكم وجمع الصفحات ═══ */
const AX12 = { wireless_2g_enable: 'on', wireless_2g_disabled_all: 'off', wireless_2g_channel: 'auto', wireless_5g_enable: 'off', wireless_5g_disabled_all: 'on', wireless_5g_channel: 'auto' };
const SET = () => ({
  'admin/upnp?form=enable': { enable: 'on' } as any,
  'admin/upnp?form=service': [{ name: 'PS5', ipaddr: '192.168.0.9', external_port: 9308, internal_port: 9308, protocol: 'UDP' }] as any,
  'admin/ledgeneral?form=setting': { enable: 'on' } as any,
  'admin/ledpm?form=setting': { enable: 'off', time_start: '22:00', time_end: '06:00', ledpm_support: 'yes' } as any,
});

test('AX12: مركز التحكم يقرأ ويكتب بصيغة صفحة الراوتر بالضبط', async () => {
  const st = router({ mode: 'sg', all: AX12, set: SET() }), d = new TplinkAxDriver();
  await d.login(`192.168.0.${ipN++}`, 'admin', 'Secret#1');
  const x = await d.getExtras();
  assert.deepEqual(x, {
    bands: [{ band: '2.4', on: true }, { band: '5', on: false }], bandsReadOnly: true, upnp: true,
    upnpMaps: [{ app: 'PS5', ip: '192.168.0.9', port: '9308', proto: 'UDP' }], led: true, ledNight: { on: false, start: '22:00', end: '06:00' },
  });
  assert.deepEqual(await d.getWifiRadios(), [{ band: '2.4', channel: '0', writable: false }]);
  await d.setUpnp(false); await d.setLed(false); await d.setLedNight(true, '23:00', '07:00');
  assert.deepEqual(st.wrote, ['operation=write&enable=off', 'operation=write&enable=off', 'operation=write&enable=on&time_start=23%3A00&time_end=07%3A00&ledpm_support=yes']);
  const y = await d.getExtras();
  assert.equal(y.upnp, false); assert.equal(y.led, false); assert.equal(y.ledNight.on, true);
  assert.equal(st.logins, 1);
});

test('صفحة مو موجودة في الموديل ← بدون دخول جديد وبدون كتابة؛ الجلسة راحت ← دخول جديد ثم الكتابة مرة', async () => {
  const st = router({ mode: 'gdpr', all: AX12 }), d = new TplinkAxDriver();
  await d.login(`192.168.0.${ipN++}`, 'admin', 'Secret#1');
  assert.equal((await d.getExtras()).upnp, undefined);
  await assert.rejects(d.setUpnp(true), /ما رد على القراءة/);
  assert.equal(st.logins, 1); assert.equal(st.wrote.length, 0);
  const st2 = router({ mode: 'gdpr', set: SET() }), d2 = new TplinkAxDriver();
  await d2.login(`192.168.0.${ipN++}`, 'admin', 'Secret#1');
  st2.stok = 'other';
  await d2.setLed(false);
  assert.equal(st2.logins, 2); assert.equal(st2.wrote.length, 1);
});

test('صفحات بعد الدخول: تنحسب حقيقية، والشهادة بدون جلسة، وملفات الواجهة تنسحب والأوامر لا', async () => {
  const st = router({ mode: 'sg', all: { ...AX12, wireless_2g_ssid: 'HOME' }, set: SET() }), d = new TplinkAxDriver();
  await d.login(`192.168.0.${ipN++}`, 'admin', 'Secret#1');
  const files = [];
  for (const p of d.afterLoginPages()) files.push({ p, t: (await d.fetchAuthPage(p)).text });
  assert.equal(st.logins, 1, 'الفورمات الناقصة ما تعيد الدخول');
  assert.ok(require('../src/utils/dumpQuality').judgeDump(files).ok);
  assert.match(files.find(f => /device_config/.test(f.p))!.t, /STAGE2/);
  assert.ok(!files.some(f => f.t.includes('HOME')), 'اسم الشبكة مخفي');
  assert.ok(st.ops.every(x => ['login', 'read', 'load', 'loadDevice'].includes(x)), 'قراءة بس');
  assert.equal((await d.fetchAuthPage('/webpages/index.html')).ok, true);
  for (const p of ['/cgi-bin/luci/;stok=/admin/system?form=reboot', '/webpages/../cgi-bin/x', '/logout']) assert.equal((await d.fetchAuthPage(p)).status, 404, p);
});

test('السرعة الحية: من فرق الاستهلاك، ما تعتمد على وحدة السرعة', () => {
  const row = (down: number, up: number, used: number, mac = 'AA-BB-CC-00-00-03') => ({ mac, downloadSpeed: down, uploadSpeed: up, trafficUsage: used });
  const a = P.axLoad([row(0, 0, 1000), row(0, 0, 500, 'AA-BB-CC-00-00-04')], 0);
  const b = P.axLoad([row(300, 100, 401000), row(0, 0, 500, 'AA-BB-CC-00-00-04'), row(0, 0, 9e9, 'AA-BB-CC-00-00-05')], 4000);
  assert.deepEqual(P.axRate(a, b), { down: 75000, up: 25000 });
  assert.equal(P.axRate(b, { ...b, at: 8000 }), null);
  assert.equal(P.axLoad([row(0, 0, 0)], 0), null, 'كلها أصفار = الراوتر ما يعطيها');
  assert.equal(P.axLoad({}, 0), null);
});

test('getTraffic: أول قراءة أساس، والثانية تطلع السرعة ومدة الاتصال', async () => {
  const set: any = { 'admin/smart_network?form=game_accelerator': [{ mac: 'AA-BB-CC-00-00-03', downloadSpeed: 9, uploadSpeed: 1, trafficUsage: 1000 }] };
  const st = router({ mode: 'sg', all: { wan_ipv4_uptime: 569787 }, set }), d = new TplinkAxDriver();
  await d.login(`192.168.0.${ipN++}`, 'admin', 'Secret#1');
  const real = Date.now; let t = real();
  Date.now = () => t;
  try {
    await assert.rejects(d.getTraffic(), /القراءة الجاية/);
    t += 4000; set['admin/smart_network?form=game_accelerator'][0].trafficUsage += 4_000_000;
    const x = await d.getTraffic();
    assert.equal(Math.round(x.downBytesPerSec), 900000); assert.equal(Math.round(x.upBytesPerSec), 100000); assert.equal(x.connectedSecs, 569787);
    t += 3000; assert.equal(Math.round((await d.getTraffic()).downBytesPerSec), 900000, 'العدّاد ما تحرّك ← آخر قيمة');
    t += 30000; assert.equal((await d.getTraffic()).downBytesPerSec, 0);
  } finally { Date.now = real; }
  assert.equal(st.logins, 1);
});
