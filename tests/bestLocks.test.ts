/** «إعداداتي الممتازة» — طلب حسن ١٢ ديسمبر: ما ينحفظ إلا الإعداد الممتاز اللي ثبت فعلاً. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { huaweiSummary } from '../src/drivers/huawei/lockState';
import { excellentWhy, gradeOf, pendingStep, addBest, dropSummary, cellMoved, HOLD_MS, BAD_MS, PENDING_MAX_MS, isAutoSummary, netAuto, labelOf, MAX_SAVED, type BestPending } from '../src/utils/bestLocksCore';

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

test('المرشّح: ينتظر ١٠ دقايق وبعدها ينحفظ لو ثبت', () => {
  const p = pend();
  assert.equal(pendingStep(p, { rsrp: -87, sinr: 16 }, true, '4G: B3', HOLD_MS - 1000).do, 'wait');
  const s = pendingStep(p, { rsrp: -87, sinr: 16 }, true, '4G: B3', HOLD_MS + 1000);
  assert.equal(s.do, 'save');
});

test('المرشّح: قراءة سيئة وحدة ما تشيله، فحصين بينهم ١٠ دقايق تشيله', () => {
  const p = pend();
  const weak = { rsrp: -97, sinr: 16 };
  assert.deepEqual(pendingStep(p, weak, true, '4G: B3', 60_000), { do: 'wait', badAt: 60_000 });
  assert.equal(pendingStep({ ...p, badAt: 60_000 }, weak, true, '4G: B3', 120_000).do, 'wait');
  assert.equal(pendingStep({ ...p, badAt: 60_000 }, weak, true, '4G: B3', 60_000 + BAD_MS).do, 'drop');
  assert.equal(pendingStep({ ...p, badAt: 60_000 }, null, false, '4G: B3', 60_000 + BAD_MS).do, 'drop');
  // رجعت ← ينمسح badAt
  assert.deepEqual(pendingStep({ ...p, badAt: 60_000 }, { rsrp: -86, sinr: 17 }, true, '4G: B3', 120_000), { do: 'wait' });
  // نزلت بس لسا ممتازة (تقرير ZTE ١٩ ديسمبر: ‎-64 ← ‎-73) ← ينحفظ
  assert.equal(pendingStep(pend({ after: { rsrp: -64, sinr: 17 } }), { rsrp: -73, sinr: 15 }, true, '4G: B3', HOLD_MS + 1).do, 'save');
});

test('المرشّح: تغيّر الإعداد ← ينشال · رجع للتطبيق بعد يوم ← ينحفظ', () => {
  const p = pend();
  const ok = { rsrp: -86, sinr: 17 };
  assert.equal(pendingStep(p, ok, true, '4G: B1+B3', 60_000).do, 'drop');
  assert.equal(pendingStep(p, ok, true, '4G: B3', 24 * 3600_000).do, 'save');
  assert.equal(pendingStep(p, ok, true, '4G: B3', PENDING_MAX_MS + 1).do, 'drop');
  assert.equal(pendingStep(p, null, true, undefined, HOLD_MS + 1).do, 'wait');
});

test('كله تلقائي ما ينحفظ · اسم الإعداد المثبّت من قبل', () => {
  assert.ok(isAutoSummary('الشبكة: تلقائي'));
  assert.ok(isAutoSummary('4G: تلقائي · 5G: تلقائي · الشبكة: 4G + 5G'));
  assert.ok(isAutoSummary('4G: B1+B3+B5+B7+B8+B20+B28+B38+B40 · 5G: تلقائي · الشبكة: تلقائي'));
  assert.ok(!isAutoSummary('الشبكة: 4G فقط'));
  assert.ok(!isAutoSummary('4G: B3 · 5G: تلقائي · الشبكة: تلقائي'));
  assert.equal(labelOf('4G: B3 · 5G: n78 · الشبكة: تلقائي'), 'B3 + n78');
  // ٢١ ديسمبر: ZTE عدّد ٨ ترددات (أقل من ٩) وانحفظ — netAuto مع ترددات غير مقفولة يمسكه
  assert.ok(netAuto('4G: B1+B3+B7+B8+B20+B28+B40+B41 · 5G: n40+n41+n78 · الشبكة: تلقائي'));
  assert.ok(netAuto('4G: B3'));
  assert.ok(!netAuto('4G: B1+B3 · الشبكة: 4G فقط'));
});

test('هواوي القديم (بدون lock-freq): الملخص يبيّن ترددات LTEBand', () => {
  const st = (m: string) => huaweiSummary({ netMode: [['NetworkMode', '03'], ['LTEBand', m]], lockFreq: null });
  assert.equal(st('80040'), '4G: B7+B20 · الشبكة: 4G فقط');
  assert.equal(st('7FFFFFFFFFFFFFFF'), '4G: تلقائي · الشبكة: 4G فقط');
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
