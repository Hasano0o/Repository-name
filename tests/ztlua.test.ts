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
