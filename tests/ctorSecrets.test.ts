import { test } from 'node:test';
import assert from 'node:assert/strict';
declare const require: any;
const { scrubCtors } = require('../src/utils/ctorSecrets');

test('كلمة الواي فاي في صفحات هواوي ONT تنحذف قبل الإرسال', () => {
  const t = scrubCtors(`function stPreSharedKey(domain, psk, kpp){}
var k = new Array(new stPreSharedKey("X\\x2ePreSharedKey\\x2e1","My\\x2ePass12","Kp99999"),null);`);
  assert.ok(!/My|Kp99/.test(t)); assert.ok(/new stPreSharedKey\("X\\x2ePreSharedKey\\x2e1","«محذوف»","«محذوف»"\),null\)/.test(t));
});
test('بدون تعريف الدالة: الاسم يكفي · والقيم الثانية تبقى', () => {
  assert.ok(!/secretpw/.test(scrubCtors('new stPreSharedKey("d","secretpw","")')));
  const w = `function stWlan(domain,ssid,KeyIndex,RadiusKey,radio){} new stWlan("d","Net","1","21865363","Radio.1")`;
  const o = scrubCtors(w);
  assert.ok(!/21865363/.test(o)); assert.ok(/"d","Net","1","«محذوف»","Radio\.1"/.test(o));
  scrubCtors('new Foo("x",' + 'a'.repeat(5000) + '(');
  assert.equal(scrubCtors('new Option("a","b")'), 'new Option("a","b")');
  assert.equal(scrubCtors('new stPreSharedKey("d","********","")'), 'new stPreSharedKey("d","********","")');
});
