/** ZLT P11H / AWT M30T (Tozed) — راوتر محاكى: يقطع الاتصال على أي طلب مو مثل الصفحة، وأي مسار غلط يرجّع البداية */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
const { createHash } = require('crypto');
(globalThis as any).__DEV__ = false;
const { ZltTozedDriver, tzLoginForm, tzSignal } = require('../src/drivers/zteufi/tozed');
const { ZteReqprocDriver } = require('../src/drivers/zteufi/reqproc');
const INDEX = '<!DOCTYPE html><script data-main="js/main" src="js/lib/require/require-jquery.js"></script>';
const JS = (pw: string) => `function login(){function prepare(params,isPost){var random = getLoginRandom()
  var obj = { isTest: isTest, goformId: "LOGIN", username: Base64.encode(params.username), CSRFToken: params.CSRFToken, password : ${pw}
  }; return obj; }}  obj.oldPassword = config.PASSWORD_ENCODE ? Base64.encode(sha256(random.random_login+params.oldPassword)) : params.oldPassword;`;
const GOOD = 'Base64.encode(sha256(random.random_login+params.password))';

function router(o: { js?: string; pw?: string } = {}) {
  const st: any = { ok: false, fail: 5, logins: [] };
  const res = (t: string) => ({ ok: true, status: 200, url: 'http://192.168.0.1/', headers: { get: () => null }, text: async () => t } as any);
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url), q = u.searchParams;
    if (u.pathname === '/js/service.js') return res(o.js ?? JS(GOOD));
    if (u.pathname === '/reqproc/proc_get') {
      const cmd = q.get('cmd') ?? '';
      if (q.get('isTest') !== 'false' || /cr_version/.test(cmd)) throw new Error('unexpected end of stream');
      if (cmd === 'system_status') return res(JSON.stringify({ platform_version: 'P11H_1.02.5', network_type: 'LTE', service_status: 'ok', plmn: 'X', wan_ip: '10.1.1.1', rsrp: '-54', rsrq: '-8', sinr: '15.6', lte_band: '40', phy_cell_id: '177', enode_id: '1028', cell_id: '1' }));
      if (cmd === 'get_random_login') return res('{"random_login":"r4nd"}');
      if (cmd === 'get_token') return res('{"token":"tok"}');
      if (cmd === 'station_list') return res('{"station_list":[{"mac_addr":"aa:bb:cc:00:00:01","hostname":"","ip_addr":"192.168.0.23"}]}');
      if (cmd === 'lan_station_list') return res('{"lan_station_list":[{"mac_addr":"aa:bb:cc:00:00:02","hostname":"PC","ip":"192.168.0.143"}]}');
      const v: any = { loginfo: st.ok ? 'ok' : '', psw_fail_num_str: String(st.fail), nv_arfcn: st.ok ? '39150' : '' };
      return res(JSON.stringify(Object.fromEntries(cmd.split(',').map(k => [k, v[k] ?? '']))));
    }
    if (u.pathname === '/reqproc/proc_post') {
      const b: any = Object.fromEntries(new URLSearchParams(init.body)); st.logins.push(b);
      st.ok = b.password === btoa(createHash('sha256').update('r4nd' + (o.pw ?? 'admin')).digest('hex')) && b.username === btoa('admin') && b.CSRFToken === 'tok';
      return res(JSON.stringify({ result: st.ok ? '0' : '3' }));
    }
    return res(INDEX);
  };
  return st;
}

test('Tozed: يتعرف عليه بطلبات الصفحة نفسها (وCool4G ما يمسكه)، والموديل P11H', async () => {
  router();
  assert.equal(await new ZteReqprocDriver().detect('192.168.0.1'), false);
  const d = new ZltTozedDriver();
  assert.equal(await d.detect('192.168.0.1'), true);
  assert.equal((await d.identify()).label, 'ZLT P11H (4G)');
});

test('Tozed: الدخول بصيغة صفحته، ثم الإشارة والأجهزة', async () => {
  const st = router(), d = new ZltTozedDriver();
  await d.login('192.168.0.1', 'admin', 'admin', { fresh: true });
  assert.equal(st.logins.length, 1); assert.equal(st.logins[0].isTest, 'false');
  const s = await d.getSignal();
  assert.deepEqual([s.network, s.band, s.pci, s.earfcn, s.rsrp, s.rsrq, s.sinr, s.enodebId, s.cellId], ['4G', 'B40', '177', '39150', -54, -8, 15.6, '1028', '263169']);
  assert.deepEqual(await d.getDevices(), [{ mac: 'AA:BB:CC:00:00:01', ip: '192.168.0.23', name: undefined }, { mac: 'AA:BB:CC:00:00:02', ip: '192.168.0.143', name: 'PC', wifi: 'wired' }]);
  assert.equal(await d.isConnected(), true);
});

test('Tozed: كلمة غلط · باقي محاولة وحدة · صيغة جديدة ← ما نرسل الكلمة', async () => {
  let st = router({ pw: 'x' }); let d = new ZltTozedDriver();
  await assert.rejects(d.login('192.168.0.1', 'admin', 'admin', { fresh: true }), /كلمة المرور غلط/);
  st.fail = 1;
  await assert.rejects(d.login('192.168.0.1', 'admin', 'admin', { fresh: true }), (e: any) => e.code === 'LAST_TRY');
  assert.equal(st.logins.length, 1);
  st = router({ js: JS('md5(params.password)') }); d = new ZltTozedDriver();
  await assert.rejects(d.login('192.168.0.1', 'admin', 'admin', { fresh: true }), /جديدة علينا/);
  assert.equal(st.logins.length, 0);
});

test('Tozed: قراءة صيغة الدخول من الكود (عادي ومضغوط)', () => {
  const X = { user: 'b64', token: true };
  assert.deepEqual(tzLoginForm(JS(GOOD)), { hash: 'rnd+pw', b64: true, ...X });
  assert.deepEqual(tzLoginForm(JS('config.PASSWORD_ENCODE ? Base64.encode(params.password) : params.password')), { hash: null, b64: true, ...X });
  assert.deepEqual(tzLoginForm('return{isTest:i,goformId:"LOGIN",password:sha256(e.password+t.random_login)}}'), { hash: 'pw+rnd', b64: false, user: null, token: false });
  assert.equal(tzLoginForm(JS('Base64.encode(md5(random.random_login+params.password))')), null);
  assert.equal(tzLoginForm('<!DOCTYPE html>'), null);
  assert.equal(tzSignal({}).rsrp, undefined);
});
