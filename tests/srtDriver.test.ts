/**
 * زين SRT858M — التشفير والدخول مطابقين لكود الراوتر نفسه (encryption.js و md5.js من ملفات «مو مدعوم؟» ينشغلون هنا في vm).
 */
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
  assert.deepEqual(l[1], { mac: 'AA:BB:CC:00:11:33', blocked: true });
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
