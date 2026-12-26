/**
 * «رجّع الإشارة» (حسن ٢٧ ديسمبر، تسجيل MU5001 فوق ٤ دقايق): الراوتر رفض فك الخلية وبقى بدون خدمة.
 * الوقت هنا وهمي: كل setTimeout يقدّم الساعة بدل ما ينتظر.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
declare const process: any;
const Module = require('module');
const origLoad = Module._load;
const store = new Map<string, string>();
let driver: any = null;
let press: (() => void) | null = null;
const T: any = { step() {}, note() {}, hide() {}, extend() {}, end() {}, action: (a: any) => { press = a?.onPress ?? null; } };
const stubs: Record<string, unknown> = {
  'react-native': { Alert: { alert() {} }, Platform: { OS: 'android' } },
  '@react-native-async-storage/async-storage': { __esModule: true, default: {
    getItem: async (k: string) => store.get(k) ?? null, setItem: async (k: string, v: string) => { store.set(k, v); }, removeItem: async (k: string) => { store.delete(k); },
  } },
  '../store/sessions': {
    withSession: async (_r: unknown, fn: (d: unknown) => unknown) => fn(driver),
    withSessionPatient: async (_r: unknown, fn: (d: unknown) => unknown) => fn(driver),
    withRouterLock: async (_r: unknown, fn: (op: unknown) => unknown) => fn({}),
    dropSession() {}, isRouterBusyAnywhere: async () => false, reachable: async () => true, wakeLan: async () => true,
  },
  '../services/errors': { reportError() {}, reportStat() {} },
  '../store/baseline': { getBaseline: async () => null },
  '../drivers/registry': { driverById: () => driver },
  './nrprobe': { trafficBurst: async () => 0 },
  './signal': { isNoService: (s: any) => /no service/i.test(s?.network ?? '') },
  '../ui/Progress': { progress: { start: () => T, none: T } },
  './gapWatch': { gapWatch: () => ({ lost: () => 0, stop() {} }), GAP_MS: 0 },
};
Module._load = function (req: string, ...rest: unknown[]) {
  if (req in stubs) return stubs[req];
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;
const { freeRelease, stuckCell } = require('../src/utils/safeLock');

const R = { id: 'r1', driverId: 'zte', host: '192.168.0.1', name: 'MU5001' };
let clock = 0;
const realSet = setTimeout, realNow = Date.now;
function fakeTime() {
  clock = 1e12;
  Date.now = () => clock;
  // المهلات الطويلة (withTimeout) ما تنطلق — بس النومات القصيرة تقدّم الساعة
  (globalThis as any).setTimeout = (fn: any, ms = 0) => (ms > 10_000 ? 0 : realSet(() => { clock += ms; fn(); }, 0));
}
function restore() { Date.now = realNow; (globalThis as any).setTimeout = realSet; }
const mk = (o: any) => ({
  id: 'zte', reboots: 0,
  async getSignal() { return { network: 'No Service' }; },
  async getCellLocks() { return [{ tech: 'LTE', pci: '426', arfcn: '1300' }]; },
  async unlockCell() { throw new Error('الراوتر رفض فك التثبيت'); },
  async reboot() { this.reboots++; },
  ...o,
});

test('رفض الفك وبدون خدمة: يخلص تحت دقيقتين ونص، إعادة تشغيل وحدة، ونعرف إنه لسا مثبّت', async () => {
  driver = mk({});
  fakeTime();
  try {
    const t0 = clock;
    assert.equal(await freeRelease(R), false);
    const secs = (clock - t0) / 1000;
    assert.ok(secs < 150, `أخذت ${secs}ث`);
    assert.equal(driver.reboots, 1);
    assert.equal(await stuckCell(R), '426');
  } finally { restore(); }
});

test('الخدمة رجعت بعد إعادة التشغيل = نجح', async () => {
  driver = mk({ async getSignal() { return this.reboots ? { network: 'LTE', rsrp: -90 } : { network: 'No Service' }; } });
  fakeTime();
  try { assert.equal(await freeRelease(R), true); } finally { restore(); }
});

test('«وقّف الانتظار» قبل إعادة التشغيل: نطلع وما نعيد تشغيله', async () => {
  let n = 0;
  driver = mk({ async getSignal() { if (++n === 2) press?.(); return { network: 'No Service' }; } });
  fakeTime();
  try {
    assert.equal(await freeRelease(R), false);
    assert.equal(driver.reboots, 0);
  } finally { restore(); }
});
