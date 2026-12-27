/** عضو Aurora C082 Pro (آيفون، ٢٧ ديسمبر): الراوتر يحوّل كل طلب بالعنوان لـ http://my.5g.device والآيفون يمنعه — نرسل Host باسمه */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
declare const process: any;
const Module = require('module');
const origLoad = Module._load;
Module._load = function (req: string, ...rest: unknown[]) {
  if (req === '@react-native-async-storage/async-storage') return { __esModule: true, default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } };
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;
const { http, atsBlockedName, isAtsError } = require('../src/drivers/http');
const { AuroraDriver } = require('../src/drivers/aurora/index');
const ATS = () => new Error('fetch failed: UnexpectedException: The resource could not be loaded because the App Transport Security policy requires the use of a secure connection.');
const INDEX = '<script src="js/base/xml_helper.js"></script><script src="js/base/ajax_calls.js"></script><script>if (typeof G_IS_OUTDOOR_CPE == "undefined") {}</script>';
type Call = { url: string; method: string; host?: string; redirect?: string; body?: string };
let calls: Call[] = [];
const res = (url: string, status: number, body = '', h: Record<string, string> = {}) => ({ url, status, ok: status < 300, headers: { get: (k: string) => h[k.toLowerCase()] ?? null }, text: async () => body, json: async () => JSON.parse(body), arrayBuffer: async () => new ArrayBuffer(0) });
/** راوتر يخدم اللي Host حقه my.5g.device بس (لو helps) · والباقي تحويل */
const router = (loc: string, helps = true) => {
  calls = [];
  (globalThis as any).fetch = async (url: string, i: any = {}) => {
    const host = i.headers?.Host;
    calls.push({ url, method: i.method ?? 'GET', host, redirect: i.redirect, body: i.body });
    if (host && helps) return res(url, 200, url.includes('api.cgi') ? '{"result":0}' : INDEX);
    if (i.redirect === 'manual') return res(url, 302, '', { location: loc });
    throw ATS();
  };
};

test('التحويل ممنوع ← نعرف الاسم ونعيد بترويسة Host، والطلبات بعده على طول', async () => {
  router('http://my.5g.device/');
  assert.equal(await (await http('http://192.168.8.1/')).text(), INDEX);
  assert.deepEqual(calls.map(c => [c.redirect ?? '', c.host ?? '']), [['', ''], ['manual', ''], ['', 'my.5g.device']]);
  assert.ok(calls.every(c => c.url.startsWith('http://192.168.8.1/')), 'كل شي على العنوان نفسه — الكلمة ما تطلع برا');
  assert.equal(atsBlockedName('192.168.8.1'), null);
  calls = [];
  await http('http://192.168.8.1/api.cgi?path=a', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"x":1}' });
  assert.deepEqual(calls.map(c => [c.method, c.host, c.body]), [['POST', 'my.5g.device', '{"x":1}']]);
});

test('Aurora يتعرّف عليه بعد التحويل الممنوع', async () => {
  router('http://my.5g.device/index.html');
  assert.equal(await new AuroraDriver().detect('192.168.8.2'), true);
});

test('Host ما نفع (ولا بدون كوكيز) ← نقول السبب الحقيقي بدون دوران', async () => {
  router('http://my.5g.device/', false);
  await assert.rejects(http('http://192.168.8.3/'));
  assert.equal(calls.length, 4);
  assert.equal(atsBlockedName('192.168.8.3'), 'my.5g.device');
});

test('مسار مو موجود يتحوّل حتى مع Host ← ما نلغي الطريقة، والدخول بعده يشتغل (تقرير ٩:٤٣)', async () => {
  calls = [];
  const cache = new Set<string>();
  (globalThis as any).fetch = async (url: string, i: any = {}) => {
    const path = new URL(url).pathname, host = i.headers?.Host;
    calls.push({ url, method: i.method ?? 'GET', host });
    if (path === '/' && cache.has('/')) return res(url, 200, INDEX);           // كاش الآيفون
    if (host && (path === '/' || path === '/api.cgi')) { cache.add(path); return res(url, 200, path === '/' ? INDEX : '{"result":0}'); }
    if (i.redirect === 'manual') return res(url, 302, '', { location: 'http://my.5g.device/' });
    throw ATS();
  };
  await http('http://192.168.8.7/');
  await assert.rejects(http('http://192.168.8.7/goform/x'));
  assert.equal(await (await http('http://192.168.8.7/api.cgi?path=account&method=get_rand', { method: 'POST', body: '{}' })).text(), '{"result":0}');
  assert.equal(atsBlockedName('192.168.8.7'), null);
});

test('أول طلب مسار غير موجود ← الطلب اللي بعده يجرّب من جديد وينجح', async () => {
  (globalThis as any).fetch = async (url: string, i: any = {}) => {
    if (i.headers?.Host && url.includes('/api.cgi')) return res(url, 200, '{"result":0}');
    if (i.redirect === 'manual') return res(url, 302, '', { location: 'http://my.5g.device/' });
    throw ATS();
  };
  await assert.rejects(http('http://192.168.8.8/nope'));
  assert.equal((await http('http://192.168.8.8/api.cgi')).status, 200);
  assert.equal(atsBlockedName('192.168.8.8'), null);
});

test('تحويل لاسم خارجي أو https ← ما نرسل Host', async () => {
  for (const [ip, loc] of [['192.168.8.4', 'http://evil.example.com/'], ['192.168.8.5', 'https://my.5g.device/']]) {
    router(loc);
    await assert.rejects(http(`http://${ip}/`));
    assert.ok(calls.every(c => !c.host));
    assert.equal(atsBlockedName(ip), '؟');
  }
});

test('أخطاء الشبكة العادية ما تتأثر', async () => {
  let n = 0;
  (globalThis as any).fetch = async () => { n++; throw new Error('fetch failed: Could not connect to the server.'); };
  await assert.rejects(http('http://192.168.8.6/'));
  assert.equal(n, 1); assert.equal(atsBlockedName('192.168.8.6'), null); assert.equal(isAtsError(new Error('The request timed out.')), false);
});
