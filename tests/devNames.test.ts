/** أسماء الأجهزة المتصلة اللي يكتبها العضو */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setNick, nickOf, shownName, parseNicks, cleanNick, macKey, NICK_MAX, nameToSave, startName, exportNames, importNames, mergeNames, namesFileName } from '../src/utils/devNames';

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

test('نسخة الأسماء: حفظ ← استعادة ترجّع نفس الأسماء والأيقونات، ومعها الماك والآي بي', () => {
  let n = setNick({}, 'aa-bb-cc-dd-ee-ff', { name: 'جوال أبوي', icon: '📱' });
  n = setNick(n, '11:22:33:44:55:66', { icon: '📺' });
  const raw = exportNames(n, [{ mac: 'aa:bb:cc:dd:ee:ff', ip: '192.168.8.20' }], new Date(2026, 11, 28, 9, 5));
  const f = JSON.parse(raw);
  assert.deepEqual(f.devices[0], { mac: 'AA:BB:CC:DD:EE:FF', name: 'جوال أبوي', icon: '📱', ip: '192.168.8.20' });
  assert.deepEqual(importNames(raw), n);
  assert.deepEqual(importNames('\uFEFF' + raw), n);
  assert.equal(namesFileName(new Date(2026, 11, 28, 9, 5)), 'Bandly-names-2026-12-28-0905.json');
});

test('نسخة الأسماء: ملف ثاني ينرفض، والسجلات الخربانة تنتجاهل', () => {
  for (const bad of ['', 'هلا', '[]', 'null', '{"a":1}', '{"type":"bandly-device-names"}']) assert.equal(importNames(bad), null);
  const got = importNames(JSON.stringify({ type: 'bandly-device-names', devices: [null, 5, { mac: '__proto__', name: 'x' }, { mac: 'AA:BB:CC:DD:EE:01', name: 7 }, { mac: 'AA:BB:CC:DD:EE:02', name: 'ع'.repeat(99), icon: '💣' }] }));
  assert.deepEqual(Object.keys(got!), ['AA:BB:CC:DD:EE:02']);
  assert.equal(got!['AA:BB:CC:DD:EE:02'].name!.length, NICK_MAX);
  assert.equal(got!['AA:BB:CC:DD:EE:02'].icon, undefined);
});

test('الاستعادة تضيف وتبدّل، وما تمسح اسم مو في النسخة', () => {
  const m = mergeNames({ A: { name: '١' }, B: { name: '٢' }, C: { name: '٣' } }, { B: { name: 'جديد' }, C: { name: '٣' }, D: { name: '٤' } });
  assert.deepEqual([m.added, m.changed, m.same], [1, 1, 1]);
  assert.deepEqual(m.next, { A: { name: '١' }, B: { name: 'جديد' }, C: { name: '٣' }, D: { name: '٤' } });
});
