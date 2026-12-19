/**
 * MU5001 حسن (١٩ ديسمبر): «التثبيت ما يمسك»
 *  ١. مثبّت على خلية B3 وطلب B1 ← لازم نوقف قبل أي أمر.
 *  ٢. الدخول رد «5» (مقفول) والعدّاد مو صفر ← رسالة القفل، وما تنحسب كلمة غلط: بعد ما ينفتح يدخل لحاله.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
declare const process: any;
const Module = require('module');
const origLoad = Module._load;
Module._load = function (req: string, ...rest: unknown[]) {
  if (req === '@react-native-async-storage/async-storage') {
    const m: Map<string, string> = ((globalThis as any).__trapStore ??= new Map<string, string>());
    return { __esModule: true, default: { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); }, removeItem: async (k: string) => { m.delete(k); } } };
  }
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;
const realSet = setTimeout;
(globalThis as any).setTimeout = (fn: any, ms?: number) => realSet(fn, ms && ms >= 500 ? 1 : ms);

function router(init: Record<string, string>, login: () => string = () => '0') {
  const st: Record<string, string> = {
    wa_inner_version: 'BD_STCMU5001V1.0.2B04', RD: 'r', LD: 'LD1', loginfo: 'ok', net_select: 'LTE_AND_5G',
    lte_band_lock: '0xA0080000C5', nr5g_nsa_band_lock: '78', nr5g_band_lock: '78',
    lte_pci_lock: '', lte_earfcn_lock: '', psw_fail_num_str: '5', login_lock_time: '-1', ...init,
  };
  const sent: string[] = [];
  (globalThis as any).fetch = async (url: string, o?: any) => {
    const u = new URL(url);
    let body = '{}';
    if (u.pathname.endsWith('goform_set_cmd_process')) {
      const id = new URLSearchParams(String(o?.body ?? '')).get('goformId') ?? '?';
      sent.push(id);
      const res = id === 'LOGIN' ? login() : 'success';
      if (id === 'LOGIN' && res === '0') st.loginfo = 'ok';
      body = `{"result":"${res}"}`;
    } else {
      const out: Record<string, string> = {};
      for (const k of (u.searchParams.get('cmd') ?? '').split(',')) out[k] = st[k] ?? '';
      body = JSON.stringify(out);
    }
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => body } as any;
  };
  return { st, sent };
}
function drv(host: string) {
  const { ZteDriver } = require('../src/drivers/zte/index');
  const d = new ZteDriver();
  Object.assign(d as any, { host, password: 'x', loggedIn: true });
  return d;
}

test('مثبّت على خلية B3 وطلب B1 ← نوقف بدون ولا أمر', async () => {
  const m = router({ lte_pci_lock: '274', lte_earfcn_lock: '1850' });
  await assert.rejects(drv('10.0.0.1').setBand([1], []), (e: any) => e.noChange === true && /خلية 274/.test(e.message) && /B3/.test(e.message));
  assert.deepEqual(m.sent, []);
});

test('نفس الخلية والاختيار فيه B3 ← يكمّل، و«تلقائي» وبدون قفل يكمّلون', async () => {
  let m = router({ lte_pci_lock: '274', lte_earfcn_lock: '1850' });
  await drv('10.0.0.2').setBand([1, 3]);
  assert.ok(m.sent.includes('BAND_SELECT'));
  m = router({ lte_pci_lock: '274', lte_earfcn_lock: '1850' });
  await drv('10.0.0.3').setBand([]);
  assert.ok(m.sent.includes('BAND_SELECT'));
  m = router({});
  await drv('10.0.0.4').setBand([1]);
  assert.ok(m.sent.includes('BAND_SELECT'));
});

test('الدخول رد 5 والعدّاد مو صفر ← رسالة قفل بدون تكرار، وبعد ما ينفتح يدخل بنفس الكلمة', async () => {
  (globalThis as any).__trapStore?.clear();
  const { saveFormula } = require('../src/drivers/zte/formulaStore');
  await saveFormula('10.0.0.5', 'sha2(sha2(pw)+LD)');
  let reply = '5';
  const m = router({ loginfo: '', login_lock_time: '244' }, () => reply);
  const logins = () => m.sent.filter(x => x === 'LOGIN').length;
  const go = () => { const { ZteDriver } = require('../src/drivers/zte/index'); return new ZteDriver().login('10.0.0.5', '', 'pw'); };
  await assert.rejects(go(), /قفل تسجيل الدخول/);
  await assert.rejects(go(), /قفل تسجيل الدخول/);
  assert.equal(logins(), 1, 'ما نعيد المحاولة والقفل شغال');
  m.st.login_lock_time = '-1'; reply = '0';
  await go();
  assert.equal(logins(), 2);
});

test('تجربة برج B1 والراوتر مثبّت على 274 (B3) وترددات B3 بس ← نفتح، نثبّت، ونرجّع 274 وB3 بالضبط', async () => {
  const { st } = router({});
  // راوتر بحالة حقيقية: الترددات والخلية يتغيرون، والفك الفاضي مرفوض
  Object.assign(st, { lte_pci_lock: '274', lte_earfcn_lock: '1450', lte_band_lock: '0x4', lte_pci: '112', wan_active_channel: '1450', lte_rsrp: '-80', network_type: 'LTE' });
  const base = (globalThis as any).fetch;
  (globalThis as any).fetch = async (url: string, o?: any) => {
    const p = new URLSearchParams(String(o?.body ?? ''));
    if (p.get('goformId') === 'BAND_SELECT') st.lte_band_lock = p.get('lte_band_mask')!;
    if (p.get('goformId') === 'LTE_LOCK_CELL_SET') {
      if (!p.get('lte_pci_lock')) return { ok: true, status: 200, headers: { get: () => null }, text: async () => '{"result":"failure"}' } as any;
      st.lte_pci_lock = p.get('lte_pci_lock')!; st.lte_earfcn_lock = p.get('lte_earfcn_lock')!;
      st.lte_pci = Number(st.lte_pci_lock).toString(16); st.wan_active_channel = st.lte_earfcn_lock;
    }
    return base(url, o);
  };
  const d = drv('10.0.0.9');
  const snap = await d.readLockState();
  await d.setBand([1, 3]);
  await d.lockCell({ tech: 'LTE', band: 1, arfcn: '100', pci: '120' });
  assert.deepEqual([st.lte_pci_lock, st.lte_band_lock], ['120', '0x5']);
  await d.restoreLockState(snap);
  assert.deepEqual([st.lte_pci_lock, st.lte_earfcn_lock, st.lte_band_lock], ['274', '1450', '0x4']);
});
