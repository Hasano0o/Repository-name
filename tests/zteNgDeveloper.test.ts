/**
 * ZTE MU5250 / MC8830 — تثبيت الترددات «Access denied (-32002)» حتى بعد دخول ناجح (FULL ٦ نوفمبر ٩:٤٤ م):
 * أوامر الترددات (nwinfo_set_lte_ext_band · nwinfo_set_nrbandlock) ما لها مكان إلا في «خيارات المطوّر»
 * (#developer_options ← #developer_options_login لو developer_option_loginfo ≠ 1). الدخول:
 * zwrt_web.web_developer_option_login {password: sha(sha(كلمة)+salt)} بنفس الجلسة.
 * القديم: يدخل admin من جديد ويرجع نفس الرفض. الجديد: يدخل خيارات المطوّر بكلمة admin مرة وحدة ويعيد.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
declare const process: any;
const Module = require('module');
const origLoad = Module._load;
Module._load = function (req: string, ...rest: unknown[]) {
  if (req === 'expo-crypto') return { getRandomBytes: (n: number) => Uint8Array.from(require('crypto').randomBytes(n)) };
  if (req === '@react-native-async-storage/async-storage') {
    const m = new Map<string, string>();
    return { __esModule: true, default: { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); }, removeItem: async (k: string) => { m.delete(k); } } };
  }
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;
const realSet = setTimeout;
(globalThis as any).setTimeout = (fn: any, ms?: number) => realSet(fn, ms && ms >= 100 ? 1 : ms);

const nc = require('node:crypto');
const sha = (s: string) => nc.createHash('sha256').update(s).digest('hex').toUpperCase();
const PW = 'Admin#5250';
const SALT = 'a1b2c3d4';
const { publicKey } = nc.generateKeyPairSync('rsa', { modulusLength: 1024, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs1', format: 'pem' } });
const DEV_ONLY = /nwinfo_set_(lte_ext_band|nrbandlock)$/;

/** devPw: كلمة خيارات المطوّر (الافتراضي = كلمة الدخول) · ACL: الترددات تبي جلسة دخلت خيارات المطوّر، وgwl_bandlock مو موجود */
const ngNames: any[] = [];
function router(opts: { devPw?: string; httpsOnly?: boolean; model?: string; gwlInvalid?: boolean; listFmt?: boolean; nrNumeric?: boolean; defaults?: Record<string, string>; denyAll?: boolean } = {}) {
  const good = new Set<string>();
  const dev = new Set<string>();
  const log: string[] = [];
  let lte = '', nr = '', netSelect = 'WL_AND_5G';
  const flight: Record<string, string> = { V3E1: 'off', V3E2: 'off' };
  const devPw = opts.devPw ?? PW;
  const res = (body: unknown) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body) } as any);
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const https = url.startsWith('https://');
    const [{ params: [sess, , method, p] }] = JSON.parse(String(init.body));
    log.push(method);
    if (https) log.push('https');
    const ok = (o: unknown) => res([{ jsonrpc: '2.0', id: 1, result: [0, o] }]);
    const denied = () => res([{ jsonrpc: '2.0', id: 1, error: { code: -32002, message: 'Access denied' } }]);
    if (method === 'web_login_info') return ok({ zte_web_sault: SALT });
    if (method === 'web_login') {
      const s = nc.randomBytes(16).toString('hex');
      if (p.password === sha(sha(PW) + SALT)) { good.add(s); return ok({ result: 0, ubus_rpc_session: s }); }
      return ok({ result: 1, ubus_rpc_session: s });
    }
    // listFmt: lte_band = المثبّت الحين · lte_band_lock يتأخر (ثابت قديم) مثل MU5252 ٨ نوفمبر
    if (method === 'nwinfo_get_netinfo') return ok({ network_type: 'LTE', lte_rsrp: '-90', net_select: netSelect, nr5g_sa_band_lock: nr, ...(opts.listFmt ? { lte_band: lte || '1,3,7,8,20,28,38,40,41', lte_band_lock: '0x84' } : {}) });
    if (method === 'web_info') return ok({ developer_option_loginfo: dev.has(sess) ? '1' : '0', model: opts.model ?? 'MU5250' });
    if (!good.has(sess)) return denied();
    if (method === 'web_crt_get') return ok({ result: publicKey });
    if (method === 'web_http_enstr_set') return ok({ result: 'success' });
    if (method === 'web_developer_option_login') {
      if (p.password === sha(sha(devPw) + SALT)) { dev.add(sess); return ok({ result: '0' }); }
      return ok({ result: '1' });
    }
    if (method === 'nwinfo_set_gwl_bandlock') return opts.gwlInvalid ? res([{ jsonrpc: '2.0', id: 1, result: [2] }]) : denied();
    // httpsOnly: الكتابة على http مرفوضة كلها (مثل MU5250 ٧ نوفمبر: GET / على http = 405)
    if (opts.httpsOnly && /set_/.test(method) && !https) return denied();
    if (opts.httpsOnly && https && /set_/.test(method)) {
      if (method === 'nwinfo_set_lte_ext_band') { lte = p.lte_band_mask; return ok({ result: 'success' }); }
      if (method === 'nwinfo_set_netselect') { netSelect = p.net_select; return ok({ result: 'success' }); }
    }
    if (DEV_ONLY.test(method) && !dev.has(sess)) return denied();
    if (opts.denyAll && /_set_/.test(method)) return denied();
    const bad = () => res([{ jsonrpc: '2.0', id: 1, result: [2] }]);
    // listFmt (MU5252): lte_band "1,3" بس — القناع يرجع [2] · غيره (G5/MC888): القناع بس
    if (method === 'nwinfo_set_lte_ext_band') {
      if (opts.listFmt) { if (!p.lte_band) return bad(); lte = p.lte_band; return ok({ result: 'success' }); }
      if (!p.lte_band_mask) return bad();
    }
    if (method === 'nwinfo_set_nrbandlock' && opts.nrNumeric !== undefined && /^\d$/.test(p.nr5g_type) !== opts.nrNumeric) return bad();
    if (method === 'get' && p.config === 'zwrt_common_info') return ok({ values: { model_name: 'MU5250', device_market_name: 'ZTE TOPFLOW MU5252', wa_inner_version: 'BD_MU5252V1.0', hardware_version: 'HW1' } });
    if (method === 'get_wwaniface') return p.subid === 1 ? ok({ ipv4_address: '10.20.30.40', ipv4_dns_prefer: '8.8.8.8', ipv4_dns_standby: '1.1.1.1' }) : ok({});
    if (method === 'nwinfo_get_msim_netinfo') return opts.listFmt ? ok({
      msim_1_0_network_type: 'LTE', msim_1_0_wan_active_band: 'LTE BAND 3', msim_1_0_wan_active_channel: '1401', msim_1_0_lte_pci: '148', msim_1_0_cell_id: '283930', msim_1_0_lte_rsrp: '-67', msim_1_0_lte_rsrq: '-8', msim_1_0_lte_snr: '9', msim_1_0_ecio: '3.0', msim_1_0_lte_rssi: '-36',
      msim_1_1_network_type: '', msim_2_0_network_type: 'LTE', msim_2_0_lte_rsrp: '-99',
      msim_2_1_network_type: 'LTE', msim_2_1_wan_active_band: 'LTE BAND 20', msim_2_1_wan_active_channel: '6350', msim_2_1_lte_pci: '180', msim_2_1_cell_id: '128013569', msim_2_1_lte_rsrp: '-82', msim_2_1_lte_rsrq: '-11', msim_2_1_ecio: '6.0', msim_2_1_lte_rssi: '-49',
    }) : ok({});
    if (method === 'get_v3t_sim_info') return ok({ v3t_1_st_slot: '0', v3t_2_st_slot: '1' });
    if (method === 'get_device_info' && Array.isArray(p.deviceInfoList)) return ok({ V3E1_lpr_flight_status: flight.V3E1, V3E2_lpr_flight_status: flight.V3E2 });
    if (method === 'device_tsp_lpr_flight_mode_set') { if (p.moduleName !== 'web' || !/^V3E[12]$/.test(p.parameter) || !/^(on|off)$/.test(p.action)) return res([{ jsonrpc: '2.0', id: 1, result: [2] }]); flight[p.parameter] = p.action; return ok({ result: 'success' }); }
    if (method === 'router_modify_lan_hostname') { ngNames.push({ mac: p.mac, hostname: p.hostname }); return ok({ result: 'success' }); }
    if (method === 'router_get_modified_lan_hostname') return ok({ devices: ngNames });
    if (method === 'router_get_user_list_num') return ok({ access_total_num: 3, lan_num: 1, wireless_num: 2 });
    if (method === 'router_wireless_access_list') return ok({ wireless_access_list_info: p.start_id === 1 ? [
      { mac_address: 'aa:bb:cc:00:00:01', ip_address: '192.168.0.100', hostname: 'iPhone', interface_type: 'main_5g' },
      { mac_address: 'aa:bb:cc:00:00:02', ip_address: '192.168.0.101', hostname: '' }] : [] });
    if (method === 'router_lan_access_list') return ok({ lan_access_list_info: [{ mac_address: 'aa:bb:cc:00:00:03', ip_address: '192.168.0.102', hostname: 'PC' }] });
    if (method === 'get' && p.config === 'zwrt_zte_nwinfo') return opts.defaults ? ok({ values: opts.defaults }) : ok({});
    if (method === 'nwinfo_set_lte_ext_band') { lte = p.lte_band_mask; return ok({ result: 'success' }); }
    if (method === 'nwinfo_set_nrbandlock') { nr = p.nr5g_band; return ok({ result: 'success' }); }
    if (method === 'nwinfo_set_netselect') { netSelect = p.net_select; return ok({ result: 'success' }); }
    return ok({});
  };
  return { log, lte: () => lte, nr: () => nr, mode: () => netSelect, flight: () => flight };
}

const { ZteNgDriver } = require('../src/drivers/zteng/index');
const count = (log: string[], m: string) => log.filter(x => x === m).length;

test('MU5250: تثبيت 4G يحتاج خيارات المطوّر ← ندخلها بكلمة admin وينجح (كان: Access denied)', async () => {
  const r = router();
  const d = new ZteNgDriver();
  await d.login('192.168.0.11', 'admin', PW);
  await d.setBand([1, 3], undefined);
  assert.equal(r.lte(), '0x0000000000000005');
  assert.equal(count(r.log, 'web_developer_option_login'), 1);
});

test('MU5250: تثبيت 5G بعد خيارات المطوّر بنفس الجلسة ← بدون دخول ثاني', async () => {
  const r = router();
  const d = new ZteNgDriver();
  await d.login('192.168.0.12', 'admin', PW);
  await d.identify();
  await d.setBand([3], undefined);
  const logins = count(r.log, 'web_login');
  await d.setBand('keep', [78]);
  assert.equal(r.nr(), '78');
  assert.equal(count(r.log, 'web_login'), logins);
  assert.equal(count(r.log, 'web_developer_option_login'), 1);
});

test('MU5250: كلمة المطوّر غير كلمة الدخول ← رسالة واضحة، وما نعيد المحاولة لحالنا', async () => {
  const r = router({ devPw: 'SuperSecret' });
  const d = new ZteNgDriver();
  await d.login('192.168.0.13', 'admin', PW);
  await assert.rejects(d.setBand([3], undefined), (e: any) => /خيارات المطوّر/.test(e.message));
  const n = count(r.log, 'web_developer_option_login');
  assert.ok(n >= 1 && n <= 2, `محاولات كلمة المطوّر: ${n} (مرة لكل أصل http/https)`);
  const d2 = new ZteNgDriver();
  await d2.login('192.168.0.13', 'admin', PW);
  await assert.rejects(d2.setBand([3], undefined), (e: any) => /خيارات المطوّر/.test(e.message));
  assert.equal(count(r.log, 'web_developer_option_login'), n, 'ما جرّبنا الكلمة المرفوضة مرة ثانية');
});

test('MU5250: وضع الشبكة (صفحة عادية) ← بدون خيارات المطوّر', async () => {
  const r = router();
  const d = new ZteNgDriver();
  await d.login('192.168.0.14', 'admin', PW);
  await d.setNetworkMode('03');
  assert.equal(count(r.log, 'web_developer_option_login'), 0);
  assert.ok(r.mode() !== 'WL_AND_5G', r.mode());
});

test('MU5250: الكتابة على http مرفوضة كلها ← نكمّل على https (أصل الصفحة) وننجح، والمرة الجاية مباشرة', async () => {
  const r = router({ httpsOnly: true, devPw: 'other' });
  const d = new ZteNgDriver();
  await d.login('192.168.0.15', 'admin', PW);
  await d.setNetworkMode('03');
  assert.ok(r.mode() !== 'WL_AND_5G', r.mode());
  assert.ok(r.log.includes('https'), 'رحنا https');
  const before = r.log.length;
  await d.setNetworkMode('0803');
  const after = r.log.slice(before);
  assert.ok(!after.includes('web_login'), after.join(' | '));
});

const MU5252 = { model: 'ZTE TOPFLOW MU5252', listFmt: true, nrNumeric: true,
  defaults: { default_lte_ext_band_lock: '1,3,7,8,20,28,38,40,41', default_nr5g_sa_band_lock: '1,28,41,78', default_nr5g_nsa_band_lock: '1,28,41,78' } };

test('MU5252: lte_ext_band بصيغة صفحته { lte_band: "1,3" } (القناع كان يرجع [2] على كل تردد)', async () => {
  const r = router(MU5252);
  const d = new ZteNgDriver();
  await d.login('192.168.0.21', 'admin', PW);
  await d.setBand([1, 3], undefined);
  assert.equal(r.lte(), '1,3');
});

test('MU5252: يتعرّف كموديل لحاله (غير مؤكد) · «كل الترددات» = قائمة الراوتر الافتراضية مو قائمتنا', async () => {
  const r = router(MU5252);
  const d = new ZteNgDriver();
  await d.login('192.168.0.22', 'admin', PW);
  const p = await d.identify();
  assert.equal(p.id, 'mu5252');
  assert.ok(!p.verified);
  await d.setBand([], undefined);
  assert.equal(count(r.log, 'nwinfo_set_gwl_bandlock'), 0);
  assert.equal(r.lte(), '1,3,7,8,20,28,38,40,41');
});

test('MU5252: 5G SA بـ nr5g_type "0" (صفحته) — "SA" يرجع [2]', async () => {
  const r = router(MU5252);
  const d = new ZteNgDriver();
  await d.login('192.168.0.23', 'admin', PW);
  await d.identify();
  await d.setBand('keep', [78]);
  assert.equal(r.nr(), '78');
});

test('MU5250/G5 (القناع): القائمة ترجع [2] ← القناع hex مثل قبل', async () => {
  const r = router({ gwlInvalid: true });
  const d = new ZteNgDriver();
  await d.login('192.168.0.24', 'admin', PW);
  await d.setBand([3], undefined);
  assert.equal(r.lte(), '0x0000000000000004');
});

test('رفض بعد الدخول وخيارات المطوّر ← ما نعيد دورة الدخول مع كل تردد (كان ٨ دخولات في ٢٠ ثانية)', async () => {
  const r = router({ denyAll: true });
  const d = new ZteNgDriver();
  await d.login('192.168.0.25', 'admin', PW);
  await assert.rejects(d.setBand([3], undefined));
  const n = count(r.log, 'web_login');
  for (const b of [1, 8, 20]) await assert.rejects(d.setBand([b], undefined));
  assert.equal(count(r.log, 'web_login'), n);
});

test('MU5252: القناع lte_band_lock يتأخر ← المثبّت من lte_band (اللقطة والتأكد صح)', async () => {
  router(MU5252);
  const d = new ZteNgDriver();
  await d.login('192.168.0.26', 'admin', PW);
  await d.setBand([3], undefined);
  const snap = await d.readLockState();
  assert.equal(snap.data.lte_band_lock, '0x4');
  await d.setBand([1, 28], undefined);
  assert.equal((await d.readLockState()).data.lte_band_lock, '0x8000001');
});

test('معلومات الجهاز من صفحتهم: common_config (الاسم والإصدار) + get_wwaniface (الآي بي والـ DNS) بعد الدخول · المشغّل بالاسم', async () => {
  router(MU5252);
  const d = new ZteNgDriver();
  await d.login('192.168.0.27', 'admin', PW);
  const i = await d.getDeviceDetails();
  assert.equal(i.model, 'ZTE TOPFLOW MU5252');
  assert.equal(i.software, 'BD_MU5252V1.0');
  assert.equal(i.wanIp, '10.20.30.40');
  assert.equal(i.dns, '8.8.8.8 · 1.1.1.1');
});

test('الأجهزة المتصلة: واي فاي (router_wireless_access_list) + سلك (router_lan_access_list)', async () => {
  router(MU5252);
  const d = new ZteNgDriver();
  await d.login('192.168.0.28', 'admin', PW);
  const l = await d.getDevices();
  assert.deepEqual(l.map((x: any) => x.mac), ['AA:BB:CC:00:00:01', 'AA:BB:CC:00:00:02', 'AA:BB:CC:00:00:03']);
  assert.equal(l[0].name, 'iPhone');
  assert.equal(l[1].name, undefined);
  assert.equal(l[2].ip, '192.168.0.102');
  assert.deepEqual(l.map((x: any) => x.wifi), ['5', undefined, 'wired']);
  await d.renameDevice('AA:BB:CC:00:00:03', 'كمبيوتر');
  assert.deepEqual(ngNames, [{ mac: 'AA:BB:CC:00:00:03', hostname: 'كمبيوتر' }]);
  assert.equal((await d.getDevices())[2].name, 'كمبيوتر');
  ngNames.length = 0;
});

test('MU5252 الشريحة الأساسية (5G) مطفية: netinfo بدون خانات الإشارة ← التعرّف ينجح من بصمة الدخول (كان «ما يتعرّف»)', async () => {
  router(MU5252);
  const f0 = (globalThis as any).fetch;
  (globalThis as any).fetch = async (u: string, init?: any) => {
    if (/nwinfo_get_netinfo/.test(String(init?.body))) return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify([{ jsonrpc: '2.0', id: 1, result: [0, { net_select: 'WL_AND_5G' }] }]), json: async () => [{ jsonrpc: '2.0', id: 1, result: [0, { net_select: 'WL_AND_5G' }] }] };
    if (/web_language_get/.test(String(init?.body))) throw new Error('nope');
    return f0(u, init);
  };
  try {
    const d = new ZteNgDriver();
    assert.equal(await d.detect('192.168.0.29'), true);
  } finally { (globalThis as any).fetch = f0; }
});

test('MU5252 الشرايح الإضافية: nwinfo_get_msim_netinfo بالخانة من get_v3t_sim_info (4G1 = B3 -67 · 4G2 الخانة 1 = B20 -82)، SINR من ecio مثل صفحتهم', async () => {
  router(MU5252);
  const d = new ZteNgDriver();
  await d.login('192.168.0.30', 'admin', PW);
  const m = await d.getModems();
  assert.equal(m.length, 2);
  assert.deepEqual(m[0], { key: 'v3t1', label: 'شريحة 4G 1', off: undefined, network: 'LTE', band: 3, earfcn: 1401, pci: 148, cellId: '283930', rsrp: -67, rsrq: -8, sinr: 3, rssi: -36 });
  assert.equal(m[1].band, 20); assert.equal(m[1].rsrp, -82); assert.equal(m[1].pci, 180); assert.equal(m[1].sinr, 6);
});

test('راوتر بشريحة وحدة: ما فيه msim_ ← [] (البطاقة ما تطلع)', async () => {
  router();
  const d = new ZteNgDriver();
  await d.login('192.168.0.31', 'admin', PW);
  assert.deepEqual(await d.getModems(), []);
});

test('MU5252 تشغيل/إطفاء شريحة 4G: device_tsp_lpr_flight_mode_set (طفّ = action "on" مثل صفحتهم) + تأكد بالقراءة', async () => {
  const r = router(MU5252);
  const d = new ZteNgDriver();
  await d.login('192.168.0.32', 'admin', PW);
  await d.setModemPower('v3t2', false);
  assert.ok(r.log.includes('device_tsp_lpr_flight_mode_set'));
  assert.equal(r.flight().V3E2, 'on');
  await d.setModemPower('v3t2', true);
  assert.equal(r.flight().V3E2, 'off');
});
