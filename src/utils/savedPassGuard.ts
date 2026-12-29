/**
 * الدرايفرات اللي ما تتذكر «الكلمة انرفضت» لحالها (OPPO · FiberHome · Nokia · TP-Link NX · D-Link …):
 * كل تحديث للرئيسية أو مهمة خلفية كان يعيد إرسال نفس الكلمة الغلط لين يقفل الراوتر الدخول (٢٨ ديسمبر).
 * نتذكرها بالذاكرة نص ساعة، وتنمسح أول ما العضو يحفظ كلمة. باقي الدرايفرات عندها حمايتها (formulaStore / badPw في هواوي).
 */
const GUARDED = new Set(['oppo', 'fiberhome', 'nokia', 'nokia-fwa', 'greenpacket', 'jrd', 'luci', 'tplink-gdpr', 'dlink', 'inseego', 'm2a',
  'stc-ax3600', 'zte-ufi', 'zte-reqproc', 'zlt-tozed', 'fg360', 'mikrotik']);
export const REJECT_MS = 30 * 60_000;
export const REJECTED_MSG = 'كلمة المرور رفضها الراوتر قبل. افتح «تعديل الراوتر» واكتبها من جديد — وقفنا المحاولات عشان ما ينقفل.';

const rejected = new Map<string, { pass: string; at: number }>();
const norm = (host: string) => host.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
const one = (user: string, pw: string) => `${user}\u0000${pw}`;

/** رفض صريح للكلمة — مو قفل («بعد محاولات غلط») ولا انقطاع */
export const saysWrongPassword = (msg: string) => /(كلمة المرور|الكلمة)( أو اسم المستخدم)? غلط/.test(msg);

export function wasRejected(driverId: string, host: string, user: string, pw: string, now = Date.now()): boolean {
  const r = rejected.get(norm(host));
  return GUARDED.has(driverId) && !!r && r.pass === one(user, pw) && now - r.at < REJECT_MS;
}
export function noteRejected(driverId: string, host: string, user: string, pw: string, msg: string, now = Date.now()): void {
  if (GUARDED.has(driverId) && saysWrongPassword(msg)) rejected.set(norm(host), { pass: one(user, pw), at: now });
}
export function forgetRejected(host: string): void { rejected.delete(norm(host)); }
