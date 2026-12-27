import { test } from 'node:test';
import assert from 'node:assert/strict';
declare const require: any;
const Module = require('module');
const orig = Module._load;
let seen = 0;
const stubs: Record<string, unknown> = {
  'react-native': { AppState: { currentState: 'active' } }, '../store/sessions': { withSession: async () => null, isRouterBusy: () => false },
  '../utils/nrprobe': { trafficBurst: async () => 0 }, '../store/caGuard': { noteCaSeen: async () => { seen++; } }, './diag': { diag() {} },
};
Module._load = function (q: string, ...r: unknown[]) { return q in stubs ? stubs[q] : orig.call(this, q, ...r); };
const { noteCarriers, getWoke, onWoke } = require('../src/services/caWake');
const c = (tech: string, band: number, role: string): any => ({ tech, band, role });

test('ثانوي شفناه وقت التحميل يبقى معروض، ونومه بعدها ما يمسحه', () => {
  let told = 0; const off = onWoke(() => { told++; });
  assert.equal(noteCarriers('a', [c('LTE', 3, 'PCC')]), false);
  assert.equal(getWoke('a'), null);
  assert.equal(noteCarriers('a', [c('LTE', 3, 'PCC'), c('LTE', 20, 'SCC')]), true);
  assert.deepEqual(getWoke('a').carriers.map((x: any) => x.band), [3, 20]);
  assert.equal(noteCarriers('a', [c('LTE', 3, 'PCC')]), false);
  assert.equal(getWoke('a').carriers.length, 2);
  off(); assert.equal(told, 1); assert.equal(seen, 1);
});
test('4G + 5G بدون ثانوي زيادة مو دمج · أساسي جديد يبدّل القديم · أقل على نفس الأساسي ما ينزّل', () => {
  assert.equal(noteCarriers('b', [c('LTE', 3, 'PCC'), c('NR', 78, 'SCC')]), false);
  noteCarriers('b', [c('LTE', 3, 'PCC'), c('LTE', 20, 'SCC'), c('LTE', 1, 'SCC')]);
  noteCarriers('b', [c('LTE', 3, 'PCC'), c('LTE', 1, 'SCC')]);
  assert.equal(getWoke('b').carriers.length, 3);
  noteCarriers('b', [c('LTE', 20, 'PCC'), c('LTE', 3, 'SCC')]);
  assert.equal(getWoke('b').carriers[0].band, 20);
});
test('تثبيت جديد يمسح قراءة الدمج القديمة', () => {
  const { forgetWoke } = require('../src/services/caWake');
  noteCarriers('c', [c('LTE', 3, 'PCC'), c('LTE', 20, 'SCC')]);
  forgetWoke('c');
  assert.equal(getWoke('c'), null);
});
