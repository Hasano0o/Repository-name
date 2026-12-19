/** DNS في MU5001 — راوتر محاكى بنفس أوامر صفحته (APN_PROC_EX). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
declare const require: any;
const Module = require('module');
const origLoad = Module._load;
Module._load = function (req: string, ...rest: unknown[]) {
  if (req === '@react-native-async-storage/async-storage') return { __esModule: true, default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } };
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;
const realSet = setTimeout;
(globalThis as any).setTimeout = (fn: any, ms?: number) => realSet(fn, ms && ms >= 500 ? 1 : ms);

const row = (name: string, apn: string, dns = ['auto', '', ''], pdp = 'IPv4v6') => [name, apn, 'manual', '*99#', 'PAP', 'u', 'p', pdp, 'auto', '', ...dns].join('($)');
function router(o: { mode: string; list: string[]; keeps?: boolean; dead?: boolean; noOff?: boolean }) {
  const s = { mode: o.mode, list: [...o.list], cur: o.list[0]?.split('($)')[0] ?? '', up: true };
  const posts: string[] = [];
  const { ZteDriver } = require('../src/drivers/zte/index');
  const d = new ZteDriver() as any;
  d.ensure = async () => {};
  d.get = async () => {
    const r: Record<string, string> = { apn_interface_version: '2', apn_mode: s.mode, profile_name_ui: s.cur, apn_auto_config: row('STC', 'jawalnet.com.sa'), ppp_status: s.up ? 'ppp_connected' : 'ppp_disconnected' };
    s.list.forEach((x, i) => { r[`APN_config${i}`] = x; });
    return r;
  };
  d.act = async (b: any) => {
    posts.push(b.goformId === 'APN_PROC_EX' ? `${b.apn_action ?? 'mode'}:${b.apn_mode}` : b.goformId);
    const ok = '{"result":"success"}';
    if (b.goformId === 'DISCONNECT_NETWORK') { if (o.noOff) return '{"result":"failure"}'; s.up = false; return ok; }
    if (b.goformId === 'CONNECT_NETWORK') { const cur = s.list.find(x => x.startsWith(s.cur + '($)')) ?? ''; s.up = !(o.dead && s.mode === 'manual' && cur.includes('($)manual($)1.1.1.1')); return ok; }
    if (b.apn_action === 'save') s.list[+b.index] = row(b.profile_name, b.wan_apn, o.keeps === false ? undefined : [b.dns_mode, b.prefer_dns_manual, b.standby_dns_manual], b.pdp_type);
    else if (b.apn_action === 'set_default') { assert.equal(s.up, false, 'الافتراضي يتغيّر والنت مقطوع بس'); s.mode = 'manual'; s.cur = s.list[+b.index].split('($)')[0]; }
    else if (b.apn_action === 'delete') s.list.splice(+b.index, 1);
    else { assert.equal(s.up, false); s.mode = b.apn_mode; s.cur = 'STC'; }
    return ok;
  };
  return { d, s, posts };
}
const DNS = { manual: true, primary: '1.1.1.1', secondary: '1.0.0.1' };

test('ZTE DNS: APN تلقائي ← ملف جديد بنفس الـ APN ثم الرجوع ينظّفه', async () => {
  const r = router({ mode: 'auto', list: [] });
  await r.d.zteSetDns(DNS);
  assert.equal(r.s.mode, 'manual'); assert.equal(r.s.up, true);
  assert.match(r.s.list[0], /^Bandly DNS\(\$\)jawalnet\.com\.sa/);
  assert.deepEqual(await r.d.zteGetDns(), { manual: true, primary: '1.1.1.1', secondary: '1.0.0.1', cutsNet: true });
  await r.d.zteSetDns({ manual: false });
  assert.deepEqual([r.s.mode, r.s.list.length, r.s.up], ['auto', 0, true]);
});
test('ZTE DNS: ملف العضو ← يتعدل DNS بس والباقي نفسه', async () => {
  const r = router({ mode: 'manual', list: [row('mine', 'web.sa')] });
  await r.d.zteSetDns(DNS);
  assert.equal(r.s.list[0].replace(/\(\$\)manual\(\$\)1\.1\.1\.1.*/, ''), row('mine', 'web.sa').replace('PAP', 'pap').replace(/\(\$\)auto\(\$\)\(\$\)$/, '').replace('PAP', 'pap').replace('pap', 'PAP'));
  assert.ok(!r.posts.includes('set_default:manual'));
});
test('ZTE DNS: الراوتر ما يحفظها ← ما نقطع النت، noChange', async () => {
  for (const o of [{ mode: 'auto', list: [] }, { mode: 'manual', list: [row('mine', 'web.sa')] }]) {
    const r = router({ ...o, keeps: false });
    await assert.rejects(r.d.zteSetDns(DNS), (e: any) => e.noChange === true);
    assert.ok(!r.posts.includes('DISCONNECT_NETWORK'));
    assert.equal(r.s.list.length, o.list.length, 'ما يبقى ملف زايد');
  }
});
test('ZTE DNS: النت ما رجع ← يرجع الإعداد السابق والنت شغال', async () => {
  const a = router({ mode: 'auto', list: [], dead: true });
  await assert.rejects(a.d.zteSetDns(DNS), /فرجّعنا/);
  assert.deepEqual([a.s.mode, a.s.list.length, a.s.up], ['auto', 0, true]);
  const b = router({ mode: 'manual', list: [row('mine', 'web.sa')], dead: true });
  await assert.rejects(b.d.zteSetDns(DNS), /فرجّعنا/);
  assert.ok(b.s.list[0].includes('($)auto($)') && b.s.up);
});
test('ZTE DNS: الراوتر رفض القطع ← يرجع مثل ما كان', async () => {
  const r = router({ mode: 'auto', list: [], noOff: true });
  await assert.rejects(r.d.zteSetDns(DNS));
  assert.deepEqual([r.s.mode, r.s.list.length, r.s.up], ['auto', 0, true]);
});
test('ZTE DNS: مخفية عن الأعضاء (بدون مفتاح التجربة)', () => {
  const { ZteDriver } = require('../src/drivers/zte/index');
  const d = new ZteDriver();
  assert.equal(!!d.getDns || !!d.setDns, false);
});
