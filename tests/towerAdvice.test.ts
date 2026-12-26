import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
const Module = require('module');
const origLoad = Module._load;
Module._load = function (req: string, ...rest: unknown[]) {
  if (req === '@react-native-async-storage/async-storage') return { __esModule: true, default: { getItem: async () => null, setItem: async () => {} } };
  if (req === '../ui/theme') return { isDark: false };
  return origLoad.call(this, req, ...rest);
};
const { towerAdvice, badCells } = require('../src/utils/towerAdvice') as typeof import('../src/utils/towerAdvice');
const { groupTowers } = require('../src/utils/towers') as typeof import('../src/utils/towers');

const NOW = 1_800_000_000_000;
const c = (kind: string, pci: string, rsrp: number, sinr?: number, rsrq = -9, x: any = {}) => ({ kind, tech: 'LTE', band: 3, arfcn: '1300', pci, rsrp, rsrq, sinr, ...x });
const run = (cells: any[], x: any = {}) => {
  const g = groupTowers(cells, new Set());
  return towerAdvice({
    primary: g.find(t => t.role === 'primary'), others: g.filter(t => !t.inUse), orphanLocks: [], canPin: true, canScan: true, canBands: true,
    pingOf: () => undefined, nrAvailable: false, nrActive: false, trials: [], now: NOW, ...x,
  });
};
const trial = (key: string, verdict: string, ago = 1000): any => ({ key, label: '', at: NOW - ago, verdict });

test('ما فيه برج أساسي ← ما نقول شي', () => assert.equal(run([c('neighbor', '2', -90)]), null));

test('إشارة زينة وما فيه أحسن ← لا تغيّر شي، بدون زر', () => {
  const a = run([c('serving', '1', -80, 20), c('neighbor', '2', -100, 5)])!;
  assert.equal(run([c('serving', '1', undefined as any)]), null, 'بدون قراءة ما نحكم');
  assert.equal(a.tone, 'ok'); assert.equal(a.action, undefined);
});

test('خلية أحسن: يجرّبها · ما يقدر يثبّت ← توجيه · جربناها وكانت أسوأ ← ما نعيدها · التجربة قديمة ← نرجع نقترح', () => {
  const cells = [c('serving', '1', -100, 8), c('neighbor', '2', -78, 20)];
  assert.deepEqual(run(cells)!.action, { kind: 'lock', key: 'LTE:2', label: 'جرّبها بأمان' });
  assert.equal(run(cells, { canPin: false })!.action!.kind, 'aim');
  assert.equal(run(cells, { trials: [trial('cell:LTE:2:1300', 'worse')] })!.tone, 'ok');
  assert.equal(run(cells, { trials: [trial('cell:LTE:2:1300', 'worse', 8 * 86_400_000)] })!.action!.kind, 'lock');
});

test('آخر تجربة هي اللي تحكم', () => {
  assert.equal(badCells([trial('cell:LTE:2:1', 'better', 10), trial('cell:LTE:2:1', 'worse', 999)], NOW).size, 0);
  assert.deepEqual([...badCells([trial('cell:NR:9:1', 'noconn'), trial('band:3', 'worse')], NOW)], ['NR:9']);
});

test('القياس الفعلي يغلب قوة الإشارة — ولازم يكون من آخر يوم', () => {
  const cells = [c('serving', '1', -80, 20), c('neighbor', '2', -95, 10)];
  const p = (at: number) => (g: any) => (g.pci === '1' ? { ping: 60, score: 50, at } : { ping: 30, score: 80, at }) as any;
  assert.deepEqual(run(cells, { pingOf: p(NOW - 1000) })!.action, { kind: 'lock', key: 'LTE:2', label: 'جرّبها' });
  assert.equal(run(cells, { pingOf: p(NOW - 2 * 86_400_000) })!.tone, 'ok');
});

test('ضعيفة / مشوّشة / مزحومة / 5G نايم', () => {
  assert.match(run([c('serving', '1', -113, 3)])!.title, /ضعيفة/);
  assert.match(run([c('serving', '1', -80, 1)])!.title, /تشويش/);
  const busy = [c('serving', '1', -80, 18)];
  assert.equal(run(busy, { load: 0.9 })!.action!.kind, 'scan');
  assert.equal(run(busy, { load: 0.9, canScan: false })!.action!.kind, 'bands');
  assert.equal(run(busy, { load: 0.9, canScan: false, canBands: false })!.action, undefined);
  assert.equal(run(busy, { load: 0.2, nrAvailable: true })!.action!.kind, 'nr');
  assert.equal(run(busy, { nrAvailable: true, nrActive: true })!.tone, 'ok');
});

test('مثبّت على خلية مختفية ← فك · تثبيت 5G والأساسي 4G ← ما نزعجه (5G ينام)', () => {
  const cells = [c('serving', '1', -80, 20)];
  assert.equal(run(cells, { orphanLocks: [{ pci: '7', tech: 'LTE' }] })!.action!.kind, 'unlock');
  assert.equal(run(cells, { orphanLocks: [{ pci: '7', tech: 'NR' }] })!.tone, 'ok');
});
