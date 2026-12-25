/** إحصائية «وش المفتوح في صفحة المطوّر» (٢٦ ديسمبر) — سطر واحد بعد الدخول، بدون IMEI/سيريال وبدون طلبات زيادة */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hwDevKeys, hwDevLine } from '../src/drivers/huawei/devStat';

declare const require: any;
declare const process: any;
const Module = require('module');
const origLoad = Module._load;
const stats: string[][] = [];
Module._load = function (req: string, ...rest: unknown[]) {
  if (req === 'react-native') return { Platform: { OS: 'android', select: (o: any) => o.android ?? o.default } };
  if (req === 'expo-crypto') return { getRandomBytes: (n: number) => Uint8Array.from(require('crypto').randomBytes(n)) };
  if (req === '@react-native-async-storage/async-storage') return { __esModule: true, default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } };
  if (/services\/errors$/.test(req)) return { reportStat: (...a: string[]) => { stats.push(a); }, reportError() {} };
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;

const SW = '<response><developermode_enable>1</developermode_enable><lockband_enable>1</lockband_enable><net_mode_enable>0</net_mode_enable><packet_capture_enable>1</packet_capture_enable><other>1</other></response>';

test('مفاتيح المطوّر: المفتوح بس', () => {
  assert.deepEqual(hwDevKeys(SW), ['developermode', 'lockband', 'packet_capture']);
  assert.deepEqual(hwDevKeys(''), []);
});

test('السطر: المشغّل ٥–٦ أرقام بس', () => {
  assert.equal(hwDevLine('H155-383', '11.0', '42001', ['lockband'], 'open'), 'H155-383 · 11.0 · 42001 · مفتوح: lockband · الدخول: open');
  assert.ok(!hwDevLine('H155', '1', '420010123456789', [], '').includes('420010123456789'));
});

test('الدرايفر: ينتظر نتيجة دخول المطوّر، وما يكرر، وما يرسل IMEI', () => {
  const { HuaweiDriver } = require('../src/drivers/huawei/index');
  const d = new HuaweiDriver() as any;
  d.devNote('device/information', '<response><DeviceName>H155-383</DeviceName><SoftwareVersion>11.0.5</SoftwareVersion><Imei>861234567890123</Imei><SerialNumber>SER123</SerialNumber></response>');
  d.devNote('net/current-plmn', '<response><Numeric>42001</Numeric></response>');
  assert.equal(stats.length, 0, 'ما قرينا صفحة المطوّر بعد');
  d.devKeys = hwDevKeys(SW); d.devLockband = true; d.devStat();
  assert.equal(stats.length, 0, 'ننتظر نتيجة الدخول');
  d.devLogin = 'open'; d.devStat(); d.devStat();
  assert.equal(stats.length, 1);
  assert.equal(stats[0][0], 'hw-dev');
  assert.ok(!/861234567890123|SER123/.test(stats[0].join(' ')));
});
