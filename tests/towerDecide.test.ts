/**
 * قرار البرج خلال ٢٠ث (حسن ٢٧ ديسمبر، تسجيل هواوي «خلية 309»: دقايق على برج واحد وما رجع).
 * الساعة وهمية: كل نومة تقدّمها.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
declare const process: any;
const Module = require('module');
const origLoad = Module._load;
const store = new Map<string, string>();
let driver: any = null;
const T: any = { step() {}, note() {}, hide() {}, extend() {}, end() {}, action() {}, countdown() {} };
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
  '../services/diag': { diag() {} },
  '../store/baseline': { getBaseline: async () => null },
  '../drivers/registry': { driverById: () => driver },
  './nrprobe': { trafficBurst: async () => 0 },
  './signal': { isNoService: (s: any) => /no service/i.test(s?.network ?? '') },
  '../ui/Progress': { progress: { start: () => T, none: T } },
  './gapWatch': { gapWatch: () => ({ lost: () => 0, stop() {} }), GAP_MS: 0 },
  './latency': { measureUrl: async () => ({ samples: 12, median: 40, jitter: 2, lossPct: 0 }), regionUrls: () => [], selectedRegion: async () => ({ id: 'x', name: 'x' }), gameScore: () => 80 },
  '../store/towerPing': { saveTowerPing: async () => ({}), towerPingKey: () => 'k' },
  './speedtest': { quickDownload: async () => ({ mbps: 1 }) },
};
Module._load = function (req: string, ...rest: unknown[]) {
  if (req in stubs) return stubs[req];
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;
const { runTowerTrials } = require('../src/utils/towerTrial');

let clock = 0;
const realSet = setTimeout, realNow = Date.now;
async function timed(fn: () => Promise<any>): Promise<{ v: any; secs: number }> {
  clock = 1e12;
  Date.now = () => clock;
  // مهلات withTimeout (٦ث وأكثر) ما تنطلق — النومات القصيرة بس تقدّم الساعة
  (globalThis as any).setTimeout = (f: any, ms = 0) => (ms >= 6000 ? 0 : realSet(() => { clock += ms; f(); }, 0));
  try { const v = await fn(); return { v, secs: (clock - 1e12) / 1000 }; } finally { Date.now = realNow; (globalThis as any).setTimeout = realSet; }
}
const HOME = '100';
const mk = (o: any = {}) => ({
  id: 'huawei-lte', cell: '', alive: true, reboots: 0, freed: 0, good: ['200'],
  async readLockState() { return { driver: 'huawei-lte', at: 0, summary: 'تلقائي', data: { cell: '' } }; },
  async restoreLockState() { this.cell = ''; },
  async lockCell(t: any) { this.cell = t.pci; },
  async unlockCell() { this.cell = ''; this.freed++; },
  async getCellLocks() { return this.cell ? [{ tech: 'LTE', pci: this.cell }] : []; },
  async getSignal() {
    const ok = this.alive && (!this.cell || this.good.includes(this.cell));
    return ok ? { network: 'LTE', rsrp: -80, sinr: 10, pci: this.cell || HOME } : { network: 'No Service' };
  },
  async reboot() { this.reboots++; },
  ...o,
});
const R = (driverId: string) => ({ id: 'r1', driverId, host: '192.168.8.1', name: 'x' });
const cell = (pci: string) => ({ tech: 'LTE', band: 1, arfcn: '1', pci, name: pci });

test('هواوي: برج ما يمسك ← نتركه ونرجع لبرجنا تحت ٤٠ث، والعداد ٢٠ث', async () => {
  driver = mk();
  const steps: any[] = [];
  const { v, secs } = await timed(() => runTowerTrials(R('huawei-lte'), [cell('309')], [], { samples: 1, onStep: (s: any) => steps.push({ ...s, at: Date.now() }) }));
  assert.equal(v.rows[0].outcome, 'noconn');
  assert.ok(secs < 40, `أخذت ${secs}ث`);
  assert.equal(driver.cell, '');
  assert.equal(v.restored, true);
  const w = steps.find(s => s.step === 'ننتظر الاتصال...');
  assert.equal(w.until - w.at, 20_000);
  assert.equal(driver.reboots, 0);
});

test('برج يمسك ينقاس، والبرج اللي بعده يكمّل', async () => {
  driver = mk();
  const { v } = await timed(() => runTowerTrials(R('huawei-lte'), [cell('309'), cell('200')], [], { samples: 1 }));
  assert.deepEqual(v.rows.map((x: any) => x.outcome), ['noconn', 'measured']);
  assert.equal(driver.cell, '');
});

test('ما رجع حتى بعد الإرجاع: نفك ونطلع تحت دقيقة ونص، بدون إعادة تشغيل، وما نترك تجربة معلّقة', async () => {
  driver = mk({ async lockCell(t: any) { this.cell = t.pci; this.alive = false; } });
  const { v, secs } = await timed(() => runTowerTrials(R('huawei-lte'), [cell('309'), cell('200')], [], { samples: 1 }));
  assert.ok(secs < 90, `أخذت ${secs}ث`);
  assert.equal(v.freed, true);
  assert.equal(v.restored, false);
  assert.equal(v.rows.length, 1);
  assert.equal(driver.reboots, 0);
  assert.equal([...store.keys()].some(k => /pendingRestore/.test(k)), false);
});

test('ZTE على مهلته القديمة (فكه يحتاج إعادة تشغيل)', async () => {
  driver = mk({ id: 'zte' });
  const steps: any[] = [];
  const { secs } = await timed(() => runTowerTrials(R('zte'), [cell('309')], [], { samples: 1, onStep: (s: any) => steps.push(s) }));
  assert.ok(secs > 100);
  assert.equal(steps.some(s => s.until), false);
});

// ٣٠ ديسمبر: E6888-982 — العضو يختار الخلية، والراوتر يحتاج ٢٥–٣٠ث لين يشبك عليها
const { safeApply } = require('../src/utils/safeLock');
const slow = (afterSecs: number) => mk({
  at: 0,
  async lockCell(t: any) { this.cell = t.pci; this.at = clock; },
  async getSignal() {
    const ok = !this.cell || clock - this.at >= afterSecs * 1000;
    return ok ? { network: 'LTE', rsrp: -80, sinr: 10, pci: this.cell || HOME } : { network: 'No Service' };
  },
});
const pick = (key: string, extra: any = {}) => safeApply({
  r: { ...R('huawei-lte'), host: 'demo' }, key, label: 'خلية 84', ...extra,
  apply: (d: any) => d.lockCell(cell('84')), revert: (d: any) => d.unlockCell('LTE'),
});

test('خلية اختارها العضو تشبك بعد ٢٨ث ← تثبت (كنا نرجّعها عند ٢٠ث)', async () => {
  driver = slow(28);
  const { v } = await timed(() => pick('cell:LTE:84:124'));
  assert.equal(v.kept, true);
  assert.equal(driver.cell, '84');
});
test('خلية اختارها العضو وما شبكت ← نرجّع إعداده بعد دقيقة تقريباً', async () => {
  driver = slow(9999);
  const { v, secs } = await timed(() => pick('cell:LTE:84:124'));
  assert.equal(v.verdict, 'noconn');
  assert.equal(v.exact, true);
  assert.equal(driver.cell, '');
  assert.ok(secs > 60 && secs < 95, `أخذت ${secs}ث`);
});
test('الفحص التلقائي (pilot) باقي على ٢٠ث', async () => {
  driver = slow(28);
  const { v, secs } = await timed(() => pick('pilot:cell:LTE:84'));
  assert.equal(v.kept, false);
  assert.equal(driver.cell, '');
  assert.ok(secs < 50, `أخذت ${secs}ث`);
});
test('زر «رجّعني الحين» يوقف الانتظار الزايد', async () => {
  driver = slow(9999);
  const old = T.action;
  T.action = (a: any) => { if (a?.label === 'ما أبي أنتظر — رجّعني الحين') a.onPress(); };
  try {
    const { v, secs } = await timed(() => pick('cell:LTE:84:124'));
    assert.equal(v.kept, false);
    assert.equal(driver.cell, '');
    assert.ok(secs < 50, `أخذت ${secs}ث`);
  } finally { T.action = old; }
});
test('ZTE كمان: خلية العضو لها دقيقة وزر «رجّعني الحين»، والإرجاع سليم', async () => {
  driver = Object.assign(slow(50), { id: 'zte' });
  const zte = { r: { ...R('zte'), host: 'demo' } };
  const a = await timed(() => pick('cell:LTE:84:124', zte));
  assert.equal(a.v.kept, true);
  driver = Object.assign(slow(9999), { id: 'zte' });
  let shown = 0;
  const old = T.action;
  T.action = (x: any) => { if (x?.label === 'ما أبي أنتظر — رجّعني الحين') { shown++; x.onPress(); } };
  try {
    const { v } = await timed(() => pick('cell:LTE:84:124', zte));
    assert.equal(shown, 1);
    assert.equal(v.kept, false);
    assert.equal(v.exact, true);
    assert.equal(driver.cell, '');
  } finally { T.action = old; }
});
test('الراوتر ما يرد أبد ← الزر ما يطلع', async () => {
  driver = slow(9999);
  const sig = driver.getSignal;
  let gone = true;
  driver.getSignal = async function () { if (this.cell && gone) throw new Error('الراوتر ما رد'); return sig.call(this); };
  let shown = 0;
  const old = T.action;
  T.action = (x: any) => { if (x?.label === 'ما أبي أنتظر — رجّعني الحين') shown++; };
  try {
    const { v } = await timed(() => pick('cell:LTE:84:124'));
    assert.equal(shown, 0);
    assert.equal(v.kept, false);
    assert.equal(driver.cell, '');
  } finally { T.action = old; gone = false; }
});
