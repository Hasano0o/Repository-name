/** H155-381 (١٩ ديسمبر): كلمة الملصق بعد ما اكتمل الإعداد ← الكلمة هي الغلط مو الاسم */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wrongPassHint } from '../src/drivers/huawei/loginHint';

test('هواوي 108006: إعداد مكتمل وadmin مقبول ← الكلمة انغيّرت، والاسم صحيح', () => {
  const h = wrongPassHint({ username: 'admin', challengeOk: true, firstlogin: '1' });
  assert.equal(h?.nameOk, true);
  assert.match(h!.msg, /108006/);
  assert.match(h!.msg, /وقت الإعداد/);
});
test('هواوي 108006: الاسم ينرفض من التحدي ← رجّعه admin', () => {
  assert.match(wrongPassHint({ username: 'user', challengeOk: false, firstlogin: '1' })!.msg, /admin/);
  assert.equal(wrongPassHint({ username: 'admin', challengeOk: false, firstlogin: '1' }), null);
});
test('هواوي 108006: ما نعرف ← الرسالة القديمة', () => {
  assert.equal(wrongPassHint({ username: 'admin', challengeOk: true, firstlogin: '0' }), null);
  assert.equal(wrongPassHint({ username: 'admin', challengeOk: true, firstlogin: undefined }), null);
  assert.equal(wrongPassHint({ username: 'user', challengeOk: true, firstlogin: '1' }), null);
});
