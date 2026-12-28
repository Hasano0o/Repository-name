import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyOnReturn, canAuto, safeToReload } from '../src/utils/autoUpdate';

const ok = { path: '/', busy: false, typing: false, triedId: null, id: 'u2' };
test('يتطبّق لحاله في الرئيسية وصفحة الراوتر، ومو في شاشات الكتابة والقياس', () => {
  for (const p of ['/', '/router/abc', '/settings', '/features/abc']) assert.equal(safeToReload(p), true, p);
  for (const p of ['/add-router', '/setup', '/speed/a', '/ping/a', '/gameboost/a', '/aim/a', '/bands/a', '/record', '/router/a/x']) assert.equal(safeToReload(p), false, p);
});
test('ما يقاطع عملية أو كتابة، ونفس التحديث مرة وحدة بس (ما ندخل في حلقة)', () => {
  assert.equal(canAuto(ok), true);
  assert.equal(canAuto({ ...ok, busy: true }), false);
  assert.equal(canAuto({ ...ok, typing: true }), false);
  assert.equal(canAuto({ ...ok, triedId: 'u2' }), false);
  assert.equal(canAuto({ ...ok, triedId: 'u1' }), true);
  assert.equal(canAuto({ ...ok, id: null }), false);
});
test('الرجوع للتطبيق: بعد ٣٠ ث بس', () => {
  assert.equal(applyOnReturn(ok, 31_000), true);
  assert.equal(applyOnReturn(ok, 10_000), false);
  assert.equal(applyOnReturn({ ...ok, path: '/add-router' }, 99_000), false);
});
