/**
 * الجوال مسك واي فاي ثاني على نفس عنوان الراوتر — لكل الأنواع (٢٦ ديسمبر، طلب حسن: «تأكد الراوترات الأخرى»).
 * ومهم بنفس القدر: نفس الراوتر لو تعثّر (TP-Link: الصفحة نفسها بس getGDPRParm ما يرد) ما ينحسب جهاز ثاني.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sigOf } from '../src/drivers/pageSig';

declare const require: any;
declare const process: any;
const Module = require('module');
const origLoad = Module._load;
let driver: any = null, detected = true, logins = 0;
const T: any = new Proxy({}, { get: () => () => T });
const mem = new Map<string, string>();
const stubs: Record<string, unknown> = {
  'react-native': { Alert: { alert() {} }, Platform: { OS: 'ios' } },
  '@react-native-async-storage/async-storage': { __esModule: true, default: { getItem: async (k: string) => mem.get(k) ?? null, setItem: async (k: string, v: string) => { mem.set(k, v); }, removeItem: async (k: string) => { mem.delete(k); } } },
  '../store/sessions': {
    withSession: async (_r: unknown, fn: (d: unknown) => unknown) => { logins++; return fn(driver); },
    withSessionPatient: async (_r: unknown, fn: (d: unknown) => unknown) => fn(driver),
    withRouterLock: async (_r: unknown, fn: (op: unknown) => unknown) => fn({}),
    dropSession() {}, isRouterBusyAnywhere: async () => false, reachable: async () => true,
  },
  '../services/errors': { reportError() {}, reportStat() {} },
  '../store/baseline': { getBaseline: async () => null },
  '../drivers/registry': { driverById: () => driver },
  './nrprobe': { trafficBurst: async () => 0 },
  './signal': { isNoService: () => false },
  '../ui/Progress': { progress: { start: () => T, none: T } },
};
Module._load = function (req: string, ...rest: unknown[]) {
  if (req in stubs) return stubs[req];
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;
const real = setTimeout, realNow = Date.now;
let skew = 0;
/** الانتظارات الطويلة (sleep) تعدي فوراً والساعة تتقدّم معها */
const fast = () => { (globalThis as any).setTimeout = (f: any, ms = 0) => real(ms >= 1000 && ms <= 3000 ? () => { skew += ms; f(); } : f, ms >= 1000 && ms <= 3000 ? 0 : ms); Date.now = () => realNow() + skew; };
const slow = () => { (globalThis as any).setTimeout = real; Date.now = realNow; };

const HW = '<html><head><title>HUAWEI</title><script src="/js/main.js?r=1"></script></head></html>';
const OTHER = '<!DOCTYPE html><html><head><title>MyFiber</title><script src="/app.99aabbcc.js"></script></head></html>';
let page = HW;
(globalThis as any).fetch = async () => ({ ok: true, status: 200, url: 'http://192.168.8.1/', headers: { get: () => null }, text: async () => page });
const R = { id: 'h1', driverId: 'huawei-lte', host: '192.168.8.1', name: 'Huawei' };
const bad = () => { throw new Error('الراوتر رد بصفحة بدل رد هواوي'); };

test('البصمة: ثابتة مع تغيّر الأرقام العشوائية، ومختلفة بين جهازين، وفاضية لو ما فيها شي', () => {
  assert.equal(sigOf(HW), sigOf(HW.replace('r=1', 'r=99')));
  assert.equal(sigOf('<html><script src="app.3fa9c1d2.js"></script></html>'), sigOf('<html><script src="app.77bbccdd.js"></script></html>'));
  assert.ok(sigOf(HW) !== sigOf(OTHER));
  assert.equal(sigOf('{"a":1}'), null);
  assert.equal(sigOf('<html><body></body></html>'), null);
});

test('هواوي: جهاز ثاني على 192.168.8.1 ← ننبّه، ما ندخل عليه بعدها، ونكمّل لما يرجع الراوتر', async () => {
  const { waitOnline } = require('../src/utils/safeLock');
  page = OTHER; detected = false; logins = 0; let told = 0, after = 0;
  driver = { id: 'huawei-lte', detect: async () => { if (told && ++after > 4) { page = HW; detected = true; } return detected; }, getSignal: async () => (detected ? { rsrp: -90 } : bad()), isConnected: async () => bad() };
  fast();
  try {
    let atTold = 0;
    assert.equal(await waitOnline(R, 45_000, () => false, (f?: boolean) => { if (f) { told++; atTold = logins; } }, undefined, { sig: sigOf(HW) }), true);
    assert.equal(told, 1);
    assert.ok(logins - atTold <= 1, `دخول على الجهاز الغلط بعد ما عرفنا: ${logins - atTold}`);
  } finally { slow(); }
});

test('نفس الراوتر متعثر (نفس الصفحة، الدرايفر ما يتعرّف) ← ما نقول «واي فاي ثاني»', async () => {
  const { waitOnline } = require('../src/utils/safeLock');
  page = HW; driver = { id: 'tplink', detect: async () => false, getSignal: async () => { throw new Error('getGDPRParm'); }, isConnected: async () => false };
  fast();
  try {
    const out: any = { sig: sigOf(HW) }; let told = 0;
    assert.equal(await waitOnline({ ...R, driverId: 'tplink' }, 45_000, () => false, (f?: boolean) => { if (f) told++; }, undefined, out), false);
    assert.equal(told, 0); assert.equal(out.foreign, false);
  } finally { slow(); }
});

test('الصفحة تغيّرت بس الدرايفر يتعرّف عليه (دخول/خروج، تحديث) ← نفس الراوتر', async () => {
  const { waitOnline } = require('../src/utils/safeLock');
  page = OTHER; driver = { id: 'huawei-lte', detect: async () => true, getSignal: async () => bad(), isConnected: async () => false };
  fast();
  try { const out: any = { sig: sigOf(HW) }; await waitOnline(R, 45_000, () => false, undefined, undefined, out); assert.equal(out.foreign, false); } finally { slow(); }
});

test('كل الدرايفرات: صفحة جهاز غريب ما أحد يحسبها راوتره', async () => {
  page = OTHER;
  const src = require('fs').readFileSync(require('path').join(process.cwd(), 'src/drivers/registry.ts'), 'utf8') as string;
  const skip = /DeviceDriver|DemoDriver|UnknownDriver/;
  let n = 0; const missing: string[] = [];
  for (const m of src.matchAll(/import \{ (\w+) \} from '(\.\/[^']+)'/g)) {
    if (!/Driver$/.test(m[1]) || m[1] === 'RouterDriver' || skip.test(m[1])) continue;
    let C: any;
    try { C = require('../src/drivers/' + m[2].slice(2) + (/\//.test(m[2].slice(2)) ? '' : '/index'))[m[1]]; } catch { missing.push(m[1]); continue; }   // مو ضمن ملفات الاختبار
    n++;
    assert.equal(await new C().detect('192.168.8.1').catch(() => false), false, m[1]);
  }
  assert.ok(n >= 15, `انفحص ${n}`);
  console.log(`# otherDevice: ${n} درايفر · ما انفحص: ${missing.join(',')}`);
});

for (const [name, mod, cls, path] of [['جيب 4G', 'zteufi/index', 'ZteUfiDriver', '/goform/goform_get_cmd_process'], ['Cool4G', 'zteufi/reqproc', 'ZteReqprocDriver', '/reqproc/proc_get']] as const) {
  test(`${name}: loginfo=ok والقراءات فاضية بعد فتح التطبيق ← دخول واحد وترجع · والجلسة السليمة ما ندخل عليها`, async () => {
    const old = (globalThis as any).fetch, net = cls === 'ZteUfiDriver' ? '192.168.0.' : '192.168.100.';
    const run = async (cookie: boolean, host: string, dead = false) => {
      let n = 0;
      (globalThis as any).fetch = async (url: string, init?: any) => {
        const u = new URL(url); const res = (t: string) => ({ ok: true, status: 200, url, headers: { get: () => null }, text: async () => t });
        if (init?.method === 'POST') { if (/goformId=LOGIN(&|$)/.test(init.body)) { n++; cookie = true; return res('{"result":"0"}'); } return res('{"result":"success"}'); }
        if (u.pathname !== path) return res('');
        const o: any = {};
        for (const k of u.searchParams.get('cmd')!.split(',')) o[k] = k === 'loginfo' ? 'ok' : k === 'psw_fail_num_str' ? '5' : cookie && !dead && /rsrp/.test(k) ? '-97' : '';
        return res(JSON.stringify(o));
      };
      const d = new (require('../src/drivers/' + mod)[cls])();
      await d.login(host, 'admin', 'admin');
      const s = await d.getSignal();
      await d.login(host, 'admin', 'admin');
      return { n, rsrp: s.rsrp };
    };
    try {
      assert.deepEqual(await run(false, net + '21'), { n: 1, rsrp: -97 });
      assert.deepEqual(await run(true, net + '22'), { n: 0, rsrp: -97 });
      assert.equal((await run(true, net + '23', true)).n, 1, 'بدون شريحة: ما نكرر الدخول');
    } finally { (globalThis as any).fetch = old; }
  });
}
