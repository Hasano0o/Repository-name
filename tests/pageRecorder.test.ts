/** «سجّل صفحة راوترك» — ١٢ ديسمبر */
import { test } from 'node:test';
import assert from 'node:assert/strict';
declare const require: (m: string) => any;
declare const Buffer: any;
const vm = require('node:vm');
import { INJECT_JS, scrubRec, parseRecMessage, addRec, buildRecFiles, isAtsBlocked, RecEntry, MAX_ENTRIES } from '../src/utils/pageRecorderCore';

test('scrubRec: الكلمة المكتوبة تنحذف نصاً و base64 ومرمّزة', () => {
  const pw = ['My Pass#1'];
  const b64 = Buffer.from('My Pass#1').toString('base64');
  const t = scrubRec(`a=My Pass#1 b=${b64} c=${encodeURIComponent('My Pass#1')}`, pw);
  assert.ok(!t.includes('My Pass#1'));
  assert.ok(!t.includes(b64));
  assert.ok(!t.includes(encodeURIComponent('My Pass#1')));
});

test('scrubRec: القيم اللي اسمها سر تنحذف ويبقى الاسم', () => {
  const j = scrubRec('{"username":"admin","password":"abc123","SessionID":"xyz","rsrp":"-90","imei":867530912345678}');
  assert.match(j, /"username":"admin"/);
  assert.match(j, /"password":"«محذوف»"/);
  assert.match(j, /"SessionID":"«محذوف»"/);
  assert.match(j, /"rsrp":"-90"/);
  assert.match(j, /"imei":"«محذوف»"/);
  const f = scrubRec('Username=admin&Password=c2VjcmV0&token=99&band=3');
  assert.equal(f, 'Username=admin&Password=«محذوف»&token=«محذوف»&band=3');
  const x = scrubRec('<response><SesInfo>abc</SesInfo><rsrp>-88dBm</rsrp><ssid>Home</ssid></response>');
  assert.match(x, /<SesInfo>«محذوف»<\/SesInfo>/);
  assert.match(x, /<rsrp>-88dBm<\/rsrp>/);
  assert.match(x, /<ssid>«محذوف»<\/ssid>/);
  const h = scrubRec('<input type="password" name="pw" value="hunter22"><input name="user" value="admin">');
  assert.ok(!h.includes('hunter22'));
  assert.ok(h.includes('value="admin"'));
});

test('parseRecMessage: يقبل رسائل سكربتنا بس', () => {
  assert.equal(parseRecMessage('hello'), null);
  assert.equal(parseRecMessage(JSON.stringify({ u: 'x', k: 'xhr' })), null);
  const r = parseRecMessage(JSON.stringify({ __bandlyRec: 1, k: 'xhr', m: 'POST', u: 'http://192.168.8.1/api/x', s: 200, q: 'a=1', r: 'ok', pw: ['p1', 5] }))!;
  assert.equal(r.e.m, 'POST');
  assert.deepEqual(r.pw, ['p1']);
});

test('addRec: التكرار ينعد بدل ما ينحفظ مرتين، والحد يوقف', () => {
  const list: RecEntry[] = []; const seen = new Map<string, number>(); const size = { n: 0 };
  const e: RecEntry = { k: 'xhr', m: 'GET', u: 'http://h/api/signal', s: 200, r: '<rsrp>-90</rsrp>' };
  addRec(list, seen, e, size); addRec(list, seen, { ...e }, size);
  assert.equal(list.length, 1);
  const files = buildRecFiles(list, seen, [], { host: '192.168.8.1', model: 'X', app: '1.1.5' });
  assert.equal(files[0].p, '/_bandly/rec/index.txt');
  assert.match(files[0].t, /×2/);
  assert.match(files[1].p, /^\/_bandly\/rec\/001-xhr-GET-api_signal\.txt$/);
  for (let i = 0; i < MAX_ENTRIES + 5; i++) addRec(list, seen, { k: 'xhr', u: `http://h/${i}` }, size);
  assert.equal(list.length, MAX_ENTRIES);
});

test('buildRecFiles: الكلمة ما تطلع في أي ملف', () => {
  const list: RecEntry[] = []; const seen = new Map<string, number>();
  addRec(list, seen, { k: 'xhr', m: 'POST', u: 'http://h/login?p=Secr3t!', q: '{"Username":"admin","pwd":"Secr3t!"}', r: 'echo Secr3t!' }, { n: 0 });
  const all = buildRecFiles(list, seen, ['Secr3t!'], { host: 'h', model: 'm', app: 'a' }).map(f => f.t).join('\n');
  assert.ok(!all.includes('Secr3t!'));
  assert.match(all, /"Username":"admin"/);
});

test('INJECT_JS: يلف XHR و fetch ويرسل الطلب والرد مع الكلمة للحذف', async () => {
  const msgs: any[] = [];
  const listeners: Record<string, Function[]> = {};
  class FakeXHR {
    status = 0; responseType = ''; responseText = ''; private h: Record<string, Function[]> = {};
    open(_m: string, _u: string) {}
    send(_b?: any) { this.status = 200; this.responseText = '<rsrp>-91</rsrp>'; setTimeout(() => (this.h.loadend || []).forEach(f => f()), 0); }
    addEventListener(n: string, f: Function) { (this.h[n] ||= []).push(f); }
    getResponseHeader() { return 'text/xml'; }
  }
  const pwInput = { value: 'pa55word' };
  const ctx: any = {
    XMLHttpRequest: FakeXHR, URL, URLSearchParams, setTimeout, Promise, JSON, String,
    location: { href: 'http://192.168.8.1/html/home.html', origin: 'http://192.168.8.1' },
    document: {
      readyState: 'loading', scripts: [], documentElement: { outerHTML: '<html></html>' },
      addEventListener: (n: string, f: Function) => { (listeners[n] ||= []).push(f); },
      querySelectorAll: () => [pwInput],
    },
    ReactNativeWebView: { postMessage: (s: string) => msgs.push(JSON.parse(s)) },
    fetch: async () => ({ status: 200, headers: { get: () => 'application/json' }, clone() { return { text: async () => '{"ok":1}' }; }, text: async () => '' }),
    addEventListener: () => {},
  };
  ctx.window = ctx;
  vm.runInNewContext(INJECT_JS, ctx);
  const x = new ctx.XMLHttpRequest();
  x.open('post', '/api/user/login');
  x.send('<Password>cGE1NXdvcmQ=</Password>');
  await ctx.fetch('/api/monitoring/status', { method: 'GET' });
  await new Promise(r => setTimeout(r, 20));
  const xhr = msgs.find(m => m.k === 'xhr');
  assert.equal(xhr.m, 'POST');
  assert.equal(xhr.u, 'http://192.168.8.1/api/user/login');
  assert.equal(xhr.r, '<rsrp>-91</rsrp>');
  assert.deepEqual(xhr.pw, ['pa55word']);
  const f = msgs.find(m => m.k === 'fetch');
  assert.equal(f.u, 'http://192.168.8.1/api/monitoring/status');
  assert.equal(f.r, '{"ok":1}');
  // بعد الحذف: base64 الكلمة يختفي
  assert.ok(!scrubRec(xhr.q, xhr.pw).includes('cGE1NXdvcmQ='));
});

test('isAtsBlocked: خطأ الآيفون -1022 بس، مو انقطاع الاتصال', () => {
  assert.ok(isAtsBlocked({ code: -1022, description: 'x' }));
  assert.ok(isAtsBlocked({ description: 'The resource could not be loaded because the App Transport Security policy requires the use of a secure connection.' }));
  assert.ok(!isAtsBlocked({ code: -1004, description: 'Could not connect to the server.' }));
  assert.ok(!isAtsBlocked(undefined));
});
