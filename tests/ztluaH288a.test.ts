/**
 * ZTE ZXHN H288A (١٩ ديسمبر) — من ملف عضو AUTH-1219-0535 (أمنية الأردن): كود wlanBasic و dataPost وردوده.
 *  • menuData ترد SessionTimeout لين تنفتح صفحتها menuView («حالة الخط: ما فيه رد»)
 *  • قناة الواي فاي: نفس جسم الصفحة + Check = sha256(الجسم)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as ncrypto from 'node:crypto';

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
const P = require('../src/drivers/ztlua/parse');
const { ZteLuaDriver } = require('../src/drivers/ztlua/index');
const sha = (s: string) => (ncrypto as any).createHash('sha256').update(s).digest('hex');
const hex = (s: string) => [...s].map(c => '\\x' + c.charCodeAt(0).toString(16)).join('');

const I = (o: Record<string, string>) => '<Instance>' + Object.entries(o).map(([k, v]) => `<ParaName>${k}</ParaName><ParaValue>${v}</ParaValue>`).join('') + '</Instance>';
const ok = (b: string) => `<ajax_response_xml_root><IF_ERRORSTR>SUCC</IF_ERRORSTR>${b}</ajax_response_xml_root>`;
const TIMEOUT = '<ajax_response_xml_root><IF_ERRORSTR>SessionTimeout</IF_ERRORSTR></ajax_response_xml_root>';
const rd1 = { _InstID: 'DEV.WIFI.RD1', CardMode: 'b,g,n,bg,gn,bgn', '11nMode': '1', BeaconInterval: '100', SideBand: 'BelowControlChannel', GreenField: '0', PowerEnhance: '0', TxPower: '100%', Band: '2.4GHz',
  OpDataRates: '1,2,5.5,11,6,9,12,18,24,36,48,54', Standard: 'b,g,n', AutoChannelEnabled: '0', BasicDataRates: '1,2,5.5,11', CountryCode: 'OJ', Channel: '13', SGIEnabled: '1', BandWidth: '40MHz' };
const rd2 = { ...rd1, _InstID: 'DEV.WIFI.RD2', CardMode: 'a,n,an,anac', Band: '5GHz', OpDataRates: '6,9,12,18,24,36,48,54', BasicDataRates: '6,9,12,18,24,36,48,54', Standard: 'a,n,ac', Channel: '40', BandWidth: '80MHz' };
const L24 = '1,2,3,4,5,6,7,8,9,10,11,12,13';
const wlan = (a: any = rd1, b: any = rd2) => ok(`<OBJ_WLANSETTING_ID>${I(a)}${I(b)}</OBJ_WLANSETTING_ID><OBJ_CHANNEL_ID>`
  + I({ Band: '2.4GHz', ChannelList: L24, CountryCode: 'OJ', BandWidth: '20MHz' }) + I({ Band: '2.4GHz', ChannelList: L24, CountryCode: 'OJ', BandWidth: '40MHz' })
  + I({ Band: '5GHz', ChannelList: '36,40,44,48,149,153,157,161,165', CountryCode: 'OJ', BandWidth: '20MHz' })
  + I({ Band: '5GHz', ChannelList: '36,40,44,48,149,153,157,161', CountryCode: 'OJ', BandWidth: '80MHz' }) + '</OBJ_CHANNEL_ID>');
const HID = ['_InstID', 'BasicDataRates', 'OpDataRates', '11nMode', 'GreenField', '!CountryCode', 'AutoChannelEnabled', 'Band', 'Channel', 'SideBand', 'Standard', 'BandWidth', 'CardMode', 'PowerEnhance'];
const view = (extra = '', tok = '188678') => `<div id="template_WlanBasicAdConf" style="display:none;"><form class="form_content">`
  + HID.map(h => `<input type="hidden" id="${h.replace('!', '')}" value=""${h[0] === '!' ? ' class="PostIgnore"' : ''}>`).join('\n') + extra
  + `<select name="UI_Channel" id="UI_Channel" class="selectLong PostIgnore"></select><select name="TxPower" id="TxPower" class="selectLong"></select>
<div class="buttongroup"><input type="button" id="Btn_apply_WlanBasicAdConf"/></div></form></div>
<script>_sessionTmpToken = "${hex('old1')}";</script><script>_sessionTmpToken = "${hex(tok)}";</script>`;
const PLAIN = 'selfHeader["Check"] = sha256(PostDataTmp);';
const FIELDS = P.ztLuaWlanFields(view());

test('H288A: خانات النموذج بترتيب الصفحة، والرمز = آخر واحد', () => {
  assert.deepEqual(FIELDS, [...HID.filter(h => h[0] !== '!'), 'TxPower']);
  assert.equal(P.ztLuaPageToken(view()), '188678');
  // فيرموير ثاني: SGI راديو ← ما نعرف قيمته بالضبط ← عرض بس
  assert.equal(P.ztLuaWlanFields(view('<input type="radio" id="SGIEnabled0" name="SGIEnabled" value="1"/>')), null);
  assert.equal(P.ztLuaPlainCheck(PLAIN), true);
  assert.equal(P.ztLuaPlainCheck('var shaData = sha256(PostDataTmp); selfHeader["Check"] = postCheckData(shaData);'), false);
});

test('H288A: جسم تغيير القناة = InitialPostData', () => {
  const g = (b: string) => new URLSearchParams(b);
  const b = P.ztLuaChannelBody(wlan(), FIELDS, '2.4', '1', 'T');
  assert.equal(b, 'IF_ACTION=Apply&_InstID=DEV.WIFI.RD1&BasicDataRates=1%2C2%2C5.5%2C11&OpDataRates=1%2C2%2C5.5%2C11%2C6%2C9%2C12%2C18%2C24%2C36%2C48%2C54&11nMode=1&GreenField=0'
    + '&AutoChannelEnabled=0&Band=2.4GHz&Channel=1&SideBand=AboveControlChannel&Standard=b%2Cg%2Cn&BandWidth=40MHz&CardMode=b%2Cg%2Cn%2Cbg%2Cgn%2Cbgn&PowerEnhance=0&TxPower=100%25&_sessionTOKEN=T');
  assert.equal(g(P.ztLuaChannelBody(wlan(), FIELDS, '2.4', '11', 'T')).get('SideBand'), 'BelowControlChannel');
  assert.equal(g(P.ztLuaChannelBody(wlan({ ...rd1, SideBand: 'AboveControlChannel' }), FIELDS, '2.4', '6', 'T')).get('SideBand'), 'AboveControlChannel');
  const au = g(P.ztLuaChannelBody(wlan(), FIELDS, '2.4', '0', 'T'));
  assert.equal(au.get('Channel'), 'NULL'); assert.equal(au.get('AutoChannelEnabled'), '1'); assert.equal(au.has('SideBand'), false);
  const five = g(P.ztLuaChannelBody(wlan(), FIELDS, '5', '149', 'T'));
  assert.equal(five.get('Channel'), '149'); assert.equal(five.get('BandWidth'), '80MHz'); assert.equal(five.has('SideBand'), false);
  assert.equal(P.ztLuaChannelBody(wlan(), FIELDS, '5', '165', 'T'), null, '165 مو مسموحة على 80MHz');
  assert.equal(P.ztLuaChannelBody(wlan(), [...FIELDS, 'ChannelList'], '5', '149', 'T'), null, 'خانة ما نعرف قيمتها ← ما نرسل');
  assert.equal(g(P.ztLuaChannelBody(wlan({ ...rd1, Standard: 'b,g' }), FIELDS, '2.4', '6', 'T')).has('BandWidth'), false);
});

function router(home = PLAIN) {
  const st = { page: '', logged: false, logins: 0, ch: '13', posts: [] as string[], n: 0 };
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url), type = u.searchParams.get('_type'), tag = u.searchParams.get('_tag') ?? '';
    const res = (b: string) => ({ ok: true, status: 200, url, headers: { get: () => null }, text: async () => b }) as any;
    await new Promise<void>(r => setImmediate(() => r()));
    if (tag === 'login_entry') {
      if (init?.method !== 'POST') return res('{"sess_token":"S","lockingTime":0}');
      st.logged = true; st.logins++; st.page = '';
      return res('{"login_need_refresh":true}');
    }
    if (tag === 'login_token') return res('<r>123</r>');
    if (type === 'menuView') { st.page = tag; return res(tag === 'wlanBasic' ? view('', `tok${++st.n}`) : '<div/>'); }
    if (type === 'menuData') {
      const want: any = { 'dsl_interface_status_lua.lua': 'dslWanStatus', 'dhcp4s_dhcphostinfo_m.lua': 'lanMgrIpv4', 'accessdev_ssiddev_lua.lua': 'localNetStatus', 'wlan_basicadconf_lua.lua': 'wlanBasic' };
      if (!st.logged || st.page !== want[tag]) return res(TIMEOUT);
      if (init?.method === 'POST') {
        assert.equal(init.headers.Check, sha(init.body));
        const b = new URLSearchParams(init.body);
        assert.equal(b.get('_sessionTOKEN'), `tok${st.n}`);
        st.posts.push(init.body); st.ch = b.get('Channel')!;
        return res(ok(''));
      }
      if (tag.startsWith('dsl')) return res(ok('<OBJ_DSLINTERFACE_ID>' + I({ Status: 'Up', Module_type: 'ADSL_2plus', Downstream_current_rate: '19196', Downstream_noise_margin: '139' }) + '</OBJ_DSLINTERFACE_ID>'));
      if (tag.startsWith('dhcp')) return res(ok('<OBJ_DHCPHOSTINFO_ID>' + I({ MACAddr: 'aa:bb:cc:00:00:01', IPAddr: '192.168.1.5', HostName: 'phone' }) + '</OBJ_DHCPHOSTINFO_ID>'));
      if (tag.startsWith('wlan')) return res(wlan({ ...rd1, Channel: st.ch }));
      return res(ok(''));
    }
    return res(`var NowStatus = "${st.logged ? 'showCommonPage' : 'showloginPage'}"; ${home}`);
  };
  return st;
}

test('H288A: حالة الخط والأجهزة مع بعض ← كل بيانات بعد صفحتها، بدخول واحد', async () => {
  const st = router();
  const d = new ZteLuaDriver();
  await d.login('192.168.1.1', 'user', 'pw123456', { fresh: true });
  const [dsl, dev] = await Promise.all([d.getDsl(), d.getDevices()]);
  assert.equal(dsl?.line.downRate, 19196); assert.equal(dsl?.line.downMargin, 13.9);
  assert.equal(dev.length, 1);
  assert.equal(st.logins, 1);
});

test('H288A: القناة تنقرأ وتتغيّر، والفيرموير اللي يشفّر Check ← عرض بس', async () => {
  let st = router();
  let d = new ZteLuaDriver();
  await d.login('192.168.1.1', 'user', 'pw123456', { fresh: true });
  const r = await d.getWifiRadios();
  assert.deepEqual(r.map((x: any) => [x.band, x.channel, x.writable]), [['2.4', '13', true], ['5', '40', true]]);
  await d.setWifiChannel('2.4', '1');
  assert.equal(st.posts.length, 1);
  assert.equal((await d.getWifiRadios())[0].channel, '1');
  await assert.rejects(d.setWifiChannel('5', '165'), /ما قبل/);
  assert.equal(st.posts.length, 1);

  st = router('selfHeader["Check"] = postCheckData(shaData);');
  d = new ZteLuaDriver();
  await d.login('192.168.1.1', 'user', 'pw123456', { fresh: true });
  assert.equal((await d.getWifiRadios())[0].writable, false);
  await assert.rejects(d.setWifiChannel('2.4', '1'), /يشفّر/);
  assert.equal(st.posts.length, 0);
});
