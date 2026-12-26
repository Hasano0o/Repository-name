/** عضو هواوي 381 (٢٦ ديسمبر): الراوتر اشتغل والتطبيق لسا «ينتظر» — القياس يخلص بدري لو ما فيه شك، والتجمّد بالخلفية ما يلغي إعداد شغال */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gapWatch } from '../src/utils/gapWatch';

declare const require: any;
declare const process: any;
const Module = require('module');
const origLoad = Module._load;
let driver: any = null, answer = 'keep';
const T: any = new Proxy({}, { get: () => () => T });
const mem = new Map<string, string>();
const stubs: Record<string, unknown> = {
  'react-native': { Alert: { alert(_t: string, _m: string, b: any[]) { asked++; b[answer === 'keep' ? 1 : 0].onPress(); } }, Platform: { OS: 'android' } },
  '@react-native-async-storage/async-storage': { __esModule: true, default: { getItem: async (k: string) => mem.get(k) ?? null, setItem: async (k: string, v: string) => { mem.set(k, v); }, removeItem: async (k: string) => { mem.delete(k); } } },
  '../store/sessions': {
    withSession: async (_r: unknown, fn: (d: unknown) => unknown) => fn(driver), withSessionPatient: async (_r: unknown, fn: (d: unknown) => unknown) => fn(driver),
    withRouterLock: async (_r: unknown, fn: (op: unknown) => unknown) => fn({}), dropSession() {}, isRouterBusyAnywhere: async () => false, reachable: async () => true,
  },
  '../services/errors': { reportError() {}, reportStat() {} }, '../store/baseline': { getBaseline: async () => null },
  '../drivers/registry': { driverById: () => driver }, './nrprobe': { trafficBurst: async () => 0, burstStuck: 0 }, './signal': { isNoService: () => false },
  '../drivers/pageSig': { pageSig: async () => null }, '../store/lockWatch': { startWatch: async () => {} }, '../store/rateAsk': { noteWin: async () => {} },
  '../store/bestLocks': { setBestPending: async () => {} },
  '../ui/Progress': { progress: { start: () => T, none: T } },
};
Module._load = function (req: string, ...rest: unknown[]) {
  if (req in stubs) return stubs[req];
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;
let asked = 0;

/** ساعة وهمية (setTimeout + setInterval). freeze(ms): التطبيق يتجمّد — الساعة تقفز وكل المؤقتات تتأخر */
const RT = setTimeout, RC = clearTimeout, RI = setInterval, RCI = clearInterval, RN = Date.now;
let now = 0;
const freeze = (ms: number) => { now += ms; };
async function virtual<X>(fn: () => Promise<X>): Promise<X> {
  now = 1_800_000_000_000; let id = 1;
  const q = new Map<number, { at: number; f: () => void; ev?: number }>();
  const g = globalThis as any;
  g.setTimeout = (f: any, ms = 0) => { q.set(id, { at: now + ms, f }); return id++; };
  g.setInterval = (f: any, ms: number) => { q.set(id, { at: now + ms, f, ev: ms }); return id++; };
  g.clearTimeout = g.clearInterval = (i: any) => { q.delete(i); };
  Date.now = () => now;
  try {
    let done = false;
    const p = fn().finally(() => { done = true; }); p.catch(() => {});
    while (!done) {
      for (let i = 0; i < 5; i++) await new Promise<void>(r => setImmediate(() => r()));
      if (done) break;
      const nx = [...q.entries()].sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
      if (!nx) continue;
      now = Math.max(now, nx[1].at);
      if (nx[1].ev) nx[1].at = now + nx[1].ev; else q.delete(nx[0]);
      nx[1].f();
    }
    return await p;
  } finally { g.setTimeout = RT; g.clearTimeout = RC; g.setInterval = RI; g.clearInterval = RCI; Date.now = RN; }
}
const R = { id: 'h', driverId: 'huawei-lte', host: '192.168.8.1', name: 'Huawei' };
const hw = (sig: (applied: boolean, n: number) => any) => {
  const s = { applied: false, restores: 0, n: 0, at: 0 };
  driver = {
    id: 'huawei-lte', readLockState: async () => ({ driver: 'huawei-lte', at: 1, summary: 'x', data: {} }),
    restoreLockState: async () => { s.restores++; s.applied = false; }, setBand: async () => { s.applied = true; s.at = Date.now(); },
    getSignal: async () => sig(s.applied, s.applied ? ++s.n : 0), getCarriers: async () => [],
  };
  return s;
};
const run = () => require('../src/utils/safeLock').safeApply({ r: R, key: 'band:LTE:3', label: 'B3', apply: (d: any) => d.setBand([3]), revert: async () => {} });
const good = { rsrp: -85, sinr: 15, band: '3', dlBandwidth: '20MHz', pci: '7' };

test('الراوتر اتصل والإشارة ثابتة ومو أضعف ← نخلص خلال ١٠ث من التغيير (كانت ١٤+)', async () => {
  await virtual(async () => {
    const s = hw(() => good);
    const res = await run();
    assert.equal(res.kept, true); assert.equal(s.restores, 0);
    assert.ok(Date.now() - s.at <= 10_000, `${Date.now() - s.at}ms`);
  });
});

test('الجديد يبان أضعف أول شي ثم يتحسن ← القياس الكامل (ما نستعجل)، ونسأل بس لو فعلاً أضعف', async () => {
  await virtual(async () => {
    asked = 0; answer = 'revert';
    const s = hw(a => (a ? { ...good, sinr: 2 } : good));
    const res = await run();
    assert.equal(asked, 1); assert.equal(res.verdict, 'worse'); assert.equal(s.restores, 1);
    assert.ok(s.n >= 6, `قراءات ${s.n}`);
  });
});

test('العضو طلع من التطبيق وقت القياس (تجمّد ٧٠ث) ← نقيس من جديد وما نرجّع إعداد شغال', async () => {
  await virtual(async () => {
    let froze = false;
    const s = hw((a, n) => { if (a && n === 4 && !froze) { froze = true; freeze(70_000); return new Promise(() => {}); } return good; });
    const res = await run();
    assert.ok(froze); assert.equal(res.kept, true); assert.equal(s.restores, 0);
  });
});

test('تجمّد وقت انتظار الاتصال ← ما ينحسب من المهلة', async () => {
  await virtual(async () => {
    let froze = false;
    const s = hw((a, n) => { if (!a) return good; if (n === 1) { froze = true; freeze(120_000); return {}; } return n < 4 ? {} : good; });
    const res = await run();
    assert.ok(froze); assert.equal(res.kept, true); assert.equal(s.restores, 0);
  });
});

test('بدون تجمّد وما طلعت إشارة ← نرجّع مثل قبل (الأمان ما تغيّر)', async () => {
  await virtual(async () => {
    const s = hw((a, n) => (a && n > 3 ? {} : good));
    const res = await run();
    assert.equal(res.kept, false); assert.equal(s.restores, 1);
  });
});

test('gapWatch: النبض العادي صفر، والقفزة تنحسب', () => {
  let t = 0; const w = gapWatch(() => t);
  t = 3000; assert.equal(w.lost(), 0);
  t = 63_000; assert.ok(w.lost() >= 55_000); w.stop();
});
