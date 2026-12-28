/** أسماء الأجهزة المتصلة اللي يكتبها العضو */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setNick, nickOf, shownName, parseNicks, cleanNick, macKey, NICK_MAX, nameToSave, startName } from '../src/utils/devNames';

test('الماك: حروف كبيرة وشرطة ← نقطتين، فنفس الجهاز يتطابق من أي راوتر', () => {
  assert.equal(macKey('aa-bb-cc-dd-ee-ff'), 'AA:BB:CC:DD:EE:FF');
  const n = setNick({}, 'aa:bb:cc:dd:ee:ff', { name: 'جوال أبوي' });
  assert.equal(nickOf(n, 'AA-BB-CC-DD-EE-FF')?.name, 'جوال أبوي');
});

test('الاسم المعروض: اسم العضو أول، بعده اسم الراوتر، بعده الآي بي', () => {
  const n = setNick({}, '11:22:33:44:55:66', { name: '  تلفزيون   الصالة \n' });
  assert.equal(shownName(n, { mac: '11:22:33:44:55:66', name: 'android-123' }), 'تلفزيون الصالة');
  assert.equal(shownName(n, { mac: '00:00:00:00:00:01', name: 'Xiaomi' }), 'Xiaomi');
  assert.equal(shownName(n, { mac: '00:00:00:00:00:01', ip: '192.168.8.75' }), '192.168.8.75');
  assert.equal(shownName(n, { mac: '00:00:00:00:00:01', ip: '1.1.1.1' }, 'جهاز غير معروف'), 'جهاز غير معروف');
});

test('اسم فاضي وبدون أيقونة ← يرجع الأصلي (ينحذف)، والأيقونة لحالها تنحفظ', () => {
  let n = setNick({}, 'AA:AA:AA:AA:AA:AA', { name: 'x', icon: '🎮' });
  n = setNick(n, 'AA:AA:AA:AA:AA:AA', { name: '  ', icon: '🎮' });
  assert.deepEqual(n['AA:AA:AA:AA:AA:AA'], { icon: '🎮' });
  n = setNick(n, 'AA:AA:AA:AA:AA:AA', null);
  assert.equal(n['AA:AA:AA:AA:AA:AA'], undefined);
  assert.deepEqual(setNick({}, 'BB:BB:BB:BB:BB:BB', { icon: 'xx' }), {});
});

test('الطول محدود والتخزين التالف ما يطيّح', () => {
  assert.equal(cleanNick('أ'.repeat(80)).length, NICK_MAX);
  assert.deepEqual(parseNicks('{bad'), {});
  assert.deepEqual(parseNicks('[1]'), {});
  assert.deepEqual(parseNicks(JSON.stringify({ 'aa:bb:cc:dd:ee:ff': { name: 'لابتوب' }, x: 5 })), { 'AA:BB:CC:DD:EE:FF': { name: 'لابتوب' } });
});

test('خانة الاسم تبدأ بالاسم الحالي، واللي ما تغيّر ما ينحفظ', () => {
  assert.equal(startName(undefined, 'HONOR-X5b-Plus'), 'HONOR-X5b-Plus');
  assert.equal(startName({ name: 'جوال أبوي' }, 'HONOR-X5b-Plus'), 'جوال أبوي');
  assert.equal(startName({ icon: '📱' }, 'HONOR-X5b-Plus'), 'HONOR-X5b-Plus');
  assert.equal(startName(undefined, undefined), '');
  assert.equal(nameToSave('HONOR X5b Plus', 'HONOR-X5b-Plus'), 'HONOR X5b Plus');
  assert.equal(nameToSave('HONOR-X5b-Plus ', 'HONOR-X5b-Plus'), undefined);
  assert.equal(nameToSave('', 'HONOR-X5b-Plus'), undefined);
  const long = 'x'.repeat(60);
  assert.equal(nameToSave(startName(undefined, long), long), undefined, 'اسم طويل انقص للعرض بس');
});
