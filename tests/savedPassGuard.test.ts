import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wasRejected, noteRejected, forgetRejected, saysWrongPassword, REJECT_MS } from '../src/utils/savedPassGuard';

test('الكلمة المرفوضة ما تنعاد نص ساعة، وكلمة ثانية تمر', () => {
  noteRejected('oppo', 'http://192.168.0.1/', 'admin', 'x', 'كلمة المرور غلط — باقي 3 محاولات قبل ما يقفل الدخول', 1000);
  assert.equal(wasRejected('oppo', '192.168.0.1', 'admin', 'x', 2000), true);
  assert.equal(wasRejected('oppo', '192.168.0.1', 'admin', 'y', 2000), false);
  assert.equal(wasRejected('oppo', '192.168.0.1', 'admin', 'x', 1000 + REJECT_MS), false);
  forgetRejected('192.168.0.1');
  assert.equal(wasRejected('oppo', '192.168.0.1', 'admin', 'x', 2000), false);
});
test('القفل والانقطاع مو رفض للكلمة', () => {
  for (const m of ['الراوتر قفل الدخول بعد محاولات غلط — انتظر شوي وجرّب', 'الراوتر ما رد — تأكد إنك متصل بشبكته', 'انتهت المهلة']) assert.equal(saysWrongPassword(m), false, m);
  for (const m of ['اسم المستخدم أو كلمة المرور غلط', 'كلمة المرور غلط (المحاولة 1)', 'كلمة المرور أو اسم المستخدم غلط']) assert.equal(saysWrongPassword(m), true, m);
});
test('درايفر عنده حمايته ما نتدخل فيه', () => {
  noteRejected('huawei-lte', '192.168.8.1', 'admin', 'x', 'كلمة المرور غلط', 1);
  assert.equal(wasRejected('huawei-lte', '192.168.8.1', 'admin', 'x', 2), false);
});
