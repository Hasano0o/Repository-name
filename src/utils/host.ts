/**
 * حماية: يمنع إرسال كلمة مرور الراوتر لأي عنوان خارج الشبكة المحلية.
 * يعتمد على RFC 1918 (v4) و RFC 4193 (v6 unique local).
 */

// عناوين IPv4 مرفوضة صراحةً (خطيرة)
const REJECTED_V4 = [
  /^0\.0\.0\.0$/,
  /^255\.255\.255\.255$/,
];

// عناوين IPv4 محلية (RFC 1918 + loopback + link-local)
const PRIVATE_V4 = [
  /^10\./,
  /^127\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
];

// عناوين IPv6 مرفوضة صراحةً
const REJECTED_V6 = [
  /^::$/i,             // unspecified
  /^::1$/i,            // loopback — نرفضه لأن بعض المنصات تسربه للخارج
  /^::ffff:/i,         // IPv4-mapped — قد يتجاوز فحوصات أخرى
];

// عناوين IPv6 محلية (link-local + unique local)
const PRIVATE_V6 = [
  /^fe80:/i,           // link-local
  /^f[cd][0-9a-f]{2}:/i, // fc00::/7 unique local
];

// .cpe/.router/.box/.gateway: أسماء صفحات الراوترات نفسها (هواوي homerouter.cpe، وغيرها) — مو نطاقات إنترنت عامة.
// H112-370 (Three) يحوّل لـ https باسم بدل العنوان، فكنا نرفضه «redirect خارجي».
const LOCAL_SUFFIXES = ['.local', '.lan', '.home', '.internal', '.cpe', '.router', '.box', '.gateway'];

/**
 * خانة «عنوان الراوتر»: الأعضاء يلصقون رابط الصفحة كامل من المتصفح
 * (add-login ٧ نوفمبر: «https://hirouter.net/html/content.html#home») — كان يوصل للدرايفر كما هو ويفشل «ما رد».
 * نشيل البروتوكول والمسار والاستعلام والـ # ونخلي العنوان (والمنفذ لو موجود).
 */
export function cleanHostInput(raw: string): string {
  let s = (raw ?? '').trim();
  if (!s) return s;
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^\/+/, '');
  s = s.replace(/^[^@/?#]*@/, '');
  if (s.startsWith('[')) { const m = s.match(/^\[[^\]]+\](:\d+)?/); return m ? m[0] : s; }
  s = s.split(/[/?#\s]/)[0];
  const h = s.replace(/\.$/, '').toLowerCase();
  return NAME_TO_IP[h.replace(/:(80|443)$/, '')] ?? h;
}

export function hostOnly(raw: string): string {
  let s = raw.trim().replace(/^https?:\/\//i, '').replace(/^\/+/, '');
  // IPv6 bracketed: [::1]:8080 → ::1
  const v6 = s.match(/^\[([^\]]+)\]/);
  if (v6) return v6[1];
  // IPv4:port أو host:port
  s = s.split(/[/?#]/)[0];
  return s.split(':')[0];
}

/**
 * أسماء صفحات الراوترات المعروفة — الراوتر نفسه يرد عليها (DNS داخلي)، ويحوّل لها صفحته.
 * H112-370 (Three، ٣١ أكتوبر): http://192.168.8.1 ← https://hirouter.net — كنا نرفضه «redirect خارجي».
 * أسماء بالضبط (مو نطاق .net كامل).
 */
export const ROUTER_NAMES = ['hirouter.net', 'homerouter.cpe', 'mediarouter.home', 'routerlogin.net', 'routerlogin.com', 'tplinkwifi.net', 'tplinklogin.net', 'tplinkmodem.net', 'tplinkrepeater.net', 'mwlogin.net', 'miwifi.com', 'router.asus.com', 'dlinkrouter.local', 'my.5g.device'];

/**
 * أسماء نبدّلها بعنوانها: STC Aurora C082 Pro (الملصق 192.168.8.1) صفحته تفتح في المتصفح باسم my.5g.device.
 * كنا نرفض الاسم «عنوان غير صالح» بدون أي طلب ولا تقرير (١٩ ديسمبر). الآيفون يمنع http على الاسم لين بناء جديد، والعنوان يشتغل بالجهازين.
 */
const NAME_TO_IP: Record<string, string> = { 'my.5g.device': '192.168.8.1' };

export function isLanHost(raw: string): boolean {
  const h = hostOnly(raw).toLowerCase();
  if (!h) return false;
  if (ROUTER_NAMES.includes(h)) return true;

  // رفض العناوين الخطيرة
  if (REJECTED_V4.some(re => re.test(h))) return false;
  if (REJECTED_V6.some(re => re.test(h))) return false;

  // IPv4 خاص
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) {
    return PRIVATE_V4.some(re => re.test(h));
  }

  // IPv6 عام: يبدأ بـ `[` أو فيه `:` — نرفض كل ما ليس في القوائم الخاصة
  if (h.includes(':')) {
    return PRIVATE_V6.some(re => re.test(h));
  }

  // localhost وأسماء شائعة
  if (h === 'localhost') return true;
  if (LOCAL_SUFFIXES.some(s => h.endsWith(s))) return true;

  // أسماء بدون نقطة (مثل `routerlogin`) — مقصود لدعم بعض الراوترات
  // لكنها خطر إن كان هناك DNS search domain. نبقيها لأن الميزة تحتاجها.
  return !h.includes('.');
}

/**
 * شكل عنوان راوتر حقيقي؟ IPv4 كامل · IPv6 · اسم معروف (hirouter.net…) · اسم فيه نقطة · localhost.
 * أخطاء الإضافة ٢٦–٢٨ نوفمبر: أعضاء كتبوا في خانة العنوان «buooo» «ماعرفه» «admin» «wifi» «92ed» —
 * isLanHost يقبلها (أسماء بدون نقطة مسموحة لـ routerlogin وغيره) فتروح «ما رد». هذي تكشفها قبل.
 */
export function looksLikeAddress(raw: string): boolean {
  const r = (raw ?? '').trim().replace(/^\[|\](:\d+)?$/g, '');
  if (r.split(':').length > 2 && /^[0-9a-f:]+$/i.test(r)) return true; // IPv6
  const h = hostOnly(raw).toLowerCase();
  if (!h) return false;
  if (/^\d{1,3}(\.\d{1,3}){3}(:\d+)?$/.test(h)) return h.split(/[.:]/).slice(0, 4).every(x => Number(x) <= 255);
  if (h.includes(':')) return /^[0-9a-f:]+$/.test(h);
  if (ROUTER_NAMES.includes(h) || h === 'localhost') return true;
  return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z][a-z0-9-]*$/.test(h);
}

export function assertLanHost(raw: string): void {
  if (!isLanHost(raw)) {
    throw new Error(
      'عنوان الراوتر لازم يكون داخل شبكتك المحلية (مثل 192.168.8.1) — ما نرسل كلمة المرور لأي عنوان خارجي.',
    );
  }
}
