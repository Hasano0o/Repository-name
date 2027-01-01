/**
 * هواوي H168-383 «5G CPE Ultra 6» — خاص بهالموديل بس (ما يمس أي هواوي ثاني).
 *
 * أخطاء add-login ١٦–٣٠ نوفمبر (٣٠ خطأ، أغلبها آيفون): «مستخدم مخصص» ← challenge_login نفسه يرد 108006
 * قبل ما نرسل الكلمة أصلاً، ومع ٢–٣ محاولات 108007 (قفل). نفس الراوتر دخل عادي باسم admin (تقرير 1130-061945).
 * كود صفحة الراوتر نفسه (main.js، ملف add-error 1130-0721):
 *   d.hasTwoAccountFlag || d.isSupportUserName || (g.userName = "admin")
 * يعني لو الراوتر حساب واحد (accounts_number ≠ 2) وخانة اسم المستخدم مطفية (module-switch loginusername_enable ≠ 1)
 * الصفحة ترسل admin دايماً — أي اسم ثاني يكتبه العضو مرفوض. نسوي نفس الشي.
 */
export function isH168(deviceName?: string | null): boolean {
  return /H168/i.test(deviceName ?? '');
}

/*
 * ١ يناير ٢٠٢٧ (add-login 0101-191102): module-switch في H168 ما فيه loginusername_enable أصلاً، فكنا نحسبها «ما نعرف»
 * ونرسل الاسم الغلط. الصفحة: isSupportUserName = "1" === loginusername_enable ← الغايبة مطفية (index.ts يمرّرها '').
 */
/**
 * موديلات شفنا كود صفحتها: `hasTwoAccountFlag || isSupportUserName || (userName = "admin")`.
 * H155-383: main.js من ملف عضو ٢٨ ديسمبر (كتب اسم من عنده ← 108006 ثم قفل، ومثله ٣ أعضاء بنفس اليوم).
 */
export function pageForcesAdmin(deviceName?: string | null): boolean {
  return isH168(deviceName) || /H155-383/i.test(deviceName ?? '');
}

/**
 * اسم المستخدم اللي ترسله صفحة الراوتر. null = خلّ اللي كتبه العضو (الراوتر فيه حسابين أو خانة الاسم مفعّلة،
 * أو ما قدرنا نقرا الإعداد — ما نخمّن).
 */
export function h168LoginUser(username: string, accountsNumber?: string | null, loginUsernameEnable?: string | null): string | null {
  const u = (username ?? '').trim();
  if (!u || u.toLowerCase() === 'admin') return null;
  if (accountsNumber === '2') return null;
  if (loginUsernameEnable == null || loginUsernameEnable === '1') return null;
  return 'admin';
}
