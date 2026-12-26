/**
 * MC801A (فيديو عضو ٢٦ ديسمبر): يقفل التطبيق ويفتحه ← الراوتر «متصل» والقراءات فاضية، ولازم يضيفه من جديد.
 * الراوتر يرد loginfo=ok (الجهاز معروف عنده) بس الكوكيز راحت ← الحقول المحمية فاضية.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
declare const process: any;
const Module = require('module');
const origLoad = Module._load;
const store = new Map<string, string>();
Module._load = function (req: string, ...rest: unknown[]) {
  if (req === '@react-native-async-storage/async-storage') {
    return { __esModule: true, default: { getItem: async (k: string) => store.get(k) ?? null, setItem: async (k: string, v: string) => { store.set(k, v); }, removeItem: async (k: string) => { store.delete(k); } } };
  }
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;
const realSet = setTimeout;
(globalThis as any).setTimeout = (fn: any, ms?: number) => realSet(fn, ms && ms >= 300 ? 1 : ms);

function router(o: { cookie: boolean; blind?: boolean; modem?: string; noSignal?: boolean }) {
  const s = { cookie: o.cookie, logins: 0 };
  const open: Record<string, string> = { wa_inner_version: 'BD_SASTCMC801AV1.0.0B15', loginfo: 'ok', LD: 'ABCDEF', RD: 'r1', psw_fail_num_str: '5', login_lock_time: '-1', network_type: 'LTE', modem_main_state: o.modem ?? 'modem_init_complete' };
  const priv: Record<string, string> = o.noSignal ? { net_select: 'WL_AND_5G' } : { net_select: 'WL_AND_5G', lte_rsrp: '-88', lte_pci: '17', lte_snr: '9.4' };
  const res = (t: string) => ({ ok: true, status: 200, headers: { get: () => null }, text: async () => t } as any);
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    if (u.pathname.endsWith('goform_set_cmd_process')) {
      const id = new URLSearchParams(String(init?.body ?? '')).get('goformId');
      if (id === 'LOGIN') { s.logins++; s.cookie = true; return res('{"result":"0"}'); }
      return res('{"result":"success"}');
    }
    const out: Record<string, string> = {};
    for (const k of (u.searchParams.get('cmd') ?? '').split(',')) out[k] = open[k] ?? (s.cookie && !o.blind ? priv[k] : '') ?? '';
    return res(JSON.stringify(out));
  };
  return s;
}
const make = () => new (require('../src/drivers/zte/index').ZteDriver)();

test('فتح التطبيق من جديد: loginfo=ok والكوكيز رايحة ← دخول واحد والقراءة ترجع', async () => {
  const r = router({ cookie: false });
  const d = make();
  await d.login('192.168.0.11', 'admin', 'pw');
  const [a, b] = await Promise.all([d.getSignal(), d.getSignal()]);
  assert.equal(a.rsrp, -88);
  assert.equal(b.rsrp, -88);
  assert.equal(r.logins, 1);
});

test('الجلسة شغالة فعلاً ← ولا دخول', async () => {
  const r = router({ cookie: true });
  const d = make();
  await d.login('192.168.0.12', 'admin', 'pw');
  assert.equal((await d.getSignal()).rsrp, -88);
  assert.equal(r.logins, 0);
});

test('الجلسة راحت والصفحة مفتوحة ← القراءات المتوازية تدخل مرة وحدة وترجع', async () => {
  const r = router({ cookie: true });
  const d = make();
  await d.login('192.168.0.13', 'admin', 'pw');
  await new Promise(x => realSet(x, 10));
  r.cookie = false;
  const all = await Promise.all([d.getSignal(), d.getSignal(), d.getSignal()]);
  assert.deepEqual(all.map((x: any) => x.rsrp), [-88, -88, -88]);
  assert.equal(r.logins, 1);
});

test('جهاز ثاني يطردنا كل شوي ← دخول واحد بالدقيقة بالكثير', async () => {
  const r = router({ cookie: false });
  const d = make();
  await d.login('192.168.0.14', 'admin', 'pw');
  for (let i = 0; i < 4; i++) { r.cookie = false; await new Promise(x => realSet(x, 10)); await d.getSignal(); }
  assert.equal(r.logins, 1);
});

test('بلا إشارة، أو المودم يقلع، أو موديل حقوله غير ← ما ندور على الدخول', async () => {
  const none = router({ cookie: true, noSignal: true });
  let d = make();
  await d.login('192.168.0.15', 'admin', 'pw'); await d.getSignal();
  assert.equal(none.logins, 0);
  const boot = router({ cookie: false, modem: 'modem_undetected' });
  d = make();
  await d.login('192.168.0.16', 'admin', 'pw'); await d.getSignal();
  assert.equal(boot.logins, 0);
  const blind = router({ cookie: true, blind: true });
  d = make();
  await d.login('192.168.0.17', 'admin', 'pw');
  for (let i = 0; i < 3; i++) { await new Promise(x => realSet(x, 10)); await d.getSignal(); }
  assert.equal(blind.logins, 1);
});
