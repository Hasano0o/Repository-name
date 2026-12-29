/**
 * هواوي فايبر HG8145X6-10 — أوامر التغيير (الدفعة الأولى، ٢٠ ديسمبر ٢٠٢٦).
 * الصفحات هنا مصطنعة (أسماء وكلمات تجريبية) بنفس بنية صفحات الراوتر الحقيقية (ملف AUTH 20 ديسمبر) —
 * ما فيه أي بيانات عضو. الراوتر المحاكى يطبّق الأوامر من set.cgi/add.cgi/del.cgi ويغيّر صفحاته.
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
// انتظار قراءة ما بعد الكتابة (ثواني) ← صفر بالاختبار
const realSetTimeout = globalThis.setTimeout;
(globalThis as any).setTimeout = (f: any, ms?: number, ...a: any[]) => realSetTimeout(f, (ms ?? 0) >= 1000 ? 0 : ms, ...a);

const X = require('../src/drivers/hgont/x6');
const { HuaweiOntDriver } = require('../src/drivers/hgont/index');

const esc = (s: string) => Array.from(Buffer.from(s, 'utf8')).map(b => (b >= 48 && b <= 57) || (b >= 65 && b <= 90) || (b >= 97 && b <= 122) ? String.fromCharCode(b) : '\\x' + b.toString(16).padStart(2, '0')).join('');
const q = (a: (string | number)[]) => a.map(v => `"${esc(String(v))}"`).join(',');

interface Net { name: string; psk: string; en: boolean; beacon: string; ch: string; auto: boolean; width: string; power: number }
function router(over: Partial<{ model: string; whitelist: boolean }> = {}) {
  const dom = (i: number) => `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${i}`;
  const st = {
    led: '0', filter: '0', mode: over.whitelist ? '1' : '0', rules: [] as { id: number; ssid: string; name: string; mac: string }[], nextRule: 1,
    nets: {
      1: { name: 'TestNet24', psk: 'TestPass1234', en: true, beacon: 'WPAand11i', ch: '6', auto: false, width: '0', power: 100 } as Net,
      5: { name: 'TestNet5', psk: 'TestPass1234', en: true, beacon: 'WPAand11i', ch: '44', auto: true, width: '4', power: 100 } as Net,
    } as Record<number, Net>,
    radio: { 1: true, 2: true } as Record<number, boolean>, rebooted: 0, posts: [] as { path: string; body: URLSearchParams }[], dropRebootReply: false, ignoreWrites: false, alias: '', nameFlag: '1',
  };
  const TOKEN = 'a'.repeat(64);
  const basic = () => {
    const wl = [1, 5].map(i => { const n = st.nets[i]; return `new stWlan("${dom(i)}","ath${i === 1 ? 0 : 4}","${n.en ? 1 : 0}","${esc(n.name)}","1","0","1","${n.beacon}","None","None","0","0","TKIPEncryption","None","TKIPandAESEncryption","PSKAuthentication","TKIPandAESEncryption","PSKAuthentication","3600","","0","","1","InternetGatewayDevice.LANDevice.1.WiFi.Radio.${i === 1 ? 1 : 2}")`; });
    const pk = [1, 5].map(i => `new stPreSharedKey("${dom(i)}.PreSharedKey.1","${esc(st.nets[i].psk)}","")`);
    return `<input id="hwonttoken" value="${TOKEN}"><script>var WlanInfo = new Array(${wl.join(',')},null); var PskInfo = new Array(${pk.join(',')},null);</script>`;
  };
  const adv = () => `<script>var wlanAdvanInfo = new Array(${[1, 5].map(i => { const n = st.nets[i];
    const a = [dom(i), 'ath', n.en ? 1 : 0, n.name, 1, '11ax', n.ch, n.power, 'SA', n.auto ? 1 : 0, n.width, 1, 0, 0, 1, 1, -1, -88, 1, 0, 1, 1, i === 5 ? '36,40,44,48,149,153,157,161' : '', 0, 1];
    return `new stWlanWifi(${q(a)})`; }).join(',')},null);</script>`;
  const mac = () => `<input id="hwonttoken" value="${TOKEN}"><script>var enableFilter = '${st.filter}'; var Mode = '${st.mode}';
var SSIDBandList = new Array(new stSsidBandInfo("${dom(1)}","Device.WiFi.SSID.1","2.4GHz"),new stSsidBandInfo("${dom(5)}","Device.WiFi.SSID.5","5GHz"),null);
var MacFilterSrc = new Array(${st.rules.map(r => `new stMacFilter("InternetGatewayDevice.X_HW_Security.WLANMacFilter.${r.id}","${r.ssid}","${r.name}","${r.mac.toLowerCase()}"),`).join('')}null);</script>`;
  const led = () => `<input id="hwonttoken" value="${TOKEN}"><script>var EnableLedSwitch = '${st.led}';</script>`;
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url); const m = (init?.method ?? 'GET').toUpperCase();
    const res = (text: string, status = 200) => ({ ok: status < 400, status, url, headers: { get: () => null }, text: async () => text } as any);
    const p = u.pathname;
    if (m === 'POST') {
      const body = new URLSearchParams(String(init?.body ?? ''));
      st.posts.push({ path: u.pathname + u.search, body });
      assert.equal(body.get('x.X_HW_Token'), TOKEN, 'الرمز لازم يكون آخر حقل');
      assert.ok(String(init?.body).endsWith('x.X_HW_Token=' + TOKEN));
      if (st.ignoreWrites) return res('<script>ok</script>');
      const x = u.searchParams.get('x') ?? '';
      if (/ResetBoard/.test(x)) { st.rebooted++; if (st.dropRebootReply) throw new Error('Network request failed'); return res(''); }
      if (/X_HW_SSMPPDT\.Deviceinfo$/.test(x)) { st.led = body.get('x.X_HW_LedSwitch')!; return res(''); }
      if (x === 'InternetGatewayDevice.LANDevice.1.X_HW_UserDev.4') { assert.equal(body.get('x.UserSpecifiedDeviceType'), '7'); st.alias = body.get('x.UserDevAlias')!; return res(''); }
      if (/SetWifiCoverEnable/.test(x)) { st.radio[+body.get('x.RadioInst')!] = body.get('y.Enable') === '1'; return res(''); }
      if (u.searchParams.get('w')?.includes('WifiCoverSetWlanBasic')) {
        const i = parseInt(u.searchParams.get('y')!.match(/\.(\d+)$/)![1], 10);
        if (body.get('y.SSID') !== null) st.nets[i].name = body.get('y.SSID')!;
        if (body.get('k.PreSharedKey') !== null) st.nets[i].psk = body.get('k.PreSharedKey')!;
        return res('');
      }
      if (/X_HW_AdvanceConf$/.test(x)) {
        const i = parseInt(u.searchParams.get('y')!.match(/\.(\d+)$/)![1], 10); const n = st.nets[i];
        if (body.get('y.AutoChannelEnable') !== null) { n.auto = body.get('y.AutoChannelEnable') === '1'; if (!n.auto) n.ch = body.get('y.Channel')!; }
        if (body.get('y.X_HW_HT20') !== null) n.width = body.get('y.X_HW_HT20')!;
        if (body.get('y.TransmitPower') !== null) n.power = parseInt(body.get('y.TransmitPower')!, 10);
        return res('');
      }
      if (/^InternetGatewayDevice\.X_HW_Security$/.test(x)) { if (body.get('x.WlanMacFilterRight') !== null) st.filter = body.get('x.WlanMacFilterRight')!; return res(''); }
      if (/WLANMacFilter$/.test(x) && p === '/add.cgi') { st.rules.push({ id: st.nextRule++, ssid: body.get('x.SSIDName')!, name: body.get('x.DeviceName')!, mac: body.get('x.SourceMACAddress')! }); return res(''); }
      if (/WLANMacFilter$/.test(x) && p === '/del.cgi') { for (const [k] of body) { const id = k.match(/WLANMacFilter\.(\d+)$/)?.[1]; if (id) st.rules = st.rules.filter(r => r.id !== +id); } return res(''); }
      return res('', 500);
    }
    if (p === '/html/amp/wlanbasic/WlanBasic.asp') return res(basic());
    if (p === '/html/amp/common/wlan_list.asp') return res([1, 2].map(n => `new stRadio("InternetGatewayDevice.LANDevice.1.WiFi.Radio.${n}","${n === 1 ? '2.4GHz' : '5GHz'}","${st.radio[n] ? 1 : 0}")`).join(','));
    if (p === '/html/amp/wlanadv/wlanadvance_api.asp') return res(adv());
    if (p === '/html/amp/wlanadv/WlanAdvance.asp') return res(`<input id="hwonttoken" value="${TOKEN}">`);
    if (p === '/html/bbsp/wlanmacfilter/wlanmacfilter.asp') return res(mac());
    if (p === '/html/bbsp/userdevinfo/userdetdevinfo.asp') return res(`<input id="hwonttoken" value="${TOKEN}"><script>var IsDevTypeFlag = '${st.nameFlag}';</script>`);
    if (p === '/html/bbsp/common/GetLanUserDevInfo.asp') return res(`new Array(new USERDevice(${q(['InternetGatewayDevice.LANDevice.1.X_HW_UserDev.4', '192.168.100.5', 'aa:bb:cc:dd:ee:01', 'SSID5', 'DHCP', '', 'Online', 'WIFI', '0:10', 'PS5', '1', '0', '0'])},"${esc(st.alias)}","7","1"),null)`);
    if (p === '/html/ssmp/ledcfg/ledcfg.asp') return res(led());
    if (p === '/html/ssmp/reset/reset.asp') return res(`<input id="hwonttoken" value="${TOKEN}"><script>function btnReboot(){ ResetBoard }</script>`);
    return res('', 404);
  };
  const d = new HuaweiOntDriver();
  (d as any).host = '192.168.100.1'; (d as any).logged = true; (d as any).cookie = 'Cookie=sid=T';
  (d as any).setModel(over.model ?? 'HG8145X6-10');
  return { d, st };
}

test('الموديل: الأوامر تنفتح للموديلات المؤكدة بس', () => {
  assert.equal(X.isX6Model('HG8145X6-10'), true);
  assert.equal(X.isX6Model('HG8145V5'), false);
  assert.equal(X.isX6Model('HG8245X6-8Ne'), true);
  assert.equal(X.isX6Model('HG8245X6'), false);
  assert.equal(X.isX6Model('Mobily Fiber'), false);
  const a = router().d, b = router({ model: 'HG8145V5' }).d;
  for (const k of ['reboot', 'setWifiNames', 'setWifiChannel', 'setBandOn', 'setLed', 'blockDevice', 'getBlockedDevices', 'getWifiRadios', 'setWifiWidth', 'setWifiPower']) {
    assert.equal(typeof a[k], 'function', k); assert.equal(b[k], undefined, k);
  }
  assert.deepEqual(a.capabilities, ['devices', 'reboot', 'block']);
  assert.deepEqual(b.capabilities, ['devices']);
});

test('القراءة: القنوات والشبكات والنطاقات والأنوار', async () => {
  const { d } = router();
  const radios = await d.getWifiRadios();
  assert.deepEqual(radios.map((r: any) => [r.band, r.channel]), [['2.4', '6'], ['5', '44']]);
  assert.deepEqual(radios[1].allowed, ['36', '40', '44', '48', '149', '153', '157', '161']);
  assert.equal(radios[0].allowed.length, 13);
  const t = await d.getWifiTuning();
  assert.equal(t[1].auto, true); assert.equal(t[1].width, '4'); assert.equal(t[0].auto, false);
  const ex = await d.getExtras();
  assert.deepEqual(ex.wifiNets.map((n: any) => [n.index, n.band, n.name]), [['1', '2.4', 'TestNet24'], ['5', '5', 'TestNet5']]);
  assert.deepEqual(ex.bands, [{ band: '2.4', on: true }, { band: '5', on: true }]);
  assert.equal(ex.led, true);
});

test('إعادة التشغيل: ResetBoard ونجاح حتى لو انقطع الرد', async () => {
  const { d, st } = router();
  await d.reboot();
  assert.equal(st.rebooted, 1);
  assert.match(st.posts[0].path, /^\/set\.cgi\?x=InternetGatewayDevice\.X_HW_DEBUG\.SMP\.DM\.ResetBoard&RequestFile=html\/ssmp\/reset\/reset\.asp$/);
  const r2 = router(); r2.st.dropRebootReply = true;
  await r2.d.reboot();
  assert.equal(r2.st.rebooted, 1);
});

test('الأنوار: تشغيل/إطفاء وتحقق، ونفس الحالة ما ترسل شي', async () => {
  const { d, st } = router();
  await d.setLed(true); assert.equal(st.posts.length, 0);
  await d.setLed(false); assert.equal(st.led, '1');
  assert.equal(st.posts[0].body.get('x.X_HW_LedSwitch'), '1');
  assert.equal((await d.getExtras()).led, false);
  await d.setLed(true); assert.equal(st.led, '0');
  const r2 = router(); r2.st.ignoreWrites = true;
  await assert.rejects(r2.d.setLed(false), /ما طبّق/);
});

test('اسم الواي فاي وكلمته: مسار WifiCover مع الحفاظ على نمط التشفير', async () => {
  const { d, st } = router();
  await d.setWifiNames([{ index: '1', name: 'NewName' }], 'NewPass5678');
  assert.equal(st.nets[1].name, 'NewName'); assert.equal(st.nets[1].psk, 'NewPass5678');
  assert.equal(st.nets[5].name, 'TestNet5', 'الشبكة الثانية ما انلمست');
  const b = st.posts[0].body;
  assert.match(st.posts[0].path, /WifiCoverSetWlanBasic/);
  assert.match(st.posts[0].path, /k=InternetGatewayDevice\.LANDevice\.1\.WLANConfiguration\.1\.PreSharedKey\.1/);
  assert.equal(b.get('y.BeaconType'), 'WPAand11i');
  assert.equal(b.get('y.X_HW_WPAand11iAuthenticationMode'), 'PSKAuthentication');
  assert.equal(b.get('y.X_HW_WPAand11iEncryptionModes'), 'TKIPandAESEncryption');
  assert.equal(b.get('c2.SSIDList'), '1');
  // اسم عربي
  await d.setWifiNames([{ index: '5', name: 'شبكتي' }]);
  assert.equal(st.nets[5].name, 'شبكتي');
  assert.equal(st.posts[1].body.get('k.PreSharedKey'), null, 'بدون كلمة ← ما نرسل الكلمة');
  // رفض مدخلات سيئة قبل أي إرسال
  const n = st.posts.length;
  await assert.rejects(d.setWifiNames([{ index: '1', name: 'x' }], 'short'), /٨ إلى ٦٣/);
  await assert.rejects(d.setWifiNames([{ index: '1', name: ' x' }]), /مسافة/);
  await assert.rejects(d.setWifiNames([{ index: '1', name: 'a'.repeat(33) }]), /٣٢/);
  await assert.rejects(d.setWifiNames([{ index: '9', name: 'x' }]), /ما لقينا/);
  assert.equal(st.posts.length, n);
});

test('القناة والعرض والقوة: الحقول من WlanAdvance + تحقق بالقراءة', async () => {
  const { d, st } = router();
  await d.setWifiChannel('2.4', '11');
  assert.equal(st.nets[1].ch, '11'); assert.equal(st.nets[1].auto, false);
  let p = st.posts[0];
  assert.match(p.path, /^\/set\.cgi\?c1=InternetGatewayDevice\.X_HW_DEBUG\.WLANConfigAction&x=.*WLANConfiguration\.1\.X_HW_AdvanceConf&v=.*X_HW_AttachConf&y=.*WLANConfiguration\.1&r=InternetGatewayDevice\.LANDevice\.1\.WiFi\.Radio\.1&c2=.*&RequestFile=html\/amp\/wlanadv\/WlanAdvance\.asp$/);
  assert.equal(p.body.get('y.Channel'), '11'); assert.equal(p.body.get('y.AutoChannelEnable'), '0');
  assert.equal(p.body.get('c2.SSIDList'), '1');
  await d.setWifiChannel('2.4', '0');
  assert.equal(st.nets[1].auto, true); assert.equal(st.posts[1].body.get('y.Channel'), '0');
  // عرض وقوة بدون تغيير قناة ← بدون c1/c2
  await d.setWifiWidth('5', '3'); await d.setWifiPower('5', 60);
  assert.equal(st.nets[5].width, '3'); assert.equal(st.nets[5].power, 60);
  assert.ok(!/c1=|c2=/.test(st.posts[2].path));
  assert.equal(st.posts[2].body.get('y.X_HW_HT20'), '3'); assert.equal(st.posts[2].body.get('y.Channel'), null);
  assert.equal(st.posts[3].body.get('y.TransmitPower'), '60');
  // قناة 5G من القائمة، وقناة مو موجودة ترفض
  await d.setWifiChannel('5', '149'); assert.equal(st.nets[5].ch, '149'); assert.equal(st.nets[5].auto, false);
  const n = st.posts.length;
  await assert.rejects(d.setWifiChannel('5', '52'), /مو من قنوات/);
  await assert.rejects(d.setWifiChannel('2.4', '14'), /مو من قنوات/);
  await assert.rejects(d.setWifiWidth('2.4', '3'), /مو متاح/);
  await assert.rejects(d.setWifiPower('5', 55), /قوة الإرسال/);
  // نفس القيمة ← ما نرسل
  await d.setWifiPower('5', 60); await d.setWifiChannel('5', '149');
  assert.equal(st.posts.length, n);
});

test('تشغيل النطاقات: الأمر، والتحقق، وما نطفي آخر نطاق', async () => {
  const { d, st } = router();
  await d.setBandOn('5', false);
  assert.equal(st.radio[2], false); assert.equal(st.nets[5].en, true); // الشبكة تبقى 1 والنطاق طافي
  assert.deepEqual((await d.getExtras()).bands.map((x: any) => x.on), [true, false]);
  const b = st.posts[0].body;
  assert.match(st.posts[0].path, /SetWifiCoverEnable&y=InternetGatewayDevice\.LANDevice\.1\.WiFi\.Radio\.2&/);
  assert.equal(b.get('x.Enable'), '0'); assert.equal(b.get('x.RadioInst'), '2'); assert.equal(b.get('y.Enable'), '0');
  await assert.rejects(d.setBandOn('2.4', false), /آخر نطاق/);
  assert.equal(st.radio[1], true);
  await d.setBandOn('5', true); assert.equal(st.radio[2], true);
  assert.equal((await d.getExtras()).bands.every((x: any) => x.on), true);
});

test('حظر الأجهزة: تشغيل الفلتر + قاعدة لكل شبكة + فك الحظر + القائمة', async () => {
  const { d, st } = router();
  assert.deepEqual(await d.getBlockedDevices(), []);
  await d.blockDevice('aa-bb-cc-dd-ee-01', true, 'My Phone');
  assert.equal(st.filter, '1');
  assert.deepEqual(st.rules.map(r => [r.ssid, r.mac, r.name]), [['SSID-1', 'AA:BB:CC:DD:EE:01', 'My Phone'], ['SSID-5', 'AA:BB:CC:DD:EE:01', 'My Phone']]);
  const add = st.posts.find(p => /add\.cgi/.test(p.path))!;
  assert.match(add.path, /^\/add\.cgi\?x=InternetGatewayDevice\.X_HW_Security\.WLANMacFilter&RequestFile=html\/bbsp\/wlanmacfilter\/wlanmacfilter\.asp$/);
  assert.equal(add.body.get('x.Enable'), '1');
  assert.deepEqual((await d.getBlockedDevices()).map((x: any) => [x.mac, x.blocked]), [['AA:BB:CC:DD:EE:01', true]]);
  const n = st.posts.length;
  await d.blockDevice('AA:BB:CC:DD:EE:01', true); assert.equal(st.posts.length, n, 'مكرر ← ما نرسل');
  await d.blockDevice('AA:BB:CC:DD:EE:01', false);
  assert.equal(st.rules.length, 0);
  const del = st.posts.find(p => /del\.cgi/.test(p.path))!;
  assert.ok([...del.body.keys()].some(k => /WLANMacFilter\.\d+$/.test(k)));
  await assert.rejects(d.blockDevice('zz', true), /غير صحيح/);
});

test('حظر الأجهزة: القائمة البيضاء ما نلمسها', async () => {
  const { d, st } = router({ whitelist: true });
  await assert.rejects(d.blockDevice('AA:BB:CC:DD:EE:01', true), /القائمة البيضاء/);
  assert.equal(st.posts.length, 0);
});

test('الراوتر ما طبّق الأمر ← ما نقول نجح', async () => {
  const { d, st } = router(); st.ignoreWrites = true;
  await assert.rejects(d.setWifiChannel('2.4', '11'), /ما طبّق/);
  await assert.rejects(d.setBandOn('5', false), /ما طبّق/);
  await assert.rejects(d.setWifiNames([{ index: '1', name: 'Zed' }]), /ما طبّق/);
});

test('تشفير غير PSK ← نرفض تغيير الكلمة', () => {
  const row = { inst: 1, band: '2.4', domain: 'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1', ssid: 'a', enabled: true, hidden: false, beacon: 'Basic', enc: '', encDomainField: '', radio: '' };
  assert.throws(() => X.wlanReq(row, { password: 'abcdefgh' }), /مو WPA/);
  assert.doesNotThrow(() => X.wlanReq(row, { ssid: 'b' }));
});

test('Mobily Fiber: الموديل من معلومات الجهاز، بدون أنوار، والكلمة المخفية ما تفشّل التغيير', async () => {
  const { d, st } = router({ model: 'Mobily Fiber' });
  assert.equal(d.setWifiNames, undefined);
  const get = d.get.bind(d);
  d.get = async (p: string) => (/deviceinfo\.asp$/.test(p)
    ? { status: 200, text: `var deviceInfos = new Array(new stDeviceInfo("InternetGatewayDevice.DeviceInfo","SN1","2310.E","V5R022C10S624","HG8245X6-8Ne","x"),null);` } : get(p));
  await d.readRealModel();
  assert.equal(d.real, 'HG8245X6-8Ne');
  assert.equal(typeof d.setWifiNames, 'function'); assert.equal(typeof d.getExtras, 'function');
  assert.equal(d.setLed, undefined);
  const ex = await d.getExtras();
  assert.equal(ex.led, undefined); assert.equal(ex.bands.length, 2);
  // الراوتر يرجّع الكلمة نجوم بعد الحفظ
  Object.defineProperty(st.nets[1], 'psk', { get: () => '********', set: () => {} });
  await d.setWifiNames([{ index: '1', name: 'NewName' }], 'NewPass123');
  assert.equal(st.nets[1].name, 'NewName');
  assert.equal(st.posts.find(p => p.body.get('k.PreSharedKey'))!.body.get('k.PreSharedKey'), 'NewPass123');
});

test('مسار WifiCover طافي في الصفحة ← ما نرسل', async () => {
  assert.equal(X.wifiCoverOff("var HiLinkRoll = '1'; var HilinkStart = '1'; if (0 == HilinkStart) { HiLinkRoll = 0; }"), false);
  assert.equal(X.wifiCoverOff("var HiLinkRoll = '1'; var HilinkStart = '0';"), true);
});

test('اسم الجهاز ينتقل للراوتر (UserDevAlias) والنوع يبقى · الخانة مخفية ← مقفول · ما انحفظ ← نقولها', async () => {
  const { d, st } = router();
  assert.equal(await d.canRenameDevice(), true);
  await d.renameDevice('AA:BB:CC:DD:EE:01', 'سوني');
  const [x] = await d.getDevices();
  assert.deepEqual([x.name, x.hostName, x.wifi], ['سوني', 'PS5', '5']);
  st.ignoreWrites = true;
  await assert.rejects(d.renameDevice('AA:BB:CC:DD:EE:01', 'x2'), /ما حفظه/);
  st.nameFlag = '0'; const e = router(); e.st.nameFlag = '0';
  assert.equal(await e.d.canRenameDevice(), false);
});
