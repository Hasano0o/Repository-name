/**
 * ZTE G5C نسخة Ooredoo (BD_ORDTNG5CV1.0.0B07 — ملف عضو ١٩ ديسمبر): LOGIN يرد failure، والصفحة تدخل بـ
 * LOGIN_MULTI_USER {user, password = SHA256(SHA256(كلمة)+LD)} + AD. والراوترات اللي ترد بأرقام ما تتأثر.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { identifyZte, MODELS } from '../src/drivers/models';
import { zteMultiUserPage } from '../src/drivers/zte/loginHint';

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
const realSet = setTimeout;
(globalThis as any).setTimeout = (fn: any, ms?: number) => realSet(fn, ms && ms >= 300 ? 1 : ms);
const h = (a: string, s: string) => require('crypto').createHash(a).update(s).digest('hex');
const sha = (s: string) => h('sha256', s).toUpperCase();

const SERVICE = 'function le(){function e(e,t){var _=P_({nv:"LD"}).LD;return{isTest:eo,goformId:"LOGIN_MULTI_USER",user:e.username,password:x}}}';
const CONFIG = 'define(function(){var e={PASSWORD_ENCODE:!0,PASSWORD_ENCODE_SHA256:!0,WEB_ATTR_IF_SUPPORT_SHA256:2,ACCESSIBLE_ID_SUPPORT:!0}});';

function router(wa: string, multi = true) {
  const st: Record<string, string> = { wa_inner_version: wa, cr_version: '', web_version: '', loginfo: '', LD: 'ABCDEF0123', RD: 'r1', psw_fail_num_str: '5', login_lock_time: '300' };
  const posts: Record<string, string>[] = [];
  const gets: string[] = [];
  const res = (text: string, ok = true) => ({ ok, status: ok ? 200 : 404, headers: { get: () => null }, text: async () => text } as any);
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    if (u.pathname === '/js/service.js') { gets.push('service'); return res(multi ? SERVICE : 'goformId:"LOGIN"'); }
    if (u.pathname === '/js/config/config.js') return res(CONFIG);
    if (u.pathname.startsWith('/ubus')) return res('', false);
    if (u.pathname.endsWith('goform_set_cmd_process')) {
      const p = Object.fromEntries(new URLSearchParams(String(init?.body ?? ''))) as Record<string, string>;
      if (/^LOGIN/.test(p.goformId)) posts.push(p);
      if (p.goformId === 'LOGIN') return res(multi ? '{"result":"failure"}' : '{"result":"3"}');
      const ad = h('md5', h('md5', st.wa_inner_version + st.cr_version) + st.RD);
      if (p.goformId === 'LOGIN_MULTI_USER' && multi) {
        if (p.AD !== ad) return res('{"result":"failure"}');
        if (p.user === 'User' && p.password === sha(sha('Good1Pw2') + st.LD)) { st.loginfo = 'ok'; return res('{"result":"0"}'); }
        st.psw_fail_num_str = String(Number(st.psw_fail_num_str) - 1);
        return res('{"result":"3"}');
      }
      return res('{"result":"failure"}');
    }
    const o: Record<string, string> = {};
    for (const k of (u.searchParams.get('cmd') ?? '').split(',')) o[k] = st[k] ?? '';
    return res(JSON.stringify(o));
  };
  return { st, posts, gets };
}
const make = () => new (require('../src/drivers/zte/index').ZteDriver)();

test('G5C Ooredoo: دخول مباشر بالاسم والكلمة وAD، من أول محاولة وبدون LOGIN', async () => {
  const r = router('BD_ORDTNG5CV1.0.0B07');
  await make().login('192.168.1.1', 'User', 'Good1Pw2', { fresh: true });
  assert.deepEqual(r.posts.map(p => p.goformId), ['LOGIN_MULTI_USER']);
});

test('G5C Ooredoo: الجلسة انتهت ← يعيد الدخول بنفس اسم المستخدم', async () => {
  const r = router('BD_ORDTNG5CV1.0.0B07');
  const d = make();
  await d.login('192.168.1.2', 'User', 'Good1Pw2', { fresh: true });
  await new Promise(x => realSet(x, 20));
  r.st.loginfo = '';
  await d.getNetworkInfo();
  assert.equal(r.posts.length, 2);
  assert.equal(r.posts[1].user, 'User');
});

test('G5C Ooredoo: اسم غلط ← محاولة وحدة ورسالة واضحة، وتصحيح الاسم بنفس الكلمة يدخل', async () => {
  const r = router('BD_ORDTNG5CV1.0.0B07');
  await assert.rejects(make().login('192.168.1.3', 'admin', 'Good1Pw2', { fresh: true }), /اسم المستخدم أو كلمة المرور غلط/);
  assert.equal(r.posts.length, 1);
  await assert.rejects(make().login('192.168.1.3', 'admin', 'Good1Pw2', { fresh: true }), /رفضها الراوتر قبل/);
  assert.equal(r.posts.length, 1);
  await make().login('192.168.1.3', 'User', 'Good1Pw2', { fresh: true });
  assert.equal(r.st.loginfo, 'ok');
});

test('فيرموير ثاني ما نعرفه بنفس الدخول: LOGIN يرد failure ← نتأكد من service.js ونحوّل', async () => {
  const r = router('BD_XXMC888V1.0.0B01');
  await make().login('192.168.1.4', 'User', 'Good1Pw2', { fresh: true });
  assert.deepEqual(r.posts.map(p => p.goformId), ['LOGIN', 'LOGIN_MULTI_USER']);
});

test('ZTE عادي يرد 3: ما نلمس service.js ولا LOGIN_MULTI_USER', async () => {
  const r = router('BD_SAG5CV1.0.0B03', false);
  await assert.rejects(make().login('192.168.1.5', 'admin', 'x', { fresh: true }));
  assert.ok(r.posts.every(p => p.goformId === 'LOGIN'));
  assert.equal(r.gets.length, 0);
});

test('التعرّف: نسخة Ooredoo لحالها، والسعودي وباقي ZTE زي ما هم', () => {
  assert.equal(identifyZte('BD_ORDTNG5CV1.0.0B07').id, MODELS.g5cOoredoo.id);
  assert.equal(identifyZte('BD_ORDTNG5CV1.0.0B07', 'WEB_ORDTNG5CV1.0.0B07').write, 'goform');
  assert.equal(identifyZte('BD_SAG5CV1.0.0B03', 'WEB_EXTRASAG5CV1.0.0B03').id, MODELS.zteG5.id);
  assert.equal(identifyZte('BD_ATEEBSAG5CV1.0.0B07').id, MODELS.zte.id);
  assert.equal(zteMultiUserPage('goformId:"LOGIN",password:x'), false);
  assert.equal(zteMultiUserPage(SERVICE), true);
});

test('G5C Ooredoo: الترددات وفك التثبيت من قائمة صفحته (بدون B28 لـ4G)', async () => {
  const r = router('BD_ORDTNG5CV1.0.0B07');
  r.st.lte_band_lock = '0x4'; r.st.net_select = 'WL_AND_5G';
  const d = make();
  await d.login('192.168.1.6', 'User', 'Good1Pw2', { fresh: true });
  const c = await d.getBandConfig();
  assert.deepEqual(c.supported, [1, 3, 7, 8, 20, 40, 41, 42]);
  assert.deepEqual(c.nrSupported, [1, 3, 8, 20, 28, 40, 41, 78]);
  assert.deepEqual(c.locked, [3]);
  assert.equal(c.mode, '00');
});
