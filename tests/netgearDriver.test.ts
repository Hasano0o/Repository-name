/**
 * Netgear Nighthawk (MR1100 «M1» · MR2100) — راوتر محاكى بأسماء الحقول من script.js في ملف FULL ٣١ أكتوبر:
 * GET /api/model.json?internalapi=1 · POST /Forms/config (session.password + token) · /Forms/smsSendMsg · /Forms/wifiACL.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
declare const process: any;
const Module = require('module');
const origLoad = Module._load;
Module._load = function (req: string, ...rest: unknown[]) {
  if (req === 'react-native') return { Platform: { OS: 'android', select: (o: any) => o.android ?? o.default } };
  if (req === '@react-native-async-storage/async-storage') {
    const m = new Map<string, string>();
    return { __esModule: true, default: { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); }, removeItem: async (k: string) => { m.delete(k); } } };
  }
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;

const P = require('../src/drivers/netgear/parse');
const { NetgearDriver } = require('../src/drivers/netgear/index');

// «/» مقتطعة من index.html حق MR1100 (FULL ٣١ أكتوبر)
const INDEX = `<!DOCTYPE html><html lang="ar_AR" class="c_wwan_connection"><head><script src="js/NetgearStrings.js"></script></head><body>
<!-- artf44887 : [MR1100-100][WebUI] --><form id="login_form" action="/Forms/config" method="POST"><input type="hidden" id="login_token" name="token" value="x">
<input id="session_password" type="password" name="session.password"></form></body></html>`;

function router(o: { password?: string; tech?: string } = {}) {
  const st = {
    logged: false, token: 'tok1', fails: 0, cooloff: 0, posts: [] as Record<string, string>[], paths: [] as string[],
    connected: true, regions: [{ index: 0, name: 'Auto', current: 1 }, { index: 1, name: 'LTE B3 + B1', current: 0 }],
    black: [] as any[], scan: 'Idle', regMode: 'Automatic', autoconnect: 'HomeNetwork', txPower: 'Long', upnp: true, dmz: false, dlna: true, led: true, gets: 0, active: 0, maxActive: 0, truncate: 0,
  };
  const res = (status: number, text: string, url = 'http://192.168.1.1/') => ({ ok: status < 400, status, url, headers: { get: (k: string) => (k === 'set-cookie' && st.logged ? 'sessionId=abc; Path=/' : null) }, text: async () => text } as any);
  const model = () => ({
    session: { userRole: st.logged ? 'Admin' : 'Guest', secToken: st.token, passwordCooloff: st.cooloff, lang: 'ar' },
    general: { model: 'MR1100', FWversion: 'NTG9X50C_12.06.08.00', IMEI: '359000000000001', HWversion: '1.0', devTemperature: 41, LEDenabled: st.led, upTime: 1127 },
    power: { battChargeLevel: 76, batteryState: 'Ok', charging: false, battChargeSource: 'USB', batteryTemperature: 30 },
    sim: { status: 'Ready' },
    wwan: {
      connection: st.connected ? 'Connected' : 'Disconnected', IP: '10.20.30.40', registerNetworkDisplay: 'Zain KSA',
      currentPSserviceType: o.tech ?? '4GPLUS', currentNWserviceType: 'LteService', autoconnect: st.autoconnect, netRegMode: st.regMode,
      signalStrength: { rssi: -61, rsrp: -94, rsrq: -11, sinr: 12, bars: 4, nr5gRsrp: o.tech === '5GSUB6' ? -88 : 0, nr5gRsrq: -10, nr5gSinr: 15 },
      ca: { SCCcount: 1 },
      lteBandInfo: [{ band: 3, channel: 1300, phyCid: 117, dlBandwidth: 20 }, { sccId: 1, sccState: 'Active', band: 1, channel: 100, phyCid: 117, dlBandwidth: 15, sccUlCaEnabled: false, sccUlBandwidth: 0 }],
      ...(o.tech === '5GSUB6' ? { nr5gBandInfo: [{ band: 78, channel: 636666, phyCid: 400, dlBandwidth: 100 }] } : {}),
      dataTransferred: { rx: 123456789, tx: 9876543 },
      bandRegion: st.regions, netScanStatus: st.scan,
      netScanRead: st.scan === 'Finished' ? [{ name: 'Zain', PLMN: '42004', RAT: 'LTE', current: true, home: true, forbidden: false }, { name: 'Zain', PLMN: '42004', RAT: 'LTE', current: false }, { name: 'STC', PLMN: '42001', RAT: 'LTE', forbidden: false }] : [],
      thermalState: 'Normal',
    },
    wwanadv: { curBand: 'LTE B3', chanId: 1300, cellId: 28433921, LAC: 4021, MCC: '420', MNC: '04', radioQuality: 'Good' },
    router: { UPNPsupported: true, UPNPenabled: st.upnp, DMZenabled: st.dmz, DMZaddress: '192.168.1.4', VPNpassthrough: true, clientList: [{ name: 'iPhone', IP: '192.168.1.5', MAC: 'aa:bb:cc:dd:ee:01', source: 'PrimaryAP' }, { name: '*', IP: '192.168.1.6', MAC: 'aa:bb:cc:dd:ee:02', source: 'Ethernet' }] },
    sms: { msgs: [{ id: 5, rxTime: '2026-12-12 10:00', text: 'رصيدك', sender: '959', read: false }], sendEnabled: true },
    // شكل الجهاز الحقيقي (AUTH عضو ١٢ ديسمبر): wifi مسطّح + guest = الشبكة الثانية 5GHz
    wifi: { enabled: true, SSID: 'Nighthawk', passPhrase: 'secret123', encryption: 'WPA2_Personal_AES', mode: 'M802_11_BGN', txPower: st.txPower,
      guest: { enabled: true, SSID: 'Nighthawk-5G', mode: 'M802_11_ANAC', encryption: 'WPA2_Personal_AES' }, accessBlackList: [...st.black, {}] },
    mediaserver: { dlnaSupported: true, dlnaEnabled: st.dlna },
  });
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const m = (init?.method ?? 'GET').toUpperCase();
    if (u.pathname === '/' && m === 'GET') return res(200, INDEX);
    if (u.pathname === '/api/model.json') {
      st.gets++; st.active++; st.maxActive = Math.max(st.maxActive, st.active);
      await new Promise(r => setTimeout(r, 5));
      st.active--;
      const t = JSON.stringify(model());
      if (st.truncate > 0) { st.truncate--; return res(200, t.slice(0, Math.floor(t.length * 0.7))); }
      return res(200, t);
    }
    if (m === 'POST' && u.pathname.startsWith('/Forms/')) {
      const f: Record<string, string> = Object.fromEntries(new URLSearchParams(init.body));
      st.posts.push(f); st.paths.push(u.pathname);
      assert.equal(f.ok_redirect, '/success.json'); assert.equal(f.err_redirect, '/error.json');
      if (f.token !== st.token) return res(200, '{}', 'http://192.168.1.1/error.json');
      if (f['session.password'] !== undefined) {
        if (f['session.password'] === (o.password ?? 'admin1234')) { st.logged = true; st.token = 'tok2'; return res(200, '{}', 'http://192.168.1.1/success.json'); }
        st.fails++; if (st.fails >= 3) st.cooloff = 60;
        return res(200, '{}', 'http://192.168.1.1/error.json');
      }
      if (!st.logged) return res(200, '{}', 'http://192.168.1.1/error.json');
      if (f['wwan.connect'] === '0') st.connected = false;
      if (f['wwan.connect'] === 'DefaultProfile') st.connected = true;
      if (f['wwan.bandRegion.setIndex'] !== undefined) st.regions.forEach(r => { r.current = String(r.index) === f['wwan.bandRegion.setIndex'] ? 1 : 0; });
      if (f['wwan.netScan']) st.scan = 'Finished';
      if (f['wwan.netManual']) st.regMode = 'Manual';
      if (f['wwan.netAutomatic']) st.regMode = 'Automatic';
      if (f['wwan.autoconnect']) st.autoconnect = f['wwan.autoconnect'];
      if (u.pathname === '/Forms/wifiACL' && f.action === 'create') st.black.push({ id: 7, name: f['wifi.newACentry.name'], MAC: f['wifi.newACentry.MAC'] });
      if (f['wifi.accessBlackList.deleteId']) st.black = st.black.filter(b => String(b.id) !== f['wifi.accessBlackList.deleteId']);
      if (f['wifi.txPower']) st.txPower = f['wifi.txPower'];
      if (f['router.UPNPenabled']) st.upnp = f['router.UPNPenabled'] === 'true';
      if (f['router.DMZenabled']) st.dmz = f['router.DMZenabled'] === 'true';
      if (f['mediaserver.dlnaEnabled']) st.dlna = f['mediaserver.dlnaEnabled'] === 'true';
      if (f['general.LEDenabled']) st.led = f['general.LEDenabled'] === 'true';
      return res(200, '{}', 'http://192.168.1.1/success.json');
    }
    return res(404, '');
  };
  return st;
}

test('netgear: التعرّف من «/» ورد model.json', () => {
  assert.ok(P.isNetgearPage(INDEX));
  assert.equal(P.isNetgearPage('<html><form action="/Forms/config"></form></html>'), false);
  assert.ok(P.isModelJson({ session: { userRole: 'Guest' }, general: {} }));
  assert.equal(P.isModelJson({ statusData: 1 }), false);
});

test('netgear: الإشارة والدمج من model.json (4G+ بترددين)', () => {
  router();
  const j = JSON.parse(JSON.stringify({ wwan: { currentPSserviceType: '4GPLUS', signalStrength: { rsrp: -94, rsrq: -11, sinr: 12, rssi: -61 }, ca: { SCCcount: 1 },
    lteBandInfo: [{ band: 3, channel: 1300, phyCid: 117, dlBandwidth: 20 }, { sccId: 1, sccState: 'Active', band: 1, channel: 100, phyCid: 117, dlBandwidth: 15 }] },
    wwanadv: { curBand: 'LTE B3', chanId: 1300, cellId: 28433921, LAC: 4021 } }));
  const s = P.signalFrom(j);
  assert.equal(s.network, '4G'); assert.equal(s.band, 'B3'); assert.equal(s.rsrp, -94); assert.equal(s.sinr, 12);
  assert.equal(s.pci, '117'); assert.equal(s.earfcn, '1300'); assert.equal(s.enodebId, String(Math.floor(28433921 / 256)));
  assert.equal(s.caCount, 2); assert.equal(s.caBandwidthMhz, 35);
  const ca = P.carriersFrom(j);
  assert.deepEqual(ca.map((c: any) => `${c.role}:${c.band}`), ['PCC:3', 'SCC:1']);
  // ثانوي طافي ما ينحسب
  j.wwan.lteBandInfo[1].sccState = 'Deactivated';
  assert.equal(P.carriersFrom(j).length, 1);
  // الأصفار = ما فيه قراءة
  assert.equal(P.signalFrom({ wwan: { signalStrength: { rsrp: 0, sinr: 0 } } }).rsrp, undefined);
});

test('netgear: 5G (MR2100) — بطاقة 5G من nr5gRsrp و nr5gBandInfo', () => {
  const s = P.signalFrom({ wwan: { currentPSserviceType: '5GSUB6', signalStrength: { rsrp: -90, rsrq: -10, sinr: 9, nr5gRsrp: -85, nr5gRsrq: -11, nr5gSinr: 18 },
    lteBandInfo: [{ band: 3, channel: 1300, phyCid: 5, dlBandwidth: 20 }], nr5gBandInfo: [{ band: 78, channel: 636666, phyCid: 400, dlBandwidth: 100 }] }, wwanadv: { curBand: 'LTE B3' } });
  assert.equal(s.network, '5G'); assert.equal(s.nrBand, 'n78'); assert.equal(s.nrRsrp, -85); assert.equal(s.nrSinr, 18); assert.equal(s.nrPci, '400');
  assert.equal(s.band, 'B3');
});

test('netgear: باقات الترددات ونتايج البحث (المكرر ينضم)', () => {
  assert.deepEqual(P.bandRegionsFrom({ wwan: { bandRegion: [{ index: 0, name: 'Auto', current: 1 }, { index: 2, name: 'B3', current: 0 }] } }),
    [{ index: '0', name: 'Auto', current: true }, { index: '2', name: 'B3', current: false }]);
  const n = P.netScanFrom({ wwan: { netScanRead: [{ name: 'Zain', PLMN: '42004', RAT: 'LTE', current: true }, { name: 'Zain', PLMN: '42004', RAT: 'LTE' }, { name: 'STC', PLMN: '42001', RAT: 'LTE', forbidden: true }] } });
  assert.equal(n.length, 2); assert.equal(n[0].value, '42004,LTE'); assert.ok(n[0].current); assert.ok(n[1].forbidden);
});

test('netgear: جسم الكتابة مثل Zf() والرد /error.json = رفض', () => {
  const b = P.formBody({ 'wwan.connect': 'DefaultProfile' }, 't/k');
  assert.equal(b, 'wwan.connect=DefaultProfile&err_redirect=%2Ferror.json&ok_redirect=%2Fsuccess.json&token=t%2Fk');
  assert.equal(P.formFailed(200, 'http://192.168.1.1/error.json', ''), true);
  assert.equal(P.formFailed(200, 'http://192.168.1.1/success.json', '{}'), false);
  assert.equal(P.formFailed(403, '', ''), true);
});

test('netgear: model.json للتقارير بدون أسرار', () => {
  const out = P.scrubModel(JSON.stringify({ session: { secToken: 'abc' }, general: { IMEI: '359000000000001', model: 'MR1100' }, wifi: { primary: { SSID: 'Home', passPhrase: 'p4ss' } }, router: { clientList: [{ MAC: 'aa:bb:cc:dd:ee:ff', IP: '192.168.1.2' }] }, sms: { msgs: [{ sender: '0550000000', text: 'سري' }] } }));
  for (const bad of ['abc"', '359000000000001', 'Home', 'p4ss', 'aa:bb', '0550000000', 'سري']) assert.equal(out.includes(bad), false, bad);
  assert.ok(out.includes('MR1100')); assert.ok(out.includes('192.168.1.2'));
});

test('netgear: الدخول (الكلمة الصح) ← القراءة والأجهزة والتفاصيل', async () => {
  const st = router();
  const d = new NetgearDriver();
  assert.equal(await d.detect('192.168.1.1'), true);
  const prof = await d.identify();
  assert.equal(prof.brand, 'netgear'); assert.equal(prof.tech, '4G'); assert.match(prof.label, /MR1100/);
  await d.login('192.168.1.1', 'admin', 'admin1234', { fresh: true });
  assert.equal(st.posts[0]['session.password'], 'admin1234'); assert.equal(st.posts[0].token, 'tok1');
  const s = await d.getSignal();
  assert.equal(s.rsrp, -94); assert.equal(s.band, 'B3');
  const ni = await d.getNetworkInfo();
  assert.equal(ni.operator, 'Zain KSA'); assert.equal(ni.connected, true); assert.equal(ni.supports5g, false);
  const devs = await d.getDevices();
  assert.equal(devs.length, 2); assert.equal(devs[0].mac, 'AA:BB:CC:DD:EE:01'); assert.equal(devs[1].name, undefined);
  const det = await d.getDeviceDetails();
  assert.match(det.model, /MR1100/); assert.equal(det.wanIp, '10.20.30.40'); assert.match(det.software, /netgear-pages-2$/);
  assert.deepEqual(await d.getUsage(), { downloadBytes: 123456789, uploadBytes: 9876543 });
  assert.equal((await d.getBattery()).percent, 76);
  assert.deepEqual((await d.getTemps()).map((t: any) => t.key), ['dev', 'battery']);
  const sms = await d.listSms();
  assert.equal(sms[0].index, '5'); assert.equal(sms[0].unread, true);
});

test('netgear: الكلمة الغلط ← رسالة واضحة وما نعيدها', async () => {
  router();
  const d = new NetgearDriver();
  await d.detect('192.168.1.1');
  await assert.rejects(d.login('192.168.1.1', '', 'wrongpass', { fresh: true }), /الكلمة غلط/);
  // المحفوظة الغلط ما تنرسل مرة ثانية بدون fresh
  await assert.rejects(d.login('192.168.1.1', '', 'wrongpass'), /رفضها الراوتر قبل/);
});

test('netgear: آي بي جديد · الترددات · البحث واختيار الشبكة · الحظر · الرسائل', async () => {
  const st = router();
  const d = new NetgearDriver();
  await d.detect('192.168.1.1');
  await d.login('192.168.1.1', '', 'admin1234', { fresh: true });
  d.sleep = async () => {}; // بدون انتظار في الاختبار
  await d.reconnectData({ holdSecs: 2 });
  assert.deepEqual(st.posts.filter(p => p['wwan.connect']).map(p => p['wwan.connect']), ['0', 'DefaultProfile']);
  assert.equal(st.posts.find(p => p['wwan.connect'])!.token, 'tok2', 'الرمز الجديد بعد الدخول');

  const labs = await d.getLabs();
  const br = labs.find((l: any) => l.id === 'bandregion');
  assert.equal(br.value, '0'); assert.equal(br.options.length, 2);
  assert.match(await d.runLab('bandregion', '1'), /LTE B3 \+ B1/);
  assert.equal(st.regions[1].current, 1);
  assert.match(await d.runLab('netscan'), /لقينا 2 شبكة/);
  const sel = (await d.getLabs()).find((l: any) => l.id === 'netsel');
  assert.ok(sel.options.some((x: any) => x.value === '42001,LTE'));
  await d.runLab('netsel', '42001,LTE'); assert.equal(st.regMode, 'Manual');
  await d.runLab('netsel', 'auto'); assert.equal(st.regMode, 'Automatic');
  await assert.rejects(d.runLab('netsel', '99999,LTE'), /آخر بحث/);
  assert.equal(await d.runLab('roam', '1'), 'تم التشغيل'); assert.equal(st.autoconnect, 'Always');

  await d.blockDevice('aa:bb:cc:dd:ee:02', true, 'TV');
  assert.equal(st.paths[st.paths.length - 2], '/Forms/wifiACL');
  assert.equal(st.posts[st.posts.length - 1]['wifi.restart'], 'Restart', 'الواي فاي يعيد تشغيله بعد الحظر مثل الصفحة');
  assert.equal((await d.getDevices()).find((x: any) => x.mac === 'AA:BB:CC:DD:EE:02').blocked, true);
  await d.blockDevice('aa:bb:cc:dd:ee:02', false);
  assert.equal(st.black.length, 0);

  await d.sendSms('959', 'رصيد');
  const sp = st.posts[st.posts.length - 1];
  assert.equal(st.paths[st.paths.length - 1], '/Forms/smsSendMsg');
  assert.equal(sp['sms.sendMsg.receiver'], '959'); assert.equal(sp.action, 'send'); assert.equal(sp['sms.sendMsg.clientId'], 'webUi');
  await d.deleteSms('5'); assert.equal(st.posts[st.posts.length - 1]['sms.deleteId'], '5');
  await d.reboot(); assert.equal(st.posts[st.posts.length - 1]['general.shutdown'], 'restart');
  await assert.rejects(d.setWifiNames([{ index: 'primary', name: 'X' }], '123'), /٨ إلى ٦٣/);
  await d.setWifiNames([{ index: 'primary', name: 'Bandly' }, { index: 'secondary', name: 'Bandly-5G' }], 'newpass123');
  const wp = st.posts[st.posts.length - 2];
  // أسماء الجهاز (دالة j في script.js) — مو أسماء الفورم wifi.primary.*
  assert.equal(wp['wifi.SSID'], 'Bandly'); assert.equal(wp['wifi.passPhrase'], 'newpass123');
  assert.equal(wp['wifi.guest.SSID'], 'Bandly-5G'); assert.equal(wp['wifi.guest.passPhrase'], 'newpass123');
  assert.equal(st.posts[st.posts.length - 1]['wifi.restart'], 'Restart');
});

test('netgear: مركز التحكم — الشبكات بأسماء الجهاز، UPnP/DMZ (مع إعادة تشغيل مثل صفحته)، الأنوار، الصحة', async () => {
  const st = router();
  const d = new NetgearDriver();
  d.sleep = async () => {};
  await d.detect('192.168.1.1');
  await d.login('192.168.1.1', '', 'admin1234', { fresh: true });
  const x = await d.getExtras();
  assert.deepEqual(x.wifiNets, [
    { index: 'primary', band: '2.4', name: 'Nighthawk', secured: true },
    { index: 'secondary', band: '5', name: 'Nighthawk-5G', secured: true },
  ]);
  assert.equal(x.upnp, true); assert.deepEqual(x.dmz, { on: false, ip: '192.168.1.4' }); assert.equal(x.led, true);
  assert.equal(x.uptime, '0:18:47'); assert.equal(x.health.battery, 76); assert.equal(x.health.tempC, 41);
  await d.setUpnp(false);
  assert.equal(st.upnp, false);
  assert.equal(st.posts[st.posts.length - 1]['general.shutdown'], 'Restart', 'router.* ← إعادة تشغيل مثل lb()=full');
  await assert.rejects(d.setDmz(true, ''), /آي بي/);
  await d.setDmz(true, '192.168.1.5');
  assert.equal(st.dmz, true); assert.equal(st.posts[st.posts.length - 2]['router.DMZaddress'], '192.168.1.5');
  await d.setLed(false); assert.equal(st.led, false);
  // المزايا الجديدة
  const labs = await d.getLabs();
  assert.ok(['txpower', 'vpn', 'dlna'].every(id => labs.some((l: any) => l.id === id)));
  await d.runLab('txpower', 'Short'); assert.equal(st.txPower, 'Short');
  await assert.rejects(d.runLab('txpower', 'Max'), /صفحته/);
  await d.runLab('dlna', '0'); assert.equal(st.dlna, false);
  await d.runLab('vpn', '0');
  assert.equal(st.posts[st.posts.length - 1]['general.shutdown'], 'Restart');
});

test('netgear: طلب model.json واحد بالمرة، والرد المقطوع ينعاد (جهاز العضو ١٢ ديسمبر)', async () => {
  const st = router();
  const d = new NetgearDriver();
  d.sleep = async () => {};
  await d.detect('192.168.1.1');
  await d.login('192.168.1.1', '', 'admin1234', { fresh: true });
  (d as any).cache = null; st.gets = 0; st.maxActive = 0;
  const all = await Promise.all([d.getSignal(), d.getNetworkInfo(), d.getCarriers(), d.getUsage(), d.getDevices(), d.getTemps(), d.getBattery(), d.getExtras(), d.listSms()]);
  assert.equal(st.gets, 1, 'تسع قراءات مع بعض = طلب واحد');
  assert.equal(st.maxActive, 1);
  assert.equal(all[0].rsrp, -94);
  (d as any).cache = null; st.truncate = 1; st.gets = 0;
  assert.equal((await d.getSignal()).rsrp, -94);
  assert.equal(st.gets, 2, 'المقطوع ينعاد مرة');
});

test('netgear: رد جهاز العضو الحقيقي (MR1100 12.06.11، بدون lteBandInfo) — الإشارة والأساسي والرسائل والاستهلاك', () => {
  const j = { wwan: { currentPSserviceType: 'LTE', connection: 'Connected', connectionText: '4G+', ca: { SCCcount: 2 },
    signalStrength: { rssi: -63, rscp: 0, ecio: 0, rsrp: -99, rsrq: -17, bars: 4, sinr: 3 },
    dataTransferred: '171545064', dataTransferredRx: '163727007', dataTransferredTx: '7818057',
    bandRegion: [{ index: 0, name: 'Auto', current: true }, { index: 2, name: 'B3+B1', current: false }, {}] },
    wwanadv: { curBand: 'LTE B1', chanId: 500, cellId: 191561991, LAC: 9107 },
    sms: { msgs: [{ id: '23', rxTime: '1479387786', text: 'x', sender: '900', read: false }, {}] } };
  const s = P.signalFrom(j);
  assert.equal(s.band, 'B1'); assert.equal(s.earfcn, '500'); assert.equal(s.rsrp, -99); assert.equal(s.sinr, 3); assert.equal(s.caCount, 3);
  assert.equal(s.enodebId, String(Math.floor(191561991 / 256)));
  assert.deepEqual(P.usageFrom(j), { downloadBytes: 163727007, uploadBytes: 7818057 });
  assert.equal(P.bandRegionsFrom(j).length, 2);
  const m = P.smsFrom(j);
  assert.equal(m.length, 1); assert.match(m[0].date, /^\d{4}-\d\d-\d\d \d\d:\d\d$/);
  assert.equal(P.smsDate('abc'), 'abc');
  assert.deepEqual(P.wifiFields([{ index: 'primary', name: ' A ' }], 'p'), { 'wifi.SSID': 'A', 'wifi.passPhrase': 'p' });
  assert.equal(P.uptimeText(90061), '1 يوم 1:01');
});

// ─── ١٩ ديسمبر: دخول الآيفون + ردود MR1100/MR2100 الحقيقية + M5 ───
test('netgear: أوامر /Forms ما تتبع التحويل، والوجهة من Location — والكوكي ما ينرسل يدوي', async () => {
  const st = router();
  const orig = (globalThis as any).fetch;
  (globalThis as any).fetch = async (url: string, init?: any) => {
    assert.equal(init?.headers?.Cookie, undefined);
    const r = await orig(url, init);
    if (!new URL(url).pathname.startsWith('/Forms/')) return r;
    // نظام الآيفون: اتباع التحويل = حلقة
    if (init.redirect !== 'manual') throw new Error('UnexpectedException: too many HTTP redirects');
    const to = new URL(r.url).pathname;
    return { ok: false, status: 302, url, headers: { get: (k: string) => (k === 'location' ? to : null) }, text: async () => '' };
  };
  const d = new NetgearDriver();
  await d.detect('192.168.1.1');
  await assert.rejects(d.login('192.168.1.1', '', 'wrongpass2', { fresh: true }), /الكلمة غلط/);
  await d.login('192.168.1.1', '', 'admin1234', { fresh: true });
  assert.equal((await d.getSignal()).rsrp, -94);
  assert.equal(st.posts.length, 2, 'محاولة وحدة لكل كلمة');
});
test('netgear: الرد انقطع بس الراوتر دخّلنا ← نكمّل بدون محاولة ثانية؛ وما دخّلنا ← «ما رد» مو «غلط»', async () => {
  const st = router();
  const orig = (globalThis as any).fetch;
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const r = await orig(url, init);
    if (new URL(url).pathname.startsWith('/Forms/')) throw new Error('UnexpectedException: too many HTTP redirects');
    return r;
  };
  const d = new NetgearDriver();
  await d.detect('192.168.1.1');
  await assert.rejects(d.login('192.168.1.1', '', 'nope12345', { fresh: true }), /ما رد على الدخول/);
  await d.login('192.168.1.1', '', 'admin1234', { fresh: true });
  assert.equal(st.posts.length, 2);
});
test('netgear: MR2100 (رد عضو ١٦ ديسمبر) — 4G+ مو 5G', () => {
  const j = { wwan: { currentPSserviceType: 'LTE', ca: { SCCcount: 1 }, signalStrength: { rssi: -57, rscp: 0, ecio: 0, rsrp: -93, rsrq: -16, bars: 4, sinr: 6, end: '' } }, wwanadv: { curBand: 'LTE B3', LAC: 44072, cellId: 10665731, chanId: 1548 } };
  const s = P.signalFrom(j);
  assert.deepEqual([s.network, s.band, s.rsrp, s.rsrq, s.sinr, s.earfcn, s.caCount, s.nrBand], ['4G', 'B3', -93, -16, 6, '1548', 2, undefined]);
  assert.deepEqual(['MR1100', 'MR2100', 'MR5100', 'MR5200', 'M5100', 'MR6150', 'Nighthawk M5', ''].map(P.is5gModel), [false, false, true, true, true, true, true, false]);
});
test('netgear: M5 — 5G من diagInfo، و-32768 = فاضي', () => {
  const j = (v: object) => ({ wwan: { currentPSserviceType: '5GSUB6', signalStrength: { rsrp: -95, rsrq: -12, sinr: 8 }, diagInfo: [{ nr5gsigValid: true, nr5gsigRsrp: '-85 dBm', nr5gsigRsrq: '-11 dB', nr5gsigSnr: '17 dB', ...v }], nr5gBandInfo: [{ band: 78, channel: 636666, phyCid: 400 }] }, wwanadv: { curBand: 'LTE B3' } });
  const s = P.signalFrom(j({}));
  assert.deepEqual([s.rsrp, s.nrRsrp, s.nrRsrq, s.nrSinr, s.nrBand], [-95, -85, -11, 17, 'n78']);
  assert.equal(P.signalFrom(j({ nr5gsigRsrp: '-32768 dBm' })).nrRsrp, undefined);
});
