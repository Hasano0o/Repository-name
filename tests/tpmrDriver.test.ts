/**
 * TP-Link 4G القديمة (TL-MR100) — راوتر محاكى بمفتاح RSA حقيقي: يفك التوقيع (nopadding) ويطلع مفتاح AES مثل الراوتر،
 * ويتأكد من h=md5(admin+كلمة) و s=seq+طول البيانات، ويرد بالصيغة القديمة مشفّرة.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as ncrypto from 'node:crypto';

declare const require: any;
declare const process: any;
declare const Buffer: any;
const Module = require('module');
const origLoad = Module._load;
Module._load = function (req: string, ...rest: unknown[]) {
  if (req === 'react-native') return { Platform: { OS: 'android', select: (o: any) => o.android ?? o.default } };
  if (req === '@react-native-async-storage/async-storage') {
    const m = new Map<string, string>();
    return { __esModule: true, default: { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); }, removeItem: async (k: string) => { m.delete(k); } } };
  }
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;

const P = require('../src/drivers/tpmr/parse');
const { TplinkMrDriver } = require('../src/drivers/tpmr/index');

const md5 = (s: string) => (ncrypto as any).createHash('md5').update(s, 'utf8').digest('hex');
const b64n = (s: string) => BigInt('0x' + Buffer.from(s, 'base64url').toString('hex'));
const { privateKey } = (ncrypto as any).generateKeyPairSync('rsa', { modulusLength: 512, publicExponent: 65537 });
const jwk = privateKey.export({ format: 'jwk' });
const N = b64n(jwk.n), D = b64n(jwk.d);
const nnHex = N.toString(16), eeHex = '010001';
function modPow(b: bigint, e: bigint, m: bigint) { let r = 1n; b %= m; while (e > 0n) { if (e & 1n) r = r * b % m; b = b * b % m; e >>= 1n; } return r; }
/** فك توقيع RSA بدون حشو (قطع ١٢٨ hex) ← النص */
function unsign(hex: string): string {
  let out = '';
  for (let i = 0; i < hex.length; i += 128) {
    const m = modPow(BigInt('0x' + hex.slice(i, i + 128)), D, N).toString(16).padStart(128, '0');
    out += Buffer.from(m, 'hex').toString('utf8').replace(/\0+$/, '');
  }
  return out;
}
const aesDec = (data: string, key: string, iv: string) => { const d = (ncrypto as any).createDecipheriv('aes-128-cbc', Buffer.from(key), Buffer.from(iv)); return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8'); };
const aesEnc = (plain: string, key: string, iv: string) => { const c = (ncrypto as any).createCipheriv('aes-128-cbc', Buffer.from(key), Buffer.from(iv)); return Buffer.concat([c.update(Buffer.from(plain, 'utf8')), c.final()]).toString('base64'); };

const INDEX = `<html><head><script src="../js/jquery-1.8.3.min.js"></script><script src="../js/oid_str.js"></script><script src="../js/encrypt.js"></script><script src="../js/lib.js"></script>
<script>INCLUDE_MULTI_LANGUAGE?($.loadScript("../locale/language.js")):0,INCLUDE_LOGIN_GDPR_ENCRYPT&&($.loadScript("../js/cryptoJS.min.js"),$.loadScript("../js/tpEncrypt.js"))</script></head>
<body><script type="text/javascript">var us=1; var authTimes=0; var forbidTime=0; var modelName="TL-MR100"; var modelDesc="300Mbps Wireless N 4G LTE Router";</script></body></html>`;

function router(o: { password?: string; netFields?: string; refuse?: boolean } = {}) {
  const seq = 846253911;
  const st = { key: '', iv: '', hash: '', logged: false, fails: 0, posts: [] as string[], tokenSeen: '' };
  const res = (status: number, text: string) => ({ ok: status < 400, status, url: 'http://192.168.1.1/', headers: { get: () => null }, text: async () => text } as any);
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const m = (init?.method ?? 'GET').toUpperCase();
    if (m === 'POST') st.posts.push(u.pathname);
    if (u.pathname === '/') return res(200, st.logged ? INDEX.replace('</body>', '<script>var token="tok123";</script></body>') : INDEX);
    if (u.pathname === '/js/lib.js') return res(200, 'var INCLUDE_LOGIN_GDPR_ENCRYPT=1,INCLUDE_X=0;');
    if (u.pathname === '/js/oid_str.js') return res(200, 'var LTE_NET_STATUS="LTE_NET_STATUS";');
    if (u.pathname === '/cgi/getParm') return res(200, `var ee="${eeHex}";\nvar nn="${nnHex}";\nvar seq="${seq}";\n$.ret=0;`);
    if (u.pathname === '/cgi/getBusy') return res(200, 'var isLogined=0;\nvar isBusy=0;\n$.ret=0;');
    if (u.pathname === '/cgi/login' && o.refuse) return res(200, '$.ret=-1;\n');
    if (u.pathname === '/cgi/login') {
      const data = decodeURIComponent(u.searchParams.get('data') ?? '');
      const sign = unsign(u.searchParams.get('sign') ?? '');
      const sp = new URLSearchParams(sign);
      st.key = sp.get('key') ?? ''; st.iv = sp.get('iv') ?? '';
      assert.equal(Number(sp.get('s')), seq + data.length, 's = seq + طول البيانات');
      const plain = aesDec(data, st.key, st.iv);
      const [user, pwd] = plain.split('\n');
      assert.equal(user, 'admin');
      if (pwd !== (o.password ?? 'admin123') || sp.get('h') !== md5('admin' + pwd)) { st.fails++; return res(200, '$.ret=71233;'); }
      st.hash = sp.get('h')!; st.logged = true;
      return res(200, '$.ret=0;');
    }
    if (u.pathname === '/cgi_gdpr') {
      if (!st.logged) return res(403, '');
      st.tokenSeen = init?.headers?.TokenID ?? '';
      const body = String(init.body);
      const sign = unsign(/sign=([0-9a-f]+)/.exec(body)![1]);
      const data = /data=([^\r\n]+)/.exec(body)![1];
      assert.equal(new URLSearchParams(sign).get('h'), st.hash);
      const req = aesDec(data, st.key, st.iv);
      let out = '';
      const blocks = [...req.matchAll(/\[([A-Z0-9_]+)#([\d,]+)#[\d,]+\](\d+),\d+/g)];
      for (const b of blocks) {
        if (b[1] === 'LTE_NET_STATUS') out += `[${b[2]}]${b[3]}\r\n${o.netFields ?? 'nwType=3\r\nrfInfoRsrp=-97\r\nrfInfoRsrq=-11\r\nrfInfoSnr=125\r\nrfInfoRssi=-68\r\nrfInfoBand=3\r\nrfInfoChannel=1275\r\nispName=STC'}\r\n`;
        else if (b[1] === 'WAN_LTE_LINK_CFG') out += `[${b[2]}]${b[3]}\r\nenable=1\r\nconnectStatus=2\r\n`;
        else if (b[1] === 'IGD_DEV_INFO') out += `[${b[2]}]${b[3]}\r\nmodelName=TL-MR100\r\nsoftwareVersion=1.0.0 Build 220801\r\n`;
      }
      out += '[error]0';
      return res(200, aesEnc(out, st.key, st.iv));
    }
    return res(404, '');
  };
  return st;
}

test('MR: التعرّف — صفحة MR100 نعم، صفحة NX200 (gdprProxy) لا', () => {
  assert.equal(P.mrIsLoginPage(INDEX), true);
  assert.equal(P.mrIsLoginPage('<script src="js/oid_str.js"></script><script src="js/encrypt.js"></script><script src="js/lib.js"></script><script src="js/gdprProxy.js"></script>'), false);
  assert.equal(P.mrGdprFlag('a,INCLUDE_LOGIN_GDPR_ENCRYPT=1,b'), true);
  assert.equal(P.mrGdprFlag('INCLUDE_LOGIN_GDPR_ENCRYPT:!1'), false);
  assert.equal(P.mrGdprFlag('nothing'), null);
});

test('MR: صيغة الطلب والرد القديمة', () => {
  assert.equal(P.mrReq([{ type: 1, oid: 'LTE_NET_STATUS', stack: '2,1,0,0,0,0' }, { type: 1, oid: 'IGD_DEV_INFO', attrs: ['modelName'] }]),
    '1&1\r\n[LTE_NET_STATUS#2,1,0,0,0,0#0,0,0,0,0,0]0,0\r\n[IGD_DEV_INFO#0,0,0,0,0,0#0,0,0,0,0,0]1,1\r\nmodelName\r\n');
  const r = P.mrParse('[2,1,0,0,0,0]0\r\nrfInfoRsrp=-90\r\n[0,0,0,0,0,0]1\r\nmodelName=TL-MR100\r\n[error]0');
  assert.equal(r.error, 0); assert.equal(r.blocks.length, 2); assert.equal(r.blocks[0].f.rfInfoRsrp, '-90');
});

test('MR: الإشارة من الحقول — SNR بوحدة ٠٫١، الأصفار ما تنعرض', () => {
  const s = P.mrSignal({ rfInfoRsrp: '-97', rfInfoRsrq: '-11', rfInfoSnr: '125', rfInfoRssi: '-68', rfInfoBand: '3', rfInfoChannel: '1275' });
  assert.equal(s.rsrp, -97); assert.equal(s.sinr, 12.5); assert.equal(s.band, 'B3'); assert.equal(s.earfcn, '1275'); assert.equal(s.network, '4G');
  assert.deepEqual(P.mrSignal({ rfInfoRsrp: '0', rfInfoSnr: '0' }), {});
  assert.equal(P.mrOperator({ ispName: 'STC' }), 'STC');
});

test('MR: الدخول المشفّر (data+sign) ← TokenID ← القراءة على /cgi_gdpr', async () => {
  const st = router();
  const d = new TplinkMrDriver();
  assert.equal(await d.detect('192.168.1.1'), true);
  await d.login('192.168.1.1', '', 'admin123');
  const s = await d.getSignal();
  assert.equal(s.rsrp, -97); assert.equal(s.band, 'B3'); assert.equal(s.sinr, 12.5);
  assert.equal(st.tokenSeen, 'tok123');
  const n = await d.getNetworkInfo();
  assert.equal(n.operator, 'STC'); assert.equal(n.connected, true); assert.equal(n.supports5g, false);
  assert.match(String((await d.getDeviceDetails()).software), /tpmr-pages-2$/);
});

test('MR: كلمة غلط (71233) ← رسالة واضحة، وما نعيدها بالخلفية', async () => {
  const st = router({ password: 'right' });
  const d = new TplinkMrDriver();
  await d.detect('192.168.1.1');
  await assert.rejects(d.login('192.168.1.1', '', 'wrong'), /غلط/);
  await assert.rejects(d.login('192.168.1.1', '', 'wrong'), /رفضها الراوتر قبل/);
  assert.equal(st.fails, 1);
});

test('MR6400: رمز -1 مو «كلمة غلط» ← ما نوسم الكلمة، ونهدأ بالخلفية، والعضو يقدر يعيد', async () => {
  const o = { refuse: true, password: 'pw-1227' };
  const st = router(o);
  const d = new TplinkMrDriver();
  await d.detect('192.168.1.77');
  await assert.rejects(d.login('192.168.1.77', '', 'pw-1227', { fresh: true }), (e: any) => /رمز -1/.test(e.message) && !/غلط|كلمة المرور|password/i.test(e.message));
  assert.ok(st.posts.indexOf('/cgi/getBusy') >= 0 && st.posts.indexOf('/cgi/getBusy') < st.posts.indexOf('/cgi/login'), 'getBusy قبل الدخول مثل الصفحة');
  const n = st.posts.filter(p => p === '/cgi/login').length;
  await assert.rejects(d.login('192.168.1.77', '', 'pw-1227'), /رمز -1/);
  assert.equal(st.posts.filter(p => p === '/cgi/login').length, n, 'الخلفية ما تعيد خلال دقيقة');
  o.refuse = false;
  await d.login('192.168.1.77', '', 'pw-1227', { fresh: true });
  assert.equal((await d.getSignal()).rsrp, -97);
});

test('MR: الجامع ما يفتح الخطر، وردود الأوامر تطلع', async () => {
  router();
  const d = new TplinkMrDriver();
  await d.detect('192.168.1.1');
  await d.login('192.168.1.1', '', 'admin123');
  const pages = d.afterLoginPages();
  assert.ok(pages.includes('/_bandly/oid/get/LTE_BAND_SEL/2-1-0-0-0-0.txt'));
  const r = await d.fetchAuthPage('/_bandly/oid/get/LTE_NET_STATUS/2-1-0-0-0-0.txt');
  assert.ok(r.text.includes('rfInfoRsrp=-97'));
  assert.equal((await d.fetchAuthPage('/cgi/reboot')).ok, false);
});

/** راوتر يربط الجلسة بالآي بي (مثل 700E/MR6400): لو فيه جلسة، getParm POST و /cgi/login يردون 500 لين /cgi/logout برأس TokenID */
function stickyRouter() {
  const st = router();
  const inner = (globalThis as any).fetch;
  const ex = { logouts: 0, logins: 0 };
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const m = (init?.method ?? 'GET').toUpperCase();
    if (u.pathname === '/cgi/logout') {
      if (init?.headers?.TokenID === 'tok123') { st.logged = false; ex.logouts++; }
      return { ok: true, status: 200, url, headers: { get: () => null }, text: async () => '$.ret=0;' } as any;
    }
    if (st.logged && ((u.pathname === '/cgi/getParm' && m === 'POST') || u.pathname === '/cgi/login')) {
      return { ok: false, status: 500, url, headers: { get: () => null }, text: async () => '<html><head><title>500 Internal Server Error</title></head></html>' } as any;
    }
    if (u.pathname === '/cgi/login') ex.logins++;
    return inner(url, init);
  };
  return { st, ex };
}

test('MR: نسخة ثانية من الدرايفر تكمّل على الجلسة القائمة بدون دخول جديد (كان 500)', async () => {
  const { ex } = stickyRouter();
  const a = new TplinkMrDriver();
  await a.login('192.168.1.1', '', 'admin123', { fresh: true });
  assert.equal(ex.logins, 1);
  const b = new TplinkMrDriver();
  await b.login('192.168.1.1', '', 'admin123');
  assert.equal(ex.logins, 1, 'ما فيه دخول ثاني');
  assert.equal((await b.getSignal()).rsrp, -97);
});

test('MR: جلسة قائمة من تشغيل سابق (مفاتيحها ضايعة) ← /cgi/logout برأس TokenID ثم دخول مرة', async () => {
  const { st, ex } = stickyRouter();
  const a = new TplinkMrDriver();
  await a.login('192.168.1.1', '', 'admin123', { fresh: true });
  st.key = 'x'.repeat(16); // الراوتر غيّر المفاتيح (كأن الجلسة من تشغيل ثاني) — القراءة بالمفاتيح القديمة ما تنفع
  const b = new TplinkMrDriver();
  await b.login('192.168.1.1', '', 'admin123', { fresh: true });
  assert.equal(ex.logouts, 1);
  assert.equal(ex.logins, 2);
  assert.equal((await b.getSignal()).rsrp, -97);
});

/**
 * Archer C50 v6 (١١ ديسمبر ٢٠٢٦ — ملف add-error عضو): الدخول نفسه أمر مشفّر على /cgi_gdpr
 * ([/cgi/login#…]0,2 username/password بتوقيع «دخول») — /cgi/login يرد 500. واي فاي بدون شريحة (oid_str بدون LTE_NET_STATUS).
 */
const C50 = `<html><head><script src="../js/oid_str.js"></script><script src="../js/encrypt.js"></script><script src="../js/tpEncrypt.js"></script><script src="../js/lib.js"></script></head>
<body><input class="text" id="userName" type="text"/><input id="pcPassword" type="password"/>
<script>function PCSubWin(){if(INCLUDE_LOGIN_GDPR_ENCRYPT){$.act(ACT_CGI,"/cgi/getParm");$.exe(null,false,0);var tmpcount={};tmpcount.username=userName;$.act(ACT_CGI,"/cgi/login",null,null,tmpcount);if(!$.exe(null,false,1)){window.location.reload()}}}</script>
<script type="text/javascript"> var authTimes=AUTH; var forbidTime=0; var modelName="Archer C50"; var modelDesc="AC1200 Wireless Dual Band Router "; var forbidAdminLogin=0;</script></body></html>`;

function c50(o: { user?: string; password?: string; authTimes?: number } = {}) {
  const seq = 99001;
  const st = { key: '', iv: '', hash: '', logged: false, fails: 0, posts: [] as string[], loginBodies: 0 };
  const res = (status: number, text: string) => ({ ok: status < 400, status, url: 'http://192.168.0.1/', headers: { get: () => null }, text: async () => text } as any);
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const m = (init?.method ?? 'GET').toUpperCase();
    if (m === 'POST') st.posts.push(u.pathname);
    const page = C50.replace('AUTH', String(o.authTimes ?? 0));
    if (u.pathname === '/') return res(200, st.logged ? page.replace('</body>', '<script>var token="c50tok";</script></body>') : page);
    if (u.pathname === '/js/oid_str.js') return res(200, 'var INCLUDE_LOGIN_GDPR_ENCRYPT=1;var IGD_DEV_INFO="IGD_DEV_INFO";var LAN_HOSTS="LAN_HOSTS";');
    if (u.pathname === '/cgi/getParm') return res(200, `var ee="${eeHex}";\nvar nn="${nnHex}";\nvar seq="${seq}";\n$.ret=0;`);
    if (u.pathname === '/cgi/login') return res(500, '<html><head><title>500 Internal Server Error</title></head></html>');
    if (u.pathname === '/cgi_gdpr') {
      const body = String(init.body);
      const sp = new URLSearchParams(unsign(/sign=([0-9a-f]+)/.exec(body)![1]));
      const data = /data=([^\r\n]+)/.exec(body)![1];
      assert.equal(Number(sp.get('s')), seq + data.length, 's = seq + طول البيانات');
      if (sp.get('key')) { st.key = sp.get('key')!; st.iv = sp.get('iv')!; }
      const req = aesDec(data, st.key, st.iv);
      if (/\[\/cgi\/login#/.test(req)) {
        st.loginBodies++;
        assert.match(req, /^8\r\n\[\/cgi\/login#0,0,0,0,0,0#0,0,0,0,0,0\]0,2\r\nusername=[^\r\n]*\r\npassword=[^\r\n]*\r\n$/);
        const user = /username=([^\r\n]*)/.exec(req)![1], pwd = /password=([^\r\n]*)/.exec(req)![1];
        if (user !== (o.user ?? 'admin') || pwd !== (o.password ?? 'pass1234') || sp.get('h') !== md5(user + pwd)) { st.fails++; return res(200, aesEnc('[error]71233', st.key, st.iv)); }
        st.hash = sp.get('h')!; st.logged = true;
        return res(200, aesEnc('$.ret=0;\r\n[error]0', st.key, st.iv));
      }
      if (!st.logged) return res(403, '');
      assert.equal(init?.headers?.TokenID, 'c50tok');
      assert.equal(sp.get('h'), st.hash);
      let out = '';
      for (const b of req.matchAll(/\[([A-Z0-9_]+)#([\d,]+)#[\d,]+\](\d+),\d+/g)) {
        if (b[1] === 'IGD_DEV_INFO') out += `[${b[2]}]${b[3]}\r\nmodelName=Archer C50\r\nsoftwareVersion=1.0.4 Build 200214\r\n`;
      }
      return res(200, aesEnc(out + '[error]0', st.key, st.iv));
    }
    return res(404, '');
  };
  return st;
}

test('C50: الدخول على /cgi_gdpr بالاسم المخصص (مو /cgi/login) ← بدون شريحة = واي فاي', async () => {
  const st = c50({ user: 'hasan' });
  const d = new TplinkMrDriver();
  assert.equal(await d.detect('192.168.0.1'), true);
  await d.login('192.168.0.1', 'hasan', 'pass1234', { fresh: true });
  assert.equal(st.loginBodies, 1);
  assert.ok(!st.posts.includes('/cgi/login'), 'ما ينرسل /cgi/login');
  assert.equal((d as any).getSignal, undefined, 'بدون شريحة ← ما فيه getSignal');
  const det = await d.getDeviceDetails();
  assert.equal(det.model, 'TP-Link Archer C50');
  assert.match(String(det.software), /^1\.0\.4/);
  assert.match(String((await d.identify())?.note), /بدون شريحة/);
});

test('C50: كلمة غلط ← رسالة الاسم/الكلمة، ومحاولة وحدة باقية قبل القفل ← ما نرسل', async () => {
  const st = c50({ user: 'hasan' });
  const d = new TplinkMrDriver();
  await d.detect('192.168.0.1');
  await assert.rejects(d.login('192.168.0.1', 'hasan', 'wrong', { fresh: true }), /اسم المستخدم أو كلمة المرور غلط/);
  assert.equal(st.fails, 1);
  const st2 = c50({ authTimes: 9 });
  await assert.rejects(new TplinkMrDriver().login('192.168.0.1', 'admin', 'pass1234', { fresh: true }), /محاولة وحدة/);
  assert.equal(st2.loginBodies, 0);
});

/**
 * Archer C20 / C55 / TL-WR840N / TL-WR845N (٢٥ ديسمبر ٢٠٢٦ — ملفات add-error): نفس صفحة C50 بس tpEncrypt.js يوقّع بحشو PKCS1
 * ‏(rsaEncrypt(…,512,1)) والصفحة تدخل بـ admin دايماً (INCLUDE_FORBIDDEN_OLD_PWD=1). توقيع بدون حشو ← 500 فاضي (الآيفون: cannot parse response).
 */
function unsignPad(hex: string): string {
  let out = '';
  assert.equal(hex.length % 128, 0);
  for (let i = 0; i < hex.length; i += 128) {
    const m = Buffer.from(modPow(BigInt('0x' + hex.slice(i, i + 128)), D, N).toString(16).padStart(128, '0'), 'hex');
    if (m[0] !== 0 || m[1] !== 2) throw new Error('bad padding');
    const z = m.indexOf(0, 2);
    if (z < 10) throw new Error('bad padding');
    out += m.subarray(z + 1).toString('utf8');
  }
  return out;
}
function c20(o: { ios?: boolean; password?: string; expireAfter?: number } = {}) {
  const seq = 455012;
  const st = { key: '', iv: '', hash: '', logged: false, users: [] as string[], logins: 0, reads: 0, bad: 0 };
  const res = (status: number, text: string) => ({ ok: status < 400, status, url: 'http://192.168.0.1/', headers: { get: () => null }, text: async () => text } as any);
  const refuse = () => { st.bad++; if (o.ios) throw new Error('fetch failed: UnexpectedException: cannot parse response'); return res(500, ''); };
  const page = C50.replace('AUTH', '0').replace('function PCSubWin(){', 'function PCSubWin(){if(INCLUDE_FORBIDDEN_OLD_PWD){userName="admin"}').replace('modelName="Archer C50"', 'modelName="Archer C20"');
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    if (u.pathname === '/') return res(200, page);
    if (u.pathname === '/js/oid_str.js') return res(200, 'var INCLUDE_LOGIN_GDPR_ENCRYPT=1;var INCLUDE_FORBIDDEN_OLD_PWD=1;var IGD_DEV_INFO="IGD_DEV_INFO";');
    if (u.pathname === '/js/tpEncrypt.js') return res(200, 'RSA.prototype.encrypt=function(plaintText,nn,ee){return rsaEncrypt(plaintText,this.nn||nn,this.ee||ee,512,1)};');
    if (u.pathname === '/cgi/getParm') return res(200, `var ee="${eeHex}";\nvar nn="${nnHex}";\nvar seq="${seq}";\n$.ret=0;`);
    if (u.pathname !== '/cgi_gdpr') return res(404, '');
    const body = String(init.body);
    let sp: URLSearchParams;
    try { sp = new URLSearchParams(unsignPad(/sign=([0-9a-f]+)/.exec(body)![1])); } catch { return refuse(); }
    const data = /data=([^\r\n]+)/.exec(body)![1];
    assert.equal(Number(sp.get('s')), seq + data.length);
    if (sp.get('key')) { st.key = sp.get('key')!; st.iv = sp.get('iv')!; }
    const req = aesDec(data, st.key, st.iv);
    if (/\[\/cgi\/login#/.test(req)) {
      st.logins++;
      const user = /username=([^\r\n]*)/.exec(req)![1], pwd = /password=([^\r\n]*)/.exec(req)![1];
      st.users.push(user);
      if (user !== 'admin' || pwd !== (o.password ?? 'pass1234') || sp.get('h') !== md5(user + pwd)) return res(200, aesEnc('[error]71233', st.key, st.iv));
      st.hash = sp.get('h')!; st.logged = true; st.reads = 0;
      return res(200, aesEnc('$.ret=0;\r\n[error]0', st.key, st.iv));
    }
    if (!st.logged || (o.expireAfter !== undefined && st.logins === 1 && st.reads >= o.expireAfter)) return refuse();
    st.reads++;
    assert.equal(sp.get('h'), st.hash);
    return res(200, aesEnc('[0,0,0,0,0,0]0\r\nmodelName=Archer C20\r\nsoftwareVersion=0.9.1 4.16\r\n[error]0', st.key, st.iv));
  };
  return st;
}

test('C20: نوع التوقيع والاسم من كود الصفحة', () => {
  assert.equal(P.mrPadFlag('return rsaEncrypt(plaintText,this.nn||nn,this.ee||ee,512,1)'), true);
  assert.equal(P.mrPadFlag('return rsaEncrypt(plaintText,this.nn||nn,this.ee||ee,512,0)'), false);
  assert.equal(P.mrPadFlag('x'), null);
  assert.equal(P.mrAdminOnly('if(INCLUDE_FORBIDDEN_OLD_PWD)', 'var INCLUDE_FORBIDDEN_OLD_PWD=1;'), true);
  assert.equal(P.mrAdminOnly('if(INCLUDE_FORBIDDEN_OLD_PWD)', 'var INCLUDE_FORBIDDEN_OLD_PWD;var X=1;'), false);
  assert.equal(P.mrAdminOnly('page', 'var INCLUDE_FORBIDDEN_OLD_PWD=1;'), false);
});

test('C20: توقيع بحشو + admin دايماً ← يدخل ويقرا', async () => {
  const st = c20();
  const d = new TplinkMrDriver();
  assert.equal(await d.detect('192.168.0.1'), true);
  await d.login('192.168.0.1', 'hasan', 'pass1234', { fresh: true });
  assert.deepEqual(st.users, ['admin']);
  assert.equal(st.bad, 0);
  assert.equal((await d.getDeviceDetails()).model, 'TP-Link Archer C20');
});

test('C20: كلمة غلط ← «كلمة المرور غلط» مو «تعذر الاتصال»', async () => {
  const st = c20({ ios: true });
  await assert.rejects(new TplinkMrDriver().login('192.168.0.1', 'admin', 'nope1234', { fresh: true }), /كلمة المرور غلط/);
  assert.equal(st.logins, 1);
});

test('C20 آيفون: الجلسة انتهت (cannot parse response) ← دخول جديد مرة ويكمّل', async () => {
  const st = c20({ ios: true, expireAfter: 1 });
  const d = new TplinkMrDriver();
  await d.login('192.168.0.1', 'admin', 'pass1234', { fresh: true });
  assert.equal((await d.getDeviceDetails()).model, 'TP-Link Archer C20');
  assert.equal(st.logins, 2);
});

/** C50/C55 بأندرويد (تقرير 0101-201250): كلمة غلط ← الرد مقطوع (ProtocolException) والصفحة تزيد authTimes */
function cutRouter(o: { raise?: number; authTimes?: number; forbidTime?: number } = {}) {
  c50();
  const inner = (globalThis as any).fetch;
  const st = { auth: o.authTimes ?? 2, logins: 0 };
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    if (u.pathname === '/') {
      const t = C50.replace('AUTH', String(st.auth)).replace('forbidTime=0', `forbidTime=${st.auth >= 10 ? o.forbidTime ?? 5 : 0}`)
        .replace('</body>', '<script>if (authTimes >= 10){ count = 7200 - forbidTime; }</script></body>');
      return { ok: true, status: 200, url, headers: { get: () => null }, text: async () => t } as any;
    }
    if (u.pathname === '/cgi_gdpr') { st.logins++; st.auth += o.raise ?? 1; throw new Error('java.net.ProtocolException: unexpected end of stream'); }
    return inner(url, init);
  };
  return st;
}

test('C50 أندرويد: رد مقطوع و authTimes زاد ← «كلمة المرور غلط» بمحاولة وحدة (بدون «ما رد»)', async () => {
  const st = cutRouter();
  await assert.rejects(new TplinkMrDriver().login('192.168.0.31', 'admin', 'nope1234', { fresh: true }),
    (e: any) => /كلمة المرور غلط/.test(e.message) && /باقي 7 محاولات/.test(e.message) && !/ما رد|تعذر الاتصال/.test(e.message));
  assert.equal(st.logins, 1);
  // التلقائي ما يعيد نفس الكلمة
  await assert.rejects(new TplinkMrDriver().login('192.168.0.31', 'admin', 'nope1234'), /رفضها الراوتر قبل/);
  assert.equal(st.logins, 1);
});

test('C50 أندرويد: رد مقطوع و authTimes ما زاد ← ما نقول «كلمة غلط»', async () => {
  const st = cutRouter({ raise: 0 });
  await assert.rejects(new TplinkMrDriver().login('192.168.0.32', 'admin', 'pass1234', { fresh: true }),
    (e: any) => !/كلمة المرور غلط/.test(e.message));
  assert.equal(st.logins, 2, 'دخول واحد + قراءة التأكد');
});

test('C50: القفل يعرض الباقي (٧٢٠٠ ناقص اللي مر) مو اللي مر', async () => {
  const st = cutRouter({ authTimes: 10, forbidTime: 4500 });
  await assert.rejects(new TplinkMrDriver().login('192.168.0.33', 'admin', 'pass1234', { fresh: true }), /انتظر 45 دقيقة/);
  assert.equal(st.logins, 0);
  assert.equal(P.mrLockLeft('r=600-forbidTime;', 100), 500);
  assert.equal(P.mrMaxTries('else if(authTimes>=6){'), 6);
  assert.equal(P.mrMaxTries('x'), 10);
});
