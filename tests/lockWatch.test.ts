/** «حارس التثبيت» — شكوى عضو ٢٨ نوفمبر: التثبيت ممتاز وقت الضبط، وبعد ساعات يثقل. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { watchVerdict, watchStep, watchSig, speedDropped, canTest, noteTest, SETTLE_MS, BAD_GAP_MS, SPEED_GAP_MS, type WatchState } from '../src/utils/lockWatchCore';

const base = { rsrp: -88, sinr: 18, pci: '214' };

test('حارس التثبيت: تذبذب عادي ما يعتبر أسوأ', () => {
  assert.equal(watchVerdict(base, { rsrp: -92, sinr: 14 }, true).kind, 'ok');
  assert.equal(watchVerdict(base, { rsrp: -91, sinr: 11 }, true).kind, 'ok');
});

const H = 3600_000;

test('حارس التثبيت: إشارة أو جودة أسوأ أو النت طاح', () => {
  assert.deepEqual(watchVerdict(base, { rsrp: -90, sinr: 6 }, true), { kind: 'worse', reason: 'البرج مزحوم أو عليه تداخل' });
  assert.deepEqual(watchVerdict(base, { rsrp: -99, sinr: 15 }, true), { kind: 'worse', reason: 'الإشارة ضعفت' });
  assert.equal(watchVerdict(base, null, false).kind, 'down');
  // ما فيه قراءة والنت شغال ← ما نحكم
  assert.equal(watchVerdict(base, null, true).kind, 'ok');
});

test('حارس التثبيت: برج مزحوم والإشارة قوية (RSRQ) — بس والبيت ما يحمّل', () => {
  const b = { ...base, rsrq: -8 };
  assert.deepEqual(watchVerdict(b, { rsrp: -88, sinr: 16, rsrq: -12 }, true), { kind: 'worse', reason: 'البرج مزحوم' });
  assert.equal(watchVerdict(b, { rsrp: -88, sinr: 16, rsrq: -12 }, true, false).kind, 'ok');
  assert.equal(watchVerdict(b, { rsrp: -88, sinr: 16, rsrq: -10 }, true).kind, 'ok');
});

test('حارس التثبيت: 5G لحالها تنقارن بـ5G، وما تنخلط مع 4G', () => {
  const sa = watchSig({ nrRsrp: -100, nrSinr: 3, nrRsrq: -14 });
  assert.equal(sa?.nr, true);
  assert.equal(watchVerdict({ rsrp: -85, sinr: 20, nr: true }, sa, true).kind, 'worse');
  assert.equal(watchVerdict(base, sa, true).kind, 'ok');
});

test('حارس التثبيت: السرعة نزلت ٣٠٪ أو أكثر بس', () => {
  assert.equal(speedDropped(80, 25), 'السرعة نزلت من 80 إلى 25 ميقا');
  assert.equal(speedDropped(80, 60), null);
  assert.equal(speedDropped(80, 120), null);
  assert.equal(speedDropped(3, 1.9), null); // فرق بسيط على خط بطيء
});

test('حارس التثبيت: ٣ فحوصات سيئة ← قياس السرعة، مو إرجاع على طول', () => {
  const now = 10_000_000_000;
  const worse = { kind: 'worse' as const, reason: 'x' };
  const sp = { ...base, mbps: 80 };
  const run = (w: WatchState, n: number, gap = BAD_GAP_MS) => {
    let st = watchStep(w, worse, now, 'd1', 'S');
    for (let i = 1; i < n; i++) st = watchStep((st as any).state, worse, now + i * gap, 'd1', 'S');
    return st;
  };
  const w: WatchState = { at: now - SETTLE_MS - 1, label: 'ثبّت B3', base: sp, prev: null };
  assert.equal(watchStep({ ...w, at: now - 60_000, bad: 9 }, worse, now, 'd1', 'S').do, 'none'); // أول ٢٠ دقيقة
  assert.equal(run(w, 2).do, 'none');
  assert.equal(run(w, 3).do, 'speed');
  // فتح التطبيق ٥ مرات بدقيقة = فحص واحد
  assert.equal(run(w, 5, 10_000).do, 'none');
  // ما نعرف السرعة وقت التثبيت ← ما نلمس إعداده
  assert.equal(run({ ...w, base }, 6).do, 'none');
  // فحص زين يصفّر العدّاد
  assert.equal((watchStep({ ...w, bad: 2, downs: 1 }, { kind: 'ok' }, now, 'd1', 'S') as any).state.bad, 0);
});

test('حارس التثبيت: النت طاح ← فحصين ويرجّع بدون قياس سرعة، ومرتين باليوم', () => {
  const now = 10_000_000_000;
  const down = { kind: 'down' as const, reason: 'x' };
  const w: WatchState = { at: now - SETTLE_MS - 1, label: 'x', base, prev: null, day: 'd1' };
  const a = watchStep({ ...w, bad: 2 }, down, now, 'd1', 'S');
  assert.equal(a.do, 'none');
  assert.equal(watchStep((a as any).state, down, now, 'd1', 'S').do, 'act');
  assert.equal(watchStep({ ...w, downs: 5, acts: 2 }, down, now, 'd1', 'S').do, 'none');
  assert.equal(watchStep({ ...w, downs: 5, acts: 2, day: 'd0' }, down, now, 'd1', 'S').do, 'act');
});

test('حارس التثبيت: اختبار السرعة كل ساعتين و٣ باليوم', () => {
  let w: WatchState = { at: 0, label: 'x', base, prev: null };
  const t = 1e12;
  for (let i = 0; i < 3; i++) { assert.ok(canTest(w, t + i * 2 * H, 'd')); w = noteTest(w, t + i * 2 * H, 'd'); }
  assert.equal(canTest(w, t + 20 * H, 'd'), false);
  assert.ok(canTest(w, t + 20 * H, 'd2'));
  assert.equal(canTest(noteTest(w, t, 'd2'), t + SPEED_GAP_MS - 1, 'd2'), false);
});

test('حارس التثبيت: العضو غيّر الإعداد بنفسه ← ننسى بدون ما نلمس شي', () => {
  const w: WatchState = { at: 0, label: 'x', base, prev: null, applied: '4G: B3' };
  assert.equal(watchStep(w, { kind: 'worse', reason: 'x' }, 1e12, 'd', '4G: تلقائي').do, 'forget');
});
