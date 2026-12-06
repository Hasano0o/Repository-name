/** «فيه تحديث في المتجر» — ٦ ديسمبر */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storeAsk, storeLinks, ASK_EVERY_MS } from '../src/utils/storeUpdateCore';

const cfg = { android: { latest: 17, min: 0 }, ios: { latest: 14 } };

test('storeAsk: يطلع بس لو بناء الجوال أقل من اللي بالمتجر', () => {
  assert.equal(storeAsk(cfg, 'android', 17, null, 0), null);
  assert.equal(storeAsk(cfg, 'android', 18, null, 0), null);
  const a = storeAsk(cfg, 'android', '14', null, 0)!;
  assert.equal(a.force, false);
  assert.equal(a.latest, 17);
  assert.ok(a.title.length > 0 && a.body.length > 0);
  assert.equal(storeAsk(cfg, 'ios', 13, null, 0)!.latest, 14);
});

test('storeAsk: بدون إعداد / رقم مجهول / طافي / ويب ← لا شي', () => {
  assert.equal(storeAsk(null, 'android', 14, null, 0), null);
  assert.equal(storeAsk(cfg, 'android', null, null, 0), null);
  assert.equal(storeAsk(cfg, 'android', 'abc', null, 0), null);
  assert.equal(storeAsk({ ...cfg, on: false }, 'android', 14, null, 0), null);
  assert.equal(storeAsk(cfg, 'web', 14, null, 0), null);
  assert.equal(storeAsk({ ios: { latest: 14 } }, 'android', 14, null, 0), null);
});

test('storeAsk: مرة باليوم — وإجباري يطلع دايماً', () => {
  const seen = { latest: 17, at: 1000 };
  assert.equal(storeAsk(cfg, 'android', 14, seen, 1000 + 3600_000), null);
  assert.ok(storeAsk(cfg, 'android', 14, seen, 1000 + ASK_EVERY_MS + 1));
  assert.ok(storeAsk(cfg, 'android', 14, { latest: 16, at: 1000 }, 2000), 'نسخة أحدث نزلت ← يطلع على طول');
  const f = storeAsk({ android: { latest: 17, min: 15 } }, 'android', 14, seen, 2000)!;
  assert.equal(f.force, true);
});

test('storeAsk: نص المطوّر والملاحظات', () => {
  const a = storeAsk({ ...cfg, title: 'ويدجت جديد', body: 'حدّث', notes: ['أ', '', 5 as any, 'ب'] }, 'android', 14, null, 0)!;
  assert.equal(a.title, 'ويدجت جديد');
  assert.deepEqual(a.notes, ['أ', 'ب']);
});

test('storeLinks', () => {
  assert.match(storeLinks('android')[0], /^market:\/\/details\?id=com\.hasan\.bandly$/);
  assert.match(storeLinks('ios')[1], /apps\.apple\.com\/app\/id6819877993/);
});
