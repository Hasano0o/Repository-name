/**
 * «حط كلمة دخول جديدة» من التطبيق (٢٧ ديسمبر، قرار حسن) — H155-381/382/383 بس. صافي (tests/huaweiNewPass.test.ts).
 * من كود صفحة الراوتر نفسه (smallModifyPwd / modifyPassword، نفسه في الثلاثة):
 *   POST /api/user/password_scram · form «;enc» (RSA) · <username><currentpassword><newpassword> كلها مرمّزة بـ xss()
 *   أخطاؤه: 108008 / 125002 الكلمة الحالية ما انقبلت · 108012 الجديدة نفس القديمة.
 * الجديدة حروف وأرقام بس (أشد من شرط الصفحة): ما فيه فرق ترميز ممكن يحفظ كلمة غير اللي كتبها العضو.
 */
export const NEW_PASS_MODELS = /^(HUAWEI\s+)?H155-38[123]$/i;

/** xss() في main.js حق الراوتر — مو esc العادي (كلمات المصنع فيها أقواس مثل «Aa(a[A9=») */
export function hwXss(s: string): string {
  const m: Record<string, string> = { '&': '&amp;', "'": '&#39;', '"': '&quot;', '<': '&lt;', '>': '&gt;', '/': '&#x2F;', '(': '&#40;', ')': '&#41;' };
  return s.replace(/[&'"<>/()]/g, c => m[c]);
}
export function newPassBody(user: string, cur: string, next: string): string {
  return `<username>${hwXss(user)}</username><currentpassword>${hwXss(cur)}</currentpassword><newpassword>${hwXss(next)}</newpassword>`;
}
/** null = تمام · غيره رسالة للعضو */
export function newPassProblem(next: string, cur: string): string | null {
  if (!/^[A-Za-z0-9]*$/.test(next)) return 'حروف إنجليزية وأرقام بس، بدون مسافات ولا رموز';
  if (next.length < 8) return '٨ خانات على الأقل';
  if (next.length > 31) return 'طويلة، خلها أقل من ٣٢ خانة';
  if (!/[a-z]/.test(next) || !/[A-Z]/.test(next) || !/[0-9]/.test(next)) return 'لازم فيها حرف صغير وحرف كبير ورقم';
  if (next === cur) return 'نفس الكلمة الحالية، اختر غيرها';
  return null;
}
/** الموديل والحالة يسمحون؟ كلمة الدخول = كلمة الواي فاي ← لا (التغيير ممكن يفصل كل الأجهزة) */
export function canSetNewPass(model: string | undefined, state: string): boolean {
  return NEW_PASS_MODELS.test((model ?? '').trim()) && !/<wifipwdsamewithwebpwd>\s*1\s*</i.test(state);
}

interface LoginDriver { login(h: string, u: string, p: string, o?: { fresh?: boolean }): Promise<void>; newPassOnce?: string }
export type NewPassResult =
  /** password = الكلمة اللي الراوتر عليها الحين · logged = الدخول بها مشى */
  | { state: 'changed'; password: string; logged: boolean; msg?: string }
  | { state: 'same'; password: string; msg: string }
  /** انقطع وقت التغيير وما قدرنا نتأكد: وحدة من الثنتين */
  | { state: 'unknown'; msg: string };

/**
 * الدخول بالحالية ← الدرايفر يغيّرها ← ندخل بالجديدة. لو الرد ضاع نجرّب الجديدة مرة: دخلت = تغيّرت · 108006 = بقت القديمة.
 * ما نرسل أمر التغيير مرتين أبداً.
 */
export async function changePassAndLogin(
  d: LoginDriver, host: string, user: string, cur: string, next: string,
  onStep: (s: string) => void = () => {}, wait: (ms: number) => Promise<void> = ms => new Promise(r => setTimeout(r, ms)),
): Promise<NewPassResult> {
  const text = (e: any) => String(e?.message ?? e);
  let lost = false;
  d.newPassOnce = next;
  onStep('نغيّر كلمة الراوتر…');
  try {
    await d.login(host, user, cur, { fresh: true });
    // القراءة اشتغلت بالكلمة الحالية ← ما احتجنا نغيّر
    return { state: 'same', password: cur, msg: '' };
  } catch (e: any) {
    if (e?.code === 'PW_LOST') lost = true;
    else if (e?.code !== 'PW_CHANGED') return { state: 'same', password: cur, msg: text(e) };
  } finally { d.newPassOnce = undefined; }
  onStep(lost ? 'انقطع الرد، نتأكد أي كلمة شغالة…' : 'تغيّرت ✓ — ندخل بالجديدة…');
  let last: any;
  for (const ms of [2500, 6000]) {
    await wait(ms);
    try { await d.login(host, user, next, { fresh: true }); return { state: 'changed', password: next, logged: true }; }
    catch (e: any) {
      last = e;
      // الراوتر ردّ (مو انقطاع) ← ما نعيد عشان ما نحرق محاولات
      if (e?.code) break;
    }
  }
  if (!lost) return { state: 'changed', password: next, logged: false, msg: text(last) };
  if (last?.code === '108006') return { state: 'same', password: cur, msg: 'الراوتر ما غيّر الكلمة، والقديمة هي الشغالة.' };
  // LIMITED/SETUP بالجديدة = الدخول نفسه نجح
  if (last?.code === 'LIMITED' || last?.code === 'SETUP') return { state: 'changed', password: next, logged: false, msg: text(last) };
  return { state: 'unknown', msg: text(last) };
}
