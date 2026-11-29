/**
 * Cudy WR1200 / LT700 (OpenWrt، ثيم light) — دخول مملّح من sysauth.js:
 * luci_password = sha256(sha256(كلمة+salt)+token) + _csrf والحقول المخفية. (ملفات add-error أعضاء ٢٣ و٢٧ نوفمبر)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as ncrypto from 'node:crypto';
import { LuciDriver } from '../src/drivers/luci';
import { luciFormInputs, isSaltedLuci, saltedPassword, saltedLoginBody, luciFormAction } from '../src/drivers/luci/cudy';

(globalThis as any).__DEV__ = false;
const sha = (s: string) => (ncrypto as any).createHash('sha256').update(s).digest('hex') as string;

let n = 0;
const page = (salt: string, token: string, err = '') => `<html><head><title>WR1200</title></head><body>
<form class="form-horizontal" role="form" method="post" action="/cgi-bin/luci/">
<div><input type="hidden" name="_csrf" class="form-control" value="csrf${n}"></div>
<div><input type="hidden" name="token" class="form-control" value="${token}"></div>
<div><input type="hidden" name="salt" class="form-control" value="${salt}"></div>
<div><input type="hidden" name="zonename" class="form-control" value=""></div>
<div><input type="hidden" name="timeclock" class="form-control" value=""></div>
<select class="form-control" id="luci_language" name="luci_language"><option value="auto" selected="selected">Auto</option><option value="en">English</option></select>
<input type="hidden" name="luci_username" class="form-control" value="admin">
<input type="hidden" name="luci_password" class="form-control" value="">
<input type="password" id="luci_password2" class="form-control" placeholder="Password" required>
${err}</form><span>Shenzhen Cudy Technology Co., Ltd.</span></body></html>`;

test('cudy: يقرأ حقول الفورم ويعرف إنه مملّح', () => {
  const h = page('S1', 'T1');
  const f = luciFormInputs(h);
  assert.equal(f.salt, 'S1');
  assert.equal(f.token, 'T1');
  assert.equal(f.luci_username, 'admin');
  assert.equal(isSaltedLuci(h), true);
  assert.equal(isSaltedLuci('<form method="post"><input name="luci_username"><input name="luci_password"></form>'), false);
  assert.equal(luciFormAction(h), '/cgi-bin/luci/');
});

test('cudy: الكلمة نفس sysauth.js', () => {
  assert.equal(saltedPassword('pw', 'S', 'T'), sha(sha('pwS') + 'T'));
  assert.equal(saltedPassword('pw', 'S', ''), sha('pwS'));
  assert.equal(saltedPassword('pw', '', 'T'), 'pw');
});

test('cudy: الجسم فيه _csrf والوقت واللغة والكلمة المملّحة', () => {
  const b = new URLSearchParams(saltedLoginBody(page('S', 'T'), 'admin', '12345678', 1_700_000_000_000, 'Asia/Riyadh'));
  assert.equal(b.get('_csrf'), `csrf${n}`);
  assert.equal(b.get('timeclock'), '1700000000');
  assert.equal(b.get('zonename'), 'Asia/Riyadh');
  assert.equal(b.get('luci_language'), 'auto');
  assert.equal(b.get('luci_username'), 'admin');
  assert.equal(b.get('luci_password'), sha(sha('12345678S') + 'T'));
});

test('LuCI + Cudy: الدخول ينجح بالكلمة الصحيحة (صفحة جديدة لكل محاولة)', async () => {
  let salt = '', token = '', session = false;
  const fresh = () => { n++; salt = 'salt' + n; token = 'tok' + n; return page(salt, token); };
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const res = (status: number, body: string) => ({ ok: status < 400, status, url, headers: { get: () => 'text/html' }, text: async () => body } as any);
    if (u.pathname.startsWith('/cgi-bin/luci') && init?.method === 'POST') {
      const b = new URLSearchParams(String(init.body));
      const ok = b.get('_csrf') === `csrf${n}` && b.get('luci_username') === 'admin'
        && b.get('luci_password') === sha(sha('99999999' + salt) + token);
      if (ok) { session = true; return res(200, '<html><body><a href="/cgi-bin/luci/admin/logout">Logout</a></body></html>'); }
      return res(403, fresh());
    }
    if (u.pathname.startsWith('/cgi-bin/luci')) return session ? res(200, '<html>ok</html>') : res(403, fresh());
    return res(404, '');
  };
  const d = new LuciDriver();
  assert.equal(await d.detect('10.1.1.1'), true);
  assert.equal(d.name, 'WR1200 (OpenWrt)');
  await d.login('10.1.1.1', 'admin', '99999999');
  assert.equal(session, true);
});

test('LuCI + Cudy: كلمة غلط ← رسالة الخطأ', async () => {
  (globalThis as any).fetch = async (url: string) => ({ ok: false, status: 403, url, headers: { get: () => 'text/html' }, text: async () => page('s', 't') } as any);
  await assert.rejects(new LuciDriver().login('10.1.1.1', 'admin', 'wrongpass'), /غلط/);
});

import { luciModernRefs } from '../src/services/routerDump';

test('LuCI الحديث: القائمة JSON ← ملفات الصفحات · require ← ملفات الأدوات (بدون الأساسية)', () => {
  const menu = JSON.stringify({ children: { admin: { children: {
    status: { action: { type: 'firstchild' }, children: { overview: { action: { type: 'template', path: 'admin_status/index' } } } },
    modem: { children: { info: { action: { type: 'view', path: 'qmodem/modem_info' } }, bad: { action: { type: 'view', path: '../../etc/x' } } } },
  } } } });
  assert.deepEqual(luciModernRefs('/cgi-bin/luci/admin/menu', menu), ['/luci-static/resources/view/qmodem/modem_info.js']);
  const js = "'use strict';\n'require view';\n'require rpc';\n'require qmodem.qmodem as qm';\nreturn view.extend({});";
  assert.deepEqual(luciModernRefs('/luci-static/resources/view/qmodem/modem_info.js', js), ['/luci-static/resources/qmodem/qmodem.js']);
  assert.deepEqual(luciModernRefs('/cgi-bin/luci/admin/status', menu), []);
});

test('LuCI: /_bandly/ubus-list.json = JSON-RPC list بـ sessionid الصفحة (قراءة أسماء بس)', async () => {
  const sent: any[] = [];
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const res = (status: number, body: string) => ({ ok: status < 400, status, url, headers: { get: () => 'text/html' }, text: async () => body } as any);
    if (u.pathname === '/ubus' && init?.method === 'POST') { sent.push(JSON.parse(init.body)); return res(200, '{"jsonrpc":"2.0","id":1,"result":{"qmodem":{"info":{}}}}'); }
    if (u.pathname.endsWith('/admin/status/overview')) return res(200, 'L = new LuCI({ "ubuspath": "/ubus/", "sessionid": "0123456789abcdef0123456789abcdef" });');
    return res(404, '');
  };
  const d = new LuciDriver();
  (d as any).host = '192.168.50.1';
  const r = await d.fetchAuthPage('/_bandly/ubus-list.json');
  assert.equal(r.ok, true);
  assert.match(r.text, /qmodem/);
  assert.equal(sent[0].method, 'list');
  assert.equal(sent[0].params[0], '0123456789abcdef0123456789abcdef');
});
