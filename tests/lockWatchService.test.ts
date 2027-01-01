/** «حارس التثبيت» — المسار كامل (services/lockWatch) ببدائل للراوتر والتخزين واختبار السرعة. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { WatchState } from '../src/utils/lockWatchCore';

const Module = require('node:module');
const H = 3600_000;
let watch: WatchState | null = null;
let sig: any, traffic = 0, mbps: number | null = 80, tests = 0, restored = 0, online = true, mode = 'auto', busyAfter = false, held = false;
const r: any = { id: '1', name: 'بيتي', driverId: 'zte', host: '192.168.0.1' };
const driver = {
  getSignal: async () => sig,
  getTraffic: async () => ({ downBytesPerSec: traffic, upBytesPerSec: 0, connectedSecs: 1 }),
  getNetworkInfo: async () => ({ connected: online }),
  readLockState: async () => ({ summary: 'B3' }),
  restoreLockState: async () => { restored++; },
};
const stubs: Record<string, any> = {
  '../store/routers': { listRouters: async () => [r] },
  '../store/ipGuard': { ipHeld: async () => held },
  '../store/automation': { getAutoState: async () => ({}) },
  '../store/sessions': {
    withSession: (_: any, f: any) => f(driver), withSessionPatient: (_: any, f: any) => f(driver),
    withRouterLock: (_: any, f: any) => f(), isRouterBusyAnywhere: async () => busyAfter && tests > 0,
  },
  '../store/lockWatch': {
    getWatch: async () => watch, saveWatch: async (_: string, w: WatchState) => { watch = w; },
    clearWatch: async () => { watch = null; }, getWatchMode: async () => mode,
  },
  '../store/gameLock': { getGameLock: async () => null },
  '../store/bestLocks': { getBestPending: async () => null },
  './bestLocks': { stepBestPending: async () => {}, forgetBestState: async () => {} },
  '../utils/signal': { isNoService: () => false },
  '../utils/notify': { notify: () => {} },
  './diag': { diag: () => {} },
  './errors': { reportError: () => {} },
  '../ui/proGate': { hasProAsync: async () => true },
  '../utils/speedtest': { lightDownload: async () => { tests++; if (mbps === null) throw new Error('x'); return mbps; } },
};
const load = Module._load;
Module._load = function (id: string, parent: any, ...a: any[]) {
  return /services.lockWatch\.js$/.test(parent?.filename ?? '') && stubs[id] ? stubs[id] : load.call(this, id, parent, ...a);
};
const { runLockWatch, runLockWatchAll, measureWatchBase } = require('../src/services/lockWatch');

function start(over: Partial<WatchState> = {}, baseMbps: number | undefined = 80) {
  watch = { at: Date.now() - H, label: 'ثبّت B3', base: { rsrp: -80, sinr: 18, rsrq: -8, mbps: baseMbps }, prev: { driver: 'zte' }, bad: 2, badAt: Date.now() - H, ...over };
  sig = { rsrp: -80, sinr: 16, rsrq: -13 };
  traffic = 0; mbps = 80; tests = 0; restored = 0; online = true; mode = 'auto'; busyAfter = false;
}

test('برج مزحوم والسرعة نزلت ← نرجّع ونقول السبب', async () => {
  start(); mbps = 25;
  const o = await runLockWatch(r, false);
  assert.match(o.msg, /البرج مزحوم، السرعة نزلت من 80 إلى 25 ميقا/);
  assert.equal(restored, 1);
  assert.equal(watch, null);
});

test('الإشارة أسوأ بس السرعة زينة ← نخلي التثبيت وما نعيد الاختبار على طول', async () => {
  start(); sig = { rsrp: -95, sinr: 16, rsrq: -8 };
  assert.equal(await runLockWatch(r, false), null);
  assert.equal(restored, 0);
  assert.equal(tests, 1);
  assert.equal(watch!.bad, 0);
  watch = { ...watch!, bad: 2 };
  await runLockWatch(r, false);
  assert.equal(tests, 1);
});

test('الاختبار فشل، أو البيت يحمّل، أو فيه عملية على الراوتر ← ما نلمس شي', async () => {
  start(); mbps = null;
  assert.equal(await runLockWatch(r, false), null);
  start(); mbps = 10; traffic = 1e6; sig = { rsrp: -95, sinr: 3, rsrq: -13 };
  assert.equal(await runLockWatch(r, false), null);
  assert.equal(tests, 0);
  start(); mbps = 10; busyAfter = true;
  assert.equal(await runLockWatch(r, false), null);
  assert.equal(restored, 0);
});

test('النت طاح ← نرجّع بدون اختبار سرعة', async () => {
  start({ downs: 1 }); online = false;
  const o = await runLockWatch(r, false);
  assert.match(o.msg, /النت طاح/);
  assert.equal(tests, 0);
  assert.equal(restored, 1);
});

test('«اسألني»: يسأل بعد ما نتأكد من السرعة وما يرجّع لحاله', async () => {
  start(); mbps = 25; mode = 'ask';
  const o = await runLockWatch(r, false);
  assert.equal(typeof o.ask, 'function');
  assert.equal(restored, 0);
});

test('بعد التثبيت: نحفظ السرعة وRSRQ مرة وحدة', async () => {
  start({ at: Date.now() - 90_000, bad: 0, badAt: undefined, base: { rsrp: -80, sinr: 18 } });
  await measureWatchBase(r);
  assert.equal(watch!.base.mbps, 80);
  assert.equal(watch!.base.rsrq, -13);
  await measureWatchBase(r);
  assert.equal(tests, 1);
  // تثبيت جديد قبل ثواني (تجارب ورا بعض) ← ما نقيس بدري
  start({ at: Date.now() - 5_000, base: { rsrp: -80, sinr: 18 } });
  await measureWatchBase(r);
  assert.equal(tests, 0);
});

test('بالخلفية: يرجّع، إلا لو «حماية الآي بي» شغالة', async () => {
  start(); mbps = 25; held = true;
  assert.equal((await runLockWatchAll(true)).length, 0);
  assert.equal(tests, 0);
  held = false;
  assert.equal((await runLockWatchAll(true)).length, 1);
  assert.equal(restored, 1);
});
