/**
 * فك تثبيت الخلية على ZTE (٤ ديسمبر): لو الراوتر رفض الفك بالفاضي، ما نرسل أبداً 0/0 ولا 0,0,0,0 —
 * الراوتر غير المثبّت يرد بالخانات فاضية، و0/0 غالباً تثبيت على خلية ما لها وجود («بدون خدمة» لين ضبط المصنع).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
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

/** راوتر MU5001 محاكى: مثبّت على خلية، ويرفض الفك بالفاضي (مثل الحقيقي ١٨ أكتوبر) */
function router() {
  const sets: string[] = [];
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    let body = '{}';
    if (u.pathname.endsWith('goform_set_cmd_process')) {
      const raw = String(init?.body ?? '');
      const p = new URLSearchParams(raw);
      const id = p.get('goformId') ?? '?';
      if (id === 'LOGIN') body = '{"result":"0"}';
      else {
        sets.push(id + ':' + (p.get('lte_pci_lock') ?? p.get('nr5g_cell_lock') ?? '') + '/' + (p.get('lte_earfcn_lock') ?? ''));
        const empty = (p.get('lte_pci_lock') ?? p.get('nr5g_cell_lock') ?? 'x') === '';
        body = empty ? '{"result":"failure"}' : '{"result":"success"}';
      }
    } else {
      const keys = (u.searchParams.get('cmd') ?? '').split(',');
      const o: Record<string, string> = {};
      for (const k of keys) o[k] = ({
        wa_inner_version: 'BD_STCMU5001V1.0.2B04', RD: 'abc', LD: 'LD1', loginfo: 'ok',
        lte_pci_lock: '120', lte_earfcn_lock: '1850', nr5g_cell_lock: '300,627264,78,1',
      } as Record<string, string>)[k] ?? '';
      body = JSON.stringify(o);
    }
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => body } as any;
  };
  return sets;
}

function drv() {
  const { ZteDriver } = require('../src/drivers/zte/index');
  const d = new ZteDriver();
  (d as any).host = '192.168.0.1';
  (d as any).password = 'x';
  (d as any).loggedIn = true;
  return d;
}

test('ZTE: الفك المرفوض ما يرسل 0/0 ولا 0,0,0,0', async () => {
  const sets = router();
  const d = drv();
  await assert.rejects(d.unlockCell(), /./);
  assert.ok(sets.length > 0, 'أرسل محاولة فك');
  for (const s of sets) {
    assert.ok(!/:0\/0$/.test(s), 'أرسل 0/0: ' + s);
    assert.ok(!/0,0,0,0/.test(s), 'أرسل 0,0,0,0: ' + s);
  }
});

test('ZTE: restoreAll ما يرسل 0/0 كذلك', async () => {
  const sets = router();
  const d = drv();
  await d.restoreAll(null).catch(() => {});
  for (const s of sets.filter(x => /LOCK_CELL/.test(x))) {
    assert.ok(!/:0\/0$/.test(s) && !/0,0,0,0/.test(s), 'أرسل صفر: ' + s);
  }
});
