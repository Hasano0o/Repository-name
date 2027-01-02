/** «مقاطع وبيت» (ولّف على كيفك): الثبات يغلب القوة، وما نغيّر إعداد العضو بدون فرق واضح */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeReady, homeScore, worthSwitch } from '../src/utils/homeTune';
import { matchIntent } from '../src/assistant/core';

const row = (o: object = {}): any => ({
  tech: 'LTE', band: 3, status: 'done', rsrpMin: -92, rsrpMax: -90, rsrpAvg: -91, sinrMin: 11, sinrMax: 13, sinrAvg: 12,
  disconnectCount: 0, totalSamples: 8, onlinePct: 100, pciChanges: 0, durationMs: 20000, samples: [],
  latency: { median: 60, min: 50, jitter: 6, lossPct: 0, samples: 20 }, ...o,
});

test('ثابت وأضعف يغلب قوي يتذبذب', () => {
  const shaky = row({ rsrpMin: -85, rsrpMax: -70, rsrpAvg: -75, sinrMin: 8, sinrMax: 26, sinrAvg: 20, latency: { median: 40, min: 30, jitter: 45, lossPct: 5, samples: 19 } });
  assert.ok(homeScore(row()) > homeScore(shaky));
});
test('القطعات وتغيّر البرج وانقطاع النت ينزّلون الدرجة', () => {
  const ok = homeScore(row());
  assert.ok(homeScore(row({ disconnectCount: 2, onlinePct: 75 })) < ok - 0.15);
  assert.ok(homeScore(row({ pciChanges: 2 })) < ok);
  assert.ok(homeScore(row({ latency: { median: 0, min: 0, jitter: 0, lossPct: 100, samples: 0 } })) < ok - 0.3);
  assert.equal(homeScore(row({ status: 'failed' })), 0);
});
test('قراءات ناقصة ← رقم بين ٠ و١ مو NaN', () => {
  const s = homeScore(row({ rsrpMin: undefined, rsrpMax: undefined, rsrpAvg: undefined, sinrMin: undefined, sinrMax: undefined, sinrAvg: undefined, latency: undefined }));
  assert.ok(s > 0 && s < 1);
});
test('ما نغيّر إلا بفرق واضح', () => {
  assert.equal(worthSwitch(0.82, 0.8), false);
  assert.equal(worthSwitch(0.9, 0.8), true);
  assert.equal(worthSwitch(0.5, undefined), true);
});
test('التجربة: جوال المطوّر وعلى ZTE وهواوي بس لين التعميم', () => {
  assert.equal(homeReady('zte', true, false), true);
  assert.equal(homeReady('huawei-lte', true, false), true);
  assert.equal(homeReady('zte', false, false), false);
  assert.equal(homeReady('zyxel', true, false), false);
  assert.equal(homeReady('zyxel', false, true), true);
});
test('المساعد يعرف الاسم الجديد بالشدة وبدونها', () => {
  for (const t of ['ولّف على كيفك', 'ولف على كيفي', 'أفضل إعداد']) assert.equal(matchIntent(t)?.action, 'open_finder', t);
});
