/**
 * WIS 5G CPE (حسن ٤ ديسمبر): الراوتر يعطي قراءة 5G بس (NSA «LTE BAND 1/NR5G BAND 77» — الأرقام على n77).
 * snapshot كان يتخطى أي قراءة بدون rsrp 4G ← null ← «ما لقينا إشارة عليه» ويرجّع تثبيت B1+B3+n77 وهو شغال -58.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
declare const process: any;
const Module = require('module');
const origLoad = Module._load;
const store = new Map<string, string>();
let driver: any = null;
const T: any = new Proxy({}, { get: () => () => T });
const stubs: Record<string, unknown> = {
  'react-native': { Alert: { alert() {} }, Platform: { OS: 'android' } },
  '@react-native-async-storage/async-storage': { __esModule: true, default: {
    getItem: async (k: string) => store.get(k) ?? null, setItem: async (k: string, v: string) => { store.set(k, v); }, removeItem: async (k: string) => { store.delete(k); },
  } },
  '../store/sessions': {
    withSession: async (_r: unknown, fn: (d: unknown) => unknown) => fn(driver),
    withSessionPatient: async (_r: unknown, fn: (d: unknown) => unknown) => fn(driver),
    withRouterLock: async (_r: unknown, fn: (op: unknown) => unknown) => fn({}),
    dropSession() {}, isRouterBusyAnywhere: async () => false,
  },
  '../services/errors': { reportError() {} },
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

const { snapshot } = require('../src/utils/safeLock');
const realSet = setTimeout;
(globalThis as any).setTimeout = (fn: any, ms?: number) => realSet(fn, ms && ms >= 1000 ? 1 : ms);
const R = { id: 'r1', driverId: 'test-drv', host: '192.168.225.1', name: 'WIS' };

test('قراءة 5G بس = إشارة (مو null)', async () => {
  driver = { id: 'test-drv', getSignal: async () => ({ network: '5G NSA', band: 'B1', nrBand: 'n77', nrRsrp: -58, nrSinr: 27, nrPci: '571' }) };
  const s = await snapshot(R, false, 2);
  assert.ok(s, 'لازم ترجع لقطة');
  assert.equal(s.rsrp, -58); assert.equal(s.sinr, 27); assert.equal(s.pci, '571'); assert.ok(s.cap > 0);
  assert.equal(s.bands, 'B1 + n77');
});

test('بدون أي قراءة = null · 4G عادي ما تغيّر', async () => {
  driver = { id: 'test-drv', getSignal: async () => ({ network: '5G NSA', band: 'B1' }) };
  assert.equal(await snapshot(R, false, 2), null);
  driver = { id: 'test-drv', getSignal: async () => ({ rsrp: -90, sinr: 10, band: 'B3', pci: '7', nrRsrp: -80, nrSinr: 20 }) };
  const s = await snapshot(R, false, 1);
  assert.equal(s.rsrp, -90); assert.equal(s.sinr, 10); assert.equal(s.pci, '7'); assert.equal(s.bands, 'B3');
});
