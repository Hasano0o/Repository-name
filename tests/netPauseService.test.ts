/** «إيقاف النت» من أوله لآخره على راوتر محاكى: التسجيل قبل الحظر، الرجوع، الفشل، والدخول المرفوض */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
const Module = require('module');
const origLoad = Module._load;
const mem = new Map<string, string>();
const blocked = new Set<string>();
let failOn = '', loginFail = false, writes = 0, savedBefore = true, logins = 0;
const drv = {
  getBlockedDevices: async () => [...blocked].map(mac => ({ mac })),
  blockDevice: async (mac: string, on: boolean) => {
    writes++;
    if (on) savedBefore = savedBefore && (mem.get('bandly.netPause.r') ?? '').includes(mac);
    if (mac === failOn) throw new Error('الراوتر رفض');
    if (on) blocked.add(mac); else blocked.delete(mac);
  },
};
const r: any = { id: 'r', host: 'x' };
Module._load = function (req: string, ...rest: unknown[]) {
  if (req === '@react-native-async-storage/async-storage') return { __esModule: true, default: { getItem: async (k: string) => mem.get(k) ?? null, setItem: async (k: string, v: string) => { mem.set(k, v); }, removeItem: async (k: string) => { mem.delete(k); } } };
  if (req === 'expo-notifications') return { scheduleNotificationAsync: async () => 'n1', cancelScheduledNotificationAsync: async () => {}, SchedulableTriggerInputTypes: { DATE: 'date', DAILY: 'daily' } };
  if (/store\/routers$/.test(req)) return { listRouters: async () => [r] };
  if (/store\/sessions$/.test(req)) return { routerWrite: async (_: any, fn: any) => { logins++; if (loginFail) throw new Error('كلمة المرور غلط'); return fn(drv); } };
  if (/utils\/notify$/.test(req)) return { ensureAndroidChannel: async () => {}, hasNotifyPermission: async () => true };
  if (/tasks\/monitor$/.test(req)) return { isMonitorRegistered: async () => true };
  if (/\/i18n$/.test(req)) return { tr: (s: string) => s };
  if (/\.\/diag$/.test(req)) return { diag: () => {} };
  return origLoad.call(this, req, ...rest);
};
const { pauseNet, resumeNet, recoverPauses } = require('../src/services/netPause');
const { getPauses, savePauses } = require('../src/store/netPause');
const A = 'AA:AA:AA:AA:AA:01', B = 'AA:AA:AA:AA:AA:02', OLD = 'AA:AA:AA:AA:AA:03', ME = 'AA:AA:AA:AA:AA:04';
const dev = (...m: string[]) => m.map(mac => ({ mac, name: mac.slice(-2) }));
const expire = async () => { const s = await getPauses('r'); await savePauses('r', { ...s, list: s.list.map((p: any) => ({ ...p, until: p.until ? 1 : 0 })) }); };

test('يوقف المختار بس، ويسجّله قبل الحظر، وما يلمس المحظور من قبل ولا جوالك', async () => {
  blocked.add(OLD);
  const x = await pauseNet(r, dev(A, OLD, ME), 30, ME.toLowerCase());
  assert.deepEqual([x.ok.length, x.skipped, x.failed], [1, ['03', '04'], []]);
  assert.deepEqual([...blocked].sort(), [A, OLD]); assert.ok(savedBefore);
});
test('قبل الوقت ما يرجع، وبعده يرجع اللي وقّفناه بس', async () => {
  assert.equal(await recoverPauses(), null); assert.ok(blocked.has(A));
  await expire();
  assert.match(await recoverPauses(), /1 جهاز/);
  assert.deepEqual([...blocked], [OLD]); assert.deepEqual((await getPauses('r')).list, []);
});
test('جهاز رفضه الراوتر ما ينحسب موقوف، والباقي يكمّل', async () => {
  failOn = A;
  const x = await pauseNet(r, dev(A, B), 0);
  assert.deepEqual([x.failed, x.ok.map((p: any) => p.mac)], [['01'], [B]]);
  assert.deepEqual((await getPauses('r')).list.map((p: any) => p.mac), [B]);
  await expire(); assert.equal(await recoverPauses(), null, 'المفتوح ما يرجع لحاله');
  failOn = B; assert.equal((await resumeNet(r, [B])).left, 1); assert.equal((await getPauses('r')).list.length, 1, 'الفاشل يبقى محفوظ');
  failOn = ''; assert.equal((await resumeNet(r, [B])).restored, 1); assert.ok(!blocked.has(B));
});
test('الدخول انرفض ← محاولة وحدة وبعدها نوقف (ما ينقفل الحساب)، واليدوي يشتغل', async () => {
  await pauseNet(r, dev(A), 15); await expire();
  loginFail = true; logins = 0;
  await recoverPauses(); await recoverPauses(); assert.equal(logins, 1);
  loginFail = false; assert.equal((await resumeNet(r, [A])).restored, 1); assert.deepEqual([...blocked], [OLD]);
});
