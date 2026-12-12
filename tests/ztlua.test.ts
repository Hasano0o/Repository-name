/** ZTE «loginData» — ZXHN H188A V6 (مودم DSL WE/فودافون مصر): مقتطفات صفحة الدخول الحقيقية (ملف عضو ٧ ديسمبر) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as ncrypto from 'node:crypto';

declare const require: any;
declare const process: any;
const Module = require('module');
const origLoad = Module._load;
Module._load = function (req: string, ...rest: unknown[]) {
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
const P = require('../src/drivers/ztlua/parse');

const page = `<html><head><title>&#90;&#88;&#72;&#78;&#32;&#72;&#49;&#56;&#56;&#65;&#32;&#86;&#54;&#46;&#48;</title></head><body>
<script>$.getJSON("/?_type=loginData&_tag=login_entry")</script>
<input type="text" name="Frm_Username" id="Frm_Username" /></body></html>`;

test('H188A: التعرّف والموديل', () => {
  assert.ok(P.isZtLuaLogin(page));
  assert.equal(P.ztLuaModel(page), 'ZXHN H188A V6.0');
  assert.ok(!P.isZtLuaLogin('<input id="Frm_Username"><input id="Frm_Loginchecktoken">'));
});

test('H188A: الرمز والجسم = g_loginToken في الصفحة', () => {
  assert.equal(P.ztLuaTokenText('<?xml version="1.0"?><ajax_response_xml_root>12345678</ajax_response_xml_root>'), '12345678');
  const b = new URLSearchParams(P.ztLuaBody('admin', 'pass1234', '12345678', 'S1'));
  assert.equal(b.get('Password'), (ncrypto as any).createHash('sha256').update('pass1234' + '12345678').digest('hex'));
  assert.equal(b.get('Username'), 'admin');
  assert.equal(b.get('_sessionTOKEN'), 'S1');
  assert.equal(b.get('action'), 'login');
});

test('H188A: رد الدخول', () => {
  assert.deepEqual(P.ztLuaReply('{"sess_token":"A","loginErrMsg":"","lockingTime":0,"promptMsg":""}'), { sess: 'A', ok: false, err: undefined, lockSec: undefined });
  assert.equal(P.ztLuaReply('{"sess_token":"B","login_need_refresh":true}').ok, true);
  const bad = P.ztLuaReply('{"sess_token":"C","loginErrMsg":"Password error","lockingTime":"60"}');
  assert.equal(bad.ok, false); assert.equal(bad.err, 'Password error'); assert.equal(bad.lockSec, 60);
  assert.equal(P.ztLuaReply('<html>').ok, false);
});

test('H188A: صفحات القائمة وروابط بياناتها', () => {
  assert.deepEqual(P.ztLuaMenuPages('<a MenuPage="dslStatus">x</a><li MenuPage=\'wlanBasic\'></li><a href="/?_type=menuView&_tag=lanMgr">'), ['dslStatus', 'wlanBasic', 'lanMgr']);
  assert.deepEqual(P.ztLuaDataUrls('<address><span>/?_type=menuData&amp;_tag=dsl_interface_status_lua.lua</span></address>'), ['/?_type=menuData&_tag=dsl_interface_status_lua.lua']);
  assert.ok(P.ZL_DANGER.test('/?_type=loginData&_tag=logout_entry'));
  assert.ok(P.ZL_DANGER.test('/?_type=menuView&_tag=devRestart'));
  assert.ok(!P.ZL_DANGER.test('/?_type=menuView&_tag=dslStatus'));
});

test('H188A: حالة الصفحة من NowStatus المرمّز + شجرة القائمة + الكوكيز', () => {
  const login = 'var NowStatus = "\\x73\\x68\\x6f\\x77\\x6c\\x6f\\x67\\x69\\x6e\\x50\\x61\\x67\\x65";';
  assert.equal(P.ztLuaNowStatus(login), 'showloginPage');
  assert.equal(P.ztLuaLoggedIn(login + page), false);
  assert.equal(P.ztLuaLoggedIn('var NowStatus = "showCommonPage";' + page), true);
  const tree = 'var menuTreeJSON = [{"id":"homePage","name":"Home","area":[{"area":"home_t.lp"}]},{"id":"internet","name":"Internet","children":[{"id":"dslStatus","name":"DSL","children":[{"id":"dslInfo","name":"DSL Info"}]},{"id":"wanConf","name":"WAN"}]}];\nvar x=1;';
  assert.deepEqual(P.ztLuaTreePages(tree), ['homePage', 'dslInfo', 'wanConf']);
  assert.deepEqual(P.ztLuaMenuPages(tree), ['homePage', 'dslInfo', 'wanConf']);
  let jar = P.ztLuaMergeCookies({}, 'SID=abc123; path=/; HttpOnly; Secure, lang=en; path=/');
  assert.deepEqual(jar, { SID: 'abc123', lang: 'en' });
  jar = P.ztLuaMergeCookies(jar, 'SID=new; path=/');
  assert.equal(P.ztLuaCookieHeader(jar), 'SID=new; lang=en');
});

// ── المرحلة ٢ — ردود حقيقية (FULL ١٢ ديسمبر، فودافون مصر؛ الماك مغيّر) ──
const I = (pairs: [string, string][]) => '<Instance>' + pairs.map(([k, v]) => `<ParaName>${k}</ParaName><ParaValue>${v}</ParaValue>`).join('') + '</Instance>';
const wrap = (obj: string, ins: string[]) => `<ajax_response_xml_root><IF_ERRORSTR>SUCC</IF_ERRORSTR><${obj}>${ins.join('')}</${obj}></ajax_response_xml_root>`;

test('H188A: حالة خط VDSL (÷١٠ مثل الصفحة)', () => {
  const xml = wrap('OBJ_DSLINTERFACE_ID', [I([['_InstID', 'IGD.WD1.LINE0'], ['Upstream_noise_margin', '107'], ['Upstream_power', '76'],
    ['Upstream_max_rate', '7840'], ['Downstream_max_rate', '55643'], ['Upstream_current_rate', '5119'], ['Link_retrain', '1'],
    ['Downstream_noise_margin', '65'], ['tLinkEncapsulationUsed', 'G.993.2_Annex_K_PTM'], ['Downstream_current_rate', '40959'],
    ['UpCrc_errors', '0'], ['Downstream_attenuation', '173'], ['Fec_errors', '34405'], ['CurrentProfile', '35b'], ['Status', 'Up'],
    ['Showtime_start', '2164'], ['DownCrc_errors', '0'], ['Downstream_power', '134'], ['Atuc_fec_errors', '0'],
    ['Upstream_attenuation', '33'], ['Module_type', 'VDSL2']])]);
  const l = P.ztLuaDsl(xml);
  assert.equal(l.up, true); assert.equal(l.type, 'VDSL2'); assert.equal(l.profile, '35b');
  assert.equal(l.downRate, 40959); assert.equal(l.upMax, 7840);
  assert.equal(l.downMargin, 6.5); assert.equal(l.upMargin, 10.7); assert.equal(l.downAtt, 17.3); assert.equal(l.downPower, 13.4);
  assert.equal(l.fecDown, 34405); assert.equal(l.syncSecs, 2164);
  assert.equal(P.dslVerdict(l).level, 'ok');
  assert.equal(P.dslVerdict({ ...l, downMargin: 4 }).level, 'poor');
  assert.equal(P.dslVerdict({ ...l, up: false }).level, 'down');
  assert.equal(P.ztLuaDsl('<x/>'), null);
});

test('H188A: الأجهزة + RSSI الواي فاي', () => {
  const hosts = wrap('OBJ_DHCPHOSTINFO_ID', [
    I([['OBJ_DHCPHOSTINFO_ID._OBJ_InstID', 'DEV.V4DP.Sr.Pl1.Ct1'], ['OBJ_DHCPHOSTINFO_ID.PhyPortName', 'SSID1'], ['OBJ_DHCPHOSTINFO_ID.IPAddr', '192.168.1.5'], ['OBJ_DHCPHOSTINFO_ID.MACAddr', 'DA:C9:2F:00:00:01'], ['OBJ_DHCPHOSTINFO_ID.HostName', 'appo-A76']]),
    I([['OBJ_DHCPHOSTINFO_ID.PhyPortName', 'SSID1'], ['OBJ_DHCPHOSTINFO_ID.IPAddr', '192.168.1.2'], ['OBJ_DHCPHOSTINFO_ID.MACAddr', 'b6:52:ff:00:00:02'], ['OBJ_DHCPHOSTINFO_ID.HostName', 'HUAWEI_MatePad']]),
  ]);
  const ssid = wrap('OBJ_WLANAD_ID', [I([['IfName', 'SSID1'], ['RSSI', '-63'], ['ADMACAddress', 'b6:52:ff:00:00:02'], ['CurrentMode', '11b']])]);
  const d = P.ztLuaDevices(hosts, ssid);
  assert.equal(d.length, 2);
  assert.deepEqual(d[0], { mac: 'da:c9:2f:00:00:01', ip: '192.168.1.5', name: 'appo-A76', port: 'SSID1', rssi: undefined });
  assert.equal(d[1].rssi, -63);
});

test('H188A: الواي فاي على b و a بس ← تنبيه', () => {
  const xml = wrap('OBJ_WLANSETTING_ID', [
    I([['_InstID', 'DEV.WIFI.RD1'], ['Band', '2.4GHz'], ['Standard', 'b'], ['AutoChannelEnabled', '1'], ['Channel', '1'], ['BandWidth', '20MHz']]),
    I([['_InstID', 'DEV.WIFI.RD2'], ['Band', '5GHz'], ['Standard', 'a'], ['AutoChannelEnabled', '1'], ['Channel', '36'], ['BandWidth', '20MHz']]),
  ]);
  const r = P.ztLuaRadios(xml);
  assert.deepEqual(r.map((x: any) => [x.band, x.standard, x.channel, x.auto]), [['2.4', 'b', 1, true], ['5', 'a', 36, true]]);
  const w = P.ztLuaWifiWarnings(r);
  assert.equal(w.length, 2); assert.match(w[0], /11 ميقا/); assert.match(w[1], /54 ميقا/);
  assert.equal(P.ztLuaWifiWarnings([{ band: '2.4', standard: 'bgn', auto: true }, { band: '5', standard: 'anac', auto: true }]).length, 0);
});
