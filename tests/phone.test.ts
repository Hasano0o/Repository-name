import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normPhone } from '../src/utils/phone';

test('جوال: السعودي بكل كتاباته', () => {
  for (const v of ['0512345678', '512345678', '966512345678', '+966512345678', '00966512345678', '٠٥١٢٣٤٥٦٧٨', '05 1234 5678', '+966 0512345678']) assert.equal(normPhone(v), '0512345678', v);
});
test('جوال: باقي الدول بمفتاح الدولة', () => {
  assert.equal(normPhone('218910000000'), '+218910000000');
  assert.equal(normPhone('00218910000000'), '+218910000000');
  assert.equal(normPhone('+20 100 000 0000'), '+201000000000');
  assert.equal(normPhone('97430000000'), '+97430000000');
  assert.equal(normPhone('+905000000000'), '+905000000000');
});
test('جوال: الناقص والمحلي بدون مفتاح ينرفض', () => {
  for (const v of ['', '0910000000', '01000000000', '05123', '9661234567', '96651234567', '1234567890', 'abc']) assert.equal(normPhone(v), null, v);
});
