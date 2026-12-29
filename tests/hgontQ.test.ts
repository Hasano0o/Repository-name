/** هواوي فايبر HG8245Q — صفحات مصطنعة بنفس بنية صفحات الراوتر (AUTH ‏1228-2226)، بدون بيانات العضو */
import { test } from 'node:test';
import assert from 'node:assert/strict';
declare const require: any;
declare const process: any;
const Module = require('module');
const origLoad = Module._load;
Module._load = function (req: string, ...rest: unknown[]) {
  if (req === '@react-native-async-storage/async-storage') return { __esModule: true, default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } };
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;
const real = globalThis.setTimeout;
(globalThis as any).setTimeout = (f: any, ms?: number, ...a: any[]) => real(f, (ms ?? 0) >= 1000 ? 0 : ms, ...a);
const Q = require('../src/drivers/hgont/q');
const { HuaweiOntDriver } = require('../src/drivers/hgont/index');

const dom = (i: number) => `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${i}`;
const T = 'b'.repeat(64);
const tok = `<input type="hidden" name="onttoken" id="hwonttoken" value="${T}">`;
function router(o: { cfg?: string; roll?: string } = {}) {
  const st = {
    nets: { 1: { name: 'Home', psk: 'OldPass12', en: 1, ch: '0', auto: 1, w: '1', p: 100, mode: '11bgn' }, 5: { name: 'Home_5G', psk: 'OldPass12', en: 1, ch: '0', auto: 1, w: '3', p: 100, mode: '11ac' } } as any,
    radio: { 1: 1, 2: 1 } as any, filter: '0', rules: [] as any[], id: 1, led: '1', posts: [] as { path: string; q: URLSearchParams; b: URLSearchParams }[],
  };
  const basic = () => `var HiLinkRoll = '${o.roll ?? '1'}'; var HilinkStart = '1'; var OIFlag = '0'; var t2Flag = '0'; var DslTalkTalkFlag = '0'; var WPS20AuthSupported = '0'; var staIsolationFlag = '0'; var ForbidAssocFlag = 0; var wifiPasswordMask='0';
function AddParaForCover(Form) {}
var a = new Array(${[1, 5].map(i => { const n = st.nets[i]; return `new stWlanWifi("${dom(i)}","ath","${n.en}","${n.name}","${n.mode}","${n.ch}","${n.p}","SA","${n.auto}","${n.w}")`; }).join(',')},null);
var b = new Array(${[1, 5].map(i => { const n = st.nets[i]; return `new stWlan("${dom(i)}","ath","${n.en}","${n.name}","1","32","1","WPAand11i","None","None","1","104-bit","TKIPEncryption","PSKAuthentication","AESEncryption","PSKAuthentication","AESEncryption","PSKAuthentication","86400","192.168.0.100","1812","","1","InternetGatewayDevice.LANDevice.1.WiFi.Radio.${i === 1 ? 1 : 2}")`; }).join(',')},null);
var c = new Array(${[1, 5].map(i => `new stPreSharedKey("${dom(i)}.PreSharedKey.1","${st.nets[i].psk}","")`).join(',')},null);${tok}`;
  const adv = () => `var CfgMode ='${o.cfg ?? 'STC2'}'; var ProductType = '1'; ${['t2Flag', 'AisPrev', 'WdsFlag', 'PTVDFFlag', 'DslTalkTalkFlag', 'cablevisFlag', 'FobidChannel', 'RegulatoryDomainImmutable', 'CountryFixFlag', 'AmpTxBeamformingFlag'].map(f => `var ${f} = '0';`).join(' ')}
function stWlanWifi(domain,Name,Enable,SSID,X_HW_Standard,Channel,TransmitPower,RegulatoryDomain,AutoChannelEnable,X_HW_HT20,PossibleChannels, wmmEnable){}
new stXHWGlobalConfig("InternetGatewayDevice.LANDevice.1.WiFi.X_HW_GlobalConfig","0")
${[1, 5].map(i => { const n = st.nets[i]; return `new stWlanAdv("${dom(i)}.X_HW_AdvanceConf","1","100","2346","2346") new stWlanWifi("${dom(i)}","ath","${n.en}","${n.name}","${n.mode}","${n.ch}","${n.p}","SA","${n.auto}","${n.w}","","1")`; }).join('\n')}${tok}`;
  const mac = () => `var enableFilter = '${st.filter}'; var Mode = '0'; ${st.rules.map(r => `new stMacFilter("InternetGatewayDevice.X_HW_Security.WLANMacFilter.${r.id}","${r.ssid}","${r.mac}")`).join(',')}${tok}`;
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url), p = u.pathname, res = (text: string, status = 200) => ({ ok: status < 400, status, url, headers: { get: () => null }, text: async () => text }) as any;
    const b = new URLSearchParams(String(init?.body ?? ''));
    if (p.endsWith('/WlanChannel.asp')) return res(b.get('freq') === '5G' ? '36,40,44,48,149,153\n' : '1,2,3,4,5,6,7,8,9,10,11,12,13\n');
    if (init?.method === 'POST') {
      st.posts.push({ path: p, q: u.searchParams, b });
      assert.equal(b.get('x.X_HW_Token'), T);
      const x = u.searchParams.get('x') ?? '', y = u.searchParams.get('y') ?? '', i = +(y.match(/\.(\d+)$/)?.[1] ?? 0);
      if (u.searchParams.get('w')) { st.nets[i].name = b.get('y.SSID'); st.nets[i].psk = b.get('k.PreSharedKey'); return res(''); }
      if (/SetWifiCoverEnable/.test(x)) { st.radio[b.get('x.RadioInst')!] = +b.get('y.Enable')!; return res(''); }
      if (/AdvanceConf$/.test(x)) { Object.assign(st.nets[i], { ch: b.get('y.Channel'), auto: +b.get('y.AutoChannelEnable')!, w: b.get('y.X_HW_HT20'), p: +b.get('y.TransmitPower')! }); return res(''); }
      if (/X_HW_Security$/.test(x)) { st.filter = b.get('x.WlanMacFilterRight')!; return res(''); }
      if (p === '/add.cgi') { st.rules.push({ id: st.id++, ssid: b.get('x.SSIDName'), mac: b.get('x.SourceMACAddress') }); return res(''); }
      if (p === '/del.cgi') { for (const [k] of b) { const id = k.match(/Filter\.(\d+)$/)?.[1]; if (id) st.rules = st.rules.filter(r => r.id !== +id); } return res(''); }
      return res('', 500);
    }
    if (p.endsWith('/wlan_list.asp')) return res([1, 2].map(n => `new stRadio("InternetGatewayDevice.LANDevice.1.WiFi.Radio.${n}","x","${st.radio[n]}")`).join(','));
    if (p.endsWith('/WlanBasic.asp')) return res(basic());
    if (p.endsWith('/WlanAdvance.asp')) return res(adv());
    if (p.endsWith('/wlanmacfilter.asp')) return res(mac());
    if (p.endsWith('/ledcfg.asp')) return res(`var EnableLedSwitch = '${st.led}';${tok}`);
    return res('', 404);
  };
  const d = new HuaweiOntDriver();
  Object.assign(d as any, { host: '192.168.100.1', logged: true, cookie: 'Cookie=sid=T' }); (d as any).setModel('HG8245Q');
  return { d, st };
}

test('HG8245Q: تنفتح الأوامر، والقراءة بترتيب خانات صفحته', async () => {
  assert.equal(Q.isQModel('HG8245Q2'), false);
  const { d } = router();
  assert.deepEqual((await d.getWifiRadios()).map((r: any) => [r.band, r.channel, r.allowed.length]), [['2.4', '0', 13], ['5', '0', 6]]);
  const t = await d.getWifiTuning();
  assert.deepEqual(t.map((x: any) => [x.auto, x.width, x.power]), [[true, '1', 100], [true, '3', 100]]);
  assert.equal((await d.getExtras()).led, false);
});
test('HG8245Q: الاسم بس ← الكلمة الحالية ترجع كما هي، وحقول w.* كاملة، و WPS ما ينلمس', async () => {
  const { d, st } = router();
  await d.setWifiNames([{ index: '1', name: 'New Home' }]);
  assert.equal(st.posts.length, 1);
  const { q, b } = st.posts[0];
  assert.deepEqual([...q.keys()], ['w', 'y', 'k', 'RequestFile']);
  assert.deepEqual(Object.fromEntries([...b].filter(([k]) => k.startsWith('w.'))), {
    'w.SsidInst': '1', 'w.SSID': 'New Home', 'w.Enable': '1', 'w.Standard': '11bgn', 'w.BasicAuthenticationMode': 'None', 'w.BasicEncryptionModes': 'AESEncryption',
    'w.WPAAuthenticationMode': 'EAPAuthentication', 'w.WPAEncryptionModes': 'AESEncryption', 'w.IEEE11iAuthenticationMode': 'EAPAuthentication', 'w.IEEE11iEncryptionModes': 'AESEncryption',
    'w.MixAuthenticationMode': 'PSKAuthentication', 'w.MixEncryptionModes': 'AESEncryption', 'w.SSIDAdvertisementEnabled': '1', 'w.WMMEnable': '1', 'w.MaxAssociateNum': '32',
    'w.BeaconType': 'WPAand11i', 'w.WEPEncryptionLevel': '104-bit', 'w.WEPKeyIndex': '1', 'w.Key': 'OldPass12',
  });
  assert.equal(b.get('k.PreSharedKey'), 'OldPass12'); assert.equal(b.get('y.X_HW_GroupRekey'), '86400');
  assert.ok(![...b.keys()].some(k => k.startsWith('z.')));
  await d.setWifiNames([], 'NewPass99');
  assert.deepEqual([st.nets[1].psk, st.nets[5].psk, st.nets[1].name], ['NewPass99', 'NewPass99', 'New Home']);
  await assert.rejects(d.setWifiNames([{ index: '1', name: 'بيتنا' }]), /بالإنجليزي/);
});
test('HG8245Q: القناة والعرض — باقي الإعدادات ترجع كما هي، و5 معه z', async () => {
  const { d, st } = router();
  await d.setWifiChannel('5', '149');
  let { q, b } = st.posts[0];
  assert.deepEqual([...q.keys()], ['z', 'x', 'y', 'r', 'RequestFile']); assert.match(q.get('r')!, /Radio\.2$/);
  assert.deepEqual(['y.Channel', 'y.AutoChannelEnable', 'y.X_HW_HT20', 'y.RegulatoryDomain', 'y.TransmitPower', 'y.X_HW_Standard', 'x.DtimPeriod', 'z.BandSteeringPolicy'].map(k => b.get(k)), ['149', '0', '3', 'SA', '100', '11ac', '1', '0']);
  await d.setWifiWidth('2.4', '0');
  ({ q, b } = st.posts[1]);
  assert.deepEqual([...q.keys()], ['x', 'y', 'r', 'RequestFile']); assert.equal(b.get('y.AutoChannelEnable'), '1'); assert.equal(st.nets[1].w, '0');
  await assert.rejects(d.setWifiChannel('5', '100'), /مو من قنوات/);
});
test('HG8245Q: النطاق والحظر (بدون اسم جهاز، وحد ٨)', async () => {
  const { d, st } = router();
  await d.setBandOn('2.4', false); assert.equal(st.radio[1], 0);
  await assert.rejects(d.setBandOn('5', false), /آخر نطاق/); await d.setBandOn('2.4', true); assert.equal(st.radio[1], 1);
  const m = 'AA:BB:CC:DD:EE:01';
  await d.blockDevice(m, true, 'x');
  assert.deepEqual(st.rules.map(r => r.ssid), ['SSID-1', 'SSID-5']); assert.ok(!st.posts.some(p => p.b.has('x.DeviceName')));
  assert.deepEqual((await d.getBlockedDevices()).map((x: any) => x.mac), [m]);
  await d.blockDevice(m, false); assert.equal(st.rules.length, 0);
  for (let i = 0; i < 8; i++) st.rules.push({ id: 50 + i, ssid: 'SSID-1', mac: `AA:BB:CC:DD:00:0${i}` });
  await assert.rejects(d.blockDevice(m, true), /مليانة/);
});
test('HG8245Q: صفحة مختلفة ← ما نرسل شي', async () => {
  const a = router({ cfg: 'COMMON' }); await assert.rejects(a.d.setWifiChannel('5', '149'), /مختلف/); assert.equal(a.st.posts.length, 0);
  const b = router({ roll: '0' }); await assert.rejects(b.d.setWifiNames([{ index: '1', name: 'New' }]), /مختلف/); assert.equal(b.st.posts.length, 0);
});
