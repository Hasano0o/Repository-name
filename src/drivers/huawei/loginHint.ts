/**
 * 108006 بعد ما يكتمل إعداد الراوتر — صافي (tests/huaweiLoginHint.test.ts).
 *
 * ملفات add-error ١٩ ديسمبر (H155-381): راوتر على المصنع = firstlogin 0 وكلمة الملصق تدخل · راوتر مكتمل الإعداد = firstlogin 1
 * وكلمة الملصق ← 108006. صفحة الراوتر نفسها (login.js): firstlogin "0" ← تطلب كلمة جديدة.
 * والاسم الغلط ينرفض من challenge_login نفسه (٨:٤٢ ص، ٨:٠٥ ص) قبل الكلمة ← لو التحدي نجح فالاسم مو المشكلة.
 * كنا نقول «فيه حسابين — تأكد من الاسم» والعضو يدوّر على اسم ثاني ويحرق محاولاته.
 */
export function wrongPassHint(o: { username: string; challengeOk: boolean; firstlogin?: string | null }): { msg: string; nameOk: boolean } | null {
  const admin = o.username.trim().toLowerCase() === 'admin';
  if (!o.challengeOk) {
    return admin ? null : { nameOk: false, msg: 'الراوتر ما يعرف اسم المستخدم اللي كتبته (108006). رجّعه «admin» واكتب الكلمة اللي تدخل فيها صفحة الراوتر. جرّب مرة وحدة بس' };
  }
  if (!admin || o.firstlogin !== '1') return null;
  return { nameOk: true, msg: 'كلمة المرور غلط (108006)، واسم المستخدم admin صحيح. راوترك مكتمل إعداده من قبل، فغالباً كلمة الدخول انغيّرت وقتها وكلمة الملصق ما عاد تشتغل. اكتب الكلمة اللي انحطت وقت الإعداد (أنت أو الفني). جرّب مرة وحدة بس' };
}
