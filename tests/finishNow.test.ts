/** عضو هواوي 381 (٢٦ ديسمبر ١١ م): «الراوتر اشتغل بأقل من دقيقة والتطبيق فوق ٣ دقايق» ← زر «خلّص»، وما نرجّع إعداد انحفظ */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
declare const process: any;
const Module = require('module');
const origLoad = Module._load;
let driver: any = null, act: any = null;
const mem = new Map<string, string>();
const tracker = { step() {}, note() {}, hide() {}, extend() {}, end() {}, action(a: any) { act = a; } };
const stubs: Record<string, unknown> = {
  'react-native': { Alert: { alert(_t: string, _m: string, b: any[]) { b?.[0]?.onPress?.(); } }, Platform: { OS: 'android' } },
  '@react-native-async-storage/async-storage': { __esModule: true, default: { getItem: async (k: string) => mem.get(k) ?? null, setItem: async (k: string, v: string) => { mem.set(k, v); }, removeItem: async (k: string) => { mem.delete(k); } } },
  '../store/sessions': {
    withSession: async (_r: unknown, fn: (d: unknown) => unknown) => fn(driver), withSessionPatient: async (_r: unknown, fn: (d: unknown) => unknown) => fn(driver),
    withRouterLock: async (_r: unknown, fn: (op: unknown) => unknown) => fn({}), dropSession() {}, isRouterBusyAnywhere: async () => false, reachable: async () => up, wakeLan: async () => up,
  },
  '../services/errors': { reportError() {}, reportStat() {} }, '../store/baseline': { getBaseline: async () => null },
  '../drivers/registry': { driverById: () => driver }, './nrprobe': { trafficBurst: async () => 0, burstStuck: 0 }, './signal': { isNoService: () => false },
  '../drivers/pageSig': { pageSig: async () => null }, '../store/lockWatch': { startWatch: async () => {} }, '../store/rateAsk': { noteWin: async () => {} },
  '../store/bestLocks': { setBestPending: async () => {} },
  '../ui/Progress': { progress: { start: () => tracker, none: tracker } },
};
Module._load = function (req: string, ...rest: unknown[]) {
  if (req in stubs) return stubs[req];
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;
let up = true;
const RT = setTimeout, RN = Date.now;
let skew = 0;
const fast = async <X>(fn: () => Promise<X>): Promise<X> => {
  (globalThis as any).setTimeout = (f: any, ms = 0) => RT(ms >= 500 && ms <= 20_000 ? () => { skew += ms; f(); } : f, ms >= 500 && ms <= 20_000 ? 0 : ms);
  Date.now = () => RN() + skew;
  try { return await fn(); } finally { (globalThis as any).setTimeout = RT; Date.now = RN; }
};
const good = { rsrp: -85, sinr: 15, band: '3', pci: '7' };
const R = { id: 'h', driverId: 'huawei-lte', host: '192.168.8.1', name: 'Huawei' };
const hw = (o: { verify?: () => Promise<void> } = {}) => {
  const s = { restores: 0, applied: false, defer: undefined as any };
  up = true; act = null; mem.clear();
  driver = {
    id: 'huawei-lte', deferVerify: false, readLockState: async () => ({ driver: 'huawei-lte', at: 1, summary: 'old', data: {} }), restoreLockState: async () => { s.restores++; s.applied = false; up = true; },
    setBand: async function () { s.applied = true; s.defer = driver.deferVerify; },
    getSignal: async () => { if (!up) throw new Error('الراوتر ما رد — تأكد إنك متصل بشبكته'); return good; }, getCarriers: async () => [],
    ...(o.verify ? { verifyLastWrite: o.verify } : {}),
  };
  return s;
};
const run = (x: any = {}) => require('../src/utils/safeLock').safeApply({ r: R, key: 'k', label: 'L', finishable: true, apply: async (d: any) => { await d.setBand([3]); if (x.down) up = false; }, revert: async () => {}, ...x.opts });

test('الجوال ما يوصل الراوتر والعضو ضغط «خلّص» ← نخلص فوراً، الجديد يبقى، والقديم محفوظ يقدر يرجّعه', async () => {
  const s = hw();
  await fast(async () => {
    const p = run({ down: true });
    while (!act) await new Promise<void>(r => setImmediate(() => r()));
    act.onPress();
    const res = await p;
    assert.equal(res.userFinished, true); assert.equal(res.kept, true); assert.equal(s.restores, 0);
    const { trialMessage } = require('../src/utils/safeLock');
    assert.match(trialMessage(res, 'B3').title, /خلّينا/);
  });
  assert.ok(await require('../src/store/lockSnap').getReleaseSnap('h'));
  assert.equal(await require('../src/store/pendingRestore').getPending('h'), null, 'ما يرجّعه لحاله بعدين');
});

test('بدون finishable (المحسّن، 5G فقط) ← ما فيه زر · وبدون ضغط يكمّل عادي والزر يختفي', async () => {
  hw();
  await fast(async () => { let seen = false; Object.defineProperty(tracker, 'action', { value: (a: any) => { if (a) seen = true; act = a; }, configurable: true }); await run({ opts: { finishable: false } }); assert.equal(seen, false); const r = await run(); assert.equal(r.kept, true); assert.equal(seen, true); assert.equal(act, null); });
});

test('الأمر انرسل والراوتر غاب: يتأكد بعد ما يرجع — انحفظ ← يبقى · ما انحفظ ← نرجّع', async () => {
  let n = 0;
  let s = hw({ verify: async () => { n++; } });
  await fast(async () => { const r = await run(); assert.equal(r.kept, true); });
  assert.equal(n, 1); assert.equal(s.defer, true, 'deferVerify وقت التطبيق'); assert.equal(driver.deferVerify, false, 'ترجع بعده');
  s = hw({ verify: async () => { throw Object.assign(new Error('الراوتر قبل الطلب لكن ما طبّق القفل'), { mismatch: true }); } });
  await fast(async () => { await assert.rejects(run(), /ما طبّق القفل/); });
  assert.equal(s.restores, 1);
  s = hw({ verify: async () => { throw new Error('الراوتر ما رد'); } });
  await fast(async () => { const r = await run(); assert.equal(r.kept, true); });
  assert.equal(s.restores, 0, 'فشل القراءة مو دليل إنه ما انحفظ');
});

test('هواوي: lock-freq بدون رد والراوتر غايب ← ما يرمي مع safeApply، والتأكد من درايفر جديد بعد الرجوع', async () => {
  stubs['expo-crypto'] = { getRandomBytes: (n: number) => new Uint8Array(n) };
  const { HuaweiDriver } = require('../src/drivers/huawei/index');
  const mk = (lte: number[]) => { const d = new HuaweiDriver(); d.host = '192.168.8.1'; d.trimByMode = async () => 'x'; d.post = async () => { throw new Error('timeout'); }; d.answers = async () => false; d.get = async () => { throw new Error('timeout'); }; d.readLockFreq = async () => ({ lte, nr: [78], lteScell: [], nrScell: [] }); return d; };
  await fast(async () => {
    const a = mk([]); a.deferVerify = true;
    await a.lockFreqBands([3], [78]);
    await assert.rejects(mk([1]).verifyLastWrite(), (e: any) => e.mismatch === true);
    await a.lockFreqBands([3], [78]);
    await mk([3]).verifyLastWrite();
    await mk([1]).verifyLastWrite();   // تأكدنا مرة — ما يبقى شي
    await assert.rejects(mk([3]).lockFreqBands([3], [78]), (e: any) => e.afterWrite === true, 'غير safeApply مثل قبل');
  });
});

test('wakeLan: اتصالات ميتة مع راوتر حي ← true بسرعة · الراوتر غايب ← false', async () => {
  delete stubs['../store/sessions'];
  for (const m of ['./activeOps', '../drivers/readOnly', './routers', '../utils/host', './baseline']) stubs[m] = {};
  let k = 0, live = 1;
  (globalThis as any).fetch = (_u: string, i: any) => ++k <= 4 - live
    ? new Promise((_r, rej) => i.signal.addEventListener('abort', () => rej(Object.assign(new Error('x'), { name: 'AbortError' }))))
    : Promise.resolve({ ok: true, status: 200, url: 'http://192.168.8.1/', text: async () => '', json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) });
  const { wakeLan } = require('../src/store/sessions');
  await fast(async () => { assert.equal(await wakeLan('192.168.8.1'), true); k = 0; live = 0; assert.equal(await wakeLan('192.168.8.1'), false); });
});
