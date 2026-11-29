/**
 * التجوال المحلي (سؤال حسن ٢٩ نوفمبر): شريحة زين على برج stc والعكس — نكشفها ونقولها للعضو.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideRoaming, plmnOf, opOf, roamingLine } from '../src/utils/roaming';

test('PLMN: الخانة الوحدة تنحشى', () => {
  assert.equal(plmnOf('420', '4'), '42004');
  assert.equal(plmnOf(420, '01'), '42001');
  assert.equal(plmnOf('', '1'), undefined);
});

test('الشركة من الرمز أو الاسم', () => {
  assert.equal(opOf('420040123456789'), 'zain');
  assert.equal(opOf('42003'), 'mobily');
  assert.equal(opOf('STC'), 'stc');
  assert.equal(opOf('Zain KSA'), 'zain');
  assert.equal(opOf('Vodafone'), null);
});

test('شريحة زين على شبكة stc ← تجوال محلي حتى لو العلامة ما قالت', () => {
  const r = decideRoaming({ home: '420041234567890', serving: '42001', flag: false });
  assert.deepEqual(r, { roaming: true, scope: 'national', homeOp: 'zain', servingOp: 'stc' });
  assert.match(roamingLine(r)!.title, /زين.*stc/);
});

test('نفس الشركة ← مو تجوال حتى لو العلامة غلط', () => {
  assert.equal(decideRoaming({ home: '42003999', serving: 'Mobily', flag: true })!.roaming, false);
});

test('بدون IMSI: العلامة + شبكة سعودية ← محلي', () => {
  const r = decideRoaming({ flag: true, serving: 'STC' });
  assert.equal(r!.roaming, true);
  assert.equal(r!.scope, 'national');
});

test('دولي من الراوتر', () => {
  const r = decideRoaming({ flag: true, scope: 'international', serving: 'Omantel' });
  assert.match(roamingLine(r)!.title, /دولي/);
});

test('ما نعرف شي ← null وبدون بانر', () => {
  assert.equal(decideRoaming({}), null);
  assert.equal(roamingLine(null), null);
  assert.equal(roamingLine({ roaming: false }), null);
});
