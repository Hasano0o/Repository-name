import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judgeFup, cvOf, usualMbps } from '../src/utils/fupCore';
import { fupFacts, fupText } from '../src/utils/fupReport';
import { peakMbps, windowRates } from '../src/utils/speedCore';

const T = 1_800_000_000_000, H = 3600_000;
const flat = (v: number) => [v, v * 1.02, v * 0.98, v, v * 1.01, v];
const wavy = (v: number) => [v * 0.4, v * 1.6, v, v * 0.5, v * 1.5, v];
const past = [90, 80, 85, 20];
const base = { now: T, log: [] as any[], past, expected: 200 };

test('تقييد السرعة: طبيعي / زحمة / إشارة / جهاز ثاني', () => {
  assert.equal(judgeFup({ ...base, down: 70, rates: flat(70) }).verdict, 'clear');
  assert.equal(judgeFup({ ...base, down: 8, rates: wavy(8) }).verdict, 'busy');
  assert.equal(judgeFup({ ...base, down: 4, rates: flat(4), expected: 5 }).verdict, 'signal');
  assert.equal(judgeFup({ ...base, down: 5, rates: flat(5), othersMbps: 40 }).verdict, 'home');
  assert.equal(judgeFup({ ...base, down: 35, rates: flat(35) }).verdict, 'unsure');
});
test('تقييد السرعة: «غالباً» بس لو تكرر نفس الرقم بعد ٣ ساعات', () => {
  const i = { ...base, down: 5, rates: flat(5) };
  assert.equal(judgeFup(i).verdict, 'maybe');
  const l = (h: number, down: number, f = true) => ({ at: T - h * H, down, cv: 0.02, flat: f, verdict: 'maybe' as const });
  assert.equal(judgeFup({ ...i, log: [l(1, 5)] }).verdict, 'maybe');
  assert.equal(judgeFup({ ...i, log: [l(5, 9)] }).verdict, 'maybe');
  assert.equal(judgeFup({ ...i, log: [l(5, 5, false)] }).verdict, 'maybe');
  assert.equal(judgeFup({ ...i, log: [l(5, 5.3)] }).verdict, 'likely');
});
test('تقييد السرعة: بدون مرجع ما نتهم الشركة', () => {
  assert.equal(judgeFup({ now: T, log: [], past: [], down: 3, rates: flat(3) }).verdict, 'unsure');
  assert.equal(judgeFup({ now: T, log: [], past: [], down: 60, rates: flat(60) }).verdict, 'clear');
  assert.equal(usualMbps([10, 20]), undefined);
  assert.equal(cvOf([1, 1]), 1, 'قياس قصير ما ينحسب ثابت');
});
test('windowRates: سرعة كل ثانية بدون الناقصة', () => {
  const w = windowRates([{ t0: 0, t1: 5500, bytes: 5500 * 125 }], 0, 2000);
  assert.deepEqual(w.map(x => Math.round(x * 10) / 10), [1, 1, 1]);
});

test('تقييد السرعة: ما نقول «زحمة» من رقم الإشارة النظري — نحتاج ٣ قياسات', () => {
  const none = { now: T, log: [] as any[], past: [] as number[], expected: 900 };
  // حالة حسن ١٩ ديسمبر: المتوسط ~49 والقمة 146
  const v = judgeFup({ ...none, down: 60, avg: 49, peak: 146, rates: [30, 80, 25, 70, 35, 54] });
  assert.equal(v.verdict, 'swing');
  assert.match(v.title, /ما فيه علامة تقييد/);
  assert.equal(judgeFup({ ...none, down: 40, avg: 33, peak: 45, rates: wavy(33) }).verdict, 'unsure');
  assert.equal(judgeFup({ ...none, past: [300, 310], down: 40, avg: 33, peak: 45, rates: wavy(33) }).verdict, 'unsure');
  assert.equal(judgeFup({ ...none, past: [300, 310, 320], down: 40, avg: 33, peak: 45, rates: wavy(33) }).verdict, 'busy');
});
test('تقييد السرعة: دفعة سريعة بالبداية ثم سقف ثابت = مو «متذبذبة»', () => {
  assert.equal(judgeFup({ ...base, down: 5, avg: 5, peak: 60, rates: flat(5) }).verdict, 'maybe');
  const b = judgeFup({ now: T, log: [], past: [], expected: 900, down: 80, avg: 50, peak: 146, rates: [120, 70, 31, 30, 29, 30] });
  assert.equal(b.verdict, 'unsure');
  assert.match(b.title, /ثم نزلت وثبتت/);
});
test('تقييد السرعة: القمة بعيدة عن المعتاد ← زحمة', () => {
  assert.equal(judgeFup({ ...base, down: 12, avg: 8, peak: 16, rates: wavy(8) }).verdict, 'busy');
  assert.equal(judgeFup({ ...base, down: 18, avg: 14, peak: 70, rates: wavy(14) }).verdict, 'swing');
});
test('القمة والمتوسط: نهاية الاتصالات ما تنحسب نزول', () => {
  const c = [{ t0: 0, t1: 4000, bytes: 4000 * 1250 }, { t0: 0, t1: 6000, bytes: 6000 * 1250 }]; // 20 ثم 10 بعد ما يقف الأول
  assert.deepEqual(windowRates(c, 0, 2000, 4000).map(Math.round), [20, 20]);
  assert.equal(Math.round(peakMbps(c, 0, 4000)), 20);
  assert.equal(peakMbps([], 0), 0);
});
test('وضع الخط والتقرير: اللي ما نعرفه ما ينعرض', () => {
  assert.deepEqual(fupFacts({}), []);
  const f = fupFacts({ carrier: 'زين', sig: { band: 'B3', rsrp: -95, sinr: 8, nrBand: '78', nrRsrp: -88, nrSinr: 14 }, todayBytes: 3.2e9, todayEst: true });
  assert.deepEqual(f.map(x => x.v), ['زين', '5G n78 + 4G B3', '-88 dBm · SINR 14', '≈ 3.20 GB']);
  const t = fupText({ at: T, title: 'ما فيه علامة تقييد', avg: 49.2, peak: 146, facts: f });
  assert.match(t, /المتوسط: 49 Mbps\nأعلى سرعة: 146 Mbps\nالشركة: زين/);
  assert.equal(t.includes('المعتاد'), false);
});
