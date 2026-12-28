/**
 * هواوي واي فاي (WiFi BE3 «WUKUN-BE32») — من ملفات «مو مدعوم؟» ٤ ديسمبر: الصفحة + دخول SCRAM (main.js) + القراءات.
 * متجه SCRAM محسوب بـ python (hashlib.pbkdf2_hmac + hmac) — تنفيذ مستقل عن الدرايفر.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { uplinkOf } from '../src/drivers/hwwifi/parse';
import { uplinkLines, findUpstream } from '../src/utils/uplinkSummary';

declare const require: any;
declare const process: any;
const Module = require('module');
const origLoad = Module._load;
Module._load = function (req: string, ...rest: unknown[]) {
  if (req === '@react-native-async-storage/async-storage') {
    const m = new Map<string, string>();
    return { __esModule: true, default: { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); }, removeItem: async (k: string) => { m.delete(k); } } };
  }
  if (req === 'expo-crypto') return { getRandomBytes: (n: number) => new Uint8Array(n).fill(0x11) };
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;

const fs = require('fs');
const path = require('path');
const PAGE = fs.readFileSync(path.join(process.cwd(), 'tests', 'fixtures', 'hwwifi-be3-index.html'), 'utf8');
const P = require('../src/drivers/hwwifi/parse');
const { HuaweiWifiDriver } = require('../src/drivers/hwwifi/index');

const SALT = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
const FN = '11'.repeat(32);
const SN = '11'.repeat(32) + 'ab'.repeat(16);
const PROOF = '10c0f5211efae5ad7d1fb2b663fbc7b4786282cd08f9a633354edc424ae17654';
const SSIG = '11aa28935a1e6eb5323119411a6d9b482e0ff37e6ba5338223aede6321f3303b';

test('BE3: التعرّف على الصفحة + csrf + الموديل', () => {
  assert.equal(P.isHwWifiPage(PAGE), true);
  assert.deepEqual(P.csrfFromPage(PAGE), { csrf_param: 'PARAM0', csrf_token: 'TOKEN0' });
  assert.equal(P.pageUsesScram(PAGE), true);
  assert.equal(P.pageUsesScram(PAGE.replace('g_userScram = 1', 'g_userScram = 0')), false);
  assert.equal(P.modelFromPage(PAGE), 'WUKUN-BE32');
  // هواوي الشريحة/الفايبر ما تنمسك
  assert.equal(P.isHwWifiPage('<meta name="csrf_token" content="x"><script src="/js/main.js"></script>'), false);
});

test('BE3: حسبة SCRAM = python (مستقل)', () => {
  const r = P.scramProof('Test@1234', SALT, 100, FN, SN);
  assert.equal(r.clientProof, PROOF);
  assert.equal(r.serverSignature, SSIG);
});

test('BE3: deviceinfo و HostInfo', () => {
  const info = P.deviceInfoOf({ custinfo: { CustDeviceName: 'WUKUN-BE32' }, SoftwareVersion: '1.0.0.5', UpTime: 3600 });
  assert.equal(info.model, 'WUKUN-BE32');
  assert.equal(info.software, '1.0.0.5');
  assert.equal(info.uptimeSecs, 3600);
  const hosts = P.hostsOf([
    { MACAddress: 'aa:bb:cc:dd:ee:01', ActualName: 'جوال', HostName: 'android', IPAddress: '192.168.3.5', Active: true },
    { MACAddress: 'aa:bb:cc:dd:ee:02', HostName: 'tv', Active: false },
    { MACAddress: 'aa:bb:cc:dd:ee:03', HostName: 'pc' },
  ]);
  assert.deepEqual(hosts.map((h: any) => h.mac), ['AA:BB:CC:DD:EE:01', 'AA:BB:CC:DD:EE:03']);
  assert.equal(hosts[0].name, 'جوال');
  assert.equal(hosts[0].ip, '192.168.3.5');
});

function mock(proofOk: boolean) {
  const log: { m: string; p: string; body?: any; cookie?: string }[] = [];
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const m = (init?.method ?? 'GET').toUpperCase();
    const body = init?.body ? JSON.parse(init.body) : undefined;
    log.push({ m, p: u.pathname, body, cookie: init?.headers?.Cookie });
    const res = (text: string, cookie?: string, status = 200) => ({ ok: status < 400, status, url, headers: { get: (k: string) => (k === 'set-cookie' ? cookie ?? null : null) }, text: async () => text } as any);
    if (u.pathname === '/html/index.html') return res(PAGE, 'SessionID_R3=s0; path=/');
    if (u.pathname === '/api/system/user_login_nonce') return res(JSON.stringify({ err: 0, salt: SALT, iterations: 100, servernonce: SN, csrf_param: 'PARAM1', csrf_token: 'TOKEN1' }));
    if (u.pathname === '/api/system/user_login_proof') {
      const good = body?.data?.clientproof === PROOF;
      return proofOk && good
        ? res(JSON.stringify({ err: 0, serversignature: SSIG, level: 2, csrf_param: 'PARAM2', csrf_token: 'TOKEN2' }), 'SessionID_R3=s1; path=/; HttpOnly')
        : res(JSON.stringify({ err: 1, errorCategory: 'user_pass_err', count: 2 }));
    }
    if (u.pathname === '/api/system/HostInfo') return res(JSON.stringify([{ MACAddress: 'aa:bb:cc:dd:ee:01', ActualName: 'جوال', IPAddress: '192.168.3.5' }]));
    return res('{"errcode":404}', undefined, 404);
  };
  return log;
}

test('BE3: detect + دخول SCRAM بنفس شكل commonPost + csrf يتحدّث + كوكي الجلسة', async () => {
  const log = mock(true);
  const d = new HuaweiWifiDriver();
  assert.equal(await d.detect('192.168.3.1'), true);
  await d.login('192.168.3.1', 'admin', 'Test@1234', { fresh: true });
  const n = log.find(l => l.p === '/api/system/user_login_nonce')!;
  assert.deepEqual(n.body, { csrf: { csrf_param: 'PARAM0', csrf_token: 'TOKEN0' }, data: { username: 'admin', firstnonce: FN } });
  const pr = log.find(l => l.p === '/api/system/user_login_proof')!;
  assert.deepEqual(pr.body, { csrf: { csrf_param: 'PARAM1', csrf_token: 'TOKEN1' }, data: { clientproof: PROOF, finalnonce: SN } });
  const devs = await d.getDevices();
  assert.equal(devs.length, 1);
  assert.equal(log[log.length - 1].cookie, 'SessionID_R3=s1');
  assert.equal(d.name, 'هواوي واي فاي WUKUN-BE32');
});

test('BE3: كلمة غلط ← رسالة بالمحاولات الباقية، والمحفوظة ما تنعاد', async () => {
  mock(false);
  const d = new HuaweiWifiDriver();
  await assert.rejects(d.login('192.168.3.1', 'admin', 'wrong', { fresh: true }), /باقي 1 محاولة/);
  const log = mock(true);
  await assert.rejects(new HuaweiWifiDriver().login('192.168.3.1', 'admin', 'wrong'), /رفضها الراوتر قبل/);
  assert.equal(log.length, 0);
});

test('دخول ناجح يمسح علامة «مرفوضة» ← إعادة الاتصال بعدين تشتغل (WS8700 ٢٠ ديسمبر)', async () => {
  mock(false);
  await assert.rejects(new HuaweiWifiDriver().login('192.168.3.1', 'admin', 'Test@1234', { fresh: true }), /باقي/);
  await assert.rejects(new HuaweiWifiDriver().login('192.168.3.1', 'admin', 'Test@1234'), /رفضها الراوتر قبل/);
  mock(true);
  await new HuaweiWifiDriver().login('192.168.3.1', 'admin', 'Test@1234', { fresh: true });
  await new HuaweiWifiDriver().login('192.168.3.1', 'admin', 'Test@1234');
});

test('القفل المؤقت (waitTime) ما يحفظ الكلمة «مرفوضة»', async () => {
  const PAGE_ = PAGE;
  (globalThis as any).fetch = async (url: string) => {
    const u = new URL(url);
    const res = (text: string) => ({ ok: true, status: 200, url, headers: { get: () => null }, text: async () => text } as any);
    if (u.pathname === '/html/index.html') return res(PAGE_);
    if (u.pathname === '/api/system/user_login_nonce') return res(JSON.stringify({ err: 0, salt: SALT, iterations: 100, servernonce: SN }));
    return res(JSON.stringify({ err: 1, waitTime: 120, count: 0 }));
  };
  await assert.rejects(new HuaweiWifiDriver().login('192.168.3.9', 'admin', 'Test@1234', { fresh: true }), /قافل/);
  mock(true);
  await new HuaweiWifiDriver().login('192.168.3.9', 'admin', 'Test@1234');
});

test('رد الدخول يتقرا مثل صفحة AX6: count = الغلطات، waitTime دقايق', () => {
  const L = P.loginReply;
  assert.deepEqual(L({ err: 0 }), { kind: 'ok' });
  assert.deepEqual(L({ err: 2, errorCategory: 'user_pass_err', count: 1 }), { kind: 'password', left: 2 });
  assert.deepEqual(L({ err: 2, errorCategory: 'Three_time_err', waitTime: 5 }), { kind: 'locked', minutes: 5 });
  assert.deepEqual(L({ err: 2, errorCategory: 'Duplicate_login', waitTime: 0 }), { kind: 'busy' });
  assert.deepEqual(L({ errcode: 1 }), { kind: 'csrf' });
  assert.equal(L(null).kind, 'other');
});

function mockProof(replies: any[]) {
  let i = 0;
  (globalThis as any).fetch = async (url: string) => {
    const u = new URL(url);
    const res = (text: string) => ({ ok: true, status: 200, url, headers: { get: () => null }, text: async () => text } as any);
    if (u.pathname === '/html/index.html') return res(PAGE);
    if (u.pathname === '/api/system/user_login_nonce') return res(JSON.stringify({ err: 0, salt: SALT, iterations: 100, servernonce: SN }));
    return res(JSON.stringify(replies[Math.min(i++, replies.length - 1)]));
  };
  return () => i;
}

test('زحمة جلسات ما تحفظ الكلمة «مرفوضة» (AX6 ٢٨ ديسمبر)', async () => {
  mockProof([{ err: 2, errorCategory: 'Duplicate_login', waitTime: 0 }]);
  await assert.rejects(new HuaweiWifiDriver().login('192.168.4.1', 'admin', 'Test@1234'), /الحد الأقصى/);
  mock(true);
  await new HuaweiWifiDriver().login('192.168.4.1', 'admin', 'Test@1234');
});

test('رمز حماية قديم ← نعيد مرة وحدة بس، وما تنحفظ مرفوضة', async () => {
  let n = mockProof([{ errcode: 1 }, { err: 0, serversignature: SSIG }]);
  await new HuaweiWifiDriver().login('192.168.4.2', 'admin', 'Test@1234');
  assert.equal(n(), 2);
  n = mockProof([{ errcode: 1 }]);
  await assert.rejects(new HuaweiWifiDriver().login('192.168.4.2', 'admin', 'Test@1234'), /بداية الدخول/);
  assert.equal(n(), 2);
  mock(true);
  await new HuaweiWifiDriver().login('192.168.4.2', 'admin', 'Test@1234');
});

// ٤ ديسمبر — BE3 حسن وراه أنتينا WIS (Bridge): wandetect من AUTH ١٢٠٤-٢٢٣٧
test('wandetect: الأنتينا = أول DNS محلي (البوابة 10.x من الشركة)', () => {
  const j = { ExternalIPAddress: '10.12.222.188', AccessType: 'Ethernet', Status: 'Connected', ConnectionStatus: 'Connected', DNSServers: '192.168.225.1,8.8.8.8', DefaultGateway: '10.12.222.189' };
  assert.deepEqual(uplinkOf(j), { access: 'Ethernet', connected: true, upstream: '192.168.225.1', wanIp: '10.12.222.188' });
  // Router mode عادي: البوابة 192.168.x
  assert.equal(uplinkOf({ AccessType: 'Ethernet', Status: 'Connected', ExternalIPAddress: '192.168.8.100', DefaultGateway: '192.168.8.1', DNSServers: '192.168.8.1' })!.upstream, '192.168.8.1');
  // CGNAT بدون DNS محلي ← ما نخمّن
  assert.equal(uplinkOf({ AccessType: 'Ethernet', Status: 'Connected', ExternalIPAddress: '10.1.2.3', DefaultGateway: '10.1.2.4', DNSServers: '8.8.8.8' })!.upstream, undefined);
  assert.equal(uplinkOf({ AccessType: 'Ethernet', Status: 'Disconnected' })!.connected, false);
  assert.equal(uplinkOf(null), null);
});
test('ملخص إشارة الأنتينا + إيجادها في المحفوظة', () => {
  assert.deepEqual(uplinkLines({ band: '1', rsrp: -48, sinr: 14, nrBand: '77', nrRsrp: -59, nrSinr: 20 } as any), ['B1 · -48 · SINR 14', 'n77 · -59 · SINR 20']);
  assert.deepEqual(uplinkLines({ nrBand: 'n78', nrRsrp: -80 } as any), ['n78 · -80']);
  const list = [{ id: 'a', host: '192.168.3.1' }, { id: 'b', host: 'http://192.168.225.1' }];
  assert.equal(findUpstream(list, '192.168.225.1', 'a')?.id, 'b');
  assert.equal(findUpstream(list, '192.168.3.1', 'a'), undefined);
});

test('BE3: بصمة صفحات webpack من main.js ← صفحة القناة (wlanadvance) في AUTH', async () => {
  const { chunkHashOf } = require('../src/drivers/hwwifi/index');
  const main = 's.src=function(t){return r.p+"js/"+({0:"common",46:"wlanadvance",50:"wps"}[t]||t)+".3aae89949b9502cc488f.js"}(t)';
  assert.equal(chunkHashOf(main), '3aae89949b9502cc488f');
  assert.equal(chunkHashOf('<html></html>'), '');
  const d = new HuaweiWifiDriver();
  assert.ok(!d.afterLoginPages().some((p: string) => p.includes('wlanadvance')), 'قبل التجهيز بدون صفحات');
  (d as any).req = async (p: string) => ({ status: 200, text: p === '/js/main.js' ? main : '' });
  await d.prepareAfterLogin();
  const pages = d.afterLoginPages();
  assert.ok(pages.includes('/js/wlanadvance.3aae89949b9502cc488f.js'));
  assert.ok(pages.includes('/api/ntwk/wlanradio'));
  assert.ok(!pages.includes('/api/ntwk/channelinfo'), 'ردت 404 على BE3');
});


test('BE3: getPageChunk يسحب صفحة القناة بالبصمة + قراءة الراديو بدون الكلمات', async () => {
  const d = new HuaweiWifiDriver();
  const main = 'return r.p+"js/"+({46:"wlanadvance"}[t]||t)+".abc123def456.js"';
  const got: string[] = [];
  (d as any).req = async (p: string) => { got.push(p); return { status: 200, text: p === '/js/main.js' ? main : 'X'.repeat(400) }; };
  (d as any).readAuth = async (n: string) => (n === 'ntwk/wlanradio' ? { Channel: 6, WifiKey: 'secret' } : null);
  assert.equal((await d.getPageChunk('wlanadvance')).length, 400);
  assert.ok(got.includes('/js/wlanadvance.abc123def456.js'));
  assert.equal(await d.getPageChunk('../x'), '', 'اسم غريب ما يمر');
  const api = await d.getPageChunk('api-wlanradio');
  assert.match(api, /"Channel": 6/);
  assert.ok(!api.includes('secret'));
});
