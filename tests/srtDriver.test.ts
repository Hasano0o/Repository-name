/**
 * زين SRT858M — التشفير والدخول مطابقين لكود الراوتر نفسه (encryption.js و md5.js من ملفات «مو مدعوم؟» ينشغلون هنا في vm).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
declare const process: any;
const Module = require('module');
const origLoad = Module._load;
const asStore = new Map<string, string>();
Module._load = function (req: string, ...rest: unknown[]) {
  if (req === '@react-native-async-storage/async-storage') {
    const m = asStore; // نفس التخزين لكل require (زي الجوال)
    return { __esModule: true, default: { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); }, removeItem: async (k: string) => { m.delete(k); } } };
  }
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const P = require('../src/drivers/srt/parse');

/** كود الراوتر الأصلي — Date مثبّت عشان نقارن */
function routerJs(nowMs: number) {
  const RealDate: any = Date;
  const ctx: any = { Date: class extends RealDate { constructor(...a: any[]) { super(...(a.length ? a : [nowMs]) as []); } } };
  vm.createContext(ctx);
  for (const f of ['encryption.js', 'md5.js']) vm.runInContext(fs.readFileSync(path.join(process.cwd(), 'tests/fixtures/srt858m', f), 'utf8'), ctx);
  return ctx;
}

test('SRT858M: hex_hmac_md5 مطابق لـ md5.js', () => {
  const r = routerJs(Date.now());
  for (const v of ['admin', 'admin@5GCPE', 'P@ss w0rd!']) assert.equal(P.hmacMd5Hex('0123456789', v), r.hex_hmac_md5('0123456789', v));
  const b = JSON.parse(P.srtLoginBody('admin', 'admin@5GCPE'));
  assert.equal(b.username, r.hex_hmac_md5('0123456789', 'admin'));
  assert.equal(b.password, r.hex_hmac_md5('0123456789', 'admin@5GCPE'));
});

test('SRT858M: password_encode / password_decode مطابقين لـ encryption.js (أسرار كبيرة وصغيرة)', () => {
  const nowSec = 1794870000;
  const r = routerJs(nowSec * 1000);
  for (const [secret, ts] of [['a3f91c07', '6738f2a1'], ['ffffffff', '1'], ['12', 'abc'], ['9e3779b97f4a7c15', '6738f2a1']]) {
    const k = { secret, ts, start: nowSec - 7 };
    for (const data of ['{"keys":["mnet_sig_level"]}', '{"username":"x","password":"y"}', 'عربي ✓']) {
      const mine = P.mgEncode(data, k, nowSec);
      const theirs = r.password_encode(data, secret, ts, nowSec - 7);
      assert.equal(mine, theirs, `${secret} ${data}`);
      assert.equal(P.mgDecode(mine, secret), r.password_decode(mine, secret));
      assert.ok(P.mgDecode(mine, secret).endsWith(':' + data));
    }
  }
});

test('SRT858M: التعرّف · config.xml · المفتاح · الشبكة', () => {
  const idx = '<script src="../js/encryption.js?r=1"></script><script src="../js/languagemanage.js?r=1"></script><script>loadNewPage("../html/settings.html#status");</script>';
  assert.ok(P.isSrtPage(idx));
  assert.equal(P.isSrtPage('<html>api/webserver/SesTokInfo</html>'), false);
  assert.equal(P.srtEncryptOn('<config><encrypt>1</encrypt></config>'), true);
  assert.equal(P.srtEncryptOn('<config><encrypt>0</encrypt></config>'), false);
  assert.equal(P.srtEncryptOn('<config></config>'), false);
  assert.deepEqual(P.parseMgKey('a3f91c07x6738f2a1', 5), { secret: 'a3f91c07', ts: '6738f2a1', start: 5 });
  assert.equal(P.parseMgKey(null, 5), null);
  assert.equal(P.srtNetwork('nsa'), '5G NSA');
  assert.equal(P.srtNetwork('lte'), '4G');
  assert.equal(P.srtNetwork('no service'), undefined);
});

/** راوتر محاكى (بتشفير) — يفك الطلبات بكود الراوتر نفسه */
function srt(opts: { pw: string; enc: boolean }) {
  const log: string[] = [];
  let logged = false, remain = 5;
  const secret = 'a3f91c07', ts = '6738f2a1';
  const r = routerJs(Date.now());
  const hdr = (h: Record<string, string>) => ({ get: (k: string) => h[k.toLowerCase()] ?? null });
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    log.push(`${init?.method ?? 'GET'} ${u.pathname}`);
    const res = (text: string, h: Record<string, string> = {}) => ({ ok: true, status: 200, url, headers: hdr(h), text: async () => text } as any);
    const key = { 'x-mg-private': `${secret}x${ts}` };
    const reply = (o: any) => res(opts.enc ? r.password_encode(JSON.stringify(o), secret, ts, Math.floor(Date.now() / 1000)) : JSON.stringify(o), key);
    const body = () => { const b = String(init?.body ?? ''); if (!opts.enc) return JSON.parse(b || '{}'); const d = r.password_decode(b, secret); return JSON.parse(d.slice(d.indexOf(':') + 1)); };
    if (u.pathname === '/') return res('<script src="../js/encryption.js"></script><script src="../js/languagemanage.js"></script>settings.html#status');
    if (u.pathname === '/config/global/config.xml') return res(`<config><encrypt>${opts.enc ? 1 : 0}</encrypt></config>`);
    if (u.pathname === '/goform/sync') return res('', key);
    if (u.pathname === '/goform/login') {
      const b = body();
      if (b.username === r.hex_hmac_md5('0123456789', 'admin') && b.password === r.hex_hmac_md5('0123456789', opts.pw)) { logged = true; return reply({ retcode: 0 }); }
      remain--;
      return reply({ retcode: 1, remain_times: remain });
    }
    if (u.pathname === '/goform/get_login_info') return reply({ retcode: 0, loginStatus: logged ? 1 : 0 });
    if (u.pathname === '/action/get_mgdb_params') {
      if (!logged) return res('<html>login</html>');
      const b = body();
      assert.ok(Array.isArray(b.keys));
      return reply({ retcode: 0, data: { mnet_sig_level: 4, mnet_sysmode: 'nsa', mnet_operator_name: 'Zain KSA', dialup_dial_status: 'connected', mnet_sim_status: 'ready' } });
    }
    return res('', {});
  };
  return { log };
}
const { SrtDriver } = require('../src/drivers/srt/index');

for (const enc of [true, false]) {
  test(`SRT858M (${enc ? 'مشفّر' : 'JSON'}): دخول صحيح ← الشركة والشبكة`, async () => {
    srt({ pw: 'admin@5GCPE', enc });
    const d = new SrtDriver();
    assert.ok(await d.detect('192.168.1.1'));
    await d.login('192.168.1.1', 'admin', 'admin@5GCPE', { fresh: true });
    assert.equal((await d.getSignal()).network, '5G NSA');
    const n = await d.getNetworkInfo();
    assert.equal(n.operator, 'Zain KSA'); assert.equal(n.connected, true);
  });
}

test('SRT858M: كلمة غلط ← «رفض» + باقي المحاولات · الخلفية ما تعيد', async () => {
  const r = srt({ pw: 'admin@5GCPE', enc: true });
  const d = new SrtDriver();
  await assert.rejects(d.login('192.168.1.1', 'admin', 'wrong', { fresh: true }), /رفض اسم المستخدم أو الكلمة \(باقي 4/);
  await assert.rejects(d.login('192.168.1.1', 'admin', 'wrong'), /رفضها الراوتر قبل/);
  assert.equal(r.log.filter(x => x === 'POST /goform/login').length, 1);
});

test('SRT858M: صفحات FULL ما فيها شي خطر', () => {
  const pages: string[] = new SrtDriver().afterLoginPages();
  assert.ok(pages.includes('/html/rfparamters.html') && pages.includes('/js/bandlock.js'));
  assert.ok(!pages.some(p => /reboot|reset|upgrade|logout|backup/i.test(p)));
});

test('SRT858M: أرقام الإشارة بتحويل rfparamters.js', () => {
  const P = require('../src/drivers/srt/parse');
  // NSA: 4G أساسي + 5G (ENDC)
  const s = P.srtSignal({ mnet_rsrp: '50', mnet_rsrq: '20', mnet_sinr: '12', mnet_snr: '', mnet_rssi: '40', mnet_wnw_band: '3', mnet_wnw_pci: '101',
    mnet_wnw_dlch: '1300', mnet_endc_rsrp: '70', mnet_endc_rsrq: '61', mnet_endc_snr: '61', mnet_wnw_psband: '78', mnet_wnw_pspci: '300', mnet_wnw_cellid: 'abc', mnet_wnw_tac: '12' }, 'nsa');
  assert.equal(s.rsrp, -91); assert.equal(s.rsrq, -10); assert.equal(s.sinr, 12); assert.equal(s.rssi, -71);
  assert.equal(s.band, 'B3'); assert.equal(s.pci, '101'); assert.equal(s.earfcn, '1300');
  assert.equal(s.nrRsrp, -87); assert.equal(s.nrRsrq, -13); assert.equal(s.nrSinr, 7); assert.equal(s.nrBand, 'n78');
  // SA
  const a = P.srtSignal({ mnet_rsrp: '70', mnet_rsrq: '61', mnet_sinr: '', mnet_snr: '61', mnet_wnw_band: '78' }, 'nr5g');
  assert.equal(a.nrRsrp, -87); assert.equal(a.nrSinr, 7); assert.equal(a.nrBand, 'n78'); assert.equal(a.rsrp, undefined);
  // فاضي = ما فيه قراءة
  const z = P.srtSignal({ mnet_rsrp: '', mnet_rsrq: '0' }, 'lte');
  assert.equal(z.rsrp, undefined); assert.equal(z.rsrq, undefined);
});

test('SOYEAlink Mobile WiFi (نفس واجهة SRT، «/» بـ pageRedirect) ← نفس الدرايفر بنسخة soyea', () => {
  // index.html حرفياً من ملف «مو مدعوم؟» ٨ نوفمبر (192.168.8.1)
  const soyea = `<script type="text/javascript" src="../js/tools.js?r=1685501154"></script>
    <script type="text/javascript" src="../js/encryption.js?r=1685501154"></script>
    <script type="text/javascript" src="../js/languagemanage.js?r=1685501154"></script>
    <script type="text/javascript" src="../js/common.js?r=1685501154"></script>
    <script type="text/javascript" src="../js/home.js?r=1685501154"></script>
<body><script>
    function initModePage(){
        pageRedirect();
    }
</script></body>`;
  assert.equal(P.srtVariant(soyea), 'soyea');
  assert.ok(P.isSrtPage(soyea));
  assert.equal(P.srtVariant('<script src="../js/encryption.js"></script><script src="../js/languagemanage.js"></script>settings.html#status'), 'srt');
  // encryption.js بدون languagemanage (عائلة ثانية) ← لا
  assert.equal(P.srtVariant('<script src="../js/encryption.js"></script><script src="../js/home.js"></script>pageRedirect()'), null);
});

/** قناة الواي فاي — نفس wifiadvanced.js (FULL SRT858M ٢ ديسمبر) · SOYEAlink نفس common.js */
test('SRT/SOYEAlink: قراءة القنوات + تغيير القناة بنفس saveWifiAdvanced + نتأكد بالقراءة', async () => {
  const P = require('../src/drivers/srt/parse');
  const data: Record<string, any> = {
    device_2g_ap_num: '1', device_5g_ap_num: '1',
    wifi_band_0: '2.4g', wifi_mode_0: 'ap', wifi_channel_0: '0', wifi_work_channel_0: '6', wifi_80211_mode_0: 'ax', wifi_bandwidth_0: 'auto', wifi_channel_list_0: '0,1,2,3,4,5,6,7,8,9,10,11,12,13',
    wifi_band_1: '5g', wifi_mode_1: 'ap', wifi_channel_1: '36', wifi_work_channel_1: '36', wifi_80211_mode_1: 'ax', wifi_bandwidth_1: '160M', wifi_channel_list_1: '0,36,40,44,48,149,153,157,161,165,144',
  };
  const sets: any[] = [];
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const res = (o: any) => ({ ok: true, status: 200, url, headers: { get: () => null }, text: async () => (typeof o === 'string' ? o : JSON.stringify(o)) } as any);
    if (u.pathname === '/') return res('<script src="../js/encryption.js"></script><script src="../js/languagemanage.js"></script><script src="../js/home.js"></script>pageRedirect()');
    if (u.pathname === '/config/global/config.xml') return res('<config><encrypt>0</encrypt></config>');
    if (u.pathname === '/goform/sync') return res('');
    if (u.pathname === '/goform/login') return res({ retcode: 0 });
    if (u.pathname === '/action/get_mgdb_params') {
      const keys: string[] = JSON.parse(init.body).keys;
      const out: any = {};
      for (const k of keys) out[k] = data[k] ?? '';
      return res({ retcode: 0, data: out });
    }
    if (u.pathname === '/action/wifi_set_advanced_params') {
      const b = JSON.parse(init.body);
      sets.push(b);
      const i = b.wifi_band;
      data[`wifi_channel_${i}`] = b[`wifi_channel_${i}`];
      data[`wifi_bandwidth_${i}`] = b[`wifi_bandwidth_${i}`];
      return res({ retcode: 0 });
    }
    return res('');
  };
  const realSet = globalThis.setTimeout;
  (globalThis as any).setTimeout = (fn: any) => realSet(fn, 0);
  try {
    const d = new SrtDriver();
    assert.ok(await d.detect('192.168.8.1'), 'SOYEAlink تنعرف');
    await d.login('192.168.8.1', 'admin', 'admin', { fresh: true });
    const radios = await d.getWifiRadios();
    assert.deepEqual(radios.map((r: any) => [r.band, r.channel]), [['2.4', '0'], ['5', '36']]);
    assert.ok(!radios[1].allowed.includes('144'), '144 تنشال مثل الصفحة');
    await d.setWifiChannel('5', '149');
    assert.deepEqual(sets[0], { wifi_advanced_index: '5g', wifi_band: '1', wifi_80211_mode_1: 'ax', wifi_bandwidth_1: 'auto', wifi_channel_1: '149' }, '160M ما يمشي مع 149 ← auto');
    await d.setWifiChannel('2.4', '11');
    assert.deepEqual(sets[1], { wifi_advanced_index: '2.4g', wifi_band: '0', wifi_80211_mode_0: 'ax', wifi_bandwidth_0: 'auto', wifi_channel_0: '11' });
    await assert.rejects(d.setWifiChannel('5', '12'), /مو من قنوات راوترك/);
    assert.equal(sets.length, 2);
  } finally { (globalThis as any).setTimeout = realSet; }
  const r5 = { band: '5', idx: 1, name: '5g', channel: '36', work: '36', allowed: [], mode: 'ax', bw: '160M' };
  assert.equal(P.srtWifiWidth(r5, '165'), '20M');
  assert.equal(P.srtWifiWidth(r5, '132'), '40M');
  assert.equal(P.srtWifiWidth(r5, '44'), '160M');
});

test('srtWan: rt_wwan_conn_info بترتيب home.js parseData', () => {
  const w = P.srtWan('connected,120,AA:BB:CC:DD:EE:FF,10.20.30.40,255.255.255.252,10.20.30.41,212.118.2.2,212.118.2.3,,,');
  assert.equal(w.connected, true);
  assert.equal(w.ip, '10.20.30.40');
  assert.equal(w.gateway, '10.20.30.41');
  assert.deepEqual(w.dns, ['212.118.2.2', '212.118.2.3']);
  assert.equal(w.ipv6, undefined);
  const d = P.srtWan('disconnected,0,,10.1.1.1,,,8.8.8.8');
  assert.equal(d.connected, false);
  assert.equal(d.ip, undefined);
  assert.deepEqual(d.dns, []);
  assert.equal(P.srtWan(undefined).connected, false);
});

test('srtHosts: rt_hosts_list + المحظورين من deny list', () => {
  const l = P.srtHosts({ rt_hosts_list: [
    { rt_hosts_hostname: 'Galaxy-A56', rt_hosts_mac: 'aa:bb:cc:00:11:22', rt_hosts_ip: '192.168.8.100', rt_hosts_type: 'wifi', rt_hosts_uptime: 50 },
    { rt_hosts_hostname: '', rt_hosts_mac: 'aa:bb:cc:00:11:33', rt_hosts_ip: '', rt_hosts_type: 'eth' },
    { rt_hosts_hostname: 'x', rt_hosts_mac: '' },
  ] }, 'AA:BB:CC:00:11:33;');
  assert.equal(l.length, 2);
  assert.deepEqual(l[0], { mac: 'AA:BB:CC:00:11:22', ip: '192.168.8.100', name: 'Galaxy-A56' });
  assert.deepEqual(l[1], { mac: 'AA:BB:CC:00:11:33', wifi: 'wired', blocked: true });
  assert.deepEqual(P.srtHosts(null), []);
});

test('srtBands: القوائم حسب وضع الشبكة + القفل الحالي (bandlock.js)', () => {
  const base = { mnet_band_lock_list: 'lte:1,3,8,28,40;nsa:41,78;nr5g:1,28,41,78', mnet_band_lock_type: 'lock,unlock', mnet_band_lock_info: 'lte:3' };
  const nsa = P.srtBands({ ...base, mnet_acqorder: 'nsa' });
  assert.deepEqual(P.srtNums(nsa.lte), [1, 3, 8, 28, 40]);
  assert.deepEqual(P.srtNums(nsa.nr), [41, 78]);
  assert.deepEqual(P.srtNums(nsa.lock4), [3]);
  assert.deepEqual(nsa.lock5, []);
  const auto = P.srtBands({ ...base, mnet_acqorder: 'auto' });
  assert.deepEqual(P.srtNums(auto.nr), [1, 28, 41, 78]);
  const sa = P.srtBands({ ...base, mnet_acqorder: 'sa' });
  assert.equal(sa.show4, false);
  const lte = P.srtBands({ ...base, mnet_acqorder: '4g only' });
  assert.equal(lte.show5, false);
});

test('srtBandBody: نفس savebandData (lock/unlock/normal + التوكن الأصلي)', () => {
  const b = P.srtBands({ mnet_band_lock_list: 'lte:B1,B3;nr5g:N41,N78', mnet_band_lock_type: 'unlock,unlock', mnet_band_lock_info: '', mnet_acqorder: 'auto' });
  assert.deepEqual(P.srtBandBody(b, [3], [41]), { mnet_band_lock_type: 'lock,lock', mnet_band_lock_info: 'lte:B3;nr5g:N41' });
  assert.deepEqual(P.srtBandBody(b, [], [78]), { mnet_band_lock_type: 'unlock,lock', mnet_band_lock_info: 'nr5g:N78' });
  assert.deepEqual(P.srtBandBody(b, [], []), { mnet_band_lock_type: 'unlock,unlock', mnet_band_lock_info: '' });
  const l = P.srtBands({ mnet_band_lock_list: 'lte:1,3;nr5g:41', mnet_band_lock_type: 'unlock,unlock', mnet_acqorder: '4g only' });
  assert.deepEqual(P.srtBandBody(l, [1], [41]), { mnet_band_lock_type: 'lock,normal', mnet_band_lock_info: 'lte:1' });
});

test('srtModes + srtCarriers', () => {
  const m = P.srtModes('auto,4g only,5g only,sa,nsa,4g pref');
  assert.deepEqual(m.map((x: any) => x.code), ['00', '03', 'srt:5g only', '08', 'nsa', 'srt:4g pref']);
  const c = P.srtCarriers({ mnet_rsrp: 44, mnet_wnw_band: 3, mnet_wnw_pci: 39, mnet_wnw_dlch: 1650, mnet_wnw_psband: 41, mnet_wnw_pspci: 807, mnet_endc_rsrp: 65 }, 'nsa',
    [{ mnet_ca_band: 3, mnet_ca_type: 0, mnet_ca_bandwidth: 100 }, { mnet_ca_band: 1, mnet_ca_type: 0, mnet_ca_bandwidth: 50 }, { mnet_ca_band: 41, mnet_ca_type: 1, mnet_ca_bandwidth: 500 }]);
  assert.deepEqual(c.map((x: any) => `${x.tech}${x.band}${x.role}`), ['LTE3PCC', 'NR41SCC', 'LTE1SCC']);
  assert.equal(c[0].rsrp, -97);
  assert.equal(c[2].bandwidth, 10);
});

test('SRT858M: تثبيت ترددات + وضع الشبكة + تثبيت الخلية + آي بي جديد — بالأوامر ونتأكد بالقراءة', async () => {
  const data: Record<string, any> = {
    mnet_sig_level: 'good', mnet_sysmode: 'nsa', mnet_operator_name: 'Zain KSA', dialup_dial_status: 'connected',
    mnet_band_lock_list: 'lte:1,3,8,28;nsa:41,78;nr5g:1,28,41,78', mnet_band_lock_type: 'unlock,unlock', mnet_band_lock_info: '',
    mnet_acqorder_list: 'auto,4g only,sa,nsa', mnet_acqorder: 'nsa', mnet_celllock_switch: 'off', dialup_dataswitch: 'on',
  };
  const posts: string[] = [];
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const res = (o: any) => ({ ok: true, status: 200, url, headers: { get: () => null }, text: async () => (typeof o === 'string' ? o : JSON.stringify(o)) } as any);
    const b = init?.body ? (() => { try { return JSON.parse(init.body); } catch { return {}; } })() : {};
    if (u.pathname === '/') return res('<script src="../js/encryption.js"></script><script src="../js/languagemanage.js"></script>settings.html#status 5G Device');
    if (u.pathname === '/config/global/config.xml') return res('<config><encrypt>0</encrypt></config>');
    if (u.pathname === '/goform/sync') return res('');
    if (u.pathname === '/goform/get_login_info') return res({ retcode: 0, loginStatus: 1 });
    if (u.pathname === '/action/get_mgdb_params') { const out: any = {}; for (const k of b.keys) out[k] = data[k] ?? ''; return res({ retcode: 0, data: out }); }
    posts.push(u.pathname);
    if (u.pathname === '/action/mnet_set_band_lock_switch') { data.mnet_band_lock_type = b.mnet_band_lock_type; data.mnet_band_lock_info = b.mnet_band_lock_info; return res({ retcode: 0 }); }
    if (u.pathname === '/action/mnet_set_prefer_net_mode') { assert.equal(b.mnet_band, 'auto'); data.mnet_acqorder = b.mnet_acqorder; return res({ retcode: 0 }); }
    if (u.pathname === '/action/mnet_set_cell_lock_switch') { data.mnet_celllock_switch = b.mnet_celllock_switch; return res({ retcode: 0 }); }
    if (u.pathname === '/action/dialup_set_dataswitch') { data.dialup_dataswitch = b.dialup_dataswitch; return res({ retcode: 0 }); }
    return res('');
  };
  const realSet = globalThis.setTimeout;
  (globalThis as any).setTimeout = (fn: any) => realSet(fn, 0);
  try {
    const d = new SrtDriver();
    const drifts: string[] = [];
    (d as any).report = (fn: string, m: string) => { if (fn === 'drift') drifts.push(m); };
    await d.login('192.168.8.1', 'admin', 'x');
    let c = await d.getBandConfig();
    assert.deepEqual(c.supported, [1, 3, 8, 28]); assert.deepEqual(c.nrSupported, [41, 78]); assert.equal(c.mode, 'nsa');
    const snap = await d.readLockState();
    await d.setBand([1, 3], [78]);
    assert.equal(data.mnet_band_lock_info, 'lte:1,3;nr5g:78');
    c = await d.getBandConfig();
    assert.deepEqual(c.locked, [1, 3]); assert.deepEqual(c.nrLocked, [78]);
    await d.setBand('keep', []);
    assert.equal(data.mnet_band_lock_type, 'lock,unlock'); assert.equal(data.mnet_band_lock_info, 'lte:1,3');
    // تغيير ورا تغيير من التطبيق مو drift — والراوتر لو غيّرها لحاله ينكتب
    await new Promise(r => realSet(r, 5));
    assert.deepEqual(drifts, []);
    data.mnet_band_lock_info = 'lte:8';
    await d.getBandConfig(); await new Promise(r => realSet(r, 5));
    assert.equal(drifts.length, 1); assert.match(drifts[0], /B1\+B3.*B8/);
    await d.restoreLockState(snap);
    assert.equal(data.mnet_band_lock_type, 'unlock,unlock');
    await assert.rejects(d.setBand([66]), (e: any) => e.noChange === true);
    await d.setNetworkMode('03');
    assert.equal(data.mnet_acqorder, '4g only');
    assert.equal((await d.getBandConfig()).nrSupported.length, 0);
    assert.equal(await d.runLab('celllock', '1'), 'تم التشغيل');
    assert.equal(data.mnet_celllock_switch, 'on');
    await d.reconnectData({ holdSecs: 0 });
    assert.equal(data.dialup_dataswitch, 'on');
    assert.ok(posts.filter(p => p === '/action/dialup_set_dataswitch').length === 2);
  } finally { (globalThis as any).setTimeout = realSet; }
});

test('SRT875 (بدون تثبيت ترددات — رد عضو ٣١ ديسمبر): التلقائي والإرجاع بدون خطأ + يطفي تثبيت الخلية الحالية', async () => {
  const data: Record<string, any> = {
    mnet_sysmode: 'nsa', mnet_operator_name: 'mobily', dialup_dial_status: 'connected', dialup_dataswitch: 'on',
    mnet_band_lock_list: '', mnet_band_lock_type: '', mnet_band_lock_info: '',
    mnet_acqorder_list: 'sa nsa,sa,nsa,4g only', mnet_acqorder: '4g only', mnet_celllock_switch: 'off',
    device_software_version: 'SRT875_8.0.16_EQ102', device_hardware_version: 'SRT875_MB_V1.00',
  };
  const posts: string[] = [];
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const res = (o: any) => ({ ok: true, status: 200, url, headers: { get: () => null }, text: async () => (typeof o === 'string' ? o : JSON.stringify(o)) } as any);
    const b = init?.body ? JSON.parse(init.body) : {};
    if (u.pathname === '/goform/get_login_info') return res({ retcode: 0, loginStatus: 1 });
    if (u.pathname === '/action/get_mgdb_params') { const out: any = {}; for (const k of b.keys) out[k] = data[k] ?? ''; return res({ retcode: 0, data: out }); }
    if (/^\/action\/mnet_set/.test(u.pathname)) { posts.push(u.pathname); Object.assign(data, b); return res({ retcode: 0 }); }
    return res('');
  };
  const realSet = globalThis.setTimeout;
  (globalThis as any).setTimeout = (fn: any) => realSet(fn, 0);
  try {
    const d = new SrtDriver();
    await d.login('192.168.8.1', 'admin', 'x');
    const c = await d.getBandConfig();
    assert.equal(c.cellHold, true); assert.deepEqual([...c.supported, ...c.nrSupported], []);
    assert.equal((await d.getDeviceDetails()).model, 'SRT875');
    const snap = await d.readLockState();
    await d.setBand([], []);
    assert.deepEqual(posts, []);
    await d.runLab('celllock', '1');
    await d.restoreLockState(snap);
    assert.equal(data.mnet_celllock_switch, 'on'); // الإرجاع ما يلمس اختيار العضو
    await d.setBand([], []);
    assert.equal(data.mnet_celllock_switch, 'off');
    await assert.rejects(d.setBand([3]), (e: any) => e.noChange === true);
    assert.ok(!posts.includes('/action/mnet_set_band_lock_switch'));
    assert.equal(P.srtModel('SRT858_MB_V1.00', ''), undefined);
  } finally { (globalThis as any).setTimeout = realSet; }
});

// ═══ ٢٦ ديسمبر: كل الصفحات + تثبيت خلية محددة ═══
const A = require('../src/drivers/srt/at');
const G = require('../src/drivers/srt/pages');

test('SRT858M at: القفل · الخلية · النواقل · المجاورة · المنافذ (بصيغ rf-cells.js / nr-cell-lock.js)', () => {
  const ok = (s: string) => A.srtAtOk({ retcode: 0, response: `\r\n${s}\r\n\r\nOK\r\n` });
  assert.equal(A.srtAtOk({ retcode: 0, response: '\r\nERROR\r\n' }), null);
  assert.equal(A.srtAtOk({ retcode: 103, response: 'OK' }), null);
  assert.equal(A.srtAtOk({ __raw: '', __status: 404 }), null);
  assert.deepEqual(A.srtLockState(ok('^CELLLOCK:0')), { rat: 0 });
  assert.deepEqual(A.srtLockState(ok('^CELLLOCK:1,"04",1,504990,114,30,41')), { rat: 4, channel: 504990, pci: 114, scs: 30, band: 41 });
  assert.deepEqual(A.srtLockState(ok('^CELLLOCK:1,"03",1,1650,303')), { rat: 3 });
  assert.equal(A.srtLockState(ok('^CELLLOCK:1,"04",1,504990')), null);
  assert.equal(A.srtLockState(ok('شي ثاني')), null);
  assert.equal(A.srtNrTarget('504990', '1008', 30, 41), null);
  assert.equal(A.srtLteTarget('90000', '1'), null);
  assert.deepEqual(A.srtLteLockInfo('x;LTE,1,1,1650,303;NR5G,0,0,0,0'), { rat: 3, channel: 1650, pci: 303 });
  assert.equal(A.srtLteLockInfo('x;LTE,0,0,0,0'), null);
  assert.equal(A.srtNrLockCmd({ rat: 4, channel: 504990, pci: 114, scs: 30, band: 41 }), 'AT^CELLLOCK=1,"04",1,504990,114,30,41');
  assert.deepEqual(A.srtLockBody({ rat: 13 }), { mnet_cell_lock_rat: '13', mnet_cell_auto_unlock_switch: 'off', mnet_cell_lock_type: '1' });
  assert.equal(A.srtServingNr(ok('+CELLINFO: EN-DC,a,b,41,504990,x,114,30,y')).pci, 114);
  const act = A.srtActive(ok('+CELLINFO: PCC,LTE,1650,100,3,303,-10,-95,-65,125\r\n+CELLINFO: SCC,LTE,2,1,300,50,1,20,-11,-100,-70,8\r\n+CELLINFO: SCC,LTE,1,2,40000,100,41,21,-12,-101,-71,8\r\n+CELLINFO: NR PCC,NR,504990,9,41,114,-11,-90,-60,20'));
  assert.equal(act.length, 4); assert.equal(act[0].bandwidth, 20); assert.equal(act[0].sinr, 12.5); assert.equal(act[1].pci, 20); assert.equal(act[3].tech, 'NR');
  const base = [{ tech: 'LTE', band: 3, role: 'PCC', pci: '303', arfcn: '1650' }, { tech: 'NR', band: 41, role: 'SCC', pci: '114', arfcn: '504990' }, { tech: 'LTE', band: 1, role: 'SCC', bandwidth: 10 }, { tech: 'NR', band: 78, role: 'SCC', bandwidth: 80 }];
  const ps = A.srtPscell(ok('CURR_MODE: EN-DC\r\nPSCELL BANDWIDTH: 100\r\nPSCELL FREQ: 504990\r\nPSCELL BAND: 41\r\nPSCELL PCI: 114'));
  const m = A.srtMergeCarriers(base, act, ps);
  assert.deepEqual(m.list.map((c: any) => `${c.tech}${c.band}/${c.pci ?? '-'}/${c.bandwidth}`), ['LTE3/303/20', 'LTE1/20/10', 'NR41/114/100', 'NR78/-/80']);
  assert.deepEqual(m.idle.map((c: any) => c.band), [41]);
  // أساسي مختلف = قراءتين من وقتين ← القائمة كما هي
  assert.deepEqual(A.srtMergeCarriers([{ tech: 'LTE', band: 8, role: 'PCC', pci: '9' }], act, null).list.length, 1);
  const nb = A.srtNeighbors(ok('+CELLINFO: intra,LTE,1650,305,-14,-104,-80\r\n+CELLINFO: inter,LTE,300,7,-12,-99,-70'));
  assert.deepEqual(nb.map((x: any) => [x.channel, x.pci, x.rsrp]), [[1650, 305, -104], [300, 7, -99]]);
  const pt = A.srtPorts(ok('^CELLINFO: LTE,chain_1,1,-650,0,-95,0,10\r\n^CELLINFO: LTE,chain_2,1,-660,0,-98,0,20\r\n^CELLINFO: LTE,chain_3,0,0,0,-90,0,0\r\n^CELLINFO: NR,pscell_chain_1,0,0,0,-88,0,0'));
  assert.deepEqual(pt, [{ tech: 'LTE', ports: [{ idx: 0, rsrp: -95 }, { idx: 1, rsrp: -98 }] }, { tech: 'NR', ports: [{ idx: 0, rsrp: -88 }] }]);
});

test('SRT858M pages: الرسائل · الاستهلاك · APN · الواي فاي · الحظر · DMZ · البنق', () => {
  const nc = (e: any) => e.noChange === true;
  assert.deepEqual(G.srtSmsBody('055 123 4567', 'hi'), { recipients: '0551234567', content: 'hi', codetype: 1, index: 0 });
  assert.equal(G.srtSmsBody('900', 'رصيدي').codetype, 0);
  assert.throws(() => G.srtSmsBody('abc', 'x'), nc);
  const sms = G.srtSms([{ index: 7, phone: 'Zain', content: 'x', datetime: 1766700000, isread: 0 }], 1);
  assert.equal(sms[0].index, '1:7'); assert.equal(sms[0].unread, true); assert.deepEqual(G.srtSmsRef('1:7'), { box: 1, index: 7 });
  assert.equal(G.srtUsage({ ntp_current_time: '2026-12-03 10:00:00', statistics_days_ago_0: 5, statistics_days_ago_1: 6, statistics_days_ago_2: 7, statistics_days_ago_3: 100 }).downloadBytes, 18);
  assert.equal(G.srtUsage({ ntp_current_time: '' }), null);
  assert.deepEqual(G.srtTraffic({ statistics_rx_bytes_rate: 1000, statistics_tx_bytes_rate: 10, device_uptime: 500, rt_wwan_conn_info: 'connected,100,x' }), { downBytesPerSec: 1000, upBytesPerSec: 10, connectedSecs: 400 });

  const apn = { dialup_profile_default: '1', dialup_profile_1: 'Zain,zain,,,none,ipv4v6,preset', dialup_profile_2: 'My,web,u,secret,pap,ipv4,manual' };
  assert.deepEqual(G.srtApns(apn).map((x: any) => [x.index, x.apn, x.current, x.readOnly]), [['1', 'zain', true, true], ['2', 'web', false, false]]);
  assert.equal(JSON.stringify(G.srtApns(apn)).includes('secret'), false);
  assert.deepEqual(G.srtApnBody(apn, { index: '2', name: 'My', apn: 'net', username: 'u', password: '', authMode: '1' }).body, { index: '2', dialup_profile: 'My,net,u,secret,pap,ipv4,manual' });
  const add = G.srtApnBody(apn, { index: '1', name: 'Zain', apn: 'static', authMode: '0' });
  assert.equal(add.path, '/action/dialup_add_profile'); assert.equal(add.body.dialup_profile, 'static,static,,,none,ipv4v6,manual');
  assert.throws(() => G.srtApnBody(apn, { index: '2', name: 'x', apn: 'a,b' }), nc);
  assert.deepEqual(G.srtApnSelect(apn, '1'), { index: '1', dialup_profile: 'Zain,zain,,,none,ipv4v6,manual' });

  const w: any = { wifi_bandsteer_enable_state: 'bandsteer_disable' };
  [['2.4g', 'H', 'false', 'ap_enable'], ['5g', 'H5', 'false', 'ap_enable'], ['2.4g', 'G', 'true', 'ap_disable']].forEach(([f, n, g, st], i) => Object.assign(w, { [`wifi_freq_${i}`]: f, [`wifi_ssid_${i}`]: n, [`wifi_guest_flag_${i}`]: g, [`wifi_state_${i}`]: st, [`wifi_security_${i}`]: 'wpa2', [`wifi_psk_${i}`]: 'pass-' + i + 'xxx', [`wifi_broadcast_ssid_${i}`]: 'visible', [`wifi_max_client_${i}`]: '32', [`wifi_mode_${i}`]: 'ap' }));
  const l = G.srtNets(w, 3);
  assert.deepEqual(G.srtNamesBody(w, l, [{ index: '0', name: 'A' }, { index: '1', name: 'B' }], 'newpass12'), { wifi_ssid_0: 'A', wifi_ssid_1: 'B', wifi_psk_0: 'newpass12', wifi_psk_1: 'newpass12' });
  assert.throws(() => G.srtNamesBody(w, l, [{ index: '0', name: 'بيت' }]), nc);
  assert.throws(() => G.srtNamesBody(w, l, [{ index: '0', name: 'G' }]), nc);
  assert.equal(G.srtMain({ wifi_bandsteer_enable_state: 'bandsteer_enable' }, l).length, 1);
  assert.deepEqual(G.srtStateBody(l[2], true), { wifi_state_2: 'ap_enable', wifi_ssid_2: 'G', wifi_security_2: 'wpa2', wifi_psk_2: 'pass-2xxx' });
  assert.throws(() => G.srtStateBody({ ...l[0], psk: '' }, false), nc); // ما نرسل كلمة فاضية أبداً

  const mac = 'AA:BB:CC:DD:EE:01', off = { wifi_macfilter_mode: 'acl_disable', wifi_macfilter_deny_list: 'AA:BB:CC:DD:EE:02' };
  assert.deepEqual(G.srtBlockBody(off, mac.toLowerCase(), true), { wifi_macfilter_mode: 'deny', wifi_macfilter_deny_list: mac });
  assert.equal(G.srtBlockBody(off, mac, false), null);
  assert.deepEqual(G.srtBlockBody({ ...off, wifi_macfilter_mode: 'deny' }, 'AA:BB:CC:DD:EE:02', false), { wifi_macfilter_mode: 'deny', wifi_macfilter_deny_list: '' });
  assert.throws(() => G.srtBlockBody({ ...off, wifi_macfilter_mode: 'accept' }, mac, true), nc);

  const lan = { rt_dhcp_v4_gw: '192.168.8.1', rt_dhcp_v4_mask: '255.255.255.0', rt_dmz_ip: '192.168.8.9' };
  assert.deepEqual(G.srtDmzBody(lan, true, '192.168.8.20'), { rt_dmz_switch: 'enable', rt_dmz_ip: '192.168.8.20' });
  for (const bad of ['192.168.1.5', '192.168.8.1', '192.168.8.255', '192.168.8.0', 'x']) assert.throws(() => G.srtDmzBody(lan, true, bad), nc);
  assert.equal(G.srtDmzBody(lan, false, '').rt_dmz_switch, 'disable');

  assert.equal(G.srtPing('64 bytes from 8.8.8.8: seq=0 ttl=1 time=40.1 ms\nround-trip min/avg/max = 40/42.5/45 ms').ms, 42.5);
  assert.equal(G.srtPing('4 packets transmitted, 0 packets received, 100% packet loss').ok, false);
});

/** راوتر محاكى: مودم يقبل AT أو لا */
function srtModem(o: { at: boolean; follow?: boolean }) {
  const st: any = { lock: '0', lte: null as null | [string, string], sys: 'nsa', pci: '303', ps: ['41', '504990', '114', '30'], cmds: [] as string[], acts: [] as any[] };
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const res = (x: any) => ({ ok: true, status: 200, url, headers: { get: () => null }, text: async () => (typeof x === 'string' ? x : JSON.stringify(x)) } as any);
    const b = init?.body ? (() => { try { return JSON.parse(init.body); } catch { return {}; } })() : {};
    if (u.pathname === '/config/global/config.xml') return res('<config><encrypt>0</encrypt></config>');
    if (u.pathname === '/goform/get_login_info') return res({ retcode: 0, loginStatus: 1 });
    if (u.pathname === '/action/get_mgdb_params') {
      const d: any = { mnet_sysmode: st.sys, voice_callstate: 'end', mnet_rsrp: '45', mnet_wnw_band: '3', mnet_wnw_dlch: '1650', mnet_wnw_pci: st.pci, mnet_wnw_psband: st.ps[0], mnet_wnw_psdlch: st.ps[1], mnet_wnw_pspci: st.ps[2], mnet_endc_rsrp: '60',
        mnet_cell_lock_info: st.lte ? `x;LTE,1,1,${st.lte[0]},${st.lte[1]}` : 'x;LTE,0,0,0,0' };
      const out: any = {}; for (const k of b.keys) out[k] = d[k] ?? '';
      return res({ retcode: 0, data: out });
    }
    if (u.pathname === '/action/atfwd_at_cmd_send_req') {
      st.cmds.push(b.atcmd);
      if (!o.at) return res({ retcode: 1 });
      const ok = (t: string) => res({ retcode: 0, response: `\r\n${t}\r\n\r\nOK\r\n` });
      if (b.atcmd === 'AT^CELLLOCK?') return ok(st.lte ? '^CELLLOCK:1,"03"' : `^CELLLOCK:${st.lock}`);
      if (b.atcmd === 'AT+CELLINFO=1') return ok(`+CELLINFO: EN-DC,1,2,${st.ps[0]},${st.ps[1]},0,${st.ps[2]},${st.ps[3]},0`);
      if (b.atcmd === 'at+cellinfo=2') return ok('+CELLINFO: intra,LTE,1650,305,-14,-104,-80');
      const m = b.atcmd.match(/^AT\^CELLLOCK=1,"04",1,(\d+),(\d+),(\d+),(\d+)$/);
      if (m) { st.lock = `1,"04",1,${m[1]},${m[2]},${m[3]},${m[4]}`; if (o.follow) st.ps = [m[4], m[1], m[2], m[3]]; return ok(''); }
      if (b.atcmd === 'AT^CELLLOCK=0,"04"') { st.lock = '0'; return ok(''); }
      return ok('');
    }
    if (u.pathname === '/action/mnet_set_celllock_switch') {
      st.acts.push(b);
      if (b.mnet_cell_lock_rat === '3') { st.lte = [b.mnet_cell_lock_arfcn, b.mnet_cell_lock_pci]; if (o.follow) st.pci = b.mnet_cell_lock_pci; }
      if (b.mnet_cell_lock_rat === '13') st.lte = null;
      return res({ retcode: 0 });
    }
    return res('');
  };
  return st;
}
const fast = async (job: () => Promise<void>) => { const real = globalThis.setTimeout; (globalThis as any).setTimeout = (fn: any) => real(fn, 0); try { await job(); } finally { (globalThis as any).setTimeout = real; } };

test('SRT858M: «أفضل برج» ينفتح للمودم اللي يقبل — الدوال على المتصل مو على الخام', () => fast(async () => {
  srtModem({ at: true });
  const d = new SrtDriver();
  assert.ok(!d.lockCell);
  await d.login('192.168.8.1', 'admin', 'x');
  assert.ok(d.lockCell && typeof d.readLockState === 'function' && typeof d.restoreLockState === 'function');
  assert.equal(d.cellLockNote, undefined);
}));

test('SRT858M: مودم ما يقبل AT ← ما فيه تثبيت خلية، وما ينرسل أي أمر كتابة', () => fast(async () => {
  const st = srtModem({ at: false });
  const d = new SrtDriver();
  assert.equal(d.lockCell, undefined);
  await d.login('192.168.8.1', 'admin', 'x');
  assert.equal(d.lockCell, undefined); assert.equal(d.unlockCell, undefined);
  assert.match(d.cellLockNote!, /ما تسمح بتثبيت البرج/);
  assert.deepEqual((await d.getCells()).map((c: any) => c.tech + c.pci), ['LTE303', 'NR114']);
  assert.deepEqual(st.cmds, ['AT^CELLLOCK?']);
}));

test('SRT858M: تثبيت خلية 5G و4G ← نتأكد ونفك، ولو ما اتصل عليها يرجع كما كان', () => fast(async () => {
  let st = srtModem({ at: true, follow: true });
  let d = new SrtDriver();
  await d.login('192.168.8.1', 'admin', 'x');
  assert.ok((await d.getCells()).some((c: any) => c.kind === 'neighbor' && c.pci === '305' && c.band === 3));
  await d.lockCell({ tech: 'NR', band: 41, arfcn: '504990', pci: '200' });
  assert.deepEqual(await d.getCellLocks(), [{ tech: 'NR', pci: '200', arfcn: '504990', band: 41 }]);
  await assert.rejects(d.lockCell({ tech: 'LTE', arfcn: '1650', pci: '305' }), (e: any) => e.noChange === true);
  await d.unlockCell('LTE'); assert.ok(st.lock !== '0');
  await d.unlockCell('NR'); assert.equal(st.lock, '0');
  await d.lockCell({ tech: 'LTE', arfcn: '1650', pci: '305' });
  assert.deepEqual(st.acts[0], { mnet_cell_lock_rat: '3', mnet_cell_lock_arfcn: '1650', mnet_cell_lock_pci: '305', mnet_cell_auto_unlock_switch: 'off', mnet_cell_lock_type: '1' });
  assert.ok(st.cmds.indexOf('AT+CFUN=0') >= 0 && st.cmds.lastIndexOf('AT+CFUN=1') > st.cmds.lastIndexOf('AT+CFUN=0'));
  await d.unlockCell(); assert.equal(st.lte, null);
  // ما اتصل على الخلية ← يرجع
  st = srtModem({ at: true, follow: false });
  d = new SrtDriver();
  await d.login('192.168.8.1', 'admin', 'x');
  await assert.rejects(d.lockCell({ tech: 'NR', band: 41, arfcn: '504990', pci: '200' }), /رجّعنا إعدادك السابق/);
  assert.equal(st.lock, '0');
  await assert.rejects(d.lockCell({ tech: 'LTE', arfcn: '1650', pci: '305' }), /رجّعنا إعدادك السابق/);
  assert.equal(st.lte, null);
  await assert.rejects(d.lockCell({ tech: 'NR', band: 41, pci: '200' }), (e: any) => e.noChange === true);
}));

test('SRT858M: ملفات الصحة في الواجهة المعدّلة ← حرارة وذاكرة ومنافذ · الأصلية بدونها', () => fast(async () => {
  const raw = { sample_sequence: 5, cpu_percent: 12.4, ram_total_bytes: 1048576000, ram_used_bytes: 524288000, temperature_mc: { cpu: 61500, modem: 58200, ethernet_phy: -1 }, ports: [{ name: 'eth1', carrier: 1, speed_mbps: 2500 }, { name: 'eth0', carrier: 0 }] };
  const h = A.srtHealth(raw);
  assert.deepEqual(h.temps.map((t: any) => [t.key, t.c]), [['cpu', 61.5], ['modem', 58.2]]);
  assert.equal(h.ramTotalMb, 1000); assert.deepEqual(h.ports.map((p: any) => p.up), [true, false]);
  assert.equal(A.srtHealth({}), null); assert.equal(A.srtHealth(null), null);
  const nb = { ok: true, capturedAt: 1000, cells: [{ rat: 'LTE', relation: 'inter', channel: 300, pci: 9, rsrp: -99 }, { rat: 'LTE', relation: 'x', channel: 1, pci: 1 }] };
  assert.equal(A.srtNasNeighbors(nb, 1_010_000).length, 1); assert.equal(A.srtNasNeighbors(nb, 1_100_000).length, 0);
  for (const mod of [true, false]) {
    srtModem({ at: false });
    const f = (globalThis as any).fetch;
    (globalThis as any).fetch = async (u: string, i?: any) => (mod && u.endsWith('/hololnet_health/status.json') ? { ok: true, status: 200, url: u, headers: { get: () => null }, text: async () => JSON.stringify(raw) } : f(u, i));
    const d = new SrtDriver();
    await d.login('192.168.8.1', 'admin', 'x');
    assert.equal(!!d.getTemps, mod);
    assert.equal((await d.getLabs()).some((x: any) => x.id === 'health'), mod);
  }
}));

test('SRT858M: تسريع الألعاب — القراءة game_true بعد إرسال true', () => fast(async () => {
  srtModem({ at: false });
  const f = (globalThis as any).fetch;
  let v = 'game_false';
  (globalThis as any).fetch = async (u: string, i?: any) => {
    const res = (o: any) => ({ ok: true, status: 200, url: u, headers: { get: () => null }, text: async () => JSON.stringify(o) });
    if (u.endsWith('/game_accele_switch')) { v = 'game_' + JSON.parse(i.body).rt_game_accele_switch; return res({ retcode: 0 }); }
    if (u.endsWith('/get_mgdb_params') && String(i?.body).includes('rt_game_accele_switch')) return res({ retcode: 0, data: { rt_game_accele_switch: v } });
    return f(u, i);
  };
  const d = new SrtDriver();
  await d.login('192.168.8.1', 'admin', 'x');
  assert.equal(await d.runLab('game', '1'), 'تم التشغيل');
  assert.equal((await d.getLabs()).find((x: any) => x.id === 'game').value, '1');
}));

// ═══ ٢ يناير ٢٠٢٧: DNS · نوع NAT · نظام 5G · قراءات المودم الإضافية ═══
test('SRT858M: ردود QCRSRP / DSAMBR / LENDC', () => {
  const c = A.srtQcCells(['$QCRSRP: 172,1500,"-091.50",204,1500,"-98.2",999,1500,"-90"', 'OK'], ['$QCRSRQ: 172,1500,"-9.2"', 'OK']);
  assert.deepEqual(c, [{ tech: 'LTE', channel: 1500, pci: 172, rsrp: -91.5, rsrq: -9.2 }, { tech: 'LTE', channel: 1500, pci: 204, rsrp: -98.2, rsrq: undefined }]);
  assert.deepEqual(A.srtQcCells(null, null), []);
  assert.deepEqual(A.srtAmbr(['^DSAMBR: 65280,65280,1000000,200000', 'OK']), { dl: 1000000, ul: 200000 });
  assert.equal(A.srtAmbr(['^DSAMBR: 0,0', 'OK']), null); assert.equal(A.srtAmbr(null), null);
  assert.deepEqual(A.srtEndc(['^LENDC: 0,0,1,0,0', 'OK']), { allowed: true, active: false }); assert.equal(A.srtEndc(['^LENDC: 1', 'OK']), null);
  assert.equal(A.srtRate(1000000), '1 Gbps'); assert.equal(A.srtRate(150000), '150 Mbps');
});
test('SRT858M: جسم DNS مثل dnssetting.js — تلقائي = الأربع فاضية', () => {
  assert.deepEqual(G.srtDnsBody({ manual: true, primary: '8.8.8.8', secondary: '8.8.4.4' }), { rt_wwan_v4_pri_dns: '8.8.8.8', rt_wwan_v4_sec_dns: '8.8.4.4', rt_wwan_v6_pri_dns: '2001:4860:4860::8888', rt_wwan_v6_sec_dns: '2001:4860:4860::8844' });
  assert.deepEqual(Object.values(G.srtDnsBody({ manual: false, primary: '8.8.8.8' })), ['', '', '', '']);
  for (const primary of ['', '8.8.8', '300.1.1.1']) assert.throws(() => G.srtDnsBody({ manual: true, primary }), (e: any) => e.noChange === true);
});
/** srtModem + قيم قابلة للكتابة */
function srtNet(o: { blockDns?: boolean; dropNr?: boolean; no?: boolean; refuse?: boolean; at?: boolean } = {}) {
  srtModem({ at: !!o.at });
  const f = (globalThis as any).fetch;
  const v: any = o.no ? {} : { rt_wwan_v4_pri_dns: '', rt_wwan_v4_sec_dns: '', rt_wwan_v6_pri_dns: '', rt_wwan_v6_sec_dns: '', rt_nattype_switch: 'on', rt_nattype_type: 'symmetric_nat', mnet_nr5g_config_mode_list: 'auto,sa,nsa', mnet_nr5g_config_mode: 'auto' };
  const posts: [string, any][] = [];
  (globalThis as any).fetch = async (u: string, i?: any) => {
    const res = (x: any) => ({ ok: true, status: 200, url: u, headers: { get: () => null }, text: async () => JSON.stringify(x) });
    const p = new URL(u).pathname, b = i?.body && String(i.body).startsWith('{') ? JSON.parse(i.body) : {};
    if (/router_set_dns|router_set_nattype|mnet_set_nr5g_config_mode/.test(p)) { posts.push([p.split('/').pop()!, b]); if (o.refuse) return res({ retcode: 1 }); Object.assign(v, b); return res({ retcode: 0 }); }
    if (p === '/action/exec_diag_ping') return res({ retcode: 0, result: o.blockDns && v.rt_wwan_v4_pri_dns && /google/.test(b.domain) ? "ping: bad address" : 'round-trip min/avg/max = 40/42.5/45 ms' });
    if (p === '/action/atfwd_at_cmd_send_req' && o.at) {
      const t = ({ 'at+cellinfo=2': '', 'AT$QCRSRP?': '$QCRSRP: 303,1650,"-90.1",77,1650,"-99.5"', 'AT^DSAMBR=1': '^DSAMBR: 1000000,200000', 'AT^LENDC?': '^LENDC: 0,0,1,0,1' } as any)[b.atcmd];
      if (t !== undefined) return res({ retcode: 0, response: `\r\n${t}\r\n\r\nOK\r\n` });
    }
    if (p === '/action/get_mgdb_params') {
      const r = JSON.parse(await (await f(u, i)).text());
      for (const k of b.keys) { if (k in v) r.data[k] = v[k]; else if (/_dns$|nattype|nr5g_config/.test(k)) delete r.data[k]; }
      r.data.dialup_dial_status = o.dropNr && v.mnet_nr5g_config_mode === 'sa' ? 'disconnected' : 'connected';
      return res(r);
    }
    return f(u, i);
  };
  return { v, posts };
}
const srtIn = async () => { const d = new SrtDriver(); await d.login('192.168.8.1', 'admin', 'x'); return d; };

test('SRT858M: DNS — تغيير ورجوع، والشركة اللي تمنعه يرجع السابق، والراوتر اللي ما يعرفه بدون خيار', () => fast(async () => {
  let r = srtNet(); let d = await srtIn();
  assert.deepEqual(await d.getDns(), { manual: false });
  await d.setDns({ manual: true, primary: '8.8.8.8', secondary: '8.8.4.4' });
  assert.deepEqual(await d.getDns(), { manual: true, primary: '8.8.8.8', secondary: '8.8.4.4' });
  await d.setDns({ manual: false }); assert.deepEqual(await d.getDns(), { manual: false });
  assert.equal(r.posts.length, 2);
  r = srtNet({ blockDns: true }); d = await srtIn();
  await assert.rejects(d.setDns({ manual: true, primary: '1.1.1.1' }), /ما تسمح بهالـ DNS.*رجّعنا إعدادك السابق/);
  assert.equal(r.v.rt_wwan_v4_pri_dns, '');
  srtNet({ no: true }); d = await srtIn();
  assert.equal(d.getDns, undefined);
  assert.ok(!(await d.getLabs()).some((x: any) => x.id === 'nat' || x.id === 'nrmode'));
}));
test('SRT858M: نوع NAT ونظام 5G — نتأكد، والنت اللي ما يرجع ← إعداده السابق', () => fast(async () => {
  let r = srtNet(); let d = await srtIn();
  // مقفولة لين نطابق صفحة عضو: عرض بس وما ينرسل أمر
  assert.deepEqual((await d.getLabs()).find((x: any) => x.id === 'net').rows.map((x: any) => x.value), ['مقيّد', 'تلقائي']);
  for (const [k, v] of [['nat', 'full_cone_nat'], ['nrmode', 'sa']]) await assert.rejects(d.runLab(k, v), (e: any) => e.noChange === true);
  assert.equal(r.posts.length, 0);
  SrtDriver.netWrite = true;
  try {
  await d.runLab('nat', 'full_cone_nat');
  assert.deepEqual(r.posts[0], ['router_set_nattype', { rt_nattype_switch: 'on', rt_nattype_type: 'full_cone_nat' }]);
  assert.equal((await d.getLabs()).find((x: any) => x.id === 'nat').value, 'full_cone_nat');
  await assert.rejects(d.runLab('nat', 'x'), (e: any) => e.noChange === true);
  await d.runLab('nrmode', 'nsa'); assert.equal(r.v.mnet_nr5g_config_mode, 'nsa');
  r = srtNet({ dropNr: true }); d = await srtIn();
  await assert.rejects(d.runLab('nrmode', 'sa'), /النت ما رجع.*رجّعنا إعدادك السابق/);
  assert.equal(r.v.mnet_nr5g_config_mode, 'auto');
  r = srtNet({ refuse: true }); d = await srtIn();
  await assert.rejects(d.runLab('nrmode', 'sa'), /ما تغيّر شي/); assert.equal(r.posts.length, 1);
  } finally { SrtDriver.netWrite = false; }
}));
test('SRT858M: مودم يقبل الأوامر ← حد الشركة والمجاورة من QCRSRP · غيره بدون', () => fast(async () => {
  srtNet({ at: true }); let d = await srtIn();
  const cap = (await d.getLabs()).find((x: any) => x.id === 'cap');
  assert.deepEqual(cap.rows.map((x: any) => x.value), ['1 Gbps', '200 Mbps', 'نعم', 'نعم']);
  const near = (await d.getCells()).filter((c: any) => c.kind === 'neighbor');
  assert.deepEqual(near.map((c: any) => [c.pci, c.band, c.rsrp]), [['77', 3, -99.5]]);
  srtNet(); d = await srtIn();
  assert.ok(!(await d.getLabs()).some((x: any) => x.id === 'cap'));
}));

test('SRT858M: حد الاستهلاك — نفس خانات statistics.js وحدودها', () => {
  const f = { limit: '100', unit: 'GB', pct: '80', notify: '1', over: '0', reset: '3', day: '5' };
  assert.deepEqual(G.srtLimitBody(f), { statistics_mgmt_switch: 'on', statistics_data_limit: '100', statistics_threshold_percent: '80', statistics_data_limit_unit: 'GB', statistics_overtake_action: '0',
    statistics_notify_switch: 'on', statistics_auto_clean_switch: 'on', statistics_auto_clean_mode: '3', statistics_billing_day: 1, statistics_auto_clean_day: '5' });
  assert.equal('statistics_auto_clean_day' in G.srtLimitBody({ ...f, reset: '1' }), false);
  for (const x of [{ limit: '0' }, { limit: '1.5' }, { limit: '1000', unit: 'TB' }, { pct: '101' }, { over: '1' }, { day: '31' }, { unit: 'KB' }]) assert.throws(() => G.srtLimitBody({ ...f, ...x }), (e: any) => e.noChange === true);
});
test('SRT858M: دمج الشبكتين وحد الاستهلاك والتصفير — نتأكد بالقراءة، واللي ما يعرفها ما تطلع', () => fast(async () => {
  for (const known of [true, false]) {
    srtModem({ at: false });
    const f = (globalThis as any).fetch, posts: [string, any][] = [];
    const v: any = { wifi_bandsteer_enable_state: 'bandsteer_disable', statistics_mgmt_switch: 'off', statistics_limit_source: '0', statistics_limit_unit_source: 'GB', statistics_overtake_action: '0' };
    (globalThis as any).fetch = async (u: string, i?: any) => {
      const res = (x: any) => ({ ok: true, status: 200, url: u, headers: { get: () => null }, text: async () => JSON.stringify(x) });
      if (/bandsteer_enable_state$|dsflow$/.test(u)) { const b = JSON.parse(i.body); posts.push([u.split('/').pop()!, b]); Object.assign(v, b, b.statistics_data_limit ? { statistics_limit_source: b.statistics_data_limit, statistics_limit_unit_source: b.statistics_data_limit_unit } : {}); return res({ retcode: 0 }); }
      if (u.endsWith('/get_mgdb_params') && known) { const r = JSON.parse(await (await f(u, i)).text()); for (const k of JSON.parse(i.body).keys) if (k in v) r.data[k] = v[k]; return res(r); }
      return f(u, i);
    };
    const d = await srtIn(), ids = (await d.getLabs()).map((x: any) => x.id);
    for (const k of ['steer', 'limit', 'usage-reset']) assert.equal(ids.includes(k), known, k);
    if (!known) continue;
    assert.equal(await d.runLab('steer', '1'), 'تم التشغيل');
    await d.runLab('limit', JSON.stringify({ limit: '200', unit: 'GB', pct: '90', notify: '0', over: '0', reset: 'off', day: '1' }));
    assert.equal(v.statistics_limit_source, '200');
    await d.runLab('usage-reset');
    assert.deepEqual(posts.map(x => x[0]), ['wifi_set_bandsteer_enable_state', 'statistics_set_dsflow', 'statistics_clear_dsflow']);
    await assert.rejects(d.runLab('limit', '{}'), (e: any) => e.noChange === true); assert.equal(posts.length, 3);
  }
}));
