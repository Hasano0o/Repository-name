import { test } from 'node:test';
import assert from 'node:assert/strict';
import { foreignPlmn, OP_DEFAULT, opKey } from '../src/utils/operatorCore';

test('السعودية مثل قبل (اسم أو رمز، وأي منطقة غير الكويت)', () => {
  assert.deepEqual(['Zain KSA', 'STC', 'Mobily', '42001', 'الاتصالات السعودية', 'زين'].map(n => opKey(n, undefined, 'Asia/Riyadh')), ['zain', 'stc', 'mobily', 'stc', 'stc', 'zain']);
  assert.equal(opKey('zain'), 'zain'); assert.equal(opKey('zain', '', 'Africa/Cairo'), 'zain'); assert.equal(opKey(''), null);
});
test('الكويت: الرمز أول، وإلا الاسم، وإلا منطقة الجوال', () => {
  assert.deepEqual(['41902', '41903', '41904'].map(p => opKey('x', p, 'Asia/Riyadh')), ['zain-kw', 'ooredoo-kw', 'stc-kw']);
  assert.equal(opKey('zain KW'), 'zain-kw'); assert.equal(opKey('Ooredoo', undefined, 'Asia/Kuwait'), 'ooredoo-kw'); assert.equal(opKey('stc', undefined, 'Asia/Kuwait'), 'stc-kw');
  // شريحة سعودية بجوال في الكويت، والعكس ← الرمز يحكم
  assert.equal(opKey('Zain KSA', undefined, 'Asia/Kuwait'), 'zain'); assert.equal(opKey('zain', '42004', 'Asia/Kuwait'), 'zain');
  assert.equal(opKey('Ooredoo'), null);
});
test('زين العراق (41820) ← ما نعرض قائمة السعودية', () => {
  assert.equal(opKey('Zain', '41820'), null); assert.equal(foreignPlmn('41820'), true); assert.equal(foreignPlmn('41902'), false); assert.equal(foreignPlmn(undefined), false);
});
test('ترددات الكويت من قائمة العضو كلها موجودة', () => {
  const has = (k: keyof typeof OP_DEFAULT, l: number[], n: number[]) => assert.ok(l.every(b => OP_DEFAULT[k].lte.includes(b)) && n.every(b => OP_DEFAULT[k].nr.includes(b)), k);
  has('ooredoo-kw', [1, 3, 8, 20, 40], [40, 78, 3, 8, 1, 20]); has('stc-kw', [1, 3, 8, 28, 38], [41, 78, 3, 8, 1, 20]); has('zain-kw', [1, 3, 8, 20, 38], [41, 78, 3, 8, 1, 20]);
});
test('السودان: الرمز، والاسم مع الدولة أو توقيت الخرطوم — وزين السعودية ما تتغيّر', () => {
  assert.deepEqual(['63401', '63402', '63405', '63407'].map(p => opKey('x', p, 'Asia/Riyadh')), ['zain-sd', 'mtn-sd', 'canar-sd', 'sudani-sd']);
  assert.deepEqual(['Zain', 'MTN', 'Sudani', 'Canar', 'زين'].map(n => opKey(n, undefined, 'Africa/Khartoum')), ['zain-sd', 'mtn-sd', 'sudani-sd', 'canar-sd', 'zain-sd']);
  assert.equal(opKey('Zain SUDAN'), 'zain-sd'); assert.equal(opKey('MTN Sudan'), 'mtn-sd'); assert.equal(opKey('Zain', '42004', 'Africa/Khartoum'), 'zain');
  assert.equal(opKey('63404', '63404', 'Africa/Khartoum'), null, 'رمز ما نعرفه ← كل الترددات');
  assert.equal(opKey('zain', undefined, 'Asia/Riyadh'), 'zain'); assert.equal(opKey('MTN'), null);
  for (const k of ['zain-sd', 'mtn-sd', 'sudani-sd', 'canar-sd'] as const) assert.ok([3, 40].every(b => OP_DEFAULT[k].lte.includes(b)), k);
  assert.ok(OP_DEFAULT['sudani-sd'].lte.includes(20));
});
