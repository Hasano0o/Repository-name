/**
 * «جهاز جديد» من أول لآخر بملفات ZTE U30 Pro الحقيقية (index.html + main.js) وراوتر محاكى:
 * نتأكد إن الجامع يوصل لـ service.js و config/<DEVICE>/menu وصفحات الشبكة — بدون راوتر حقيقي.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { collectRouterFiles, findRefs, dumpSummary } from '../src/services/routerDump';

const fx = (f: string) => fs.readFileSync(path.join(process.cwd(), 'tests', 'fixtures', 'zte-u30pro', f), 'utf8');

function mockRouter(files: Record<string, string>) {
  const asked: string[] = [];
  (globalThis as any).fetch = async (url: string) => {
    const p = url.replace(/^http:\/\/[^/]+/, '').split('?')[0];
    asked.push(p);
    const body = files[p];
    const st = p.startsWith('/cgi-bin/luci') && body !== undefined && /luci_password/.test(body) ? 403 : body !== undefined ? 200 : 404;
    return { ok: st === 200, status: st, headers: { get: () => 'text/plain' }, text: async () => body ?? '' } as any;
  };
  return asked;
}

test('U30 Pro: الجامع يوصل service.js والقوائم وصفحة الشبكة', async () => {
  const asked = mockRouter({
    '/': fx('index.html'),
    '/js/lib/require/require.js': 'g={waitSeconds:7,baseUrl:"./",paths:{}};',
    '/js/main.js': fx('main.js'),
    '/js/service.js': 'define(["jquery"],function(){/* goformId */})',
    '/js/config/config.js': 'define({DEVICE:"u30pro",PRODUCT_TYPE:"UFI"})',
    '/js/config/u30pro/menu.js': 'define(function(){return [{hash:"#mobile_network",path:"network/net_setting"}]})',
    '/js/config/u30pro/config.js': 'define({})',
    '/js/network/net_setting.js': 'define(["text!tmpl/network/net_setting.html"],function(){})',
    '/tmpl/network/net_setting.html': '<div></div>',
    '/js/util.js': 'define(function(){})',
    '/js/app.js': 'define(function(){})',
  });
  const { files } = await collectRouterFiles('192.168.0.1');
  const got = files.map(f => f.p);
  for (const want of ['/index.html', '/js/main.js', '/js/service.js', '/js/config/config.js', '/js/config/u30pro/menu.js', '/js/network/net_setting.js', '/tmpl/network/net_setting.html', '/js/app.js']) {
    assert.ok(got.includes(want), `ناقص ${want} — طلبنا: ${asked.join(' ')}`);
  }
  // المكتبات المعروفة ما تنطلب
  assert.ok(!asked.some(p => /jquery-3\.6\.1/.test(p)));
});

import { sendRouterFiles, utf8Len, cleanText, splitBytes } from '../src/services/routerDump';

test('الدفعات بالبايت: العربي يحسب ٢ بايت، والتقسيم ما يقص رمز', () => {
  assert.equal(utf8Len('abc'), 3);
  assert.equal(utf8Len('شرورة'), 10);
  assert.equal(utf8Len('😀'), 4);
  const parts = splitBytes('😀'.repeat(10), 9);
  assert.ok(parts.every(p => utf8Len(p) <= 9));
  assert.equal(parts.join(''), '😀'.repeat(10));
});

test('التنظيف: نص رمز يتيم وحروف تحكم ما تخرّب الطلب', () => {
  assert.equal(cleanText('a\ud800b'), 'a�b');
  assert.equal(cleanText('a\udc00b'), 'a�b');
  assert.equal(cleanText('😀'), '😀');
  assert.equal(cleanText('a\u0000b\tc\nd'), 'ab\tc\nd');
});

test('الإرسال: دفعة تنرفض ← نرسل ملفاتها واحد واحد، والخربان بس يضيع، و«done» تنرسل دايماً', async () => {
  const got: any[] = [];
  (globalThis as any).fetch = async (_u: string, init: any) => {
    const b = JSON.parse(init.body);
    got.push(b);
    const bad = (b.files ?? []).some((f: any) => f.p === '/js/bad.js');
    return { ok: !bad, status: bad ? 400 : 200 } as any;
  };
  const r = await sendRouterFiles(
    [{ p: '/index.html', t: 'x' }, { p: '/js/bad.js', t: 'y' }, { p: '/js/service.js', t: 'z' }],
    { model: 'ZTE U30 Pro', host: '192.168.0.1', skipped: [] },
  );
  assert.equal(r.ok, true);
  assert.equal(r.sent, 2);
  assert.deepEqual(r.failed, ['/js/bad.js']);
  assert.equal(got[got.length - 1].done, true);
  assert.ok(got[got.length - 1].skipped.some((x: string) => /bad\.js/.test(x)));
  const delivered = got.filter(b => b.files && !b.files.some((f: any) => f.p === '/js/bad.js')).flatMap(b => b.files.map((f: any) => f.p));
  assert.ok(delivered.includes('/js/service.js'));
});

test('FiberHome: polyfill.min.js و vue-i18n.min.js تنجمع (فيها $post وأسماء الإعدادات)، والمكتبات الكبيرة لا', async () => {
  const asked: string[] = [];
  (globalThis as any).fetch = async (url: string) => {
    const p = url.replace(/^http:\/\/[^/]+/, '').split('?')[0];
    asked.push(p);
    const files: Record<string, string> = {
      '/': '<script src="/plugins/vue.min.js"></script><script src="/plugins/vue-i18n.min.js"></script><script src="/plugins/polyfill.min.js"></script><script src="/js/jquery-3.5.1.min.js"></script><script src="/plugins/topo.min.js"></script>',
      '/plugins/vue.min.js': 'v', '/plugins/vue-i18n.min.js': 'i18n', '/plugins/polyfill.min.js': 'function $post(){}',
    };
    const b = files[p];
    return { ok: b !== undefined, headers: { get: () => 'text/plain' }, text: async () => b ?? '' } as any;
  };
  const { files, skipped } = await collectRouterFiles('192.168.8.1');
  const got = files.map(f => f.p);
  assert.ok(got.includes('/plugins/polyfill.min.js'));
  assert.ok(got.includes('/plugins/vue-i18n.min.js'));
  assert.ok(skipped.some(s => /jquery/.test(s)));
  assert.ok(skipped.some(s => /topo\.min/.test(s)));
});

declare const Buffer: any;
import * as ncrypto from 'node:crypto';
import { FH_IV } from '../src/drivers/fiberhome/crypto';

test('FiberHome: «مو مدعوم؟» يجيب ملف أسماء الإعدادات (get_xmlnode_js_file) بالتشفير الصحيح — بدون sessionid في الحزمة', async () => {
  const SID = 'S3SS10N0123456789abcdef';
  const KEY = SID.slice(0, 16);
  const aes = (mode: 'enc' | 'dec', data: string) => {
    const c = mode === 'enc' ? (ncrypto as any).createCipheriv('aes-128-cbc', Buffer.from(KEY), Buffer.from(FH_IV)) : (ncrypto as any).createDecipheriv('aes-128-cbc', Buffer.from(KEY), Buffer.from(FH_IV));
    return Buffer.concat([c.update(Buffer.from(data, mode === 'enc' ? 'utf8' : 'hex')), c.final()]).toString(mode === 'enc' ? 'hex' : 'utf8');
  };
  let posted: any;
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const ok = (t: string) => ({ ok: true, status: 200, headers: { get: () => 'text/plain' }, text: async () => t } as any);
    if (u.pathname === '/') return ok('<script src="/plugins/polyfill.min.js"></script>');
    if (u.pathname === '/plugins/polyfill.min.js') return ok("'get_xmlnode_js_file|FHNCAPIS'");
    if (u.pathname === '/api/tmp/FHNCAPIS' && init?.method !== 'POST') {
      const m = u.searchParams.get('ajaxmethod');
      if (m === 'is_encrypt') return ok('{"enable":1}');
      if (m === 'get_refresh_sessionid') return ok(JSON.stringify({ sessionid: SID }));
    }
    if (u.pathname === '/api/tmp/FHNCAPIS' && init?.method === 'POST') {
      posted = JSON.parse(aes('dec', init.body));
      return ok(aes('enc', JSON.stringify({ xml: 'var x_NetworkSettings_obj="InternetGatewayDevice.X_FH_MobileNetwork.";var x_NetworkSet_LTELockBAND="LTELockBAND";' })));
    }
    return { ok: false, status: 404, headers: { get: () => '' }, text: async () => '' } as any;
  };
  const { files } = await collectRouterFiles('192.168.8.1');
  assert.equal(posted.ajaxmethod, 'get_xmlnode_js_file');
  assert.equal(posted.sessionid, SID);
  const x = files.find(f => f.p === '/_bandly/xmlnode.js');
  assert.ok(x, `ما انحفظ: ${files.map(f => f.p).join(' ')}`);
  assert.match(x!.t, /x_NetworkSet_LTELockBAND/);
  assert.ok(!files.some(f => f.t.includes(SID)), 'sessionid تسرّب للحزمة');
});

test('FiberHome: لو جلب الأسماء فشل ← ملف خطأ واضح بدل ما يضيع بصمت', async () => {
  (globalThis as any).fetch = async (url: string) => {
    const u = new URL(url);
    const ok = (t: string) => ({ ok: true, status: 200, headers: { get: () => 'text/plain' }, text: async () => t } as any);
    if (u.pathname === '/') return ok('<script src="/plugins/polyfill.min.js"></script>');
    if (u.pathname === '/plugins/polyfill.min.js') return ok("'get_xmlnode_js_file|FHNCAPIS'");
    return { ok: false, status: 403, headers: { get: () => '' }, text: async () => '' } as any;
  };
  const { files } = await collectRouterFiles('192.168.8.1');
  const e = files.find(f => f.p === '/_bandly/xmlnode-error.txt');
  assert.ok(e);
  assert.match(e!.t, /is_encrypt: HTTP 403/);
});

test('جهاز جديد (Nokia — Angular): <base href="/web_whw/"> + قطع runtime', async () => {
  const { baseHrefOf, angularChunks, resolvePath, findRefs } = require('../src/services/routerDump');
  const html = '<base href="/web_whw/"><script src="runtime.d739df4d0fedb33c.js" type="module"></script><script src="main.da0b4dbf51457d52.js" type="module"></script>';
  assert.equal(baseHrefOf(html), '/web_whw/');
  assert.equal(baseHrefOf('<base href="/">'), null);
  assert.deepEqual(findRefs(html).map((r: string) => resolvePath(r, '/web_whw/index.html')), ['/web_whw/runtime.d739df4d0fedb33c.js', '/web_whw/main.da0b4dbf51457d52.js']);
  const rt = 'a.u=e=>(76===e?"common":e)+"."+{76:"0b3c3e1a2f4d5e6f",592:"a1b2c3d4e5f60718",common:"1122334455667788"}[e]+".js"';
  assert.deepEqual(angularChunks(rt).sort(), ['592.a1b2c3d4e5f60718.js', '76.0b3c3e1a2f4d5e6f.js', 'common.1122334455667788.js']);
});

test('TP-Link MR600 (٢٧ أكتوبر): الملفات تنطلب مع Referer، jquery.tp.min.js ينجمع (فيه $.act والتشفير)، وردود getParm/getBusy في probe.txt', async () => {
  const asked: { p: string; m: string }[] = [];
  const login = '<html><script src="../js/jquery-1.8.3.min.js"></script><script src="../js/oid_str.js"></script><script src="../js/encrypt.js"></script><script src="../js/lib.js"></script>'
    + '<script>INCLUDE_LOGIN_GDPR_ENCRYPT&&($.loadScript("../js/cryptoJS.min.js"),$.loadScript("../js/tpEncrypt.js"))</script><script src="../js/jquery.tp.min.js"></script>'
    + '<script>x.open("POST",window.location.protocol+"//"+window.location.host+"/cgi/getParm",!1)</script></html>';
  (globalThis as any).fetch = async (url: string, init: any = {}) => {
    const p = url.replace(/^http:\/\/[^/]+/, '').split('?')[0];
    asked.push({ p, m: init.method ?? 'GET' });
    // مثل الراوتر: بدون Referer يرجّع صفحة الدخول لأي ملف
    const ref = init.headers?.Referer;
    const files: Record<string, string> = {
      '/': login, '/js/oid_str.js': 'var LTE_NET_STATUS="x";', '/js/encrypt.js': 'rsa', '/js/lib.js': 'lib',
      '/js/cryptoJS.min.js': 'cj', '/js/tpEncrypt.js': 'Iencryptor', '/js/jquery.tp.min.js': '$.act=function(){}',
      '/cgi/getParm': '{"nn":"C0FFEE","ee":"010001","seq":"123","userSetting":1}', '/cgi/getBusy': '{"isLogined":0,"isBusy":0}',
    };
    const b = p !== '/' && ref !== 'http://192.168.1.1/' ? login : files[p];
    return { ok: b !== undefined, headers: { get: () => 'text/plain' }, text: async () => b ?? '' } as any;
  };
  const { files, skipped } = await collectRouterFiles('192.168.1.1');
  const got = files.map(f => f.p);
  for (const f of ['/js/oid_str.js', '/js/encrypt.js', '/js/lib.js', '/js/tpEncrypt.js', '/js/jquery.tp.min.js']) assert.ok(got.includes(f), f);
  assert.ok(skipped.includes('/js/jquery-1.8.3.min.js'));
  const probe = files.find(f => f.p === '/_bandly/probe.txt');
  assert.ok(probe && /POST \/cgi\/getParm → ok .*"nn":"C0FFEE"/.test(probe.t));
  assert.ok(asked.some(a => a.p === '/cgi/getParm' && a.m === 'POST'));
});

import { TPWEB_SKIP } from '../src/services/routerDump';
test('TP-Link الجديد: نجمع ملفات الأوامر فوق ١٥٠ ونتخطى الترجمات ومكتبات الواجهة', async () => {
  const mods = Array.from({ length: 200 }, (_, i) => `svc${i}-Ab.js`);
  (globalThis as any).fetch = async (url: string) => {
    const p = new URL(url).pathname;
    const t = p === '/' ? '<meta http-equiv="refresh" content="0; URL=/webpages/index.html" />'
      : p === '/webpages/index.html' ? '<script type="module" src="./js/index-A.js"></script>'
      : p === '/webpages/js/index-A.js' ? ['ar_AR-x.js', 'su-x.js', '../locale/ar_AR/index-x.js', ...mods].map(m => `import"./${m}";`).join('').replace('./../', '../')
      : /svc\d+/.test(p) ? `const u="/admin/x?form=${p}"` : '';
    return { ok: !!t, status: t ? 200 : 404, headers: { get: () => 'text/html' }, text: async () => t } as any;
  };
  const { files } = await collectRouterFiles('192.168.0.1');
  assert.equal(files.filter((f: any) => /svc\d+/.test(f.p)).length, 200);
  assert.ok(!files.some((f: any) => TPWEB_SKIP.test(f.p)));
  assert.ok(!TPWEB_SKIP.test('/webpages/js/update-store-x.js') && !TPWEB_SKIP.test('/webpages/js/wirelessService-x.js'));
});
import { namedChunks } from '../src/services/routerDump';
test('هواوي H155-383: قطع Webpack بالأسماء (lockband/networkmode) تنجمع، وصفحات الشبكة أول', () => {
  const main = 'c.src=function(e){return A.p+"js/"+({0:"common",4:"login",20:"bridgemode-bridgemode-vue",55:"lockband",70:"networkmode",142:"wifisecurity-wifisecurity-vue"}[e]||e)+".js?r=1"}';
  const got = namedChunks(main);
  assert.ok(got.includes('js/lockband.js'));
  assert.ok(got.includes('js/networkmode.js'));
  assert.ok(got.indexOf('js/lockband.js') < got.indexOf('js/wifisecurity-wifisecurity-vue.js'));
  assert.deepEqual(namedChunks('var x = 1;'), []);
});

test('هواوي H155-383: الجامع يطلب /js/lockband.js (مو /js/js/…)', async () => {
  const asked: string[] = [];
  (globalThis as any).fetch = async (url: string) => {
    const p = url.replace(/^http:\/\/[^/]+/, '').split('?')[0];
    asked.push(p);
    const files: Record<string, string> = {
      '/': '<script src="../js/main.js?r=1"></script>',
      '/js/main.js': 'c.src=function(e){return A.p+"js/"+({55:"lockband",70:"networkmode"}[e]||e)+".js?r=1"}',
      '/js/lockband.js': 'lock-freq', '/js/networkmode.js': 'LTEBandOption',
    };
    const b = files[p];
    return { ok: b !== undefined, headers: { get: () => 'text/plain' }, text: async () => b ?? '' } as any;
  };
  const { files } = await collectRouterFiles('192.168.8.1');
  const got = files.map(f => f.p);
  assert.ok(got.includes('/js/lockband.js'));
  assert.ok(got.includes('/js/networkmode.js'));
  assert.ok(!asked.includes('/js/js/lockband.js'));
});

test('ZTE (MC801A Pro): شاشات القائمة path:"network/…" ← /js/…js + /tmpl/…html — الشبكة والواي فاي أول', () => {
  const { zteMenuPaths } = require('../src/services/routerDump');
  // من menu_4ggateway.js الحقيقي (MC801A Pro، ٣٠ أكتوبر)
  const menu = 'define(function(){return[{hash:"#login",path:"login",level:"1"},{hash:"#home",path:"home",level:"1"},{hash:"#sms",path:"sms/smslist",level:"1"},{hash:"#mobile_network",path:"network/mobile_network",level:"3"},{hash:"#wifi_advance",path:"wifi/wifi_advance",level:"3"}]})';
  const out: string[] = zteMenuPaths(menu);
  assert.ok(out.includes('/js/network/mobile_network.js') && out.includes('/tmpl/network/mobile_network.html'));
  assert.ok(out.indexOf('/js/network/mobile_network.js') < out.indexOf('/js/sms/smslist.js'), 'الشبكة قبل الرسايل');
  assert.ok(out.indexOf('/js/wifi/wifi_advance.js') < out.indexOf('/js/login.js'));
  assert.deepEqual(zteMenuPaths('var x = {path:"a"}'), [], 'بدون hash ما نعتبره قائمة');
});

test('فحوص حية: ZTE — الإصدارات و /ubus/ = 404 بالكود، وما فيه أي أمر تغيير، والأسرار تنحذف', async () => {
  const { liveChecks } = require('../src/services/routerDump');
  const calls: string[] = [];
  const real = (globalThis as any).fetch;
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    calls.push(`${init?.method ?? 'GET'} ${u.protocol}${u.pathname}${init?.body ? ' ' + init.body : ''}`);
    const r = (status: number, text: string) => ({ ok: status < 400, status, headers: { get: () => 'text/plain' }, text: async () => text });
    if (u.protocol === 'https:') throw new Error('TLS');
    if (u.pathname.startsWith('/ubus')) return r(404, 'Site or Page Not Found');
    if (u.pathname === '/goform/goform_get_cmd_process') return r(200, '{"wa_inner_version":"BD_XCBZHKMC801A ProV1.0.0B03","web_version":"WEB_XCBZHKG5BV1.0.0B03","loginfo":"","SSID1":"ZTE_B8E86C","imei":"869731080029697","RD":"abc"}');
    return r(200, '<html></html>');
  };
  try {
    const t: string = await liveChecks('http://192.168.0.1', 'x goform_get_cmd_process y');
    assert.match(t, /ZTE ubus: POST \/ubus\/ → 404/);
    assert.match(t, /BD_XCBZHKMC801A ProV1\.0\.0B03/);
    assert.match(t, /https: فشل/);
    assert.ok(!/ZTE_B8E86C|869731080029697|"RD":"abc"/.test(t), 'SSID و IMEI و RD لازم تنحذف:\n' + t);
    const posts = calls.filter(c => c.startsWith('POST'));
    assert.deepEqual(posts, ['POST http:/ubus/ []'], 'الـ POST الوحيد قراءة ubus «[]»');
    assert.ok(!calls.some(c => /goform_set_cmd_process/.test(c)), 'ولا أمر goform_set');
  } finally { (globalThis as any).fetch = real; }
});

test('فحوص حية: هواوي — رموز الجلسة تنحذف من XML', async () => {
  const { scrubLive } = require('../src/services/routerDump');
  const x = scrubLive('<response><SesInfo>SessionID=abc123</SesInfo><TokInfo>tok999</TokInfo><DeviceName>H122-373</DeviceName><Imei>8612</Imei></response>');
  assert.ok(!/abc123|tok999|8612/.test(x), x);
  assert.match(x, /H122-373/);
  assert.equal(scrubLive('a=1&password=xyz&b=2'), 'a=1&password=«محذوف»&b=2');
});

// ═══ ٣١ أكتوبر: «ما وصل» مع السبب + السحب بعد الدخول (FiberHome LG6851F الجديد — main.html) ═══
function mockStatus(files: Record<string, string | number>) {
  const asked: string[] = [];
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const p = url.replace(/^http:\/\/[^/]+/, '').split('?')[0];
    asked.push(p + (init?.credentials ? '#' + init.credentials : ''));
    const b = files[p];
    const status = typeof b === 'number' ? b : b === undefined ? 404 : 200;
    return { ok: status < 400, status, headers: { get: () => 'text/html' }, text: async () => (typeof b === 'string' ? b : '') } as any;
  };
  return asked;
}

test('جهاز جديد: main.html من سكربت ينطلب من الجذر، واللي ما وصل ينكتب مع رد الراوتر (قبل: ينبلع بصمت)', async () => {
  const home = '<html><script src="/js/login.js"></script></html>';
  mockStatus({
    '/': home,
    '/js/login.js': 'location.href="main.html"; var x="/js/gone.js";',
    '/main.html': 403,
    '/js/gone.js': 404,
  });
  const { skipped } = await collectRouterFiles('192.168.8.1');
  // main.html داخل /js/login.js ينطلب من جذر الموقع (مثل المتصفح) — مو /js/main.html بس
  assert.ok(skipped.includes('✗ /main.html ← HTTP 403'), skipped.join(' | '));
  assert.ok(skipped.includes('✗ /js/gone.js ← HTTP 404'));
  assert.ok(skipped.indexOf('✗ /main.html ← HTTP 403') < skipped.indexOf('✗ /js/gone.js ← HTTP 404'), 'الصفحات قبل ملفات js');
});

test('جهاز جديد: الراوتر يرجّع صفحة البداية بدل الملف ← ينكتب كذا', async () => {
  const home = '<html><body onLoad="frmLoad()"><script>var a="main.html"</script></body></html>';
  mockStatus({ '/': home, '/main.html': home });
  const { skipped } = await collectRouterFiles('192.168.8.1');
  assert.ok(skipped.includes('✗ /main.html ← رجّع صفحة البداية بدل الملف'), skipped.join(' | '));
});

test('بعد الدخول: يبدأ من main.html ويسحب سكربتاتها بالكوكي، وبدون فحوص «بدون دخول»', async () => {
  const asked = mockStatus({
    '/main.html': '<html><script src="/js/app.js"></script></html>',
    '/js/app.js': 'var m=["set_lte_band","set_net_mode"];',
    '/': '<html>home</html>',
  });
  const { files } = await collectRouterFiles('192.168.8.1', undefined, { start: ['/main.html'], afterLogin: true });
  assert.deepEqual(files.map(f => f.p).filter(p => !p.startsWith('/_bandly/')), ['/main.html', '/js/app.js']);
  assert.ok(files.some(f => f.p === '/_bandly/summary.txt'));
  assert.ok(asked.every(a => a.endsWith('#include')), 'الكوكي ينرسل: ' + asked.join(', '));
  assert.ok(!asked.some(a => /FHNCAPIS|_bandly|^\/#/.test(a)), 'ما فيه probe/live بعد الدخول: ' + asked.join(', '));
});

test('FiberHome LG6851F (ملف AUTH حقيقي): صفحات الإعدادات من /src/ (data-main) — الترددات والشبكة أول', async () => {
  const fh = (f: string) => fs.readFileSync(path.join(process.cwd(), 'tests', 'fixtures', 'fiberhome-v2-auth', f), 'utf8');
  const served: Record<string, string> = {
    '/main.html': fh('main.html'),
    '/src/main.js': fh('main.js'),
    '/src/menu/menudata.js': fh('menudata.js'),
    '/src/router/router.js': fh('router.js'),
    '/src/index.js': 'define(["router"],function(){})',
  };
  const asked: string[] = [];
  (globalThis as any).fetch = async (url: string) => {
    const p = url.replace(/^http:\/\/[^/]+/, '').split('?')[0];
    asked.push(p);
    // أي صفحة تحت /src/content/pages موجودة (نحاكي الراوتر)، والجذر يرد 400 مثل الحقيقي
    const body = served[p] ?? (p.startsWith('/src/content/pages/') ? `define(function(){ $post("set_${p.split('/').pop()!.replace('.js', '')}") })` : undefined);
    return { ok: body !== undefined, status: body !== undefined ? 200 : 400, headers: { get: () => 'text/javascript' }, text: async () => body ?? '' } as any;
  };
  const { files } = await collectRouterFiles('192.168.8.1', undefined, { start: ['/main.html'], afterLogin: true });
  const got = files.map(f => f.p);
  for (const want of ['/src/main.js', '/src/index.js', '/src/content/pages/frequencyLockSet.js', '/src/content/pages/networkSet.js', '/src/content/pages/carrierLock.js']) {
    assert.ok(got.includes(want), `${want} ما انسحب — طلبنا: ${asked.slice(0, 30).join(', ')}`);
  }
  assert.ok(!asked.includes('/content/pages/frequencyLockSet.js'), 'ما نطلب من الجذر (400)');
  const pages = got.filter(p => p.startsWith('/src/content/pages/'));
  assert.ok(pages.indexOf('/src/content/pages/frequencyLockSet.js') < pages.indexOf('/src/content/pages/home.js'), 'صفحات الشبكة قبل الباقي');
});

test('هواوي القديم (E5785): رد XML 100002 ينحسب «ما وصل» مو ملف، والصفحات داخل السكربت تنطلب من مجلد الصفحة /html/', async () => {
  const NF = '<?xml version="1.0" encoding="UTF-8"?>\n<error>\n<code>100002</code>\n<message/>\n</error>';
  const served: Record<string, string> = {
    '/': '<html><script>window.location.replace("/html/index.html");</script></html>',
    '/html/index.html': '<html><script type="text/javascript" src="../js/main.js"></script></html>',
    '/js/main.js': 'var pages=["celllock.html","mobilenetworksettings.html"];$.get("api/net/net-mode")',
    '/html/celllock.html': '<div id="celllock"></div>',
    '/html/mobilenetworksettings.html': '<div id="netmode"></div>',
  };
  const asked: string[] = [];
  (globalThis as any).fetch = async (url: string) => {
    const p = url.replace(/^http:\/\/[^/]+/, '').split('?')[0];
    asked.push(p);
    const body = served[p] ?? NF;   // هواوي: 200 بـ XML خطأ لأي شي مو موجود
    return { ok: true, status: 200, headers: { get: () => 'text/html' }, text: async () => body } as any;
  };
  const { files, skipped } = await collectRouterFiles('192.168.8.1');
  const got = files.map(f => f.p);
  assert.ok(got.includes('/html/celllock.html') && got.includes('/html/mobilenetworksettings.html'), 'صفحات الإعدادات من /html/: ' + got.join(', '));
  assert.ok(!files.some(f => !f.p.startsWith('/_bandly/') && /<code>100002<\/code>/.test(f.t)), 'ولا ملف فاضي 100002: ' + files.filter(f => /100002/.test(f.t)).map(f => f.p).join(','));
  assert.ok(skipped.some(x => /رد هواوي 100002 \(مو موجود\)/.test(x)), skipped.join(' | '));
});

test('D-Link DWR-2000M (create-react-app): قطع الكود من خريطة الهاش — ~٥٠ ملف بدل ٢ (كان يطلب /.1643359712666.js)', async () => {
  const { craChunks } = require('../src/services/routerDump');
  const html = fs.readFileSync(path.join(process.cwd(), 'tests', 'fixtures', 'dlink-dwr2000m', 'index.html'), 'utf8');
  const ch = craChunks(html);
  assert.ok(ch.length >= 45, `قطع: ${ch.length}`);
  assert.ok(ch.includes('static/js/0.ba75d680.1643359712666.js'), ch.slice(0, 3).join(', '));
  const asked: string[] = [];
  (globalThis as any).fetch = async (url: string) => {
    const p = url.replace(/^http:\/\/[^/]+/, '').split('?')[0];
    asked.push(p);
    const body = p === '/' ? html : /^\/static\/js\/\d+\.[0-9a-f]+\.1643359712666\.js$/.test(p) ? `/* chunk ${p} */ fetch("/acfun/getStatus")` : undefined;
    return { ok: body !== undefined, status: body !== undefined ? 200 : 404, headers: { get: () => 'text/html' }, text: async () => body ?? '' } as any;
  };
  const { files } = await collectRouterFiles('192.168.0.1');
  assert.ok(files.filter(f => /^\/static\/js\/\d+\./.test(f.p)).length >= 45, 'القطع انسحبت: ' + files.length);
});

test('OpenWrt/LuCI (5G CPE Pro 7): index.html بـ meta refresh ← نلحق cgi-bin/luci (صفحة الدخول ترجع 403) وملفاتها', async () => {
  const asked = mockRouter({
    '/': '<?xml version="1.0" encoding="utf-8"?><!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.1//EN" "http://www.w3.org/TR/xhtml11/DTD/xhtml11.dtd"><html xmlns="http://www.w3.org/1999/xhtml"><head><meta http-equiv="Cache-Control" content="no-cache" /><meta http-equiv="refresh" content="0; URL=/cgi-bin/luci" /></head><body style="background-color: white"><a style="color: black" href="cgi-bin/luci/">LuCI - Lua Configuration Interface</a></body></html>',
    '/cgi-bin/luci': '<html><head><script src="/luci-static/resources/cbi.js"></script></head><body><form method="post"><input name="luci_username"/><input type="password" name="luci_password"/></form></body></html>',
    '/luci-static/resources/cbi.js': 'var x=1;',
  });
  const { files } = await collectRouterFiles('192.168.1.1');
  const ps = files.map(f => f.p);
  assert.ok(asked.includes('/cgi-bin/luci'), `طلب صفحة LuCI: ${asked.join(',')}`);
  assert.ok(ps.includes('/cgi-bin/luci/index.html') && ps.includes('/luci-static/resources/cbi.js'), ps.join(','));
  // ما فيه ملف اسمه نفس بداية ملف ثاني (السيرفر يكتبها ملفات ومجلدات — التصادم كان يضيّع صفحات LuCI)
  for (const a of ps) for (const b of ps) assert.ok(a === b || !b.startsWith(a + '/'), `تصادم ${a} و ${b}`);
});

test('الجامع: صفحات بنفس رأس الرئيسية بس محتوى ثاني (Inseego MiFi) ما تنرمي «صفحة البداية»', async () => {
  const head = '<!DOCTYPE HTML><html><head><meta charset="utf-8" /><title>MiFi 8000</title>' + 'x'.repeat(400);
  mockRouter({
    '/': head + 'HOME'.repeat(20000),
    '/diagnostics/': head + 'RSRP -95'.repeat(5000),
    '/nothere/': head + 'HOME'.repeat(20000),
  });
  const { files, skipped } = await collectRouterFiles('192.168.1.1', undefined, { start: ['/', '/diagnostics/', '/nothere/'] });
  assert.ok(files.some(f => f.p === '/diagnostics/index.html'));
  assert.ok(!files.some(f => f.p === '/nothere/index.html'));
  assert.ok(skipped.some(x => /nothere.*صفحة البداية/.test(x)));
});

test('هواوي/Soyealink: lib/libjquery.js ينجمع (فيه SCRAM حق الدخول) — وjquery العادي يتخطّى', async () => {
  (globalThis as any).fetch = async (url: string) => {
    const p = url.replace(/^http:\/\/[^/]+/, '').split('?')[0];
    const files: Record<string, string> = {
      '/': '<script src="../lib/libjquery.js"></script><script src="/js/jquery-1.8.3.min.js"></script>',
      '/lib/libjquery.js': 'CryptoJS.SCRAM=function(){}', '/js/jquery-1.8.3.min.js': 'jq',
    };
    const b = files[p];
    return { ok: b !== undefined, headers: { get: () => 'text/plain' }, text: async () => b ?? '' } as any;
  };
  const { files, skipped } = await collectRouterFiles('192.168.192.1');
  assert.ok(files.some(f => f.p === '/lib/libjquery.js'), files.map(f => f.p).join(' '));
  assert.ok(skipped.some(s => /jquery-1\.8\.3/.test(s)));
});

test('findRefs: صفحات hash تنحمّل بـ jQuery (#/bandSelect ← bandSelect.html) — جيب M2A-77', () => {
  const html = `<a href="#/bandSelect" class="x">b</a><a href="#/channelLock">c</a><a href="#/deviceinformation">d</a>
  <script>$('#main').load(\`\${$(this).attr('href').substring(2)}.html\`)</script>`;
  const r = findRefs(html);
  for (const f of ['bandSelect.html', 'channelLock.html', 'deviceinformation.html']) assert.ok(r.includes(f), f);
  assert.ok(!findRefs('<a href="#/x">x</a>').includes('x.html'), 'بدون .load ما نخمّن');
});

test('TP-Link NX200: صفحة http «روح لـ https» ← الجامع ينتقل لـ https', async () => {
  const welcome = fs.readFileSync(path.join(process.cwd(), 'tests', 'fixtures', 'tplink-nx200', 'welcome.html'), 'utf8');
  const https: Record<string, string> = {
    '/': '<html><script src="/js/lib.js"></script><script src="/js/login.js"></script></html>',
    '/js/lib.js': 'var a=1;',
    '/js/login.js': '$.dm.cgi({oid:"/cgi/login"});',
  };
  const asked: string[] = [];
  (globalThis as any).fetch = async (url: string) => {
    const sec = url.startsWith('https:');
    const p = url.replace(/^https?:\/\/[^/]+/, '').split('?')[0];
    asked.push((sec ? 'S' : 'H') + p);
    const body = sec ? https[p] : welcome; // http يرجّع صفحة الترحيب لأي شي
    const st = body !== undefined ? 200 : 404;
    return { ok: st === 200, status: st, headers: { get: () => 'text/html' }, text: async () => body ?? '' } as any;
  };
  const { files } = await collectRouterFiles('192.168.1.1');
  const names = files.map(f => f.p);
  assert.ok(names.includes('/js/login.js'), names.join(','));
  assert.ok(asked.includes('S/js/lib.js'));
  assert.ok(!files.some(f => f.p === '/index.html' && /go-https-modal/.test(f.t)));
});

test('LuCI بعد الدخول: نلحق روابط القائمة (عرض) ونترك الأوامر · اسم luci_username ما ينمسح', () => {
  const { findRefs, scrub, LUCI_ACTION } = require('../src/services/routerDump');
  const menu = ['status/overview', 'network/modem', 'modem/signal', 'network/iface_reconnect/wan', 'network/wireless_join', 'system/reboot', 'system/led_toggle', 'status/nr']
    .map(x => `<a href="/cgi-bin/luci/;stok=0123456789abcdef/admin/${x}">x</a>`).join('');
  const refs: string[] = findRefs(menu);
  for (const ok of ['status/overview', 'network/modem', 'modem/signal', 'status/nr']) assert.ok(refs.includes(`/cgi-bin/luci/;stok=0123456789abcdef/admin/${ok}`), ok);
  for (const bad of ['iface_reconnect', 'wireless_join', 'reboot', 'led_toggle']) assert.ok(!refs.some(r => r.includes(bad)), bad);
  // صفحات الجامع الحالية (Pro7/WIS) ما تنحجب
  for (const p of ['status/nr', 'modem/band', 'modem/cell', 'modem/network', 'modem/connect', 'lte/at_command', 'lte_sms/lte_inbox', 'network/setting', 'system/system'])
    assert.ok(!LUCI_ACTION.test(`/cgi-bin/luci/;stok=0123456789abcdef/admin/${p}`), p);
  const s = scrub('<input type="text" name="luci_username" value="root" /><input name="x" value="secret" />');
  assert.ok(s.includes('value="root"'));
  assert.ok(!s.includes('secret'));
});

test('findRefs: صفحات ASP المذكورة كنصوص تنجمع (login.asp · engineering_status.asp) والأوامر لا (reboot.asp)', () => {
  const js = 'location.href = "http://"+redirect_lan_ip+":"+http_port+"/login.asp?"+(new Date()).getTime(); var mainweb = new Array("index.asp", "login.asp", "reboot.asp"); var e = new Array("engineering_status.asp", "engineering_wimax_setting.asp");';
  const r = findRefs(js);
  assert.ok(r.includes('/login.asp'));
  assert.ok(r.includes('engineering_status.asp'));
  assert.ok(!r.some((x: string) => /reboot/.test(x)));
});

test('الجامع العميق: set.js من require("…".split(" ")) · قوالب text!tmpl · صفحة دخول مخمّنة · ملخص بالعائلة', async () => {
  const served: Record<string, string> = {
    '/': '<html><script>document.write("<script data-main=\'js/main\' src=\'js/3rd/require-jquery.js?random=" + Math.random() + "\'></s"+"cript>");</script></html>',
    '/js/main.js': 'require.config({paths:{service:"com",tmpl:"../subpg",text:"3rd/require-text",locknet:"net",network_net_select:"net",wifi_main:"wifi"}});require("set service lib".split(" "),function(e){})',
    '/js/com.js': 'define("service","underscore jquery set".split(" "),function(){$.ajax({url:"/reqproc/proc_get"});var o="text!tmpl/"+q.path+".html";require([o,q.path])})',
    '/js/set.js': 'define(function(){return{DEVICE:"e815a",PASSWORD_ENCODE:true}})',
    '/js/net.js': 'x', '/js/wifi.js': 'x',
    '/subpg/locknet.html': '<div>lock</div>', '/subpg/network_net_select.html': '<div>sel</div>',
    '/login.asp': '<form><input type="password" name="pwd"></form>',
  };
  const asked: string[] = [];
  (globalThis as any).fetch = async (url: string) => {
    const p = url.replace(/^https?:\/\/[^/]+/, '').split('?')[0];
    asked.push(p);
    const t = served[p];
    return { ok: t !== undefined, status: t !== undefined ? 200 : 404, url, headers: { get: (k: string) => k === 'server' ? 'GoAhead-Webs' : null }, text: async () => t ?? '' } as any;
  };
  const { files } = await collectRouterFiles('192.168.100.1');
  const ps = files.map(f => f.p);
  assert.ok(ps.includes('/js/set.js'), 'set.js: ' + ps.join(','));
  assert.ok(ps.includes('/subpg/locknet.html') && ps.includes('/subpg/network_net_select.html'), 'القوالب: ' + ps.join(','));
  assert.ok(ps.includes('/login.asp'), 'صفحة الدخول المخمّنة: ' + ps.join(','));
  const sum = files.find(f => f.p === '/_bandly/summary.txt')!.t;
  assert.match(sum, /reqproc/);
  assert.match(sum, /login\.asp/);
  const live = files.find(f => f.p === '/_bandly/live.txt')!.t;
  assert.match(live, /server=GoAhead-Webs/);
  assert.match(live, /reqproc إصدارات/);
});

test('الملخص: ملفات الدخول أول (login.js / login.html) قبل شاشات الواي فاي اللي فيها خانة كلمة', () => {
  const s = dumpSummary('http://192.168.0.1', [
    { p: '/tmpl/wifi/wifi_basic.html', t: '<input type="password" id="pass">' },
    { p: '/js/service.js', t: 'var d={goformId:"LOGIN",password:x}' },
    { p: '/tmpl/login.html', t: '<input type="password" id="txtPwd">' },
  ], [], { afterLogin: false, full: false });
  const line = s.split('\n').find((l: string) => l.startsWith('صفحة/كود الدخول'))!;
  assert.ok(line.indexOf('/tmpl/login.html') < line.indexOf('/js/service.js') && line.indexOf('/js/service.js') < line.indexOf('wifi_basic'), line);
});

test('الجامع: راوتر يرجّع صفحة الدخول لأي رابط (سلام ١١ ديسمبر) ← ما يدور على js/js/js… ولا يكرر نفس الصفحة', async () => {
  const LOGIN = '<html><head><title>login</title><script src="js/subpage.js"></script><script src="js/define.js"></script><script src="js/config.js"></script></head><body><form action="/action/login"><input type="password"></form>' + 'x'.repeat(2000) + '</body></html>';
  (globalThis as any).fetch = async (url: string) => {
    const p = url.replace(/^https?:\/\/[^/]+/, '').split('?')[0];
    const t = p === '/' ? '<html><script src="jquery-1.8.3.min.js"></script><script>location.href="/index.html"</script></html>' : LOGIN;
    return { ok: true, status: 200, url, headers: { get: () => null }, text: async () => t } as any;
  };
  const { files } = await collectRouterFiles('192.168.100.1');
  const real = files.filter(f => !f.p.startsWith('/_bandly/'));
  assert.ok(real.length <= 4, 'ملفات: ' + real.map(f => f.p).join(','));
  assert.ok(!files.some(f => /\/js\/js\//.test(f.p)));
});
