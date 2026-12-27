/** وضع الشبكة في ZTE: الرد «failure» وهو منطبّق (netmode-1227-074820) ← نجاح بأمر واحد. والرفض الحقيقي يبقى رفض */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
declare const process: any;
const Module = require('module');
const origLoad = Module._load;
Module._load = function (req: string, ...rest: unknown[]) {
  if (req === '@react-native-async-storage/async-storage') {
    const m = new Map<string, string>();
    return { default: { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); }, removeItem: async (k: string) => { m.delete(k); } } };
  }
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;
const realSet = setTimeout;
(globalThis as any).setTimeout = (fn: any, ms?: number) => realSet(fn, ms && ms >= 500 ? 1 : ms);

const md5 = (s: string) => require('crypto').createHash('md5').update(s).digest('hex');
const WA = 'MC801A1_Elisa1_B06', WEB = 'WEB_FIELSMC801A1V1.0.0B05';

const mode = { reply: 'success' as 'success' | 'applied-failure' | 'reject' };
function router() {
  let rd = 'R' + Math.random().toString(36).slice(2);
  const st: Record<string, string> = { wa_inner_version: WA, cr_version: '', web_version: WEB, loginfo: 'ok', LD: 'LD1', net_select: 'LTE_AND_5G', ppp_status: 'ppp_connected' };
  const log: { id: string; ok: boolean }[] = [];
  const res = (status: number, text: string) => ({ ok: status < 400, status, headers: { get: () => null }, text: async () => text } as any);
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    if (u.pathname.startsWith('/ubus')) return res(404, 'Site or Page Not Found');
    if (u.pathname.endsWith('goform_set_cmd_process')) {
      const p = new URLSearchParams(String(init?.body ?? ''));
      const id = p.get('goformId') ?? '?';
      if (id === 'LOGIN') return res(200, '{"result":"0"}');
      const ok = p.get('AD') === md5(md5(WA + '') + rd);   // نفس service.js
      rd = 'R' + Math.random().toString(36).slice(2);
      log.push({ id, ok });
      if (!ok || id === 'DISCONNECT_NETWORK') return res(200, '{"result":"failure"}');
      if (id === 'SET_BEARER_PREFERENCE') {
        if (mode.reply !== 'reject') st.net_select = p.get('BearerPreference') ?? st.net_select;
        if (mode.reply !== 'success') return res(200, '{"result":"failure"}');
      }
      return res(200, '{"result":"success"}');
    }
    const keys = (u.searchParams.get('cmd') ?? '').split(',');
    const o: Record<string, string> = {};
    for (const k of keys) o[k] = k === 'RD' ? rd : st[k] ?? '';
    return res(200, JSON.stringify(o));
  };
  return { st, log };
}

async function driver() {
  const { ZteDriver } = require('../src/drivers/zte/index');
  const d = new ZteDriver();
  (d as any).host = '192.168.7.1';
  (d as any).password = 'x';
  (d as any).loggedIn = true;
  (d as any).ensure = async () => {};
  return d;
}

test('الرد failure والوضع تغيّر ← نجاح بأمر واحد', async () => {
  mode.reply = 'applied-failure';
  const r = router(); const d = await driver();
  await d.setNetworkMode('03');
  assert.equal(r.st.net_select, 'Only_LTE');
  assert.equal(r.log.filter(x => x.id === 'SET_BEARER_PREFERENCE').length, 1);
});
test('ما تغيّر شي ← يبقى رفض', async () => {
  mode.reply = 'reject';
  router(); const d = await driver();
  await assert.rejects(d.setNetworkMode('03'), /رفض/);
});
