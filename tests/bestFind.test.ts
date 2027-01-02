/** «لقينا لك تردد ممتاز» (١٩ ديسمبر) — نقترح اللي شفناه ثابت وقوي بس. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addSeen, pickBest, lockArgs, isUnlocked, lockOffer, comboKey, SEEN_MAX_MS, type Seen } from '../src/utils/bestFindCore';
import { addBest, type BestPending } from '../src/utils/bestLocksCore';

const MIN = 60_000;
const A = { lte: [3], nr: [78] };
const B = { lte: [20], nr: [] };
const good = { rsrp: -78, sinr: 20, bw: 100 };
const feed = (l: Seen[], s: typeof A | typeof B, sig: object, times: number[]) => times.reduce((x, t) => addSeen(x, s, sig, t * MIN), l);
const cfg = (o = {}) => ({ supported: [1, 3, 20], locked: [], nrSupported: [78], nrLocked: [], mode: '00', modes: [], ...o }) as any;

test('ما نقترح قبل ٣ قراءات على ١٠ دقايق', () => {
  const k = comboKey(A);
  assert.equal(k, 'B3 + n78');
  assert.equal(pickBest(feed([], A, good, [0, 5]), k, good, {}, 5 * MIN), null);
  assert.equal(pickBest(feed([], A, good, [0, 2, 4]), k, good, {}, 4 * MIN), null);
  assert.equal(pickBest(feed([], A, good, [0, 5, 10]), k, good, {}, 10 * MIN)?.grade, 'excellent');
});

test('ضعيف الحين / مرفوض قريب / فيه أقوى منه ← ما نقترح', () => {
  const l = feed(feed([], A, good, [0, 5, 10]), B, { rsrp: -88, sinr: 12, bw: 10 }, [11, 16, 22]);
  assert.equal(pickBest(l, 'B20', { rsrp: -88, sinr: 12 }, {}, 22 * MIN), null);
  assert.ok(pickBest(l, 'B3 + n78', good, {}, 22 * MIN));
  assert.equal(pickBest(l, 'B3 + n78', { rsrp: -101, sinr: 2 }, {}, 22 * MIN), null);
  assert.equal(pickBest(l, 'B3 + n78', good, { 'B3 + n78': 99 * MIN }, 22 * MIN), null);
  assert.equal(addSeen(l, B, good, 22 * MIN + SEEN_MAX_MS).some(x => x.key === 'B3 + n78'), false);
});

test('وش نكتب: بس اللي الراوتر يقبله وما يطفي 5G', () => {
  assert.deepEqual(lockArgs(A, cfg()), { lte: [3], nr: [78] });
  assert.deepEqual(lockArgs(A, cfg({ nrLockable: false })), { lte: [3], nr: undefined });
  assert.equal(lockArgs(A, cfg({ lteLockKills5g: true })), null);
  assert.equal(lockArgs({ lte: [7], nr: [] }, cfg()), null);
  assert.deepEqual(lockArgs({ lte: [], nr: [78] }, cfg()), { lte: 'keep', nr: [78] });
  assert.ok(isUnlocked(cfg()));
  assert.ok(!isUnlocked(cfg({ locked: [3] })));
  assert.ok(!isUnlocked(cfg({ lockKinds: { lte: 'cell', nr: 'none' } })));
});

test('المكان: يبقى لو انحفظ نفس الإعداد مرة ثانية، واللي له مكان ما ينحذف بالحد', () => {
  const p = (s: string, place?: string): BestPending => ({ at: 0, label: s, state: { driver: 'zte', summary: s, at: 0, data: {} }, before: {}, after: {}, place });
  let l = addBest([], p('4G: B20', 'الدوام'), { rsrp: -90, sinr: 10, bw: 10 }, 1);
  l = addBest(l, p('4G: B20'), { rsrp: -90, sinr: 10, bw: 10 }, 2);
  assert.equal(l[0].place, 'الدوام');
  for (let i = 0; i < 7; i++) l = addBest(l, p(`x${i}`), { rsrp: -75, sinr: 22, bw: 100 }, 3 + i);
  assert.equal(l.length, 6);
  assert.ok(l.some(b => b.place === 'الدوام'));
});

test('«احفظ» والراوتر تلقائي: نعرض اللي هو عليه، والاسم = اللي ينكتب فعلاً', () => {
  assert.deepEqual(lockOffer({ lte: [3, 1], nr: [78] }, cfg()), { key: 'B1 + B3 + n78', lte: [1, 3], nr: [78] });
  assert.deepEqual(lockOffer(A, cfg({ nrLockable: false })), { key: 'B3', lte: [3], nr: [] });
  assert.deepEqual(lockOffer({ lte: [], nr: [78] }, cfg()), { key: 'n78', lte: [], nr: [78] });
  assert.equal(lockOffer(A, cfg({ lteLockKills5g: true })), null);
  assert.equal(lockOffer({ lte: [], nr: [] }, cfg()), null);
});
