/** «إعداداتي الممتازة» — طلب حسن ١٢ ديسمبر: ما ينحفظ إلا الإعداد الممتاز اللي ثبت فعلاً. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { excellentWhy, gradeOf, pendingStep, addBest, dropSummary, cellMoved, HOLD_MS, PENDING_MAX_MS, MAX_SAVED, type BestPending } from '../src/utils/bestLocksCore';

const state = (summary: string) => ({ driver: 'fiberhome', summary, at: 0, data: { x: summary } });
const pend = (over: Partial<BestPending> = {}): BestPending => ({
  at: 0, label: 'تثبيت B3', state: state('4G: B3'),
  before: { rsrp: -95, sinr: 6, cap: 40 }, after: { rsrp: -86, sinr: 17, cap: 90, bw: 40, pci: '494' }, ...over,
});

test('ينحفظ لو الإشارة جيدة أو ممتازة (نفس حدود البطاقة) وما خرّب', () => {
  // ممتازة (RSRP ‎-80 وفوق)
  assert.match(excellentWhy({ rsrp: -95, sinr: 6 }, { rsrp: -78, sinr: 17 }) ?? '', /ممتازة/);
  // جيدة بدون تحسّن كبير ← ينحفظ (الشرط الجديد)
  assert.match(excellentWhy({ rsrp: -88, sinr: 15 }, { rsrp: -87, sinr: 16 }) ?? '', /جيدة/);
  // متوسطة (تحت ‎-90) ← لا
  assert.equal(excellentWhy({ rsrp: -100, sinr: 12 }, { rsrp: -93, sinr: 14 }), null);
  // «جيدة» بالقوة بس SINR تحت ١٠ (مثل MU5001 حسن: ‎-89 و 3.6) ← لا
  assert.equal(excellentWhy({ rsrp: -95, sinr: 3 }, { rsrp: -89, sinr: 3.6 }), null);
  // جيدة بس خرّبت النقاء عن قبل ← لا
  assert.equal(excellentWhy({ rsrp: -88, sinr: 22 }, { rsrp: -85, sinr: 14 }), null);
  // بدون قراءة قبل ← يكفي إنها جيدة
  assert.ok(excellentWhy(null, { rsrp: -82, sinr: 15 }));
  // بدون RSRP: النقاء ١٣ وفوق
  assert.ok(excellentWhy(null, { sinr: 14 }));
  assert.equal(gradeOf({ rsrp: -80, sinr: 10 }), 'excellent');
  assert.equal(gradeOf({ rsrp: -90 }), 'good');
  assert.equal(gradeOf({ rsrp: -91 }), null);
});

test('المرشّح: ينتظر ٣٠ دقيقة وبعدها ينحفظ لو ثبت', () => {
  const p = pend();
  assert.equal(pendingStep(p, { rsrp: -87, sinr: 16 }, true, '4G: B3', HOLD_MS - 1000).do, 'wait');
  const s = pendingStep(p, { rsrp: -87, sinr: 16 }, true, '4G: B3', HOLD_MS + 1000);
  assert.equal(s.do, 'save');
});

test('المرشّح ينشال: نزلت الإشارة / طاح النت / تغيّر الإعداد / قديم', () => {
  const p = pend();
  assert.equal(pendingStep(p, { rsrp: -87, sinr: 11 }, true, '4G: B3', 60_000).do, 'drop');
  assert.equal(pendingStep(p, { rsrp: -95, sinr: 16 }, true, '4G: B3', 60_000).do, 'drop');
  assert.equal(pendingStep(p, null, false, '4G: B3', 60_000).do, 'drop');
  assert.equal(pendingStep(p, { rsrp: -86, sinr: 17 }, true, '4G: B1+B3', 60_000).do, 'drop');
  assert.equal(pendingStep(p, { rsrp: -86, sinr: 17 }, true, '4G: B3', PENDING_MAX_MS + 1).do, 'drop');
  // ما فيه قراءة ← ننتظر
  assert.equal(pendingStep(p, null, true, undefined, HOLD_MS + 1).do, 'wait');
});

test('الحفظ: نفس الإعداد ينستبدل، الترتيب بالجودة، والحد ٥', () => {
  let list = addBest([], pend(), { rsrp: -86, sinr: 17, bw: 40 }, 1);
  list = addBest(list, pend(), { rsrp: -84, sinr: 19, bw: 40 }, 2);
  assert.equal(list.length, 1);
  assert.equal(list[0].held.sinr, 19);
  list = addBest(list, pend({ state: state('4G: B1+B3') }), { rsrp: -80, sinr: 24, bw: 60 }, 3);
  assert.equal(list[0].state.summary, '4G: B1+B3');
  assert.ok(list[0].tags.includes('speed') && list[0].tags.includes('game'));
  for (let i = 0; i < 8; i++) list = addBest(list, pend({ state: state(`x${i}`) }), { rsrp: -90, sinr: 11 + i, bw: 20 }, 10 + i);
  assert.equal(list.length, MAX_SAVED);
  assert.equal(list[0].state.summary, '4G: B1+B3');
});

test('الحارس رجّع الإعداد ← ينشال من الممتازة · الخلية تغيّرت', () => {
  const list = addBest([], pend(), { rsrp: -86, sinr: 17 }, 1);
  assert.equal(dropSummary(list, '4G: B3').length, 0);
  assert.equal(dropSummary(list, undefined).length, 1);
  assert.equal(cellMoved({ pci: '494' }, { pci: '251' }), true);
  assert.equal(cellMoved({ pci: '494' }, { pci: '494' }), false);
  assert.equal(cellMoved({}, { pci: '1' }), false);
});
