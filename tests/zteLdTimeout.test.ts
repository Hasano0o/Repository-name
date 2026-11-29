/**
 * ZTE goform — طلب LD انتهت مهلته وقت الدخول (MC888، تقرير control ٢٩ نوفمبر):
 * قبل: نكمّل بدون LD ونرش الصيغ ← ٤ محاولات result=3. الحين: ولا محاولة LOGIN + رسالة اتصال.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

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
(globalThis as any).setTimeout = (fn: any, ms?: number) => realSet(fn, ms && ms >= 500 ? 1 : ms);

function mc888(ldDown: () => boolean, configJs = '') {
  const st: Record<string, string> = { wa_inner_version: 'BD_MC888', cr_version: '', web_version: '', loginfo: '', LD: 'ABCDEF0123', RD: 'r1', psw_fail_num_str: '5', login_lock_time: '300' };
  const logins: string[] = [];
  const res = (text: string) => ({ ok: true, status: 200, headers: { get: () => null }, text: async () => text } as any);
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    if (u.pathname === '/js/config/config.js') return configJs ? res(configJs) : { ok: false, status: 404, headers: { get: () => null }, text: async () => '' } as any;
    if (u.pathname.startsWith('/ubus')) return { ok: false, status: 404, headers: { get: () => null }, text: async () => '' } as any;
    if (u.pathname.endsWith('goform_set_cmd_process')) {
      const p = new URLSearchParams(String(init?.body ?? ''));
      if (p.get('goformId') === 'LOGIN') { logins.push(p.get('password') ?? ''); st.psw_fail_num_str = String(Number(st.psw_fail_num_str) - 1); return res('{"result":"3"}'); }
      return res('{"result":"success"}');
    }
    const cmd = u.searchParams.get('cmd') ?? '';
    if (/(^|,)LD(,|$)/.test(cmd) && ldDown()) throw new Error('timeout');
    const o: Record<string, string> = {};
    for (const k of cmd.split(',')) o[k] = st[k] ?? '';
    return res(JSON.stringify(o));
  };
  return { logins };
}

test('ZTE: LD ما رد ← ما نرسل LOGIN أبداً', async () => {
  const m = mc888(() => true);
  const { ZteDriver } = require('../src/drivers/zte/index');
  await assert.rejects(new ZteDriver().login('192.168.0.1', 'admin', 'pw12345678', { fresh: true }), /تعذر الاتصال/);
  assert.equal(m.logins.length, 0);
});

test('ZTE: LD فشل مرة ورجع ← يكمّل الدخول عادي', async () => {
  let n = 0;
  const m = mc888(() => n++ === 0);
  const { ZteDriver } = require('../src/drivers/zte/index');
  await assert.rejects(new ZteDriver().login('192.168.0.1', 'admin', 'pw12345678', { fresh: true }));
  assert.ok(m.logins.length >= 1);
});

test('Olax KF110: config.js فيه PASSWORD_ENCODE ← أول محاولة base64 (مو رش sha)', async () => {
  const m = mc888(() => false, 'define([],function(){return {MAX_LOGIN_COUNT: 5, PASSWORD_ENCODE: true, HAS_SMS: true};});');
  const { ZteDriver } = require('../src/drivers/zte/index');
  await assert.rejects(new ZteDriver().login('192.168.0.1', 'admin', 'pw12345678', { fresh: true }));
  assert.equal(m.logins[0], Buffer.from('pw12345678').toString('base64'));
});
