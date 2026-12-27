/** ZTE MC7010 (H3G_GB_MC7010DV1.0.0B08 — ملف عضو ٢٧ ديسمبر): LOGIN بدون username يوقف سيرفر الصفحة. الراوتر المحاكى يسوي نفس الشي. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { identifyZte } from '../src/drivers/models';

declare const require: any; declare const process: any;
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
const sha = (s: string) => require('crypto').createHash('sha256').update(s).digest('hex').toUpperCase();
const PW = 'aB9)c!D8';

function router(wa: string) {
  const st: Record<string, string> = { wa_inner_version: wa, loginfo: '', LD: 'ABCDEF0123', RD: 'r1', psw_fail_num_str: '5', login_lock_time: '300' };
  const logins: Record<string, string>[] = []; let dead = false;
  const res = (t: string) => ({ ok: true, status: 200, headers: { get: () => null }, text: async () => t }) as any;
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    if (u.pathname === '/js/config/config.js' && !dead) return res('PASSWORD_ENCODE:!0,PASSWORD_ENCODE_SHA256:!0,WEB_ATTR_IF_SUPPORT_SHA256:2');
    if (u.pathname.endsWith('goform_set_cmd_process')) {
      const p = Object.fromEntries(new URLSearchParams(String(init?.body ?? ''))) as Record<string, string>;
      if (p.goformId === 'LOGIN') {
        logins.push(p);
        if (p.username === undefined) dead = true;
        if (dead) throw new Error('fetch failed: The network connection was lost.');
        if (p.username === 'user1' && p.password === sha(sha(PW) + st.LD)) { st.loginfo = 'ok'; return res('{"result":"0"}'); }
        return res('{"result":"3"}');
      }
      return res('{"result":"failure"}');
    }
    if (dead) throw new Error('fetch failed: Could not connect to the server.');
    const o: Record<string, string> = {};
    for (const k of (u.searchParams.get('cmd') ?? '').split(',')) o[k] = st[k] ?? '';
    return res(JSON.stringify(o));
  };
  return { st, logins };
}
const make = () => new (require('../src/drivers/zte/index').ZteDriver)();

test('MC7010: الدخول بـ username والكلمة من أول محاولة، بدون AD', async () => {
  const r = router('H3G_GB_MC7010DV1.0.0B08');
  await make().login('192.168.254.1', 'user1', PW, { fresh: true });
  assert.equal(r.logins.length, 1); assert.equal(r.logins[0].username, 'user1'); assert.equal(r.logins[0].AD, undefined);
  assert.equal(r.st.loginfo, 'ok');
});
test('MC7010: كلمة غلط ← محاولة وحدة ورسالة واضحة (ما نرش الصيغ)', async () => {
  const r = router('H3G_GB_MC7010DV1.0.0B08');
  await assert.rejects(make().login('192.168.254.2', 'user1', 'x', { fresh: true }), /اسم المستخدم أو كلمة المرور غلط/);
  assert.equal(r.logins.length, 1);
});
test('ZTE ثاني انقطع وقت الدخول ← نوقف بعد مرتين برسالة الانقطاع بدل ١١ طلب', async () => {
  const r = router('BD_XXMC999V1.0.0B01');
  await assert.rejects(make().login('192.168.254.3', 'admin', PW, { fresh: true }), /قطع الاتصال وقت الدخول/);
  assert.equal(r.logins.length, 2); assert.equal(r.logins[0].username, undefined, 'الموديلات الثانية زي ما هي');
});
test('التعرّف على MC7010', () => { assert.equal(identifyZte('H3G_GB_MC7010DV1.0.0B08').id, 'zte-mc7010'); assert.equal(identifyZte('BD_SASTCMC801AV1.0.0B15').id, 'mc801a'); });
