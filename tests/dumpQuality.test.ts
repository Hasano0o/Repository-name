/** الحكم على ملفات FULL/AUTH: فيها صفحات بعد الدخول فعلاً؟ (H188A فودافون: كل الردود SessionTimeout / صفحة الدخول) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
declare const require: any;
const Q = require('../src/utils/dumpQuality');

const timeout = '<html><head><title>404 Not Found</title></head><body><ajax_response_xml_root><IF_ERRORSTR>SessionTimeout</IF_ERRORSTR></ajax_response_xml_root></body></html>';

test('ملفات H188A الحقيقية (١٢ ديسمبر) = فاضي', () => {
  const files = [
    { p: '/', t: 'x'.repeat(190000) },
    { p: '/?_type=hiddenData&_tag=accessdev_data', t: timeout },
    { p: '/_bandly/diag.txt', t: 'diag' },
  ];
  const v = Q.judgeDump(files);
  assert.equal(v.ok, false);
  assert.equal(v.real, 0);
  assert.match(v.why, /انتهت الجلسة|404/);
});

test('ملفات فيها صفحات حقيقية = تمام', () => {
  const page = (p: string) => ({ p, t: '<html><body><div id="dsl">' + 'y'.repeat(500) + '</div></body></html>' });
  const v = Q.judgeDump([{ p: '/', t: 'z' }, page('/a'), page('/b'), { p: '/c.js', t: 'function a(){}'.repeat(10) }]);
  assert.equal(v.ok, true);
  assert.equal(v.real, 3);
  // AUTH: نحسب من الصفحات المطلوبة بس
  const a = Q.judgeDump([page('/a'), { p: '/b', t: '{"ok":false,"e":"NO_AUTH"}' + ' '.repeat(50) }], { need: ['/a', '/b'] });
  assert.equal(a.real, 1);
  assert.equal(a.ok, false);
  assert.equal(Q.isRealFile({ p: '/login', t: '<form><input type="password" name="p"></form>' + ' '.repeat(100) }), false);
});
