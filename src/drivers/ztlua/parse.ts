/**
 * ZTE الواجهة الجديدة «loginData» — ZXHN H188A V6 (DSL/VDSL، WE و Vodafone مصر) وعائلتها.
 * من ملف «مو مدعوم؟» عضو (٧ ديسمبر ٢٠٢٦، index.html ١٥٣KB) + فيديو صفحته (١٢ ديسمبر):
 *   GET  /?_type=loginData&_tag=login_entry  ← JSON {sess_token, loginErrMsg, lockingTime, promptMsg}
 *   GET  /?_type=loginData&_tag=login_token  ← XML (النص داخله = رمز)
 *   POST /?_type=loginData&_tag=login_entry  form: Password=sha256(الكلمة+الرمز) · Username · _sessionTOKEN · action=login
 *        ← JSON {sess_token, login_need_refresh (نجاح = الصفحة تعيد التحميل), loginErrMsg, lockingTime}
 *   الصفحات بعد الدخول: /?_type=menuView&_tag=<MenuPage>&Menu3Location=0 — وكل صفحة فيها <address><span>رابط بياناتها</span>
 *   (menuData — XML بـ Instance/ParaName/ParaValue). الحفظ POST فيه IF_ACTION + رأس Check=sha256(الجسم) — ما نرسله.
 * بدون react-native — ينختبر في node.
 */
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';

/** صفحة دخول ZTE «loginData» */
export function isZtLuaLogin(t: string): boolean {
  return /_type=loginData&_tag=login_entry/.test(t) && /Frm_Username/.test(t);
}

/** يفك &#90;&#88; … */
function decodeEntities(s: string): string {
  return s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, '&');
}

/** الموديل من <title> (ZXHN H188A V6.0) */
export function ztLuaModel(t: string): string | null {
  const m = t.match(/<title>\s*([^<]{2,80}?)\s*<\/title>/i);
  if (!m) return null;
  const v = decodeEntities(m[1]).trim().replace(/\s+/g, ' ');
  return /^[A-Z0-9][\w .-]{2,40}$/i.test(v) ? v : null;
}

/** نص رد login_token (XML) — مثل $(xml).text() */
export function ztLuaTokenText(xml: string): string {
  return decodeEntities(xml.replace(/<\?xml[^>]*\?>/g, '').replace(/<[^>]+>/g, '')).trim();
}

export function ztLuaPassword(pwd: string, token: string): string {
  return bytesToHex(sha256(utf8ToBytes(pwd + token)));
}

export function ztLuaBody(user: string, pwd: string, token: string, sess: string): string {
  const f: [string, string][] = [
    ['Password', ztLuaPassword(pwd, token)], ['Username', user], ['_sessionTOKEN', sess], ['action', 'login'],
  ];
  return f.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
}

export interface ZtLuaLoginReply { sess?: string; ok: boolean; err?: string; lockSec?: number }
/** رد login_entry (GET أو POST) */
export function ztLuaReply(text: string): ZtLuaLoginReply {
  let j: any = null;
  try { j = JSON.parse(text); } catch { return { ok: false }; }
  const lock = Number(j?.lockingTime);
  const err = [j?.loginErrMsg, j?.promptMsg].map(x => (typeof x === 'string' ? x.trim() : '')).filter(Boolean).join(' · ');
  return {
    sess: typeof j?.sess_token === 'string' ? j.sess_token : undefined,
    ok: j?.login_need_refresh === true || j?.login_need_refresh === 1 || j?.login_need_refresh === '1',
    err: err || undefined,
    lockSec: Number.isFinite(lock) && lock > 0 ? lock : undefined,
  };
}

/**
 * حالة الصفحة: «/» نفسها فيها كود الدخول والرئيسية مع بعض، والفرق في `var NowStatus = "\x73…"` (مرمّز hex):
 * showloginPage = مو داخل · showCommonPage = داخل (ملف FULL ١٢ ديسمبر — كنا نحكم بوجود فورم الدخول فدايماً «الجلسة انتهت»).
 */
export function ztLuaNowStatus(html: string): string | null {
  const m = html.match(/var\s+NowStatus\s*=\s*["']([^"']{1,120})["']/);
  if (!m) return null;
  return m[1].replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}
export function ztLuaLoggedIn(html: string): boolean {
  const st = ztLuaNowStatus(html);
  if (st) return st !== 'showloginPage';
  return !isZtLuaLogin(html);
}

/** يجمع الكوكيز من set-cookie (ممكن تكون مدموجة بفاصلة) فوق الموجود */
export function ztLuaMergeCookies(jar: Record<string, string>, setCookie: string): Record<string, string> {
  const out = { ...jar };
  for (const m of setCookie.matchAll(/(?:^|,)\s*([A-Za-z0-9_.-]+)=([^;,]*)/g)) {
    const k = m[1];
    if (/^(path|domain|expires|max-age|samesite|secure|httponly)$/i.test(k)) continue;
    if (m[2] === '' || /^deleted$/i.test(m[2])) delete out[k]; else out[k] = m[2];
  }
  return out;
}
export const ztLuaCookieHeader = (jar: Record<string, string>) => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');

/** أوراق شجرة القائمة (`var menuTreeJSON = [...]` — بعد الدخول فيها children) ← أسماء صفحات menuView */
export function ztLuaTreePages(html: string): string[] {
  const m = html.match(/var\s+menuTreeJSON\s*=\s*(\[[\s\S]*?\]);\s*\n/);
  if (!m) return [];
  let tree: any;
  try { tree = JSON.parse(m[1]); } catch { return []; }
  const out: string[] = [];
  const walk = (a: any[]) => {
    for (const n of a ?? []) {
      if (!n || typeof n.id !== 'string') continue;
      if (Array.isArray(n.children) && n.children.length) walk(n.children);
      else if (/^[\w.-]{2,60}$/.test(n.id)) out.push(n.id);
    }
  };
  walk(Array.isArray(tree) ? tree : []);
  return [...new Set(out)];
}

/** أسماء الصفحات من القائمة بعد الدخول (شجرة menuTreeJSON + MenuPage="…") */
export function ztLuaMenuPages(html: string): string[] {
  const out = new Set<string>(ztLuaTreePages(html));
  for (const m of html.matchAll(/MenuPage\s*=\s*["']([\w.-]{2,60})["']/g)) out.add(m[1]);
  for (const m of html.matchAll(/_type=menuView&(?:amp;)?_tag=([\w.-]{2,60})/g)) out.add(m[1]);
  return [...out];
}

/** روابط البيانات داخل صفحة (<address><span>/?_type=menuData&_tag=…</span>) */
export function ztLuaDataUrls(html: string): string[] {
  const out = new Set<string>();
  for (const m of html.matchAll(/<address[^>]*>\s*<span[^>]*>\s*([^<\s]{3,200})\s*<\/span>/gi)) {
    const u = decodeEntities(m[1]).replace(/&amp;/g, '&');
    if (/^\/\?_type=/.test(u)) out.add(u);
  }
  return [...out];
}

/** مسار خطر (ما نفتحه حتى بـ GET) */
export const ZL_DANGER = /logout|logoff|restart|reboot|reset|factory|upgrade|IF_ACTION|restore|switchlang|modeswitch|devrestart|backup/i;
