/**
 * هواوي H168-383 «5G CPE Ultra 6» — أخطاء add-login ١٦–٣٠ نوفمبر: «مستخدم مخصص» ← challenge_login يرد 108006 ثم قفل 108007.
 * صفحة الراوتر (main.js): لو حساب واحد وخانة الاسم مطفية ← ترسل admin دايماً. نفس القرار هنا — للموديل هذا بس.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isH168, h168LoginUser, pageForcesAdmin } from '../src/drivers/huawei/h168';
import { identifyHuawei, MODELS } from '../src/drivers/models';

test('isH168: الموديل بس', () => {
  assert.equal(isH168('H168-383'), true);
  assert.equal(isH168('5G CPE Ultra 6 H168-383'), true);
  assert.equal(isH168('H158-381'), false);
  assert.equal(isH168('H155-383'), false);
  assert.equal(isH168(undefined), false);
});

test('حساب واحد + خانة الاسم مطفية ← admin مثل الصفحة', () => {
  assert.equal(h168LoginUser('Hassan', '1', '0'), 'admin');
  assert.equal(h168LoginUser('0562294460', undefined, '0'), 'admin');
});

test('ما نغيّر: admin أصلاً · حسابين · خانة الاسم مفعّلة · ما قرينا الإعداد', () => {
  assert.equal(h168LoginUser('admin', '1', '0'), null);
  assert.equal(h168LoginUser('ADMIN', '1', '0'), null);
  assert.equal(h168LoginUser('user', '2', '0'), null);
  assert.equal(h168LoginUser('user', '1', '1'), null);
  assert.equal(h168LoginUser('user', '1', undefined), null);
  assert.equal(h168LoginUser('', '1', '0'), null);
  // module-switch انقرا والخانة غايبة منه (H168 فعلياً) = مطفية
  assert.equal(h168LoginUser('Hassan', '1', ''), 'admin');
});

test('ملف الموديل: H168 لحاله وH158 ما تغيّر', () => {
  assert.equal(identifyHuawei('H168-383').id, MODELS.h168.id);
  assert.equal(identifyHuawei('H158-381').id, MODELS.h158.id);
  assert.equal(identifyHuawei('H155-383').id, 'huawei-h155-383');
});

test('admin ثابت: H168 و H155-383 بس (شفنا كود صفحتهم)', () => {
  for (const m of ['H168-383', 'H155-383']) assert.equal(pageForcesAdmin(m), true);
  for (const m of ['H155-381', 'H155-382', 'H158-381', 'E5785Lh-92a', undefined]) assert.equal(pageForcesAdmin(m), false);
});
