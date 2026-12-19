/** «حارس الدمج» — أعضاء ٥ ديسمبر: «الدمج نايم وما يشتغل إلا إذا فتحت التطبيق». */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { caDecide, caAfterBurst, caAfterFix, BURST_GAP, FIX_GAP, MAX_BURSTS, type CaGuardState, type CaObs } from '../src/utils/caGuardCore';

const T = 1_800_000_000_000;
const obs = (o: Partial<CaObs> = {}): CaObs => ({ scc: 0, online: true, busy: false, canReconnect: true, hold: false, ...o });
const D = '2027-1-15';

test('حارس الدمج: فيه دمج ← يسجّل وبس', () => {
  const r = caDecide({}, obs({ scc: 2 }), T, D, 'auto');
  assert.equal(r.do, 'none');
  assert.equal(r.state.seenAt, T);
  assert.equal(r.state.maxScc, 2);
});

test('حارس الدمج: راوتر ما دمج من قبل ← ما نحرق باقة', () => {
  assert.equal(caDecide({}, obs(), T, D, 'auto').do, 'none');
  assert.equal(caDecide({ seenAt: T - 15 * 86_400_000 }, obs(), T, D, 'auto').do, 'none');
});

test('حارس الدمج: طافي / النت طايح ← لا شي', () => {
  assert.equal(caDecide({ seenAt: T - 1000 }, obs(), T, D, 'off').do, 'none');
  assert.equal(caDecide({ seenAt: T - 1000 }, obs({ online: false }), T, D, 'auto').do, 'none');
});

test('حارس الدمج: نايم والبيت خامل ← تحميل خفيف، وبينهم ٢٥ دقيقة', () => {
  const r = caDecide({ seenAt: T - 3600_000 }, obs(), T, D, 'auto');
  assert.equal(r.do, 'burst');
  assert.equal(caDecide(r.state, obs(), T + BURST_GAP - 1, D, 'auto').do, 'none');
  assert.equal(caDecide(r.state, obs(), T + BURST_GAP, D, 'auto').do, 'burst');
});

test('حارس الدمج: حد التحميلات باليوم، ويتصفّر يوم جديد', () => {
  const s: CaGuardState = { seenAt: T - 1000, day: D, bursts: MAX_BURSTS };
  assert.equal(caDecide(s, obs(), T, D, 'auto').do, 'none');
  assert.equal(caDecide(s, obs(), T, '2027-1-16', 'auto').do, 'burst');
});

test('حارس الدمج: التحميل رجّعه ← نوم عادي، العدّاد يتصفّر', () => {
  const s = caAfterBurst({ seenAt: T - 1000, stuck: 1 }, 1, T);
  assert.equal(s.stuck, 0);
  assert.equal(s.seenAt, T);
});

test('حارس الدمج: التحميل فشل مرتين ← تلقائي يعيد الاتصال، خفيف ينبّه مرة', () => {
  let s: CaGuardState = { seenAt: T - 3600_000 };
  s = caAfterBurst(caDecide(s, obs(), T, D, 'auto').state, 0, T);
  s = caAfterBurst(caDecide(s, obs(), T + BURST_GAP, D, 'auto').state, 0, T + BURST_GAP);
  const a = caDecide(s, obs(), T + 2 * BURST_GAP, D, 'auto');
  assert.equal(a.do, 'reconnect');
  assert.equal(a.state.stuck, 0);
  const l = caDecide(s, obs(), T + 2 * BURST_GAP, D, 'light');
  assert.equal(l.do, 'warn');
  assert.equal(caDecide({ ...l.state, stuck: 2 }, obs(), T + 2 * BURST_GAP + FIX_GAP, D, 'light').do, 'none');
});

test('حارس الدمج: البيت يحمّل والدمج طافي فحصين ← عالق (بدون تحميل منّا)', () => {
  let r = caDecide({ seenAt: T - 3600_000 }, obs({ busy: true }), T, D, 'auto');
  assert.equal(r.do, 'none');
  r = caDecide(r.state, obs({ busy: true }), T + 900_000, D, 'auto');
  assert.equal(r.do, 'reconnect');
});

test('حارس الدمج: «ثبّت للعب» أو ما فيه إعادة اتصال ← تنبيه بدل القطع', () => {
  const s: CaGuardState = { seenAt: T - 1000, stuck: 2 };
  assert.equal(caDecide(s, obs({ hold: true }), T, D, 'auto').do, 'warn');
  assert.equal(caDecide(s, obs({ canReconnect: false }), T, D, 'auto').do, 'warn');
});

test('حارس الدمج: إعادة الاتصال مرتين باليوم بالكثير وبينهم ٣ ساعات', () => {
  const s: CaGuardState = { seenAt: T - 1000, stuck: 2, day: D, fixes: 1, fixAt: T - FIX_GAP + 60_000 };
  assert.ok(caDecide(s, obs(), T, D, 'auto').do !== 'reconnect');
  assert.equal(caDecide({ ...s, fixAt: T - FIX_GAP }, obs(), T, D, 'auto').do, 'reconnect');
  assert.ok(caDecide({ ...s, fixes: 2, fixAt: T - FIX_GAP }, obs(), T, D, 'auto').do !== 'reconnect');
});

test('حارس الدمج: بعد إعادة الاتصال رجع ← يتسجّل', () => {
  assert.equal(caAfterFix({ seenAt: 1 }, 2, T).seenAt, T);
  assert.equal(caAfterFix({ seenAt: 1 }, 0, T).seenAt, 1);
});

test('حارس الدمج: مع 5G (NSA) ← تحميل خفيف بس، ما نقطع النت ولا ننبّه', () => {
  const s: CaGuardState = { seenAt: T - 1000, stuck: 5 };
  assert.equal(caDecide(s, obs({ nsa: true }), T, D, 'auto').do, 'burst');
  assert.equal(caDecide(s, obs({ nsa: true, busy: true }), T, D, 'auto').do, 'none');
  assert.equal(caDecide(s, obs({ nsa: true }), T, D, 'light').do, 'burst');
  assert.equal(caDecide(s, obs(), T, D, 'auto').do, 'reconnect');
});
