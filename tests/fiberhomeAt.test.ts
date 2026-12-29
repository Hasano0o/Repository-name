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
