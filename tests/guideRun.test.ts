import { test } from 'node:test';
import assert from 'node:assert/strict';

// محرك الخطوات بمحاكاة: نتأكد إن الإرجاع التلقائي يصير فعلاً (مو كلام)
const Module = require('module');
const orig = Module._load;
let online: (boolean | Error)[] = [], rep: any = {}, calls: string[] = [], freeOk = true;
const next = () => { const v = online.length > 1 ? online.shift()! : online[0]; if (v instanceof Error) throw v; return v; };
Module._load = function (req: string, parent: any, ...rest: unknown[]) {
  if (/assistant[\\/]guideRun/.test(parent?.filename ?? '')) {
    if (/store\/sessions$/.test(req)) return { withSession: async (_r: any, f: any) => f({ isConnected: async () => next() }) };
    if (/drivers\/registry$/.test(req)) return { driverById: () => ({ reboot() {}, setBand() {} }) };
    if (/drivers\/demo$/.test(req)) return { isDemoHost: () => true };
    if (/utils\/safeLock$/.test(req)) return { freeRelease: async () => { calls.push('free'); return freeOk; } };
    if (/utils\/latency$/.test(req)) return { measureWifi: async () => null };
    if (/\.\/autopilot$/.test(req)) return {
      choiceFromPlan: (_p: any, on: any) => on, measureNow: async () => ({ rsrp: -90 }), scanPlan: async () => { throw new Error('x'); },
      runAutopilot: async (_r: any, o: any) => { calls.push('run:' + Object.keys(o.choice).filter(k => o.choice[k])); return rep; },
      revertPilot: async () => { calls.push('revert'); return 'رجع'; },
    };
  }
  return orig.call(this, req, parent, ...rest);
};
const { runPilotStep, startGuide, remeasure } = require('../src/assistant/guideRun');
const R: any = { id: 'a', host: 'h', driverId: 'x' };
const run = (cancel = false) => runPilotStep(R, 'tower', { items: [] }, {}, () => {}, () => cancel);
const mk = (st: string, extra: any = {}) => ({ steps: [{ key: 'tower', status: st, note: 'ملاحظة' }, { key: 'final', status: 'ok' }], changed: st === 'ok' ? ['برج'] : [], ...extra });
const reset = (o: any[], r: any) => { online = o; rep = r; calls = []; freeOk = true; };

test('نجحت ← تحسّن، وبدون أي إرجاع، والخطوة تجرّب البرج بس', async () => {
  reset([true], mk('ok', { before: { rsrp: -110 }, after: { rsrp: -95 } }));
  const o = await run();
  assert.equal(o.status, 'better'); assert.equal(o.rows.length, 1); assert.deepEqual(calls, ['run:tower']);
});
test('صار أسوأ ← يرجّع إعداده لحاله وما يقول تحسّن', async () => {
  reset([true], mk('ok', { worse: 'البنق' }));
  const o = await run();
  assert.equal(o.status, 'same'); assert.deepEqual(calls, ['run:tower', 'revert']);
});
test('طاحت الإشارة ← يرجّعها لحاله، ولو ما رجعت يقولها بصراحة', async () => {
  reset([false], mk('fail'));
  assert.equal((await run()).status, 'same'); assert.deepEqual(calls, ['run:tower', 'free']);
  reset([false], mk('fail')); freeOk = false;
  const o = await run();
  assert.equal(o.status, 'fail'); assert.ok(o.text.some((t: string) => /ما رجعت/.test(t)));
});
test('الراوتر ما يرد ← ما نرسل له فك تثبيت (ممكن الجوال طلع من الواي فاي)', async () => {
  reset([new Error('net')], mk('same')); assert.equal((await run()).status, 'fail'); assert.deepEqual(calls, ['run:tower']);
  assert.equal((await remeasure(R)).link, 'away');
  assert.deepEqual([(await startGuide(R, 'weak', () => {})).why], ['away']);
});
test('راوتر بدون شريحة ← ما نقول «النت مقطوع» ولا نطلب إعادة تشغيل (زيكسل EX3301-T0)', async () => {
  reset([null], {});
  const s = await startGuide(R, 'slow', () => {});
  assert.equal(s.ok, false); assert.ok(/ما فيه شريحة/.test(s.msg)); assert.deepEqual(calls, []);
});
test('بلا شبكة ← نبدأ بـ «رجّع الإشارة» مهما كانت الشكوى، بدون أي كتابة', async () => {
  reset([false], {});
  const s = await startGuide(R, 'slow', () => {});
  assert.equal(s.guide.problem, 'dead'); assert.equal(s.guide.steps[0].kind, 'free'); assert.deepEqual(calls, []);
});
