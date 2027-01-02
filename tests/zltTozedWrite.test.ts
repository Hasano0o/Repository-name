/** ZLT V3T (Tozed) — الأوامر بحقول صفحته (router-ZLT-V3T-4G-FULL-1231-2105) على راوتر محاكى يحفظ فعلاً */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
(globalThis as any).__DEV__ = false;
const RT = setTimeout, RN = Date.now; let skew = 0;
(globalThis as any).setTimeout = (f: any, ms = 0) => RT(ms >= 500 && ms <= 20_000 ? () => { skew += ms; f(); } : f, ms >= 500 && ms <= 20_000 ? 0 : ms);
Date.now = () => RN() + skew;
const { ZltTozedDriver } = require('../src/drivers/zteufi/tozed');
const { tzHex, tzBandList, tzZeact, tzPort, tzApn, tzWhyHidden, tzSmsDate } = require('../src/drivers/zteufi/tozedParse');

function router(o: { nv?: any; bands?: any; drop?: string[] } = {}) {
  const st: any = {
    posts: [], boots: 0, ok: true, bands: o.bands ?? { band40: '1', band_state: 'yes' }, sms: [{ id: '7', number: '+218911', content: '0645063106460628', tag: '1', date: '26,12,31,20,5,1,+2' }, { id: '8', number: '1', content: '00480069', tag: '2', date: '26,12,31,20,5,1,+2' }],
    nv: { nv_arfcn: '38750', nv_pci: '153', actionlte: '0', cellParaIdlte: '', uarfcnlte: '', CellLockSet: '', wifi_cur_state: '1', HideSSID: '1', NoForwarding: '0', WPAPSK1_encode: btoa('oldpass12'), MAX_Station_num: '32', MAX_Access_num: '10', SSID1: 'cpe', AuthMode: 'WPA2PSK', EncrypType: 'AES', DefaultKeyID: '0', Key1Str1: '12345',
      WirelessMode: '4', CountryCode: 'sa', Channel: '12', HT_MCS: '', wifi_band: 'b', wifi_11n_cap: '1', m_MAX_Access_num: '0', wifi_channel_selection_times: '60', wifi_channel_selection_dcs: '0', WscModeOption: '0',
      ACL_mode: '0', wifi_mac_black_list: '', wifi_hostname_black_list: '', user_ip_addr: '192.168.0.9', net_select: 'NETWORK_auto', is_show_4g_3g_select: 'no', is_show_3g_select: 'no', upnpEnabled: '0', DMZEnable: '0', DMZIPAddress: '', PortForwardEnable: '0',
      monthly_rx_bytes: '5000', monthly_tx_bytes: '700', monthly_time: '60', tz_wcdma_bands: '', APN_config0: 'LY($)net.ly($)*99#($)x($)none($)($)($)IP($)auto($)($)auto($)($)', m_profile_name: 'LY', apn_mode: 'manual', main_nat: '1', ...o.nv },
  };
  const res = (t: any) => ({ ok: true, status: 200, url: 'http://192.168.0.1/', headers: { get: () => null }, text: async () => (typeof t === 'string' ? t : JSON.stringify(t)) } as any);
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url), cmd = u.searchParams.get('cmd') ?? '';
    if (u.pathname === '/reqproc/proc_get') {
      if (cmd === 'system_status') return res({ platform_version: 'V3T', network_type: 'LTE', service_status: 'ok', rsrp: '-101', downlink_rate: '39954', uplink_rate: '4021', online_time: '4338', downlink_traffic: '8', uplink_traffic: '9' });
      if (cmd === 'get_token') return res({ token: 'abcd' });
      if (cmd === 'station_list') return res({ station_list: [{ mac_addr: 'aa:bb:cc:00:00:01', hostname: 'me', ip_addr: '192.168.0.9' }, { mac_addr: 'aa:bb:cc:00:00:02', hostname: 'tv', ip_addr: '192.168.0.10' }] });
      if (cmd === 'sms_data_total') { assert.equal(u.searchParams.get('order_by'), 'order by id desc'); return res({ messages: st.sms }); }
      if (cmd === 'sms_cmd_status_info') return res({ sms_cmd_status_result: '3' });
      return res(Object.fromEntries(cmd.split(',').map(k => [k, k === 'loginfo' ? (st.ok ? 'ok' : '') : st.nv[k] ?? ''])));
    }
    const b: any = Object.fromEntries(new URLSearchParams(init.body)); const n = st.nv, g = b.goformId;
    if (g === 'TZ_GET_LOCK_BAND') return res(st.bands);
    st.posts.push(b); assert.equal(b.CSRFToken, 'abcd', g); assert.equal(b.isTest, 'false');
    if (g === 'SET_WIFI_SSID1_SETTINGS') Object.assign(n, { SSID1: b.ssid, HideSSID: b.broadcastSsidEnabled, MAX_Access_num: b.MAX_Access_num, NoForwarding: b.NoForwarding, WPAPSK1_encode: b.passphrase });
    if (g === 'SET_WIFI_INFO') n.Channel = b.selectedChannel;
    if (g === 'WIFI_MAC_FILTER') Object.assign(n, { ACL_mode: b.ACL_mode, ...(b.wifi_mac_black_list !== undefined ? { wifi_mac_black_list: b.wifi_mac_black_list, wifi_hostname_black_list: b.wifi_hostname_black_list } : {}) });
    if (g === 'LOCK_FREQUENCY') Object.assign(n, { actionlte: b.actionlte, cellParaIdlte: b.cellParaIdlte, uarfcnlte: b.uarfcnlte, CellLockSet: 'CellSuccess' });
    if (g === 'REBOOT_DEVICE') st.boots++;
    if (g === 'SET_BEARER_PREFERENCE') n.net_select = b.BearerPreference;
    if (g === 'VIRTUAL_SERVER') n.PortForwardEnable = b.PortForwardEnable;
    if (g === 'FW_FORWARD_ADD') n.PortForwardRules_0 = [b.ipAddress, b.portStart, b.portEnd, { TCP: 1, UDP: 2, 'TCP&UDP': 3 }[b.protocol as string], b.comment].join(',');
    if (g === 'FW_FORWARD_DEL') n['PortForwardRules_' + parseInt(b.delete_id, 10)] = '';
    if (g === 'TZ_SET_LOCK_BAND') { const l = b.band_list.split(',').map(Number); for (const k of Object.keys(st.bands)) { const x = Number(k.slice(4)); if (x && st.bands[k] !== '3') st.bands[k] = l[(x - 1) >> 3] >> ((x - 1) & 7) & 1 ? '1' : '0'; } return res({ result: '0' }); }
    if (o.drop?.includes(g)) throw new Error('Network request failed');
    return res({ result: 'success' });
  };
  const d = new ZltTozedDriver(); d.host = '192.168.0.1';
  return { st, d };
}

test('الشبكة المخفية: السبب يطلع، و«إظهار» يغيّر الإخفاء بس (الاسم والكلمة والعدد مثل ما هي)', async () => {
  const { st, d } = router();
  const labs = await d.getLabs();
  assert.deepEqual(labs[0].rows.filter((x: any) => x.label === 'السبب').length, 2, 'مخفية + قناة ١٢');
  assert.equal(labs.find((x: any) => x.id === 'tz-show').value, '0');
  assert.ok(!JSON.stringify(labs).includes('oldpass12') && !JSON.stringify(labs).includes(btoa('oldpass12')), 'الكلمة ما تطلع');
  assert.match(await d.runLab('tz-show', '1'), /ظاهرة/);
  const b = st.posts[0];
  assert.deepEqual([b.goformId, b.ssid, b.broadcastSsidEnabled, b.MAX_Access_num, b.security_mode, b.cipher, b.security_shared_mode, atob(b.passphrase), b.NoForwarding, b.WEP1Select], ['SET_WIFI_SSID1_SETTINGS', 'cpe', '0', '10', 'WPA2PSK', '1', '1', 'oldpass12', '0', '1']);
  assert.equal(st.posts.length, 1);
});
test('الواي فاي انقطع وهو يتطبّق ← «أرسلنا» مو خطأ · بدون كلمة مقروءة ← ما نرسل', async () => {
  assert.match(await router({ drop: ['SET_WIFI_SSID1_SETTINGS'] }).d.runLab('tz-show', '1'), /أرسلنا/);
  const { st, d } = router({ nv: { WPAPSK1_encode: '' } });
  await assert.rejects(d.runLab('tz-show', '1'), (e: any) => e.noChange === true); assert.equal(st.posts.length, 0);
});
test('القناة · الاسم · الحد', async () => {
  const { st, d } = router();
  await d.setWifiChannel('2.4', '6'); assert.equal(st.nv.Channel, '6'); assert.equal(st.posts[0].countryCode, 'SA'); assert.equal(st.posts[0].abg_rate, '0');
  await assert.rejects(d.setWifiChannel('2.4', '13'), (e: any) => e.noChange);
  await d.setWifiNames([{ index: '1', name: 'بيتي' }], 'newpass99'); assert.equal(st.nv.SSID1, 'بيتي'); assert.equal(atob(st.nv.WPAPSK1_encode), 'newpass99');
  await assert.rejects(d.runLab('tz-max', '{"n":"1"}'), /أجهزة متصلة/);
});
test('الحظر: يضيف ويشيل، وما يحظر جوالك، و«المسموح بس» يوقف', async () => {
  const { st, d } = router();
  await d.blockDevice('AA:BB:CC:00:00:02', true, 'tv'); assert.equal(st.nv.wifi_mac_black_list, 'AA:BB:CC:00:00:02'); assert.equal(st.nv.ACL_mode, '2');
  assert.deepEqual(await d.getBlockedDevices(), [{ mac: 'AA:BB:CC:00:00:02', name: 'tv', blocked: true }]);
  await assert.rejects(d.blockDevice('AA:BB:CC:00:00:01', true), /جوالك/);
  await d.blockDevice('AA:BB:CC:00:00:02', false); assert.equal(st.nv.wifi_mac_black_list, '');
  await assert.rejects(router({ nv: { ACL_mode: '1' } }).d.blockDevice('AA:BB:CC:00:00:02', true), (e: any) => e.noChange);
});
test('تثبيت الخلية: حفظ ← إعادة تشغيل ← تأكد · الفك · الإرجاع', async () => {
  const { st, d } = router();
  const snap = await d.readLockState();
  await d.lockCell({ tech: 'LTE', pci: '153', arfcn: '38750' });
  assert.equal(st.boots, 1); assert.deepEqual(await d.getCellLock(), { tech: 'LTE', pci: '153', arfcn: '38750' });
  await d.lockCell({ tech: 'LTE', pci: '153', arfcn: '38750' }); assert.equal(st.boots, 1, 'نفسه ← ما يعيد التشغيل');
  await d.restoreLockState(snap); assert.equal(st.nv.actionlte, '0'); assert.equal(st.boots, 2);
  await d.unlockCell(); assert.equal(st.boots, 2);
  await assert.rejects(d.lockCell({ tech: 'LTE', pci: '153' }), (e: any) => e.noChange);
});
test('الترددات: تردد واحد ← ما فيه تثبيت · أكثر ← بايتات الصفحة و3G يبقى', async () => {
  let x = router(); assert.deepEqual((await x.d.getBandConfig()).supported, []);
  await assert.rejects(x.d.setBand([3]), (e: any) => e.noChange);
  x = router({ bands: { band3: '1', band28: '1', band40: '1', band41: '3', band_state: 'yes' }, nv: { tz_wcdma_bands: '1,0,0', tz_lock_wcdma_band: '129' } });
  await x.d.setBand([3, 40]);
  const b = x.st.posts[0]; assert.deepEqual([b.band_list, b.wcdma_list, b.tds_list, b.zeact], ['4,0,0,0,128,0,0,0', '129,0,0', '0,0', '2']);
  const c = await x.d.getBandConfig(); assert.deepEqual([c.supported, c.locked, c.modes.map((m: any) => m.value)], [[3, 28, 40], [3, 40], ['NETWORK_auto', 'Only_LTE']]);
  await x.d.setNetworkMode('Only_LTE'); await assert.rejects(x.d.setNetworkMode('TD_W'), (e: any) => e.noChange);
});
test('الرسائل · السرعة · الاستهلاك · المنافذ · APN', async () => {
  const { st, d } = router();
  assert.deepEqual(await d.listSms(), [{ index: '7', phone: '+218911', content: 'مرنب', date: '2026-12-31 20:05', unread: true }]);
  assert.equal((await d.listSms('sent'))[0].content, 'Hi');
  await d.sendSms('1234', 'سلام'); assert.equal(st.posts[0].MessageBody, '0633064406270645'); assert.equal(st.posts[0].encode_type, 'UNICODE');
  const t = await d.getTraffic(); assert.deepEqual([t.downBytesPerSec, t.connectedSecs], [39954, 4338]);
  assert.equal((await d.getUsage()).downloadBytes, 5000);
  const p = { name: 'كاميرا cam', on: true, ip: '192.168.0.10', from: 80, to: 81, proto: 'both' };
  await d.addPort(p); assert.equal(st.nv.PortForwardRules_0, '192.168.0.10,80,81,3,cam');
  assert.deepEqual((await d.getExtras()).ports, [{ ...p, name: 'cam' }]);
  await d.editPort(p); assert.deepEqual((await d.getExtras()).ports, []);
  const a = await d.getApnProfiles(); assert.deepEqual([a.length, a[0].apn, a[0].current], [1, 'net.ly', true]);
  await assert.rejects(d.setApn({ index: '0', name: 'LY', apn: 'x' }), (e: any) => e.noChange);
  await d.setApn({ index: '', name: 'New', apn: 'web' });
  const s = st.posts.filter((x: any) => x.goformId === 'APN_PROC_EX'); assert.deepEqual([s[0].apn_action, s[0].index, s[0].wan_apn, s[1].apn_action, s[1].index], ['save', '1', 'web', 'set_default', '1']);
});
test('الجلسة انتهت وما عندنا كلمة ← خطأ واضح بدون أمر', async () => {
  const { st, d } = router(); st.ok = false;
  await assert.rejects(d.setUpnp(true), /الجلسة انتهت/); assert.equal(st.posts.length, 0);
});
test('التحليل', () => {
  assert.equal(tzHex('Hello'), 'Hello'); assert.equal(tzSmsDate('x'), 'x');
  assert.equal(tzBandList([1, 64, 66], 66), '1,0,0,0,0,0,0,128,2'); assert.deepEqual([tzZeact([40]), tzZeact([3, 28]), tzZeact([3, 41])], [0, 1, 2]);
  assert.equal(tzPort(''), null); assert.equal(tzPort('1.1.1.1,5,6,TCP,a').proto, 'tcp'); assert.equal(tzApn(''), null);
  assert.deepEqual(tzWhyHidden({ HideSSID: '0', MAX_Access_num: '10', wifi_cur_state: '1' }, '6', '0', 2), []);
});
