/**
 * «سجّل صفحة راوترك» — المنطق (بدون react-native عشان ينختبر).
 *
 * الفكرة (قرار حسن ١١ ديسمبر، بناء ١٢ ديسمبر): صفحة الراوتر الأصلية تنفتح داخل Bandly (WebView)،
 * العضو يدخل ويتنقّل بنفسه، والسكربت المحقون يلف XMLHttpRequest و fetch ويسجّل كل طلب + رده.
 * قبل الإرسال: كلمة المرور اللي انكتبت في الصفحة تنحذف من كل مكان (نصاً + base64)، وأي قيمة اسمها
 * سر (كلمة/جلسة/توكن/IMEI/MAC/SSID…) تنحذف، ونخلي اسم الحقل وشكل القيمة بس.
 * الهدف: الدخول + ردود الإشارة + أوامر الصفحة من أول إرسال لأي راوتر — بدون ما نكتب درايفر قبلها.
 */

export interface RecEntry {
  /** xhr | fetch | page | script | form */
  k: string;
  m?: string;
  u: string;
  s?: number;
  /** نوع المحتوى */
  ct?: string;
  /** جسم الطلب */
  q?: string;
  /** الرد */
  r?: string;
  /** وقت (ms من فتح الشاشة) */
  t?: number;
}

/** حد كل رد / كل طلب / المجموع — بعدها نقص ونكتب «…مقصوص» */
export const MAX_BODY = 200_000;
export const MAX_REQ = 20_000;
export const MAX_TOTAL = 8_000_000;
export const MAX_ENTRIES = 800;

/**
 * يتحقن قبل ما تحمّل الصفحة (وفي كل الإطارات). ما يغيّر سلوك الصفحة: يلف الدوال ويرجّع نفس النتيجة.
 * كل تسجيل ← window.ReactNativeWebView.postMessage(JSON) بعلامة __bandlyRec.
 * قيم خانات كلمة المرور تنجمع في القائمة pw وتنرسل مع كل رسالة عشان التطبيق يحذفها من كل شي.
 */
export const INJECT_JS = `(function(){
if (window.__bandlyRecOn) return; window.__bandlyRecOn = 1;
var MAXB = ${MAX_BODY}, MAXQ = ${MAX_REQ}, pw = [];
function cut(s, n){ s = s == null ? '' : String(s); return s.length > n ? s.slice(0, n) + '\\n…مقصوص (' + s.length + ')' : s; }
function abs(u){ try { return new URL(u, location.href).href; } catch(e) { return String(u); } }
function send(o){ try { o.__bandlyRec = 1; o.pw = pw; window.ReactNativeWebView.postMessage(JSON.stringify(o)); } catch(e) {} }
function body(b){ try { if (b == null) return ''; if (typeof b === 'string') return b;
  if (typeof URLSearchParams !== 'undefined' && b instanceof URLSearchParams) return b.toString();
  if (typeof FormData !== 'undefined' && b instanceof FormData) { var a = []; b.forEach(function(v, k){ a.push(k + '=' + (typeof v === 'string' ? v : '[ملف]')); }); return a.join('&'); }
  return '[' + (b.constructor && b.constructor.name || typeof b) + ']'; } catch(e) { return ''; } }
function watchPw(){ try { var l = document.querySelectorAll('input[type=password]');
  for (var i = 0; i < l.length; i++) { var v = l[i].value; if (v && pw.indexOf(v) < 0) pw.push(v); } } catch(e) {} }
document.addEventListener('input', watchPw, true);
document.addEventListener('change', watchPw, true);
document.addEventListener('submit', function(ev){ watchPw(); try { var f = ev.target, a = [];
  for (var i = 0; i < f.elements.length; i++) { var e = f.elements[i]; if (e.name) a.push(e.name + '=' + (e.value || '')); }
  send({ k: 'form', m: (f.method || 'GET').toUpperCase(), u: abs(f.action || location.href), q: cut(a.join('&'), MAXQ) }); } catch(e) {} }, true);
var X = window.XMLHttpRequest && window.XMLHttpRequest.prototype;
if (X) { var oo = X.open, os = X.send;
  X.open = function(m, u){ this.__br = { m: String(m || 'GET').toUpperCase(), u: abs(u) }; return oo.apply(this, arguments); };
  X.send = function(b){ var x = this, i = x.__br; watchPw();
    if (i) { i.q = cut(body(b), MAXQ); x.addEventListener('loadend', function(){ var r = '';
      try { r = (x.responseType === '' || x.responseType === 'text') ? x.responseText : (x.responseType === 'json' ? JSON.stringify(x.response) : '[' + x.responseType + ']'); } catch(e) {}
      var ct = ''; try { ct = x.getResponseHeader('content-type') || ''; } catch(e) {}
      send({ k: 'xhr', m: i.m, u: i.u, s: x.status, ct: ct, q: i.q, r: cut(r, MAXB) }); }); }
    return os.apply(this, arguments); }; }
if (window.fetch) { var of = window.fetch;
  window.fetch = function(inp, init){ watchPw(); var u = abs(typeof inp === 'string' ? inp : (inp && inp.url) || ''),
    m = String((init && init.method) || (inp && inp.method) || 'GET').toUpperCase(), q = cut(body(init && init.body), MAXQ);
    return of.apply(this, arguments).then(function(res){ try { res.clone().text().then(function(t){
      send({ k: 'fetch', m: m, u: u, s: res.status, ct: res.headers.get('content-type') || '', q: q, r: cut(t, MAXB) }); }, function(){}); } catch(e) {}
      return res; }); }; }
function page(){ try { send({ k: 'page', m: 'GET', u: location.href, s: 200, ct: 'text/html', r: cut(document.documentElement.outerHTML, MAXB) });
  var ss = document.scripts, seen = {};
  for (var i = 0; i < ss.length && i < 60; i++) { (function(src){ if (!src || seen[src] || src.indexOf(location.origin) !== 0) return; seen[src] = 1;
    of2(src).then(function(r){ return r.text().then(function(t){ send({ k: 'script', m: 'GET', u: src, s: r.status, ct: 'application/javascript', r: cut(t, MAXB) }); }); }, function(){}); })(ss[i].src); } } catch(e) {} }
var of2 = window.fetch ? window.fetch.bind(window) : function(){ return Promise.reject(); };
if (document.readyState === 'complete') setTimeout(page, 300); else window.addEventListener('load', function(){ setTimeout(page, 300); });
})(); true;`;

/** أسماء حقول قيمتها سر — نخلي الاسم ونحذف القيمة */
const SECRET_KEY = /(pass|pwd|psw|secret|token|session|sesinfo|tokinfo|\bsid\b|cookie|auth|sign|nonce|csrf|\bkey\b|psk|wpa\w*key|imei|imsi|iccid|\bmac\w*|ssid\w*|serial\w*|\bsn\b|msisdn|phone|\bRD\b|\bLD\b)/i;
const MASK = '«محذوف»';

function b64(s: string): string {
  try {
    // btoa موجود في Hermes والمتصفح؛ في node الاختبار عندنا Buffer
    const g: any = globalThis as any;
    if (typeof g.btoa === 'function') return g.btoa(unescape(encodeURIComponent(s)));
    if (g.Buffer) return g.Buffer.from(s, 'utf8').toString('base64');
  } catch { /* نص فيه رموز ما تنحوّل */ }
  return '';
}

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** يحذف الأسرار من أي نص: الكلمات المكتوبة (نصاً، base64، مرمّزة للرابط) + القيم اللي اسمها سر */
export function scrubRec(text: string, pw: string[] = []): string {
  let out = String(text ?? '');
  for (const p of pw) {
    if (!p || p.length < 3) continue;
    const forms = new Set([p, encodeURIComponent(p), b64(p)].filter(f => f && f.length >= 3));
    for (const f of forms) out = out.replace(new RegExp(escRe(f), 'g'), MASK);
  }
  return out
    // JSON: "key":"value" أو "key":123
    .replace(/"([\w.-]{1,60})"\s*:\s*("([^"\\]|\\.)*"|-?\d{4,})/g, (all, k, v) => (SECRET_KEY.test(k) && v !== '""' ? `"${k}":"${MASK}"` : all))
    // XML: <key>value</key>
    .replace(/<([\w-]{1,60})>([^<]+)<\/\1>/g, (all, k, v) => (SECRET_KEY.test(k) && v.trim() ? `<${k}>${MASK}</${k}>` : all))
    // key=value (روابط وأجسام form)
    .replace(/(^|[?&\s;])([\w.\-[\]]{1,60})=([^&\s"'<;]+)/g, (all, pre, k, v) => (SECRET_KEY.test(k) ? `${pre}${k}=${MASK}` : all))
    // قيم الخانات المعبّاة في HTML (value="…") — نفس scrub حق الجامع
    .replace(/<input[^>]*>/gi, tag => (/type=["']?password/i.test(tag) || /name=["']?[^"'\s>]*(pass|pwd|token|csrf)/i.test(tag)
      ? tag.replace(/(\svalue=)["'][^"']*["']/i, `$1"${MASK}"`) : tag));
}

/** نتأكد إن الرسالة من سكربتنا وشكلها صح */
export function parseRecMessage(data: string): { e: RecEntry; pw: string[] } | null {
  let o: any;
  try { o = JSON.parse(data); } catch { return null; }
  if (!o || o.__bandlyRec !== 1 || typeof o.u !== 'string' || typeof o.k !== 'string') return null;
  const pw = Array.isArray(o.pw) ? o.pw.filter((x: any) => typeof x === 'string').slice(0, 10) : [];
  const e: RecEntry = { k: o.k.slice(0, 10), u: o.u.slice(0, 600) };
  if (typeof o.m === 'string') e.m = o.m.slice(0, 10);
  if (typeof o.s === 'number') e.s = o.s;
  if (typeof o.ct === 'string') e.ct = o.ct.slice(0, 80);
  if (typeof o.q === 'string') e.q = o.q.slice(0, MAX_REQ + 40);
  if (typeof o.r === 'string') e.r = o.r.slice(0, MAX_BODY + 40);
  return { e, pw };
}

/** نفس الطلب ونفس الرد مرتين (الصفحة تسأل كل ثانية) ← نخلي واحد ونعد التكرار */
export function recKey(e: RecEntry): string {
  return `${e.k}|${e.m ?? ''}|${e.u}|${e.q ?? ''}|${(e.r ?? '').length}|${(e.r ?? '').slice(0, 200)}`;
}

/** يضيف تسجيل للقائمة مع منع التكرار والحدود — يرجع false لو انتهت المساحة */
export function addRec(list: RecEntry[], seen: Map<string, number>, e: RecEntry, size: { n: number }): boolean {
  const key = recKey(e);
  if (seen.has(key)) { seen.set(key, (seen.get(key) ?? 1) + 1); return true; }
  const b = (e.r?.length ?? 0) + (e.q?.length ?? 0) + e.u.length;
  if (list.length >= MAX_ENTRIES || size.n + b > MAX_TOTAL) return false;
  seen.set(key, 1); list.push(e); size.n += b;
  return true;
}

function safeName(u: string): string {
  let p = u;
  try { const x = new URL(u); p = x.pathname + (x.search ? '_' + x.search.slice(1) : ''); } catch { /* نخليه */ }
  return p.replace(/^\/+/, '').replace(/[^\w.\-]+/g, '_').slice(0, 80) || 'root';
}

/** الملفات اللي تنرسل (نفس شكل الجامع: p = المسار، t = النص) — كلها بعد حذف الأسرار */
export function buildRecFiles(list: RecEntry[], seen: Map<string, number>, pw: string[], info: { host: string; model: string; app: string }): { p: string; t: string }[] {
  const files: { p: string; t: string }[] = [];
  const idx: string[] = [
    `# تسجيل صفحة الراوتر من داخل Bandly`,
    `host: ${info.host}`, `model: ${info.model}`, `app: ${info.app}`, `entries: ${list.length}`,
    `# الأسرار محذوفة: كلمة المرور اللي انكتبت + أي قيمة اسمها كلمة/جلسة/توكن/IMEI/MAC/SSID`,
    '',
  ];
  list.forEach((e, i) => {
    const n = String(i + 1).padStart(3, '0');
    const rep = seen.get(recKey(e)) ?? 1;
    const name = `/_bandly/rec/${n}-${e.k}-${(e.m ?? 'GET')}-${safeName(e.u)}.txt`;
    const u = scrubRec(e.u, pw);
    idx.push(`${n} ${e.k} ${e.m ?? ''} ${e.s ?? ''} ${u}${rep > 1 ? ` ×${rep}` : ''}`);
    const head = [`${e.m ?? 'GET'} ${u}`, `kind: ${e.k}`, `status: ${e.s ?? ''}`, `content-type: ${e.ct ?? ''}`, `repeat: ${rep}`];
    const q = e.q ? `\n\n--- request ---\n${scrubRec(e.q, pw)}` : '';
    const r = e.r != null ? `\n\n--- response ---\n${scrubRec(e.r, pw)}` : '';
    files.push({ p: name, t: head.join('\n') + q + r });
  });
  files.unshift({ p: '/_bandly/rec/index.txt', t: idx.join('\n') });
  return files;
}

/** خطأ الآيفون ‎-1022: ‏ATS منع http على اسم مو في app.json (عضو Aurora C082 Pro، ٢٥ ديسمبر: 192.168.8.1 ← my.5g.device) */
export function isAtsBlocked(e: { code?: unknown; description?: unknown } | null | undefined): boolean {
  return Number(e?.code) === -1022 || /App Transport Security/i.test(String(e?.description ?? ''));
}
