import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';

/**
 * دخول LuCI «المملّح» — راوترات Cudy (WR1200 · LT700 …، ثيم luci-static/light، ٢٩ نوفمبر — ملفات «add-error» لأعضاء).
 *
 * من sysauth.js في صفحتهم:
 *   الفورم فيه حقول مخفية _csrf · token · salt · zonename · timeclock + luci_username (admin معبّى) + luci_password (مخفي)،
 *   والكلمة اللي يكتبها العضو في #luci_password2. عند الإرسال:
 *     salt موجود ← luci_password = sha256(كلمة + salt)، ولو token موجود ← sha256(الناتج + token)  (hex صغير — js-sha256)
 *     غيره ← الكلمة كما هي
 *   zonename = المنطقة الزمنية · timeclock = الوقت بالثواني.
 * درايفر LuCI القديم كان يرسل الكلمة مكشوفة وبدون _csrf ← الراوتر يرجّع فورم الدخول (403) ← «الكلمة غلط» حتى لو صحيحة.
 * token/salt يتغيّرون كل تحميل للصفحة — نقرأ الصفحة من جديد قبل كل محاولة.
 */

const hex = (s: string) => bytesToHex(sha256(utf8ToBytes(s)));

/** كل <input> في أول فورم فيه luci_password: الاسم ← القيمة */
export function luciFormInputs(html: string): Record<string, string> {
  const form = html.match(/<form\b[\s\S]*?<\/form>/gi)?.find(f => /name=["']?luci_password/i.test(f)) ?? html;
  const out: Record<string, string> = {};
  for (const tag of form.match(/<input\b[^>]*>/gi) ?? []) {
    const name = tag.match(/\sname=["']([^"']+)["']/i)?.[1] ?? tag.match(/\sname=([^\s>]+)/i)?.[1];
    if (!name) continue;
    const value = tag.match(/\svalue=["']([^"']*)["']/i)?.[1] ?? '';
    if (!(name in out)) out[name] = value;
  }
  return out;
}

/** هل الفورم مملّح (Cudy)؟ */
export function isSaltedLuci(html: string): boolean {
  const f = luciFormInputs(html);
  return 'salt' in f && !!f.salt;
}

/** الكلمة بنفس طريقة sysauth.js */
export function saltedPassword(password: string, salt: string, token: string): string {
  if (!salt) return password;
  const a = hex(password + salt);
  return token ? hex(a + token) : a;
}

/** جسم POST للدخول المملّح — نفس حقول الفورم بالترتيب */
export function saltedLoginBody(html: string, user: string, password: string, now = Date.now(), zone = tz()): string {
  const f = luciFormInputs(html);
  const fields: [string, string][] = [];
  for (const [k, v] of Object.entries(f)) {
    if (k === 'luci_password' || k === 'luci_username') continue;
    if (k === 'zonename') fields.push([k, zone]);
    else if (k === 'timeclock') fields.push([k, String(Math.floor(now / 1000))]);
    else fields.push([k, v]);
  }
  const lang = html.match(/name=["']luci_language["'][\s\S]*?<option[^>]*value=["']([^"']+)["'][^>]*selected/i)?.[1];
  if (lang && !('luci_language' in f)) fields.push(['luci_language', lang]);
  fields.push(['luci_username', user]);
  fields.push(['luci_password', saltedPassword(password, f.salt ?? '', f.token ?? '')]);
  return fields.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
}

/** رابط action الفورم (Cudy: «/cgi-bin/luci/» بالشرطة) */
export function luciFormAction(html: string): string {
  const form = html.match(/<form\b[^>]*>/gi)?.find(f => /method=["']?post/i.test(f)) ?? '';
  const a = form.match(/\saction=["']([^"']+)["']/i)?.[1] ?? '';
  return /^\/cgi-bin\/luci[\w/;=.-]*$/.test(a) ? a : '/cgi-bin/luci';
}

function tz(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Riyadh'; } catch { return 'Asia/Riyadh'; }
}
