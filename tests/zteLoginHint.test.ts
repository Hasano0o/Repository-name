import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zteLoginHint, orderByHint } from '../src/drivers/zte/loginHint';

test('ZTE hint: Olax KF110 (PASSWORD_ENCODE: true بدون SHA256) ← base64 أول', () => {
  const h = zteLoginHint('define(function(){var config={MAX_LOGIN_COUNT: 5,//x\n PASSWORD_ENCODE: true,//y\n}; return config;})');
  assert.deepEqual(h?.names, ['b64(pw)']);
  const l = orderByHint([{ name: 'sha2(pw).up' }, { name: 'sha2(pw).lo' }, { name: 'b64(pw)' }, { name: 'md5(md5(pw))' }], h);
  assert.equal(l[0].name, 'b64(pw)');
  assert.equal(l.length, 4);
});

test('ZTE hint: WEB_ATTR_IF_SUPPORT_SHA256 "2" / "1"', () => {
  const pad = ' '.repeat(60);
  assert.deepEqual(zteLoginHint(pad + 'WEB_ATTR_IF_SUPPORT_SHA256: "2",')?.names, ['sha2(sha2(pw)+LD)']);
  assert.deepEqual(zteLoginHint(pad + "WEB_ATTR_IF_SUPPORT_SHA256:'1',")?.names, ['sha2(b64).up', 'sha2(b64).lo']);
  assert.deepEqual(zteLoginHint(pad + 'PASSWORD_ENCODE: false,')?.names, ['plain']);
  assert.equal(zteLoginHint(pad + 'nothing here'), null);
  assert.equal(zteLoginHint(''), null);
});
