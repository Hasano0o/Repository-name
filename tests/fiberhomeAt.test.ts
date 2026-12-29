/** حارس أوامر AT لفايبر هوم (v2extra.fhAtGuard): قراءة التعريف مسموحة، وأوامر هوية الجهاز ممنوعة. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fhAtGuard } from '../src/drivers/fiberhome/v2extra';

test('fhAtGuard: يمرّر أوامر التعريف القرائية', () => {
  for (const c of ['ATI', 'AT+CGMI', 'AT+CGMM', 'AT+CGMR', 'at+cgmm']) {
    assert.equal(fhAtGuard(c), c.trim());
  }
  assert.equal(fhAtGuard('  ATI  '), 'ATI');
});

test('fhAtGuard: يمنع أوامر IMEI/السيريال/ضبط المصنع', () => {
  for (const c of ['AT+EGMR=1,7,"123456789012345"', 'AT^NV=...', 'AT+CGSN=1', 'AT FACTORY RESET', 'ATZ IMEI']) {
    assert.throws(() => fhAtGuard(c), /ممنوع/);
  }
});

test('fhAtGuard: يرفض ما لا يبدأ بـ AT أو الأطول من 128', () => {
  assert.throws(() => fhAtGuard('CGMM'), /يبدأ بـ AT/);
  assert.throws(() => fhAtGuard('AT' + 'X'.repeat(200)), /أطول/);
});

import { fhPccValues } from '../src/drivers/fiberhome/v2extra';

test('fhPccValues: يقبل ARFCN و PCI الصحيحة', () => {
  assert.deepEqual(fhPccValues('2', 633984, 1), { tech: '2', arfcn: '633984', pci: '1' });
  assert.deepEqual(fhPccValues('1', '1850', ''), { tech: '1', arfcn: '1850', pci: '' });
  assert.deepEqual(fhPccValues(undefined, 100, undefined), { tech: '2', arfcn: '100', pci: '' });
});

test('fhPccValues: يرفض القيم خارج المدى والتقنية الغلط', () => {
  assert.throws(() => fhPccValues('3', 100, 1), /التقنية/);
  assert.throws(() => fhPccValues('2', 900000, 1), /ARFCN/);
  assert.throws(() => fhPccValues('2', -1, 1), /ARFCN/);
  assert.throws(() => fhPccValues('2', 100, 3000), /PCI/);
});
