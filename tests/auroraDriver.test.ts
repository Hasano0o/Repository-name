/**
 * STC 5G CPE «Aurora C082 Pro» — راوتر محاكى بنفس ردود /api.cgi (ubus) من كود صفحته:
 * الدخول hex_md5(rand + الكلمة) · _token = hex_md5(token|_ts) · الإشارة/الدمج/الأجهزة/الترددات/الواي فاي/الرسائل.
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
const crypto = require('crypto');
const P = require('../src/drivers/aurora/parse');
const { AuroraDriver } = require('../src/drivers/aurora/index');
const md5 = (s: string) => crypto.createHash('md5').update(Buffer.from(s, 'latin1')).digest('hex');

const INDEX = '<script src="js/base/xml_helper.js?_=5G240401"></script><script src="js/base/ajax_calls.js?_=5G240401"></script><script>if (typeof G_IS_OUTDOOR_CPE == "undefined") {}</script>';

test('Aurora: md5 الصفحة · التوكن · جسم الطلب', () => {
  assert.equal(P.pageMd5('abc'), '900150983cd24fb0d6963f7d28e17f72'); // md5_vm_test في الصفحة
  assert.equal(P.auroraPass('r4nd', '%Ab^1C2d'), md5('r4nd%Ab^1C2d'));
  assert.equal(P.auroraToken('', 5), '');
  assert.equal(P.auroraToken('tok', 1700000000), md5('tok|1700000000'));
  const b = JSON.parse(P.auroraBody({ a: 1, sms: { id: -1 } }, 'tok', 12));
  assert.deepEqual(b, { a: '1', sms: { id: '-1' }, _ts: '12', _token: md5('tok|12') });
  const raw = JSON.parse(P.auroraBody({ bands: { lte: [1, 3] } }, '', 12, false));
  assert.deepEqual(raw.bands.lte, [1, 3]);
  assert.match(P.auroraUserId(), /^[0-9a-z]{8}$/);
  assert.ok(P.isAuroraPage(INDEX));
  assert.equal(P.isAuroraPage('<html>/api/webserver/SesTokInfo</html>'), false);
});

test('Aurora: الإشارة من query_eng_info (NSA) · الدمج · الشبكة', () => {
  const eng = { rat: 'nr5g-nsa', data: {
    lte: { plmn: '42001', pci: '101', rsrp: '-88', rsrq: '-11', band: '3', dl_bandwidth: '20MHz', dl_earfcn: '1300', cell_id: '28411393', sinr: '13.4', rssi: '-60' },
    'nr5g-nsa': { pci: '512', rsrp: '-84', rsrq: '-10', sinr: '18', arfcn: '627264', band: 'n78', dl_bandwidth: '100' } } };
  const s = P.auroraSignal(eng, 22);
  assert.equal(s.network, '5G NSA'); assert.equal(s.rsrp, -88); assert.equal(s.sinr, 13.4); assert.equal(s.band, 'B3'); assert.equal(s.dlBandwidth, '20');
  assert.equal(s.nrRsrp, -84); assert.equal(s.nrBand, 'n78'); assert.equal(s.nrPci, '512'); assert.equal(s.nrArfcn, '627264');
  const sa = P.auroraSignal({ rat: 'nr5g-sa', data: { rsrp: '-95', sinr: '0', band: '78', pci: '7', tac: '1234', cell_id: '99' } }, 21);
  assert.equal(sa.network, '5G'); assert.equal(sa.nrRsrp, -95); assert.equal(sa.nrSinr, undefined); assert.equal(sa.rsrp, undefined); assert.equal(sa.tac, '1234');
  const ca = P.auroraCarriers({ ca_info: [{ is_pcc: 1, freq: '1300', band_width: '20', band: '3', pcid: '101', rsrp: '-88' }, { is_pcc: 0, freq: '100', band_width: '10', band: 'B1', pcid: '5' }], nr_ca_info: [{ is_pcc: true, freq: '627264', band_width: '100', band: 'n78', pcid: '512' }] });
  assert.deepEqual(ca.map((c: any) => `${c.tech}${c.band}${c.role}${c.bandwidth}`), ['LTE3PCC20', 'LTE1SCC10', 'NR78PCC100']);
  assert.equal(P.auroraNetwork(14), '4G');
  assert.equal(P.auroraSim({ pin_puk: { sim_status: 0 } }), 'absent');
  assert.deepEqual(P.auroraWan({ contextlist: [{ connection_status: 1, ipv4_ip: '10.1.2.3', ipv4_dns1: '1.1.1.1' }] }), { connected: true, ip: '10.1.2.3', dns: ['1.1.1.1'] });
});

test('Aurora: جسم الترددات ما يرسل قسم فاضي · 5G على nsa و sa · الفك = كل المدعوم', () => {
  const b = P.auroraBands({ bands: { wcdma: { support: [1], config: [1] }, lte: { support: [1, 3, 8, 28], config: [1, 3, 8, 28] }, 'nr-nsa': { support: [41, 78], config: [41, 78] }, nr: { support: [41, 78], config: [78] } } });
  assert.deepEqual(P.lockedOf(b.lte), []); assert.deepEqual(P.lockedOf(b.sa), [78]);
  const x = P.auroraBandBody(b, [3], [78]);
  assert.deepEqual(x.bands, { wcdma: [1], lte: [3], 'nr-nsa': [78], nr: [78] });
  const keep = P.auroraBandBody(b, undefined, undefined);
  assert.deepEqual(keep.bands.nr, [78]);
  const free = P.auroraBandBody(b, [], []);
  assert.deepEqual(free.bands.lte, [1, 3, 8, 28]); assert.deepEqual(free.bands.nr, [41, 78]);
  assert.deepEqual(P.auroraBandBody(b, [99], undefined).bands.lte, [1, 3, 8, 28]);
});

test('Aurora: الرسائل · الواي فاي · إخفاء الأسرار', () => {
  assert.equal(P.uniDecode(P.uniEncode('مرحبا Hi')), 'مرحبا Hi');
  const l = P.auroraSmsList({ sms: { count: '2', node_list: { s1: { id: '7', address: '900,', body: P.uniEncode('رصيدك'), date: '26,12,6,8,19,3,+3', read: '0' }, s2: { id: '8', protocol: '-2147483648', body: '' } } } });
  assert.deepEqual(l, [{ index: '7', phone: '900', content: 'رصيدك', date: '2026/12/06 08:19', unread: true }]);
  const cfg = { switch: 'on', maxassoc: '32', mode: '2.4G 5G GUEST', wifi_if_24G: { ssid: 'A', key: 'k', encryption: 'psk2+ccmp', hidden: '0', net_mode: '11bgn', channel: '6', bandwidth: 'HT20', isolate: '0', channel_list: { non_dfs: '1 2 3 4 5 6 7 8 9 10 11' } }, wifi_if_5G: { ssid: 'B', key: 'k5', channel: '0', bandwidth: 'HT80', channel_list: { non_dfs: '36 40 44 48', dfs: '52 56' } } };
  const r = P.auroraWifiRadios(cfg);
  assert.deepEqual(r.map((x: any) => `${x.band}:${x.channel}:${x.allowed.length}`), ['2.4:6:11', '5:0:6']);
  const body = P.auroraWifiBody(cfg, '5', '44');
  assert.deepEqual(body.wifi_if_5G, { ssid: 'B', encryption: undefined, key: 'k5', hidden: undefined, net_mode: undefined, channel: '44', bandwidth: 'HT80', isolate: undefined });
  assert.equal(body.wifi_if_24G, undefined); assert.equal(body.mode, '2.4G 5G GUEST');
  const dual = P.auroraWifiBody({ ...cfg, mode: 'DUAL', wifi_if_DUAL: { ssid: 'D', key: 'kd' } }, '2.4', '11');
  assert.equal(dual.wifi_if_24G.channel, '11'); assert.equal(dual.wifi_if_5G.channel, '0'); assert.equal(dual.wifi_if_DUAL.ssid, 'D');
  const m = P.auroraMask({ imei: '490154203237518', a: { key: 'pw', ssid: 'x', iccid: '8996601234567890123' }, n: '12345678901234567' });
  assert.equal(m.imei, '«محذوف»'); assert.equal(m.a.key, '«محذوف»'); assert.equal(m.a.ssid, 'x'); assert.equal(m.n, '«محذوف»');
});

/** راوتر محاكى */
function aurora(pw: string) {
  const log: string[] = [];
  let tok = '', sid = '', retry = 5, rand = '';
  const bands = { wcdma: { support: [1], config: [1] }, lte: { support: [1, 3, 8, 28], config: [1, 3, 8, 28] }, 'nr-nsa': { support: [41, 78], config: [41, 78] }, nr: { support: [41, 78], config: [41, 78] } };
  let alias = ''; let blocked: string[] = [];
  const sent: any[] = [];
  const wifi: any = { switch: 'on', maxassoc: '32', mode: '2.4G 5G',
    wifi_if_24G: { ssid: 'Home24', key: 'oldpass24', encryption: 'psk2+ccmp', hidden: '0', net_mode: '11bgnax', channel: '6', bandwidth: 'HT20', isolate: '0', extra: 'x' },
    wifi_if_5G: { ssid: 'Home5', key: 'oldpass5g', encryption: 'psk2+ccmp', hidden: '0', net_mode: '11anacax', channel: '36', bandwidth: 'HT80', isolate: '1' },
    wifi_if_DUAL: { ssid: 'HomeD', key: 'oldpassdd', encryption: 'sae-mixed', hidden: '0' },
    wifi_if_GUEST: { band_mode: '2.4G', ssid: 'Guest1', key: 'guestpass', encryption: 'psk2+ccmp', hidden: '0', isolate: '0', maxassoc: '16' } };
  let jar = '';
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const headers = new Map<string, string>();
    // مثل الآيفون (ExpoURLSessionTask): جرة النظام + ترويستنا مضافة فوقها بفاصلة
    const useJar = init?.credentials !== 'omit';
    const cookie = [useJar ? jar : '', init?.headers?.Cookie ?? ''].filter(Boolean).join(',');
    const res = (o: any) => {
      if (useJar && headers.has('set-cookie')) jar = headers.get('set-cookie')!.split(';')[0];
      return { ok: true, status: 200, url, headers: { get: (k: string) => headers.get(k.toLowerCase()) ?? null }, text: async () => typeof o === 'string' ? o : JSON.stringify(o) } as any;
    };
    if (u.pathname === '/') return res(INDEX);
    if (u.pathname === '/data/config.json') return res({ PLATFORM: 'WW_OPERATOR_STC', MODEL: 'WW_PRODUCT_MODEL_C082', SUBMODEL: 'WW_STC_TOB' });
    if (u.pathname !== '/api.cgi') return res('');
    const p = u.searchParams.get('path'), m = u.searchParams.get('method');
    const body = init?.body ? JSON.parse(init.body) : null;
    log.push(`${init?.method ?? 'GET'} ${p}.${m}`);
    if (body && tok) assert.equal(body._token, md5(tok + '|' + body._ts), 'التوكن لازم يطابق ajax_calls.js');
    if (p === 'router' && m === 'get_feature_list') return res({ features: { username: 1 } });
    if (p === 'account' && m === 'get_retrytimes_and_time') return res({ result: 0, retry_times: retry, remain_time: 0 });
    if (p === 'account' && m === 'get_rand') { rand = 'R' + body.user_id; return res({ result: 0, rand }); }
    if (p === 'account' && m === 'login') {
      if (body.username === 'admin' && body.password === md5(rand + pw)) { sid = 'S1'; tok = 'T0K'; headers.set('set-cookie', 'CGISID=abc123; path=/'); return res({ result: 3, _token: tok }); }
      retry--; return res({ result: 1 });
    }
    if (!sid || cookie !== 'CGISID=abc123') return res({ system_err: 'session no exist' });
    if (p === 'cm' && m === 'get_cell_info') return res({ celluar_basic_info: { data_mode: 22, network_name: 'STC', roaming: 0 }, signal_info: [{ rat: '4g', level: 4 }] });
    if (p === 'cm' && m === 'query_eng_info') return res({ result: 0, eng_info: { rat: 'nr5g-nsa', data: { lte: { rsrp: '-90', sinr: '10', band: '3', pci: '1' }, 'nr5g-nsa': { rsrp: '-85', sinr: '15', band: '78', pci: '9' } } } });
    if (p === 'cm' && m === 'get_current_wan_info') return res({ wan_type: 'mobile', contextlist: [{ connection_status: 1, ipv4_ip: '10.0.0.5', ipv4_dns1: '8.8.8.8' }] });
    if (p === 'sim' && m === 'get_sim_status') return res({ pin_puk: { sim_status: 1, pin_status: 5 } });
    if (p === 'cm' && m === 'eng_get_bands') return res({ result: 0, bands });
    if (p === 'cm' && m === 'eng_set_bands') {
      assert.equal(typeof body.bands.lte[0], 'number', 'eng_set_bands أرقام مو نص (toStringData:false)');
      for (const [k, v] of Object.entries(body.bands)) { assert.ok((v as number[]).length, 'قسم فاضي: ' + k); (bands as any)[k].config = v; }
      return res({ result: 0, cm: { setting_response: 'OK' } });
    }
    if (p === 'statistics' && m === 'get_conn_clients_info') {
      if (body.request_type === 'get_forbidden_users') return res({ result: 0, clients_info: blocked.map(mac => ({ mac })) });
      return res({ result: 0, clients_info: [{ mac: 'aa:bb:cc:dd:ee:ff', ip: '192.168.8.100', name: 'phone', alias, type: 'WIFI' }] });
    }
    if (p === 'statistics' && m === 'get_black_white_mode') return res({ result: 0, mode: 'black' });
    if (p === 'statistics' && m === 'set_alias') { assert.equal(body.mac, 'AA:BB:CC:DD:EE:FF'); alias = body.alias; return res({ result: 0 }); }
    if (p === 'statistics' && m === 'set_forbidden') { blocked = body.enable === '1' ? [body.mac] : []; return res({ result: 0 }); }
    if (p === 'statistics' && m === 'stat_get_common_data') return res({ statistics: { rx_bytes: '100', tx_bytes: '50', duration: '60', total_rx_bytes: '1000', total_tx_bytes: '500' } });
    if (p === 'wireless' && m === 'wifi_get_ap_config') return res({ result: 0, config: wifi });
    if (p === 'wireless' && m === 'wifi_get_timed_off_status') return res({ result: 0, status: wifi.timedOff ?? 'on' });
    if (p === 'wireless' && m === 'wifi_set_ap_config') {
      const { _ts, _token, ...b } = body; sent.push(b);
      for (const [k, v] of Object.entries(b)) wifi[k] = v && typeof v === 'object' ? { ...wifi[k], ...(v as any) } : v;
      return res({ result: 0 });
    }
    return res({ result: 9 });
  };
  return { log, wifi, sent, bands, expire: () => { sid = ''; } };
}

test('Aurora: دخول ← الإشارة والشبكة والجهاز · الجلسة راحت ← دخول جديد', async () => {
  const r = aurora('%Ab^1C2d');
  const d = new AuroraDriver();
  assert.ok(await d.detect('192.168.8.1'));
  await d.login('192.168.8.1', 'admin', '%Ab^1C2d', { fresh: true });
  const s = await d.getSignal();
  assert.equal(s.rsrp, -90); assert.equal(s.nrRsrp, -85); assert.equal(s.network, '5G NSA');
  const n = await d.getNetworkInfo();
  assert.equal(n.operator, 'STC'); assert.equal(n.connected, true);
  const det = await d.getDeviceDetails();
  assert.equal(det.model, 'C082'); assert.equal(det.wanIp, '10.0.0.5');
  assert.deepEqual((await d.getUsage()), { downloadBytes: 1000, uploadBytes: 500, monthSecs: undefined });
  r.expire();
  assert.equal((await d.getDevices())[0].mac, 'AA:BB:CC:DD:EE:FF');
  await d.renameDevice('AA:BB:CC:DD:EE:FF', 'جوال أبوي');
  assert.deepEqual((await d.getDevices()).map((x: any) => [x.name, x.hostName]), [['جوال أبوي', 'phone']]);
  assert.equal(r.log.filter(x => x === 'POST account.login').length, 2);
});

test('Aurora: كلمة غلط ← رسالة واضحة · الخلفية ما تعيد الكلمة المرفوضة', async () => {
  const r = aurora('good');
  const d = new AuroraDriver();
  await assert.rejects(d.login('192.168.8.1', 'admin', 'bad', { fresh: true }), /رفض الكلمة.*باقي 4/);
  await assert.rejects(d.login('192.168.8.1', 'admin', 'bad'), /رفضها الراوتر قبل/);
  assert.equal(r.log.filter(x => x === 'POST account.login').length, 1);
});

test('Aurora: تثبيت ترددات 4G/5G ← نتأكد بالقراءة · لقطة وإرجاع · الحظر', async () => {
  const r = aurora('pw');
  const d = new AuroraDriver();
  await d.login('192.168.8.1', 'admin', 'pw', { fresh: true });
  const snap = await d.readLockState();
  await d.setBand([3], [78]);
  assert.deepEqual(r.bands.lte.config, [3]); assert.deepEqual(r.bands['nr-nsa'].config, [78]); assert.deepEqual(r.bands.wcdma.config, [1]);
  const c = await d.getBandConfig();
  assert.deepEqual(c.locked, [3]); assert.deepEqual(c.nrLocked, [78]);
  await d.setBand('keep', []);
  assert.deepEqual(r.bands.lte.config, [3]); assert.deepEqual(r.bands.nr.config, [41, 78]);
  await d.restoreLockState(snap);
  assert.deepEqual(r.bands.lte.config, [1, 3, 8, 28]);
  await d.blockDevice('aa-bb-cc-dd-ee-ff', true);
  assert.equal((await d.getBlockedDevices())[0].blocked, true);
});

/** النوم بين التأكيدات ما نبيه في الاختبار */
const quick = async <X>(fn: () => Promise<X>): Promise<X> => { const RT = setTimeout; (globalThis as any).setTimeout = (f: any, ms = 0) => RT(f, ms >= 3000 && ms <= 8000 ? 0 : ms); try { return await fn(); } finally { (globalThis as any).setTimeout = RT; } };

test('Aurora: مركز التحكم — نفس حقول wireless.html بالضبط', async () => {
  const r = aurora('pw');
  const d = new AuroraDriver();
  await d.login('192.168.8.1', 'admin', 'pw', { fresh: true });
  await quick(async () => {
    let x = await d.getExtras();
    assert.deepEqual(x.bands, [{ band: '2.4', on: true }, { band: '5', on: true }]);
    assert.deepEqual(x.wifiNets.map((n: any) => [n.index, n.name, n.secured]), [['24', 'Home24', true], ['5', 'Home5', true]]);
    assert.equal(x.guest.on, false); assert.equal(x.guest.noTimer, true);
    // الضيوف
    await d.setGuest(true);
    assert.deepEqual(r.sent.at(-1), { mode: '2.4G 5G GUEST', wifi_if_GUEST: { band_mode: '2.4G', ssid: 'Guest1', encryption: 'psk2+ccmp', key: 'guestpass', hidden: '0', isolate: '1', maxassoc: '16' } });
    assert.equal((await d.getExtras()).guest.on, true);
    // الاسم والكلمة: كل الحقول الثانية كما هي، وبدون حقول ما ترسلها الصفحة
    await d.setWifiNames([{ index: '24', name: 'Home24' }, { index: '5', name: 'Fast5' }], 'newpass99');
    assert.deepEqual(r.sent.at(-1), { switch: 'on', maxassoc: '32', mode: '2.4G 5G GUEST',
      wifi_if_24G: { ssid: 'Home24', encryption: 'psk2+ccmp', key: 'newpass99', hidden: '0', net_mode: '11bgnax', channel: '6', bandwidth: 'HT20', isolate: '0' },
      wifi_if_5G: { ssid: 'Fast5', encryption: 'psk2+ccmp', key: 'newpass99', hidden: '0', net_mode: '11anacax', channel: '36', bandwidth: 'HT80', isolate: '1' } });
    // حد الأجهزة أقل من الضيوف ← ينزل معه
    await d.setMaxUsers('5', 10);
    assert.equal(r.sent.at(-1).maxassoc, '10'); assert.deepEqual(r.sent.at(-1).wifi_if_GUEST, { maxassoc: '10' });
    // إطفاء 2.4 ← الوضع بترتيب الصفحة، ونرسل شبكة 5 بس
    await d.setBandOn('2.4', false);
    assert.equal(r.sent.at(-1).mode, '5G GUEST'); assert.equal(r.sent.at(-1).wifi_if_24G, undefined);
    await d.setGuest(false);
    const n = r.sent.length;
    await assert.rejects(d.setBandOn('5', false), /آخر شبكة/);
    await assert.rejects(d.setWifiNames([{ index: '5', name: 'بيتي' }]), /إنجليزي/);
    await assert.rejects(d.setWifiNames([{ index: '5', name: 'Guest1' }]), /شبكة الضيوف/);
    await assert.rejects(d.setWifiNames([], 'short'), /من ٨ إلى ٣٢/);
    r.wifi.timedOff = 'off';
    await assert.rejects(d.setGuest(true), /الإطفاء المجدول/);
    r.wifi.timedOff = 'on'; r.wifi.mode = 'DUAL';
    await assert.rejects(d.setBandOn('5', false), /دامج/);
    assert.equal(r.sent.length, n, 'الرفض ما يرسل شي');
    x = await d.getExtras();
    assert.equal(x.bands, undefined); assert.deepEqual(x.wifiNets.map((q: any) => q.name), ['HomeD']);
    await d.setWifiNames([{ index: 'dual', name: 'OneNet' }]);
    assert.deepEqual(r.sent.at(-1).wifi_if_DUAL, { ssid: 'OneNet', encryption: 'sae-mixed', key: 'oldpassdd', hidden: '0' });
    assert.deepEqual(r.sent.at(-1).wifi_if_5G, { channel: '36', bandwidth: 'HT80', isolate: '1' });
  });
  assert.equal(new AuroraDriver('asr').getExtras, undefined, 'جيب ASR بدون كتابة');
  await assert.rejects(d.getPageChunk('set_reboot'), /مو معروفة/);
});

test('Aurora: صفحات FULL ما فيها شي خطر · فيها صفحة وضع الشبكة والردود الخام', () => {
  const pages: string[] = new AuroraDriver().afterLoginPages();
  assert.ok(pages.includes('/html/set_network.html') && pages.includes('/_bandly/aurora/cm.eng_get_bands.json') && pages.includes('/data/config.json'));
  assert.ok(!pages.filter(p => !p.startsWith('/_bandly/')).some(p => /reboot|reset|upgrade|logout|restore|firmware/i.test(p)));
});

test('جيب ASR (SAM 4G): التعرّف بعلامة asr، الدخول بالكلمة صغيرة، الشبكة من get_link_context، وما يمسك صفحة Aurora', async () => {
  const SAM = '<script src="js/base/xml_helper.js?_=asr001"></script><script src="js/base/ajax_calls.js?_=asr002"></script>';
  assert.equal(P.isAsrMifiPage(SAM), true);
  assert.equal(P.isAsrMifiPage(INDEX), false);
  assert.equal(P.isAuroraPage(SAM), false);
  let rand = '', logged = false, primed = false;
  const logins: any[] = [];
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const headers = new Map<string, string>();
    const res = (o: any) => ({ ok: true, status: 200, url, headers: { get: (k: string) => headers.get(k.toLowerCase()) ?? null }, text: async () => typeof o === 'string' ? o : JSON.stringify(o) } as any);
    if (u.pathname === '/') return res(SAM);
    if (u.pathname === '/login.html') { headers.set('set-cookie', 'WEBSID=w1; path=/'); return res('<html>login</html>'); }
    const body = init?.body ? JSON.parse(init.body) : null;
    if (u.searchParams.get('multicalls') === '1') {
      assert.equal(body.requests.length, 4); assert.equal(body.requests[0].method, 'get_link_context');
      primed = /WEBSID=w1/.test(init.headers?.Cookie ?? '');
      return res({ responses: [{ data: { contextlist: [] } }, { data: { result: 0 } }, { data: { result: 0 } }, { data: { result: 0 } }] });
    }
    const p = u.searchParams.get('path'), m = u.searchParams.get('method');
    // جيب SAM M50 (١٢ ديسمبر): account.* ترد 4 لين الصفحة تبدأ (login.html + multicalls)، و _ts/_token كمان 4
    if (p === 'account' && !primed) return res({ result: 4 });
    if (init?.body) assert.equal(init.headers['X-Requested-With'], 'XMLHttpRequest');
    if (body && ('_ts' in body || '_token' in body)) return res({ result: 4 }); // جهاز SAM M50 (١٢ ديسمبر): صفحته ما ترسلها، وبها يرد 4
    if (init?.body) assert.equal(u.searchParams.get('timeout'), '20', 'مثل ajaxHandler في صفحته');
    if (p === 'account' && m === 'get_retrytimes_and_time') return res({ result: 0, retry_times: 5, remain_time: 0 });
    if (p === 'account' && m === 'get_rand') { rand = 'R' + body.user_id; return res({ result: 0, rand }); }
    if (p === 'account' && m === 'login') {
      logins.push(body);
      logged = body.password === md5(rand + 'abcd1234');
      if (logged) headers.set('set-cookie', 'CGISID=x; path=/');
      return res(logged ? { result: 3, _token: 'T' } : { result: 1 });
    }
    if (!logged) return res({ system_err: 'session no exist' });
    if (p === 'cm' && m === 'get_link_context') return res({ result: 0, signal_info: { level: 4, rat: '4g' } });
    if (p === 'cm' && m === 'get_cell_info') return res({ result: 9 });
    return res({ result: 9 });
  };
  assert.equal(await new AuroraDriver().detect('192.168.8.1'), false);
  assert.deepEqual(JSON.parse(P.asrBody({ type: 'admin', n: 5 })), { type: 'admin', n: '5' });
  assert.equal(P.asrMergeCookies('A=1', 'B=2; path=/, A=3; HttpOnly'), 'A=3; B=2');
  const d = new AuroraDriver('asr');
  assert.equal(d.id, 'asr-mifi');
  assert.equal(await d.detect('192.168.8.1'), true);
  assert.equal((await d.identify()).writeUnverified, true);
  await d.login('192.168.8.1', 'admin', 'ABCD1234', { fresh: true });
  assert.equal(logins.length, 1);
  assert.equal((await d.getSignal()).network, '4G');
});

test('Aurora: «/» تحوّل لـ my.5g.device (أندرويد) أو الجوال يمنعها (آيفون) ← نتعرّف وندخل', async () => {
  const LOGIN = '<script src="js/base/ajax_calls.js?_=5G240401"></script><script>if (typeof G_IS_OUTDOOR_CPE == "undefined") {} ajaxHandler(p, "get_retrytimes_and_time")</script>';
  assert.ok(P.isAuroraLogin(LOGIN));
  assert.equal(P.isAuroraLogin(LOGIN.replace('5G240401', 'asr001')), false);
  // أندرويد: كل طلب GET يتحوّل للاسم، وPOST على العنوان يضيع جسمه مثل تحويل 302 الحقيقي
  aurora('pw');
  const real = (globalThis as any).fetch;
  const posts: string[] = [];
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    if (init?.method === 'POST') { posts.push(u.host); if (u.host !== 'my.5g.device') return real(url, { ...init, method: 'GET', body: undefined }); }
    const r = await real(url, init);
    if (u.host !== 'my.5g.device') r.url = url.replace(u.host, 'my.5g.device');
    return r;
  };
  const a = new AuroraDriver();
  assert.ok(await a.detect('192.168.8.1'));
  await a.login('192.168.8.1', 'admin', 'pw', { fresh: true });
  assert.equal((await a.getSignal()).nrRsrp, -85);
  assert.ok(posts.length && posts.every(h => h === 'my.5g.device'));
  // آيفون: الصفحات ممنوعة، والأوامر على العنوان شغالة
  aurora('pw');
  const api = (globalThis as any).fetch;
  (globalThis as any).fetch = async (url: string, init?: any) => { if (!new URL(url).pathname.startsWith('/api.cgi')) throw new Error('App Transport Security'); return api(url, init); };
  const b = new AuroraDriver();
  assert.ok(await b.detect('192.168.8.1'));
  await b.login('192.168.8.1', 'admin', 'pw', { fresh: true });
  assert.equal((await b.getSignal()).rsrp, -90);
  // شي ثاني ما يرد على الأوامر = مو Aurora
  (globalThis as any).fetch = async () => { throw new Error('refused'); };
  assert.equal(await new AuroraDriver().detect('192.168.8.1'), false);
});
