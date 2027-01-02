/**
 * «طلب جهاز جديد»: نرسل ملفات صفحة الراوتر كاملة (HTML + JS) للمطوّر بدل مقاطع مختارة —
 * عشان نعرف طريقة الدخول والروابط من أول تقرير، بدون ما نطلب من العضو يعيد كل شوي.
 *
 * • قراءة بس، على راوتر الشبكة المحلية بس (isLanHost) — ما ندخل ولا نرسل أي أمر تغيير.
 *   (استثناء قراءة: FiberHome يعطي أسماء الإعدادات بطلب POST مشفّر «get_xmlnode_js_file» بدون دخول — نفس صفحته)
 * • ملفات الصفحة العامة (نفس اللي يحمّلها المتصفح قبل الدخول) — ما فيها بيانات العضو.
 *   للاحتياط نحجب رموز csrf وأي value في الخانات.
 * • نتخطى المكتبات المعروفة الكبيرة (jquery/vue/echarts…) — أسماؤها تكفي.
 * • حد: ١٫٥ ميقا للملف، ٨ ميقا للكل، ٨٠ ملف. نرسلها على دفعات صغيرة للسيرفر، والسيرفر يضغطها ويرسلها للبوت.
 */
import { isLanHost } from '../utils/host';
import { LIVE_BASE } from './live';
import { readAmdConfig, idToFile, findAmdIds, AmdConfig } from './amdRefs';
import { fhBody, fhDecrypt, fhKey } from '../drivers/fiberhome/crypto';
import { ontHttpsPort } from '../drivers/hgont/parse';
import { scrubCtors } from '../utils/ctorSecrets';

// مكتبات كبيرة ما تنعدّل — أسماؤها تكفي. ما نتخطى polyfill/vue-i18n/vue-router/axios/bootstrap بعد:
// FiberHome يخبّي فيها RequireJS ودوال الاتصال ($post) وأسماء الإعدادات (تقرير ٢٦ أكتوبر) — صغيرة ونحتاجها
const LUCI_DANGER = /\/cgi-bin\/luci.*\/(logout|reboot|reset|factory|flash\w*|sysupgrade|upgrade|restore|backup|poweroff|shutdown|apply|commit|save|call|exec|remove|delete)\b/i;
/**
 * روابط قائمة LuCI اللي نلحقها بعد الدخول (سلام OpenWrt — ٢٠ نوفمبر): القائمة فيها روابط تسوي شي بمجرد GET في LuCI القديم
 * (iface_reconnect · wireless_join · led_toggle …) — أي جزء من المسار فيه كلمة من هذي ما نفتحه.
 */
export const LUCI_ACTION = /\/cgi-bin\/luci\/.*(logout|reboot|reset|factory|flash|upgrade|restore|backup|poweroff|shutdown|apply|commit|save|call|exec|remove|delete|del_|_del|reconnect|disconnect|connect_|restart|start|stop|toggle|enable|disable|join|wps|ping|trace|lookup|clear|flush|kill|unlock|lock_|_lock|send|run|submit|switch|set_|_set|scan)/i;
// libjquery.js (هواوي وأشباهها — Soyealink…) مو jQuery بس: فيه CryptoJS و SCRAM و RSA حقة الدخول — لازم ينجمع
// (Soyealink SNT151/SLT869 ٧ نوفمبر: 108006 بكلمة صحيحة، والملف اللي يشرح ليش كان متخطّى)
const SKIP = /(copyrightPage|opensource|privatePolicy|\/faq[\w-]*\.html|chunk-vendors|(?:^|[^b])jquery(?!\.tp)|element-plus|elementui|chunk-libs|echarts|tinymce|lottie|jtopo|topo\.min|\/element(\.min)?\.js|font-?awesome|moment|lodash|highcharts|chart\.min|swiper|\.min\.js.*(forge|elliptic))/i;
// Nokia FastMile 3.1 (تقرير ٢٧ أكتوبر): main-es2015.js (Angular) أكبر من ١٫٥ ميقا — انقطع قبل شاشة الدخول والترددات.
// الملفات الكبيرة تنقسم أجزاء ٣٠٠ك على الإرسال، والسيرفر يجمعها (حده ٢٠ ميقا للتقرير)
const MAX_FILE = 6_000_000;
const MAX_TOTAL = 14_000_000;
/** Angular يبني نسختين من نفس الكود (es2015 + es5 للمتصفحات القديمة) — نسحب وحدة بس */
const ES5_TWIN = /-es5\.[0-9a-f]{16,}\.js$/i;
const MAX_FILES = 150; // صفحات RequireJS (ZTE) فيها موديول لكل شاشة
/**
 * TP-Link الجديد (/webpages/js/ — Vite): كل شاشة ملف + ملف صغير فيه أوامرها. AX1500 و BE3600 وصلوا ١٥٠ ملف بالضبط:
 * ٣٠ ترجمة + مكتبات الواجهة أكلت الحد وضاعت ملفات الأوامر (wirelessService · guestNetwork · reboot) ← حد أكبر ونتخطى الترجمات.
 */
const MAX_FILES_TPWEB = 600;
const TPWEB = /^\/webpages\/js\//;
export const TPWEB_SKIP = /^\/webpages\/(locale\/(?!en_US)|js\/([a-z]{2}_[A-Z]{2}-|su-|vendor-))/;
// الحد بالبايت (UTF-8) مو بالحرف — العربي ٢–٣ بايت للحرف. ٣٠٠ ك ← بعيد عن حد nginx (١ ميقا)
const PART = 300_000;
/** طول النص بالبايت (UTF-8) — بدون TextEncoder (ناقص في بعض نسخ RN) */
export function utf8Len(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) { n += 4; i++; }
    else n += 3;
  }
  return n;
}
/** ننظف النص من اللي يخرّب الطلب: أنصاف رموز UTF-16 يتيمة، وحروف تحكم (غير السطر/التاب) */
export function cleanText(s: string): string {
  // بدون lookbehind في الـ regex (احتياط لمحرك Hermes) — حلقة بسيطة
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const d = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
      if (d >= 0xdc00 && d <= 0xdfff) { out += s[i] + s[i + 1]; i++; } else out += '\ufffd';
      continue;
    }
    if (c >= 0xdc00 && c <= 0xdfff) { out += '\ufffd'; continue; }
    if ((c < 0x20 && c !== 9 && c !== 10 && c !== 13) || c === 0x7f) continue;
    out += s[i];
  }
  return out;
}
/** نقسم نص على حد بايتات (بدون ما نقص رمز بالنص) */
export function splitBytes(s: string, max: number): string[] {
  const out: string[] = [];
  let start = 0, bytes = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    const pair = c >= 0xd800 && c <= 0xdbff && i + 1 < s.length;
    const b = c < 0x80 ? 1 : c < 0x800 ? 2 : pair ? 4 : 3;
    if (bytes + b > max && i > start) { out.push(s.slice(start, i)); start = i; bytes = 0; }
    bytes += b;
    if (pair) i++;
  }
  out.push(s.slice(start));
  return out;
}

/** يحل رابط نسبي مقابل مسار الصفحة — بدون URL() (ناقص في RN) */
export function resolvePath(ref: string, fromPath: string): string | null {
  let r = ref.trim().split('#')[0];
  if (!r || /^(data|javascript|mailto|blob):/i.test(r)) return null;
  if (/^https?:\/\//i.test(r) || r.startsWith('//')) return null; // برا الراوتر — ما نلمسه
  const q = r.indexOf('?');
  if (q >= 0) r = r.slice(0, q);
  const baseDir = fromPath.replace(/[^/]*$/, '');
  const parts = (r.startsWith('/') ? r : baseDir + r).split('/');
  const out: string[] = [];
  for (const p of parts) {
    if (p === '' || p === '.') continue;
    if (p === '..') out.pop(); else out.push(p);
  }
  return '/' + out.join('/');
}

/** روابط ملفات .js/.html داخل نص صفحة أو سكربت */
/**
 * LuCI الحديث (OpenWrt 21+ — eSimIRAQ / Telstra AW1000، ٢٩ نوفمبر): القائمة ما تجي في الـ HTML — تجي JSON من
 * `/cgi-bin/luci/admin/menu`، وكل صفحة = ملف JS في `/luci-static/resources/view/<path>.js` (فيه أوامر rpc اللي تقرأ المودم).
 * - من JSON القائمة: كل عقدة action.type = view ← ملف الصفحة
 * - من ملف JS: سطور `'require x.y'` ← `/luci-static/resources/x/y.js` (بدون مكتبات LuCI الأساسية)
 * ملفات كود بس (GET) — ما فيها أي أمر.
 */
const LUCI_CORE = new Set(['baseclass', 'dom', 'form', 'fs', 'network', 'poll', 'request', 'rpc', 'ui', 'uci', 'view', 'validation', 'firewall', 'tools.widgets', 'tools.prng', 'tools.views', 'tools.firewall', 'protocol.static', 'cbi', 'luci']);
export function luciModernRefs(path: string, text: string): string[] {
  const out = new Set<string>();
  if (/\/cgi-bin\/luci(\/;stok=[^/]+)?\/admin\/menu$/.test(path)) {
    let j: any = null;
    try { j = JSON.parse(text); } catch {}
    const walk = (n: any, depth: number) => {
      if (!n || typeof n !== 'object' || depth > 8) return;
      const a = n.action;
      if (a && a.type === 'view' && typeof a.path === 'string' && /^[\w./-]{1,80}$/.test(a.path) && !a.path.includes('..')) {
        out.add(`/luci-static/resources/view/${a.path}.js`);
      }
      if (n.children && typeof n.children === 'object') for (const k of Object.keys(n.children)) walk(n.children[k], depth + 1);
    };
    walk(j, 0);
  } else if (/^\/luci-static\/resources\/.+\.js$/.test(path)) {
    for (const m of text.matchAll(/['"]require ([\w.]{2,60})(?: as \w+)?['"]/g)) {
      const name = m[1];
      if (LUCI_CORE.has(name)) continue;
      out.add(`/luci-static/resources/${name.replace(/\./g, '/')}.js`);
    }
  }
  return [...out];
}

/** صفحات ASP اللي اسمها أمر — ما تنفتح في الجامع */
export const ASP_ACTION = /(reboot|logout|loginout|reset|restore|factory|upgrade|firmware|backup|apply|save|commit|delete|del_|restart|shutdown)/i;

export function findRefs(text: string): string[] {
  const refs = new Set<string>();
  for (const m of text.matchAll(/<script[^>]+src=["']?([^"'\s>]+)/gi)) refs.add(m[1]);
  // Vue/Webpack: <link href=/js/chunk-xxxx.js rel=prefetch> (بدون علامات تنصيص) — فيها صفحات الإعدادات (OPPO T1a، ٢٦ أكتوبر)
  for (const m of text.matchAll(/<link[^>]+href=["']?([^"'\s>]+\.js)(?:[?#][^"'\s>]*)?["']?/gi)) refs.add(m[1]);
  for (const m of text.matchAll(/["'`]([\w./-]{1,120}\.(?:js|html?))(?:[?#][^"'`]*)?["'`]/gi)) refs.add(m[1]);
  // صفحات ASP (Gemtek «sysconf.cgi» — Tfqq-124gn موبايلي، ١١ ديسمبر: login.asp و engineering_status.asp تنذكر بس كنصوص
  // في init.js/redirect.js، فما كانت تنجمع وضاعت صفحة الدخول). GET بس، وأي اسم فيه أمر ما ينفتح.
  for (const m of text.matchAll(/["'`]([\w./-]{1,100}\.asp)(?:[?#][^"'`]*)?["'`]/gi)) {
    if (!ASP_ACTION.test(m[1])) refs.add(m[1]);
  }
  // صفحات بروابط hash تنحمّل بـ jQuery: href="#/bandSelect" + $('#main').load(`${href.substring(2)}.html`)
  // (جيب M2A-77، ٨ نوفمبر — ~٤٠ صفحة: الترددات وقفل البرج ومعلومات الشبكة ما تبان كروابط عادية)
  if (/\.load\(/.test(text) && /substring\(2\)[^;]{0,40}\.html/.test(text)) {
    for (const m of text.matchAll(/href=["']#\/([\w-]{2,40})["']/g)) refs.add(`${m[1]}.html`);
  }
  // قائمة LuCI بعد الدخول (سلام OpenWrt — ٢٠ نوفمبر): <a href="/cgi-bin/luci/;stok=…/admin/…"> صفحات عرض بدون امتداد —
  // صفحات المودم والإشارة بأسماء تختلف من راوتر لراوتر، فنلحق القائمة نفسها بدل التخمين. أي رابط فيه أمر (LUCI_ACTION) ما ينفتح.
  for (const m of text.matchAll(/href=["'](\/cgi-bin\/luci\/(?:;stok=[0-9a-f]{8,64}\/)?admin\/[\w\/-]{2,80})["']/gi)) {
    if (!LUCI_ACTION.test(m[1])) refs.add(m[1]);
  }
  // Webpack: {"chunk-xxx":"hash"} + static/js/
  if (/static\/js\//.test(text)) {
    const map = text.match(/\{("chunk-[\w-]+":"[0-9a-f]+",?)+\}/);
    if (map) for (const m of map[0].matchAll(/"(chunk-[\w-]+)":"([0-9a-f]+)"/g)) refs.add(`/static/js/${m[1]}.${m[2]}.js`);
  }
  return [...refs];
}

/**
 * Webpack بأسماء القطع (هواوي H155-383 — Vue): A.p+"js/"+({0:"common",55:"lockband",70:"networkmode",…}[e]||e)+".js"
 * — صفحات الترددات ووضع الشبكة والأبراج ما تبان كروابط، فنطلّعها من الخريطة.
 * صفحات الشبكة أول (الحد ١٥٠ ملف)، والباقي بعدها.
 */
const NET_CHUNK = /band|net|mode|cell|lock|signal|freq|developer|antenna|common|login|device/i;
export function namedChunks(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/["']([\w./-]*js\/)["']\s*\+\s*\(\{([^{}]{1,30000})\}\[\w+\]\s*\|\|\s*\w+\)\s*\+\s*["']\.js/g)) {
    for (const n of m[2].matchAll(/(?:\d+|"[\w-]+")\s*:\s*"([\w.-]+)"/g)) out.push(m[1] + n[1] + '.js');
  }
  const uniq = [...new Set(out)];
  return [...uniq.filter(f => NET_CHUNK.test(f)), ...uniq.filter(f => !NET_CHUNK.test(f))].slice(0, 120);
}

/**
 * Webpack (create-react-app) بخريطة هاش منفصلة — D-Link DWR-2000M (٣١ أكتوبر، وصل ٢ من ~٥٠ ملف):
 *   "static/js/"+({}[e]||e)+"."+{0:"ba75d680",1:"f653a391",…}[e]+".1643359712666.js"
 * الاسم من الخريطة الأولى (لو فاضية = رقم القطعة) + الهاش من الثانية + اللاحقة.
 */
export function craChunks(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/["']([\w./-]*js\/)["']\s*\+\s*\(\{([^{}]{0,20000})\}\[\w+\]\s*\|\|\s*\w+\)\s*\+\s*["']\.["']\s*\+\s*\{([^{}]{1,40000})\}\[\w+\]\s*\+\s*["']([\w.-]*\.js)["']/g)) {
    const names: Record<string, string> = {};
    for (const n of m[2].matchAll(/(\d+|"[\w-]+")\s*:\s*"([\w.-]+)"/g)) names[n[1].replace(/"/g, '')] = n[2];
    for (const h of m[3].matchAll(/(\d+|"[\w-]+")\s*:\s*"([0-9a-f]{4,})"/g)) {
      const id = h[1].replace(/"/g, '');
      out.push(`${m[1]}${names[id] ?? id}.${h[2]}${m[4]}`);
    }
  }
  return [...new Set(out)].slice(0, 120);
}

/**
 * RequireJS بـ data-main (أو محمّل FiberHome المخفي _0x…_("/src/main.js") اللي يسوي نفسه) ← baseUrl = مجلد السكربت.
 * FiberHome LG6851F (٣١ أكتوبر، ملف AUTH): getRoute('content/pages/frequencyLockSet') = /src/content/pages/frequencyLockSet.js
 * و require(['./index']) = /src/index.js — كنا نطلبها من الجذر ← 400 وضاعت كل صفحات الإعدادات.
 */
export function dataMainBase(text: string): string | null {
  // data-main العادي يتعامل معه readAmdConfig (ويحترم baseUrl لو موجود) — هنا المحمّل المخفي بس
  const m = text.match(/\b_0x\w+_\(\s*["'](\/[\w./-]+?)(?:\.js)?["']\s*\)/);
  return m ? m[1].replace(/[^/]+$/, '') : null;
}
const NET_PAGE = /freq|band|lock|network|net|rf|signal|carrier|antenna|cell|mode|wifi|wlan|apn|nat|upnp|dmz|led|reboot|config/i;
export function amdModuleIds(text: string, base: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/(?:getRoute|require)\(\s*\[?\s*["']((?:\.\/)?[a-zA-Z][\w/.-]*)["']/g)) {
    const id = m[1];
    if (/\.(js|html?|css)$/i.test(id) || !/\//.test(id.replace(/^\.\//, '')) && !id.startsWith('./')) continue;   // ملفات كاملة (findRefs) أو أسماء مكتبات (vue…)
    const rp = resolvePath(id + '.js', base + 'x');
    if (rp) out.push(rp);
  }
  const u = [...new Set(out)];
  return [...u.filter(f => NET_PAGE.test(f.split('/').pop() ?? '')), ...u.filter(f => !NET_PAGE.test(f.split('/').pop() ?? ''))];
}

/**
 * ZTE (MC801A Pro/MC888…، ٣٠ أكتوبر): قائمة الصفحة {hash:"#mobile_network",path:"network/mobile_network"} —
 * router.js يحمّل "text!tmpl/<path>.html" والموديول "<path>" (= /js/<path>.js). شاشات الترددات والأبراج والواي فاي
 * كلها هنا وما لها رابط ثابت، فبدونها الملف ناقص. الأهم أول (شبكة/أبراج/واي فاي) لأن عدد الملفات محدود.
 */
export function zteMenuPaths(text: string): string[] {
  const paths = [...new Set([...text.matchAll(/\{\s*hash\s*:\s*["']#[\w-]+["']\s*,\s*path\s*:\s*["']([\w/-]{1,60})["']/g)].map(m => m[1]))];
  const key = /network|band|cell|lock|signal|wifi|wlan|adm|status|device/i;
  const ordered = [...paths.filter(p => key.test(p)), ...paths.filter(p => !key.test(p))];
  return ordered.flatMap(p => ['/js/' + p + '.js', '/tmpl/' + p + '.html']).slice(0, 80);
}

/** <base href="/web_whw/"> ← "/web_whw/" (محلي بس) */
export function baseHrefOf(text: string): string | null {
  const m = text.match(/<base[^>]+href=["']?([^"'\s>]+)/i);
  if (!m || /^(https?:)?\/\//i.test(m[1])) return null;
  const h = ('/' + m[1].replace(/^\/+/, '')).replace(/\/?$/, '/');
  return h === '/' ? null : h;
}
/**
 * Angular (runtime.*.js): الصفحات تنحمّل كقطع «<رقم>.<هاش>.js» من خريطة مثل {123:"0a1b2c3d4e5f6a7b",…}
 * — نطلّع أسماء القطع عشان تنجمع (Nokia — تقرير ٢٧ أكتوبر).
 */
export function angularChunks(text: string): string[] {
  if (!/\.u\s*=|"\.js"|\+"\.js"/.test(text)) return [];
  const out = new Set<string>();
  for (const map of text.matchAll(/\{((?:\s*(?:\d+|"[\w-]+"|[A-Za-z_$][\w$]*)\s*:\s*"[0-9a-f]{8,20}"\s*,?)+)\}/g)) {
    for (const m of map[1].matchAll(/(\d+|"[\w-]+"|[A-Za-z_$][\w$]*)\s*:\s*"([0-9a-f]{8,20})"/g)) out.add(`${m[1].replace(/"/g, '')}.${m[2]}.js`);
  }
  return [...out].slice(0, 120);
}

/** احتياط: ما نرسل رموز جلسة أو قيم خانات حتى لو موجودة في الصفحة */
export function scrub(text: string): string {
  return scrubCtors(text)
    .replace(/(<meta[^>]+name=["']?csrf[\w-]*["']?[^>]*content=)["'][^"']*["']/gi, '$1"«محذوف»"')
    // اسم مستخدم LuCI المعبّى بالصفحة (root/admin) مو سر — نخليه عشان نعرف وش الراوتر يبي (سلام OpenWrt — ٢٠ نوفمبر)
    .replace(/<input[^>]*>/gi, tag => /name=["']?luci_username\b/i.test(tag) ? tag : tag.replace(/(\svalue=)["'][^"']*["']/i, '$1"«محذوف»"'));
}

/** أصل الرابط (http://host) — للـ Referer */
export function originOf(url: string): string {
  return url.match(/^https?:\/\/[^/]+/i)?.[0] ?? '';
}

/** ترويسات جلسة من الدرايفر (كوكي يدوي — هواوي ONT) للصفحات اللي بعد الدخول؛ فاضي = جرة النظام */
let authHdr: Record<string, string> = {};
/** سحب من خلال الدرايفر (نفس جلسته) — هواوي ONT */
let authFetch: ((path: string) => Promise<{ ok: boolean; status: number; text: string; type: string }>) | null = null;
async function get(url: string, ms = 6000, method: 'GET' | 'POST' = 'GET'): Promise<{ ok: boolean; text: string; type: string; status: number }> {
  if (authFetch && method === 'GET') {
    try {
      const path = url.replace(/^https?:\/\/[^/]+/i, '') || '/';
      return await authFetch(path);
    } catch { return { ok: false, text: '', type: '', status: 0 }; }
  }
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    // Referer = صفحة الراوتر نفسها: TP-Link (Archer MR600 — ٢٧ أكتوبر) يرفض/يرجّع صفحة الدخول لأي ملف بدونه،
    // فوصلنا index.html بس وضاعت encrypt.js / lib.js / oid_str.js / jquery.tp.min.js
    // credentials: الكوكي من دخول التطبيق (للصفحات اللي بعد الدخول — afterLoginPages)
    const manual = !!authHdr.Cookie;
    const r = await fetch(url, { method, signal: ctrl.signal, cache: 'no-store', credentials: manual ? 'omit' : 'include', headers: { Referer: originOf(url) + '/', ...authHdr } } as any);
    const type = r.headers.get('content-type') || '';
    const text = await r.text();
    return { ok: r.ok, text, type, status: r.status };
  } catch (e) {
    return { ok: false, text: '', type: '', status: (e as any)?.name === 'AbortError' ? -1 : 0 };
  } finally {
    clearTimeout(t);
  }
}

export interface DumpFile { p: string; t: string }

/** سطر «ما وصل» للـ README: وش رد الراوتر بالضبط (قبل: أي فشل ينبلع بصمت — main.html في FiberHome ما ندري وش صار له) */
export function missLine(p: string, r: { ok: boolean; status: number; text: string }, sameAsHome = false): string {
  if (sameAsHome) return `✗ ${p} ← رجّع صفحة البداية بدل الملف`;
  if (r.status === -1) return `✗ ${p} ← انتهت المهلة`;
  if (r.status === 0) return `✗ ${p} ← ما رد (انقطع الطلب)`;
  if (r.ok && !r.text) return `✗ ${p} ← فاضي (${r.status})`;
  return `✗ ${p} ← HTTP ${r.status}`;
}
/**
 * هواوي يرد 200 بـ XML خطأ لأي ملف مو موجود: <error><code>100002</code> (مو موجود) / 100003 (يحتاج دخول).
 * كنا نحفظها ملفات (٨٨ بايت) — E5785 (٣١ أكتوبر): ٧٠ ملف فاضي من ٨٦ وضاعت الصفحات الحقيقية تحت الحد.
 */
export function huaweiErrorCode(text: string): string | null {
  if (text.length > 400) return null;
  const m = text.match(/^\s*(?:<\?xml[^>]*>\s*)?<error>\s*<code>\s*(\d{6})\s*<\/code>/);
  return m ? m[1] : null;
}
/** الصفحات (.html) أول: هي اللي تهمنا لو ما وصلت — والـ js المخمّنة من النصوص كثير منها 404 طبيعي */
function topMisses(m: string[], n = 25): string[] {
  return [...m.filter(x => /\.html?\b/.test(x)), ...m.filter(x => !/\.html?\b/.test(x))].slice(0, n);
}

/** صفحة http اللي وظيفتها بس «روح لـ https» (TP-Link: زر يرسل /cgi/welcome ويرجع Location) */
export function isHttpsWelcome(text: string): boolean {
  return /\/cgi\/welcome/.test(text) && /go-https-modal|visitHttpsNote/.test(text);
}

/** أسماء صفحات الدخول المشهورة — تنجرّب (GET) لو ما لقينا خانة كلمة مرور في الملفات */
/** مسار فيه نفس المجلد ٣ مرات ورا بعض (js/js/js/) = روابط نسبية تدور على نفسها */
const LOOP_PATH = /(\/[^/]+)\1\1\//;
/** بصمة سريعة للمحتوى (الطول + FNV-1a) — بدون مكتبات */
export function contentKey(t: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return `${t.length}:${h.toString(16)}`;
}

export const LOGIN_GUESS = ['/login.html', '/login.htm', '/login.asp', '/login.php', '/html/login.html', '/html/login.htm', '/index.asp', '/index.htm',
  '/home.asp', '/main.html', '/webpages/login.html', '/web/login.html', '/admin/login.html', '/ui/login.html', '/cgi-bin/luci/', '/login/login.html'];
/** فيه صفحة دخول بين الملفات؟ (خانة كلمة مرور أو كود دخول معروف) */
export function hasLoginForm(files: DumpFile[]): boolean {
  return files.some(f => /type\s*=\s*["']?password|name\s*=\s*["']?(?:\w*pass\w*|luci_password)\b|goformId\s*:\s*["']LOGIN|challenge_login|\/cgi\/login|account\W+login/i.test(f.t));
}
/** شاشات «text!tmpl/<اسم>.html» من paths (بدون المكتبات) */
export function tmplScreens(amd: AmdConfig): string[] {
  const LIB = /3rd|\blib\b|libs?\/|jquery|knockout|underscore|echarts|crypto|base64|require|bootstrap|i18n|tmpl|text$/i;
  const out: string[] = [];
  for (const [k, v] of Object.entries(amd.paths)) {
    if (!/^[a-z][\w]{2,40}$/i.test(k) || LIB.test(k) || LIB.test(v) || ['text', 'tmpl', 'service', 'set', 'lib', 'main'].includes(k)) continue;
    const f = idToFile(`text!tmpl/${k}.html`, amd);
    const rp = f ? resolvePath(f, '/index.html') : null;
    if (rp) out.push(rp);
  }
  // الشبكة والترددات أول (الحد ١٥٠ ملف)
  const key = /net|band|lock|cell|signal|apn|lte|mode|status|info|device|sim|wifi/i;
  return [...out.filter(f => key.test(f)), ...out.filter(f => !key.test(f))].slice(0, 60);
}
/** بصمات العائلات — من كود الدرايفرات (يساعد نعرف الراوتر من نظرة) */
const FAMILY_SIGS: [string, RegExp][] = [
  ['ZTE goform', /goform_get_cmd_process|goform_set_cmd_process/],
  ['ZTE reqproc (Cool4G)', /reqproc\/proc_(get|post)/],
  ['ZTE ubus (G5/U60)', /\/ubus\/?["'?]|ubus_rpc_session/],
  ['هواوي /api/', /\/api\/webserver|SesTokInfo|challenge_login/],
  ['هواوي ONT', /\/asp\/GetRandCount|LoadFrame|hwonttable/],
  ['ZTE loginData (H188A)', /_type=loginData&_tag=login_entry|_type=menuView/],
  ['ASR api.cgi (Aurora / SAM)', /api\.cgi\?path=|ajax_calls\.js/],
  ['TP-Link MR (oid)', /oid_str\.js|\/cgi_gdpr/],
  ['TP-Link GDPR', /getGDPRParm|gdprProxy/],
  ['TP-Link Vue (webpages)', /\/webpages\/js\//],
  ['OpenWrt LuCI', /\/cgi-bin\/luci|luci-static/],
  ['ZLT war', /\/cgi-bin\/http\.cgi|\\war\\|simcom_war/],
  ['SRT / 5G Device', /\/goform\/login|get_mgdb_params/],
  ['Asiatelco /schd/', /\/rest\/1\.0\/|\/schd\//],
  ['Gemtek sysconf', /sysconf\.cgi/],
  ['Nokia FastMile', /_web_app\.cgi|service_function_web_app/],
  ['FiberHome', /FHNCAPIS|DO_WEB_LOGIN/],
  ['Zyxel', /\/cgi-bin\/DAL\?oid=|UserLogin/],
  ['Inseego', /\/srv\/status|mondo/i],
  ['Netgear Nighthawk (aircard)', /NetgearStrings\.js|\/api\/model\.json/],
  ['Green Packet', /\/web\/v1\//],
  ['OPPO', /\/api\/web\/|cpe-oppo/i],
  ['Tenda', /reasy-ui|goform\/getHomePageInfo/],
  ['Ubiquiti airOS', /UBNT\.|uisp/i],
];
export function dumpSummary(base: string, files: DumpFile[], misses: string[], o: { afterLogin: boolean; full: boolean }): string {
  const all = files.map(f => f.t).join('\n');
  const fam = FAMILY_SIGS.filter(([, re]) => re.test(all)).map(([n]) => n);
  // ترتيب: اسم الملف فيه login ← كود دخول معروف ← أي خانة كلمة (شاشات الواي فاي فيها خانات كلمة كثير — MU5001 ١١ ديسمبر)
  const loginScore = (f: DumpFile) => (/login/i.test(f.p) ? 4 : 0) + (/goformId\s*:\s*["']LOGIN|challenge_login|\/cgi\/login|account\W+login|luci_password|user_login/i.test(f.t) ? 2 : 0) + (/type\s*=\s*["']?password/i.test(f.t) ? 1 : 0);
  const loginFiles = files.map(f => ({ p: f.p, n: loginScore(f) })).filter(x => x.n > 0).sort((a, b) => b.n - a.n).map(x => x.p);
  const obf = files.filter(f => /var _0x[0-9a-f]{3,}\s*=\s*\[/.test(f.t)).map(f => f.p);
  const apis = new Set<string>();
  for (const m of all.matchAll(/["'`](\/?(?:cgi-bin\/[\w./-]+|api\/[\w./-]+|goform\/[\w.-]+|reqproc\/[\w.-]+|[\w-]+\.cgi))(?:[?"'`])/g)) apis.add(m[1].replace(/^\/?/, '/'));
  const kb = Math.round(files.reduce((n, f) => n + f.t.length, 0) / 1024);
  return [
    `Bandly — ملخص الجمع · ${base} · ${o.afterLogin ? 'بعد الدخول' : 'بدون دخول'}`,
    `الملفات: ${files.length} (${kb}KB)${o.full ? ' — وصلنا الحد (فيه ملفات ما انجمعت)' : ''} · ما وصل: ${misses.length}`,
    `العائلة المحتملة: ${fam.join(' · ') || 'ما عرفناها'}`,
    `صفحة/كود الدخول: ${loginFiles.slice(0, 8).join(' · ') || '✗ ما لقيناها'}`,
    obf.length ? `ملفات مموّهة (_0x): ${obf.slice(0, 8).join(' · ')}` : '',
    `روابط الأوامر في الكود (${apis.size}): ${[...apis].slice(0, 60).join(' · ')}`,
  ].filter(Boolean).join('\n');
}

export async function collectRouterFiles(host: string, onStep?: (n: number) => void, opts?: { start?: string[]; afterLogin?: boolean; headers?: Record<string, string>; fetcher?: (path: string) => Promise<{ ok: boolean; status: number; text: string; type: string }> }): Promise<{ files: DumpFile[]; skipped: string[] }> {
  if (!isLanHost(host)) throw new Error('العنوان لازم يكون محلي');
  authHdr = opts?.headers ?? {};
  authFetch = opts?.fetcher ?? null;
  let base = 'http://' + host.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  // TP-Link Archer NX200 (١٥ نوفمبر): صفحة http «ترحيب» بس تحوّل لـ https (/cgi/welcome) — كل ملف ثاني يرجّعها،
  // فوصلنا ١٠ ملفات بدون صفحة الدخول ولا أوامر الإشارة. لو كذا نجمع من https (شهادة ذاتية — محلي بس).
  if (!opts?.afterLogin && !authFetch && !opts?.start?.length) {
    const home = await get(base + '/');
    if (home.ok && isHttpsWelcome(home.text)) {
      const sb = base.replace(/^http:/, 'https:');
      const h2 = await get(sb + '/');
      if (h2.ok && h2.text && !isHttpsWelcome(h2.text)) base = sb;
    }
    // هواوي فايبر DN8245V-56 (٤ ديسمبر): «/» = LoadFrame ← https://<host>:SSLPort — ٥ ملفات كلها هالصفحة بس (٢ كيلو)
    const ontPort = home.ok ? ontHttpsPort(home.text) : null;
    if (ontPort) {
      const sb = base.replace(/^http:/, 'https:') + (ontPort === 443 ? '' : ':' + ontPort);
      const h2 = await get(sb + '/');
      if (h2.ok && h2.text && !ontHttpsPort(h2.text)) base = sb;
    }
  }
  const files: DumpFile[] = [];
  const skipped: string[] = [];
  const seen = new Set<string>();
  const queue: string[] = opts?.start?.length ? [...opts.start] : ['/'];
  const misses: string[] = [];
  let total = 0;
  let maxFiles = MAX_FILES;
  let homeSample = '';
  let homeLen = 0;
  /** بصمة كل محتوى جمعناه ← أول مسار جاب هالمحتوى */
  const bodies = new Map<string, string>();
  /** إعداد RequireJS (المسار الأساسي + paths) — لو الصفحة تستخدمه */
  let amd: AmdConfig | null = null;
  /** مجلد <base href> لو الصفحة تحدده */
  let appBase = '';
  /** مجلد data-main (RequireJS) — FiberHome LG6851F: /src/ */
  let dmBase = '';
  /** مجلد آخر صفحة HTML حمّلت سكربتات (هواوي القديم: /html/index.html ← ../js/main.js) — أسماء الصفحات داخل السكربت تنحسب منها */
  let pageDir = '';
  for (let pass = 0; pass < 2; pass++) {
  if (pass === 1) {
    // ما لقينا صفحة دخول (خانة كلمة مرور) ← نجرّب أسماءها المشهورة (GET بس). Tfqq-124gn ١١ ديسمبر: login.asp
    // ما كانت مذكورة كرابط عادي، وبدونها ما نعرف كيف الراوتر يبي الكلمة ونرجع نطلب الملفات مرة ثانية.
    if (opts?.afterLogin || authFetch || hasLoginForm(files)) break;
    for (const g of LOGIN_GUESS) if (!seen.has(g) && !queue.includes(g)) queue.push(g);
  }
  while (queue.length && files.length < maxFiles && total < MAX_TOTAL) {
    const p = queue.shift()!;
    if (seen.has(p)) continue;
    seen.add(p);
    if (TPWEB_SKIP.test(p)) continue;
    if (TPWEB.test(p)) maxFiles = MAX_FILES_TPWEB;
    if (SKIP.test(p)) { skipped.push(p); continue; }
    if (LOOP_PATH.test(p)) { skipped.push(`${p} (مسار مكرر)`); continue; }
    // LuCI بعد الدخول: روابط القائمة فيها خروج/إعادة تشغيل/ضبط مصنع… — ما نفتحها (الخروج يقتل الجلسة ونخسر الباقي)
    if (LUCI_DANGER.test(p) || (/\/admin\//.test(p) && LUCI_ACTION.test(p))) { skipped.push(`${p} (ما نفتحه — أمر)`); continue; }
    if (ES5_TWIN.test(p) && (seen.has(p.replace(/-es5\./i, '-es2015.')) || queue.includes(p.replace(/-es5\./i, '-es2015.')))) { skipped.push(p); continue; }
    let r = await get(base + p);
    // انقطع الطلب (مو مهلة) ← مرة ثانية: الآيفون يعيد استخدام اتصال قفله الراوتر (Inseego MiFi 8000 — FULL ٧ نوفمبر: ١٢ صفحة «ما رد»)
    // (/diagnostics/ في MiFi انقطع مرتين ورا بعض ← لين مرتين، بفاصل ثانية)
    for (let k = 0; k < 2 && r.status === 0; k++) { await new Promise(res => setTimeout(res, 1000)); r = await get(base + p); }
    // LuCI (OpenWrt — 5G CPE Pro 7، ١ نوفمبر) يرد صفحة الدخول نفسها بحالة 403 لما ما فيه جلسة — هي اللي نبيها
    const loginPage = r.status === 403 && /luci_password|name=["']?password|<form/i.test(r.text);
    if ((!r.ok && !loginPage) || !r.text) { misses.push(missLine(p, r)); continue; }
    // راوترات ترجع الصفحة الرئيسية لأي رابط مو موجود — ما نكررها (بس نكتب إنه صار)
    // نفس أول ٤٠٠ حرف **وبنفس الحجم تقريباً** — صفحات Inseego MiFi كلها تبدأ بنفس الرأس (81KB للرئيسية و46–67KB للباقي):
    // كنا نرمي كل صفحات الإعدادات «رجّع صفحة البداية» (FULL ٧ نوفمبر ٦:٠٦). الراوتر اللي يرجّع الرئيسية فعلاً = نفس الحجم.
    if (p !== '/' && homeSample && r.text.slice(0, 400) === homeSample && Math.abs(r.text.length - homeLen) <= Math.max(64, homeLen * 0.02)) { misses.push(missLine(p, r, true)); continue; }
    const hwErr = huaweiErrorCode(r.text);
    if (hwErr) { misses.push(`✗ ${p} ← رد هواوي ${hwErr}${hwErr === '100002' ? ' (مو موجود)' : hwErr === '100003' ? ' (يحتاج دخول)' : ''}`); continue; }
    if (p === '/') { homeSample = r.text.slice(0, 400); homeLen = r.text.length; }
    // نفس محتوى ملف جمعناه (الراوتر يرجّع صفحة الدخول لأي رابط — سلام JW515 ١١ ديسمبر: js/config.js ← js/js/config.js ← …
    // ١٤٨ نسخة من نفس الصفحة وضاع الحد). ما نحفظه ولا نلحق روابطه.
    const fp = contentKey(r.text);
    const dupOf = r.text.length > 512 ? bodies.get(fp) : undefined;
    if (dupOf) { misses.push(`✗ ${p} ← نفس محتوى ${dupOf} (الراوتر يرجّع نفس الصفحة)`); continue; }
    if (r.text.length > 512) bodies.set(fp, p);
    const t = scrub(r.text.slice(0, MAX_FILE));
    // مسار بدون امتداد (صفحات LuCI: /cgi-bin/luci و /cgi-bin/luci/;stok=X/admin/…) ← نحفظه <المسار>/index.html.
    // قبل: «/cgi-bin/luci/;stok=X» ينحفظ ملف، وبعدين «…/;stok=X/admin/status/nr» يبي نفس الاسم مجلد ← السيرفر
    // يطيح والصفحات «ما وصل» كلها (Pro7 — ١ نوفمبر).
    const last = p.replace(/\/+$/, '').split('/').pop() ?? '';
    files.push({ p: p === '/' ? '/index.html' : !last.includes('.') ? `${p.replace(/\/+$/, '')}/index.html` : p, t });
    total += t.length;
    onStep?.(files.length);
    // FiberHome LG6851F: checkBrowser.js يحمّل polyfill.min.js (فيه $post والتشفير) بكود مخفي (hex) — ما يبان كرابط
    if (/_0xdx2|DO_WEB_LOGIN/.test(r.text) && !seen.has('/plugins/polyfill.min.js') && !queue.includes('/plugins/polyfill.min.js')) queue.push('/plugins/polyfill.min.js');
    // <base href="/web_whw/"> (Nokia — Angular): الروابط النسبية تنحسب منه مو من مكان الصفحة
    const bh = baseHrefOf(r.text);
    if (bh) appBase = bh;
    // ملفات السكربت داخل مجلد الـ base تحمّل قطعها من نفس المجلد (publicPath)
    const from = bh ? bh + 'index.html' : p === '/' ? '/index.html' : p;
    // اسم نسبي داخل سكربت (location.href="main.html" في /js/login.js) ينحسب في المتصفح من الصفحة مو من مكان
    // السكربت — كنا نطلب /js/main.html وتضيع صفحة الإعدادات (FiberHome LG6851F). نجرّب الاثنين.
    const isJs = /\.js$/i.test(p);
    if (/\.html?$/i.test(p) && p !== '/' && /<script[^>]+src=/i.test(r.text)) pageDir = p.replace(/[^/]*$/, '');
    for (const rp of luciModernRefs(p, r.text)) if (!seen.has(rp) && !queue.includes(rp)) queue.push(rp);
    for (const ref of [...findRefs(r.text), ...angularChunks(r.text)]) {
      const cands = [resolvePath(ref, from)];
      if (isJs && !bh && !/^\.{0,2}\//.test(ref)) {
        cands.push(resolvePath(ref, '/index.html'));
        if (pageDir && pageDir !== '/' && /\.html?$/i.test(ref)) cands.unshift(resolvePath(ref, pageDir + 'index.html'));
      }
      for (const rp of cands) if (rp && !seen.has(rp) && !queue.includes(rp)) queue.push(rp);
    }
    // <meta http-equiv="refresh" content="0; URL=cgi-bin/luci/"> — صفحة OpenWrt/LuCI الافتراضية (5G CPE Pro 7، ١ نوفمبر:
    // index.html ٤٩٠ بايت وبس، والسحب وقف عنده). نلحق التحويل مثل المتصفح.
    for (const m of r.text.matchAll(/<meta[^>]+http-equiv\s*=\s*["']?refresh["']?[^>]*content\s*=\s*["'][^"']*?url\s*=\s*([^"'>\s;]+)/gi)) {
      const rp = resolvePath(m[1].trim(), from);
      if (rp && !seen.has(rp) && !queue.includes(rp)) queue.push(rp);
    }
    const dmb = dataMainBase(r.text);
    if (dmb) dmBase = dmb;
    if (dmBase) for (const rp of amdModuleIds(r.text, dmBase)) {
      if (!seen.has(rp) && !queue.includes(rp)) queue.push(rp);
    }
    // ZTE: شاشات القائمة (path:"network/…") ← /js/<path>.js + /tmpl/<path>.html
    for (const rp of zteMenuPaths(r.text)) {
      if (!seen.has(rp) && !queue.includes(rp)) queue.push(rp);
    }
    // قطع Webpack بالأسماء: المسار من publicPath (مجلد الصفحة) مو من مكان main.js — "js/lockband.js" ← /js/lockband.js
    for (const ref of [...namedChunks(r.text), ...craChunks(r.text)]) {
      const rp = resolvePath(ref, (appBase || '/') + 'index.html');
      if (rp && !seen.has(rp) && !queue.includes(rp)) queue.push(rp);
    }
    amd = readAmdConfig(r.text, amd);
    // قوالب الشاشات بالاسم وقت التشغيل: require(["text!tmpl/"+path+".html", path]) — كل اسم في paths = شاشة
    // (knockout: Cool4G / S8ID / XFNJ — ١١ ديسمبر: /subpg/<شاشة>.html فيها خانات الترددات والشبكة وما كانت تنجمع)
    if (amd && /["']text!tmpl\/["']\s*\+/.test(r.text)) {
      for (const f of tmplScreens(amd)) if (!seen.has(f) && !queue.includes(f)) queue.push(f);
    }
    // data-main معروف (FiberHome: /src/) ← الموديولات من مجلده مو من الجذر (كانت طلبات 400 زايدة)
    if (amd && dmBase) amd = { ...amd, base: dmBase };
    if (amd) {
      for (const id of findAmdIds(r.text, p)) {
        const f = idToFile(id, amd);
        const rp = f ? resolvePath(f, '/index.html') : null;
        if (rp && !seen.has(rp) && !queue.includes(rp)) queue.push(rp);
      }
    }
  }
  }
  // FiberHome: أسماء الإعدادات (x_NetworkSettings_obj… ٥٩٢ اسم) ما هي ملف ثابت — الصفحة تطلبها وقت التشغيل
  // بـ get_xmlnode_js_file (بدون دخول، «nocheck») وتسوي لها eval. نطلبها بنفس الطريقة ونحفظ النص بس.
  const fh = !opts?.afterLogin && files.some(f => (/get_xmlnode_js_file/.test(f.t) && /FHNCAPIS/.test(f.t)) || /DO_WEB_LOGIN/.test(f.t));
  if (fh) {
    const r = await fiberhomeNodes(base);
    files.push(r.ok ? { p: '/_bandly/xmlnode.js', t: scrub(r.text.slice(0, MAX_FILE)) } : { p: '/_bandly/xmlnode-error.txt', t: r.text });
    // وش يرد الراوتر على أوامر التعرّف (بدون دخول) — عشان نعرف ليش التطبيق ما تعرّف عليه
    const probe: string[] = [];
    for (const q of ['is_encrypt', 'get_refresh_sessionid']) {
      const x = await get(`${base}/api/tmp/FHNCAPIS?ajaxmethod=${q}&_=${Math.random()}`);
      probe.push(`GET FHNCAPIS ${q} → ${x.ok ? 'ok' : 'فشل'} ${x.type} · ${x.text.slice(0, 160).replace(/"sessionid"\s*:\s*"[^"]*"/, '"sessionid":"«محذوف»"')}`);
    }
    files.push({ p: '/_bandly/probe.txt', t: probe.join('\n') });
    onStep?.(files.length);
  }
  // TP-Link 4G (Archer MR…): المفتاح العام nn/ee وseq وحالة الدخول — الصفحة تطلبها POST بدون دخول.
  // نحتاج شكل الرد (JSON ولا var nn=…) عشان نعرف أي نسخة تشفير عنده — المفتاح عام مو سر
  if (!opts?.afterLogin && files.some(f => /\/cgi\/getParm/.test(f.t))) {
    const probe: string[] = [];
    for (const q of ['/cgi/getParm', '/cgi/getBusy', '/cgi/getGDPRParm']) {
      const x = await get(base + q, 6000, 'POST');
      probe.push(`POST ${q} → ${x.ok ? 'ok' : 'فشل'} ${x.type} · ${x.text.slice(0, 600)}`);
    }
    files.push({ p: '/_bandly/probe.txt', t: probe.join('\n') });
    onStep?.(files.length);
  }
  // فحوص حية بدون دخول (٣٠ أكتوبر — MC801A Pro: الملفات قالت «G5» بس الراوتر نفسه رد /ubus/ = 404)
  if (!opts?.afterLogin) try {
    const live = await liveChecks(base, files.map(f => f.t).join('\n'));
    if (live) { files.push({ p: '/_bandly/live.txt', t: live }); onStep?.(files.length); }
  } catch {}
  // ملخص للمبرمج: وش العائلة المحتملة، وين صفحة الدخول، وش ناقص — عشان ما نرجع نطلب من العضو
  try { files.push({ p: '/_bandly/summary.txt', t: dumpSummary(base, files, [...new Set(misses)], { afterLogin: !!opts?.afterLogin, full: files.length >= maxFiles || total >= MAX_TOTAL }) }); } catch {}
  return { files, skipped: [...new Set(skipped), ...topMisses([...new Set(misses)])] };
}

// ═══ فحوص حية (قراءة بس، بدون دخول) ═══
/** أي قيمة شكلها سر تنحذف: الرموز والجلسات والكلمات والمعرّفات (IMEI/ICCID/MAC/SSID) و RD/LD */
const LIVE_SECRET = /(sessionid|session|token|sesinfo|tokinfo|passw\w*|psk|wpa\w*key|\bkey\b|secret|nonce|csrf|imei|imsi|iccid|\bmac\w*|ssid\w*|serial\w*|sn\b|\bRD\b|\bLD\b|msisdn|phone)/i;
export function scrubLive(text: string): string {
  return String(text ?? '')
    // JSON: "key":"value"
    .replace(/"([\w.-]{1,60})"\s*:\s*"([^"]*)"/g, (all, k, v) => (LIVE_SECRET.test(k) && v ? `"${k}":"«محذوف»"` : all))
    // XML: <key>value</key>
    .replace(/<([\w-]{1,60})>([^<]*)<\/\1>/g, (all, k, v) => (LIVE_SECRET.test(k) && v.trim() ? `<${k}>«محذوف»</${k}>` : all))
    // key=value
    .replace(/\b([\w.-]{1,60})=([^&\s"'<]+)/g, (all, k, v) => (LIVE_SECRET.test(k) ? `${k}=«محذوف»` : all));
}

/** ترويسات الرد اللي تكشف نوع الراوتر — بدون قيم الكوكي */
export function headerHints(h: { get(k: string): string | null } | undefined, status: number): string {
  if (!h) return '';
  const out: string[] = [];
  const sv = h.get('server'); if (sv) out.push(`server=${sv.slice(0, 60)}`);
  const wa = h.get('www-authenticate'); if (wa) out.push(`www-authenticate=${wa.replace(/nonce="[^"]*"/i, 'nonce="«محذوف»"').slice(0, 100)}`);
  const xp = h.get('x-powered-by'); if (xp) out.push(`x-powered-by=${xp.slice(0, 40)}`);
  const sc = h.get('set-cookie'); if (sc) out.push(`cookies=${[...sc.matchAll(/(?:^|[,;]\s*)([\w.-]{1,40})=/g)].map(m => m[1]).filter(n => !/^(path|domain|expires|max-age|samesite)$/i.test(n)).join(',')}`);
  const loc = h.get('location'); if (loc && status >= 300 && status < 400) out.push(`location=${loc.slice(0, 100)}`);
  return out.join(' · ');
}

async function req(url: string, method: 'GET' | 'POST' = 'GET', body?: string, ms = 5000, ctype = 'application/json'): Promise<string> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  const t0 = Date.now();
  try {
    const r = await fetch(url, {
      method, body, signal: ctrl.signal, cache: 'no-store',
      headers: { Referer: originOf(url) + '/', 'X-Requested-With': 'XMLHttpRequest', ...(body ? { 'Content-Type': ctype } : {}) },
    } as any);
    const text = await r.text();
    const hh = headerHints(r.headers, r.status);
    return `${r.status} · ${r.headers.get('content-type') || '?'} · ${text.length}B · ${Date.now() - t0}ms${hh ? ` · [${hh}]` : ''} · ${scrubLive(text).replace(/\s+/g, ' ').slice(0, 400)}`;
  } catch (e: any) {
    return `فشل (${e?.name === 'AbortError' ? 'ما رد خلال ' + ms / 1000 + 'ث' : String(e?.message ?? e).slice(0, 80)}) · ${Date.now() - t0}ms`;
  } finally {
    clearTimeout(t);
  }
}

/** الحقول العامة اللي تكشف نوع الفيرموير وطريقة الكتابة — بدون أي سر */
const ZTE_PUBLIC = 'wa_inner_version,cr_version,web_version,hardware_version,model_name,Language,loginfo,network_type,network_provider,lte_band_lock,nr5g_band_lock,net_select';

/**
 * أسئلة حية تنجاوب بدون دخول: هل فيه ubus؟ وش الإصدارات؟ وش يرد على أوامر القراءة العامة؟ https موجود؟
 * كل الطلبات قراءة (GET، أو POST قراءة مثل ubus "[]") — ولا أمر يغيّر شي.
 */
export async function liveChecks(base: string, allText: string): Promise<string> {
  const out: string[] = [`Bandly — فحوص حية (قراءة بس، بدون دخول) · ${base}`];
  const add = async (label: string, url: string, method: 'GET' | 'POST' = 'GET', body?: string) => out.push(`${label}: ${method} ${url.replace(base, '')} → ${await req(url, method, body)}`);
  await add('الصفحة', base + '/');
  out.push(`https: ${await req(base.replace(/^http:/, 'https:') + '/', 'GET', undefined, 4000)}`);
  if (/goform_get_cmd_process|goform_set_cmd_process/.test(allText)) {
    await add('ZTE إصدارات', `${base}/goform/goform_get_cmd_process?isTest=false&multi_data=1&cmd=${encodeURIComponent(ZTE_PUBLIC)}`);
    await add('ZTE ubus', base + '/ubus/', 'POST', '[]');
    await add('ZTE ubus GET', base + '/ubus');
    await add('ZTE شرايح الواي فاي', `${base}/goform/goform_get_cmd_process?isTest=false&cmd=queryWiFiChipAdvancedInfo`);
  }
  // Cool4G / S8ID (ZTE على reqproc) — نفس حقول ZTE العامة
  if (/reqproc\/proc_get/.test(allText)) {
    await add('reqproc إصدارات', `${base}/reqproc/proc_get?multi_data=1&cmd=${encodeURIComponent('cr_version,hw_version,loginfo,modem_main_state,network_type,network_provider,psw_fail_num_str,login_lock_time')}`);
    // Tozed (ZLT P11H · M30T) يقطع الطلب اللي فوق — نفس طلبات صفحته قبل الدخول
    if (/tz_account_power/.test(allText)) {
      await add('Tozed الدخول', `${base}/reqproc/proc_get?isTest=false&cmd=${encodeURIComponent('loginfo,tz_account_power,tz_build_time')}&multi_data=1`);
      await add('Tozed الحالة', `${base}/reqproc/proc_get?isTest=false&cmd=system_status`);
    }
  }
  // ASR (Aurora / SAM 4G) — أوامر قراءة عامة تستخدمها صفحة الدخول قبل الدخول
  if (/api\.cgi\?path=|ajax_calls\.js/.test(allText)) {
    await add('ASR الميزات', `${base}/api.cgi?path=router&method=get_feature_list&timeout=10`);
    await add('ASR محاولات الدخول', `${base}/api.cgi?path=account&method=get_retrytimes_and_time&timeout=10`, 'POST', JSON.stringify({ type: 'admin' }));
    await add('ASR حالة', `${base}/api.cgi?path=cm&method=get_link_context&timeout=10`);
  }
  // ZLT / SIMCom war — cmd 232 (وقت الدخول الجاي) قراءة عامة قبل الدخول
  if (/\/cgi-bin\/http\.cgi/.test(allText)) {
    await add('ZLT قبل الدخول', `${base}/cgi-bin/http.cgi`, 'POST', JSON.stringify({ cmd: 232, method: 'GET', language: 'EN', sessionId: '' }));
  }
  if (/\/api\/webserver|SesTokInfo|api\/device/.test(allText)) {
    await add('هواوي الجهاز', base + '/api/device/basic_information');
    await add('هواوي SesTokInfo', base + '/api/webserver/SesTokInfo');
    await add('هواوي token', base + '/api/webserver/token');
    await add('هواوي state-login', base + '/api/user/state-login');
  }
  return out.length > 2 ? out.join('\n') : out.join('\n');
}

/**
 * قراءة بس — نفس initPageConfigure في plugins/polyfill.min.js (بعد فك الـ packer):
 *   ١. GET /api/tmp/FHNCAPIS?ajaxmethod=is_encrypt ← {enable}
 *   ٢. GET /api/tmp/FHNCAPIS?ajaxmethod=get_refresh_sessionid ← {sessionid}
 *   ٣. POST /api/tmp/FHNCAPIS {dataObj:null, ajaxmethod:"get_xmlnode_js_file", sessionid} (AES لو enable=1) ← {xml}
 * ما نحفظ sessionid ولا نرسله — النص الراجع أسماء إعدادات عامة بس.
 */
export async function fiberhomeNodes(base: string): Promise<{ ok: boolean; text: string }> {
  const H = { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json, text/javascript, */*; q=0.01' };
  const step = async (name: string, url: string, init?: RequestInit) => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    try {
      const r = await fetch(url, { ...init, headers: { ...H, ...(init?.headers as any) }, signal: ctrl.signal, cache: 'no-store' } as any);
      const text = await r.text();
      if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
      return text;
    } catch (e: any) {
      throw new Error(e?.message?.startsWith(name) ? e.message : `${name}: ${e?.name === 'AbortError' ? 'ما رد' : String(e?.message ?? e).slice(0, 80)}`);
    } finally { clearTimeout(t); }
  };
  const api = `${base}/api/tmp/FHNCAPIS`;
  try {
    const enc = JSON.parse(await step('is_encrypt', `${api}?ajaxmethod=is_encrypt&_=${Math.random()}`));
    const encrypt = String(enc?.enable) === '1';
    const sid = String(JSON.parse(await step('get_refresh_sessionid', `${api}?ajaxmethod=get_refresh_sessionid&_=${Math.random()}`))?.sessionid ?? '');
    if (encrypt && sid.length < 16) return { ok: false, text: `get_refresh_sessionid: sessionid قصير (${sid.length})` };
    const raw = await step('get_xmlnode_js_file', `${api}?_${Math.random()}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: fhBody({ dataObj: null, ajaxmethod: 'get_xmlnode_js_file' }, sid, encrypt),
    });
    let obj: any;
    try { obj = JSON.parse(encrypt ? fhDecrypt(raw, fhKey(sid)) : raw); } catch { return { ok: false, text: `get_xmlnode_js_file: ما قدرنا نفك الرد (encrypt=${encrypt ? 1 : 0}، طول ${raw.length})` }; }
    const xml = typeof obj?.xml === 'string' ? obj.xml : '';
    if (!xml) return { ok: false, text: `get_xmlnode_js_file: الرد بدون xml — مفاتيحه: ${Object.keys(obj ?? {}).join(',').slice(0, 120)}` };
    return { ok: true, text: `// encrypt=${encrypt ? 1 : 0} — من get_xmlnode_js_file (Bandly)\n${xml}` };
  } catch (e: any) {
    return { ok: false, text: String(e?.message ?? e) };
  }
}

/** يرسل الملفات على دفعات؛ السيرفر يضغطها ويرسلها للبوت مع وصف قصير */
export interface SendResult { ok: boolean; sent: number; failed: string[]; status?: number }

/**
 * يرسل الملفات على دفعات؛ السيرفر يضغطها ويرسلها للبوت.
 * تقرير ٢٦ أكتوبر (U30 Pro): أول دفعة انرفضت (400) فوقف كل شي بصمت — لا zip ولا خبر.
 * الحين: الدفعة بالبايت، كل طلب يتعاد مرة، والدفعة اللي تنرفض نرسل ملفاتها واحد واحد ونتخطى الخربان بس،
 * وفي الآخر «done» دايماً (حتى لو فيه ملفات فشلت) مع قائمة اللي ما وصل.
 */
export async function sendRouterFiles(files: DumpFile[], meta: { model: string; host: string; skipped: string[] }): Promise<SendResult> {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  let status: number | undefined;
  const once = async (body: object): Promise<boolean> => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 30000);
    try {
      const r = await fetch(`${LIVE_BASE}/live-api/app/dump`, {
        method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, signal: ctrl.signal, body: JSON.stringify(body),
      });
      if (!r.ok) status = r.status;
      return r.ok;
    } catch { status = 0; return false; } finally { clearTimeout(t); }
  };
  const post = async (body: object) => (await once(body)) || (await new Promise(r => setTimeout(r, 1500)), await once(body));
  const failed: string[] = [];
  let sent = 0;
  const flush = async (batch: DumpFile[]) => {
    if (!batch.length) return;
    if (await post({ id, files: batch })) { sent += batch.length; return; }
    if (batch.length === 1) { failed.push(batch[0].p); return; }
    for (const f of batch) {
      if (await once({ id, files: [f] })) sent++; else failed.push(f.p);
    }
  };
  let batch: DumpFile[] = [];
  let size = 0;
  for (const f of files) {
    const t = cleanText(f.t);
    const parts = utf8Len(t) > PART ? splitBytes(t, PART) : [t];
    const pieces = parts.length > 1 ? parts.map((x, i) => ({ p: `${f.p}.part${i + 1}`, t: x })) : [{ p: f.p, t }];
    for (const pc of pieces) {
      const b = utf8Len(pc.t);
      if (size + b > PART && batch.length) { await flush(batch); batch = []; size = 0; }
      batch.push(pc); size += b;
    }
  }
  await flush(batch);
  const done = await post({
    id, done: true, model: meta.model.slice(0, 60), host: meta.host.slice(0, 40),
    skipped: [...meta.skipped, ...failed.map(f => `✗ ما وصل: ${f}`)].slice(0, 40),
  });
  return { ok: done && sent > 0, sent, failed, status };
}
