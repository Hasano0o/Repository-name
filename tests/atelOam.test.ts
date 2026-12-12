/**
 * سلام HomeFi Max — الفيرموير الجديد (تسجيل «سجّل صفحة راوترك» ١٢ ديسمبر، JX512): راوتر محاكى بنفس الصيغة:
 * «/» القديمة (/schd/ + /rest/) · pub/login.htm (نموذج /action/login + مفتاح RSA) · POST /action/login (PKCS#1 v1.5 نفك بمفتاحنا)
 * · index.htm فيها <input id="token"> · _request.xml OAM_MIDWARE_NODE_GET / OAM_MIDWARE_LIST_FULL&list=19 بالتوكن.
 * الأرقام من صورة العضو (صفحة NR/LTE): PCC B3 · SCC1 B1 · SCC2 B20 · SCC3 N41.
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
  if (req === 'expo-crypto') return { getRandomBytes: (n: number) => Uint8Array.from(require('crypto').randomBytes(n)) };
  if (req === '@react-native-async-storage/async-storage') {
    const m = new Map<string, string>();
    return { __esModule: true, default: { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); }, removeItem: async (k: string) => { m.delete(k); } } };
  }
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;

const P = require('../src/drivers/atel/oamParse');
const { AtelOamDriver } = require('../src/drivers/atel/oam');

const { publicKey, privateKey } = (ncrypto as any).generateKeyPairSync('rsa', { modulusLength: 1024, publicExponent: 65537 });
const PEM = publicKey.export({ type: 'spki', format: 'pem' }).trim();
const jwk = privateKey.export({ format: 'jwk' });
const big = (s: string) => BigInt('0x' + Buffer.from(s, 'base64url').toString('hex'));
const N = big(jwk.n), D = big(jwk.d);
function modPow(b: bigint, e: bigint, m: bigint) { let r = 1n; b %= m; while (e > 0n) { if (e & 1n) r = r * b % m; b = b * b % m; e >>= 1n; } return r; }
/** فك PKCS#1 v1.5 يدوي (node الجديد يمنع privateDecrypt بالحشو هذا) */
function rsaDec(b64: string): string {
  const c = BigInt('0x' + Buffer.from(b64, 'base64').toString('hex'));
  const em = Buffer.from(modPow(c, D, N).toString(16).padStart(256, '0'), 'hex');
  assert.equal(em[0], 0); assert.equal(em[1], 2);
  const z = em.indexOf(0, 2);
  return em.slice(z + 1).toString('utf8');
}

const ROOT = '<html><script src="jquery-1.8.3.min.js"></script><script>$.ajax({url:"/rest/1.0/WebHeader/"});location="/schd/html/home.html"</script></html>';
const LOGIN = `<html><script>var errString='ERR';</script><form name="details" id="details" method="post" action="/action/login">
<input type="text" id="username" name="username" value=""><input type="password" id="input_password" name="input_password" value="">
<input type="hidden" name="password" id="password" value=""><textarea id="pubkey" style="display:none">${PEM}</textarea></form></html>`;
const INDEX = '<html><form id="target" action="/action/sumbitProc"><input id="token" name="token" value="tok-12345678" type="hidden"></form><iframe src="overview-info.asp"></iframe></html>';

const cd = (v: string) => `<![CDATA[${v}]]>`;
const NODES: Record<string, string> = {
  N_8_15: '3', N_8_10: '1650', N_8_16: '20', N_8_21: '337', N_8_22: '-9', N_8_25: '-104', N_8_26: '-108', N_8_27: '-74', N_8_35: '8',
  N_8_14: '0418685', N_8_73: '418685', N_8_80: '20', N_8_46: 'connected', N_8_48: 'Zain SA', N_8_49: '3', N_8_34: '22',
  N_8_155: 'N/A', N_8_153: '0', N_8_50: 'JX512_V1.2.3',
};
const SCC = [
  { L_0: '100', L_3: '20', L_6: '337', L_7: '-8', L_10: '-101', L_13: '-85', L_20: '0', L_27: '1' },
  { L_0: '6300', L_3: '10', L_6: '337', L_7: '-12', L_10: '-100', L_13: '-79', L_20: '0', L_27: '20' },
  { L_0: '528990', L_3: '90', L_6: '32', L_7: '-10', L_10: '-99', L_13: '-74', L_20: '17', L_27: 'N41' },
];
const listXml = () => `<?xml version="1.0"?><data>${SCC.map((r, i) => `<list index="${i}">${Object.entries(r).map(([k, v]) => `<${k}>${cd(v)}</${k}>`).join('')}</list>`).join('')}</data>`;

function router(o: { password?: string } = {}) {
  const st = { logged: false, logins: 0, badTok: 0, posts: [] as string[] };
  const res = (status: number, text: string) => ({ ok: status < 400, status, url: 'http://192.168.100.1/', headers: { get: () => null }, text: async () => text } as any);
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const m = (init?.method ?? 'GET').toUpperCase();
    if (m === 'POST') st.posts.push(u.pathname);
    if (u.pathname === '/') return res(200, ROOT);
    if (u.pathname === '/pub/login.htm' || (u.pathname.startsWith('/rest/'))) return res(200, LOGIN.replace('ERR', ''));
    if (u.pathname === '/action/login') {
      st.logins++;
      const body = new URLSearchParams(String(init.body));
      assert.equal(body.get('input_password'), null, 'input_password ما ينرسل');
      const pw = rsaDec(body.get('password')!);
      if (body.get('username') !== 'admin' || pw !== (o.password ?? 'Ab12c3')) return res(200, LOGIN.replace('ERR', 'خطأ في اسم المستخدم أو كلمة المرور'));
      st.logged = true;
      return res(200, INDEX);
    }
    if (u.pathname === '/index.htm') return res(200, st.logged ? INDEX : LOGIN.replace('ERR', ''));
    if (u.pathname === '/_request.xml') {
      if (!st.logged) return res(200, LOGIN.replace('ERR', ''));
      if (u.searchParams.get('token') !== 'tok-12345678') { st.badTok++; return res(200, LOGIN.replace('ERR', '')); }
      const cmd = u.searchParams.get('cmd');
      if (cmd === 'OAM_MIDWARE_LIST_FULL') { assert.equal(u.searchParams.get('list'), '19'); return res(200, listXml()); }
      assert.equal(cmd, 'OAM_MIDWARE_NODE_GET');
      const want = String(u.searchParams.get('node')).split(';').filter(Boolean);
      return res(200, `<?xml version="1.0" encoding="utf-8"?>\n<data>\n${want.map(k => `<${k}>${cd(NODES[k] ?? '')}</${k}>`).join('\n')}\n</data>`);
    }
    if (u.pathname === '/session.asp') return res(200, '1');
    return res(404, '');
  };
  return st;
}

test('OAM: صفحة الدخول والمفتاح والتوكن والردود', () => {
  assert.equal(P.isOamLoginPage(LOGIN), true);
  assert.equal(P.isOamLoginPage(INDEX), false);
  assert.equal(P.oamPubKey(LOGIN), PEM);
  assert.equal(P.oamErrString(LOGIN), 'ERR');
  assert.equal(P.oamPageToken(INDEX), 'tok-12345678');
  assert.equal(P.oamCookieToken('sid=1; path=/, token=abc-def-123; path=/'), 'abc-def-123');
  const n = P.parseOamNodes('<data><N_8_27><![CDATA[-72]]></N_8_27><N_8_46><![CDATA[connected]]></N_8_46></data>');
  assert.deepEqual(n, { N_8_27: '-72', N_8_46: 'connected' });
  assert.equal(P.parseOamList(listXml()).length, 3);
  assert.equal(P.isOamXml(LOGIN), false);
});

test('OAM: الإشارة والدمج من أرقام العضو (B3+B1+B20 + n41)', () => {
  const s = P.oamSignal(NODES, SCC);
  assert.equal(s.band, 'B3+B1+B20'); assert.equal(s.rsrp, -104); assert.equal(s.sinr, 8); assert.equal(s.rsrq, -9);
  assert.equal(s.pci, '337'); assert.equal(s.caCount, 3); assert.equal(s.caBandwidthMhz, 50);
  assert.equal(s.nrBand, 'n41'); assert.equal(s.nrRsrp, -99); assert.equal(s.nrSinr, 17); assert.equal(s.nrPci, '32');
  assert.equal(s.network, '5G'); assert.equal(s.enodebId, '418685');
  const cs = P.oamCarriers(NODES, SCC);
  assert.deepEqual(cs.map((c: any) => `${c.role}:${c.tech}${c.band}`), ['PCC:LTE3', 'SCC:LTE1', 'SCC:LTE20', 'SCC:NR41']);
  // بدون قائمة: 4G بس
  const s4 = P.oamSignal({ ...NODES }, []);
  assert.equal(s4.network, '4G'); assert.equal(s4.band, 'B3'); assert.equal(s4.nrBand, undefined);
});

test('OAM: التعرّف + الدخول (RSA مثل JSEncrypt) + القراءة بالتوكن', async () => {
  const st = router();
  const d = new AtelOamDriver();
  assert.equal(await d.detect('192.168.100.1'), true);
  await d.login('192.168.100.1', 'admin', 'Ab12c3', { fresh: true });
  assert.equal(st.logins, 1);
  const s = await d.getSignal();
  assert.equal(s.rsrp, -104); assert.equal(s.nrBand, 'n41');
  const n = await d.getNetworkInfo();
  assert.equal(n.operator, 'Zain SA'); assert.equal(n.connected, true);
  assert.equal((await d.getCarriers()).length, 4);
  assert.equal(st.badTok, 0);
  const pages = d.afterLoginPages();
  assert.ok(pages.includes('/lte-setting.asp'));
  assert.equal((await d.fetchAuthPage('/action/logout')).ok, false);
});

test('OAM: كلمة غلط ← رسالة الصفحة، وما نعيدها بالخلفية', async () => {
  const st = router({ password: 'right1' });
  const d = new AtelOamDriver();
  await d.detect('192.168.100.1');
  await assert.rejects(d.login('192.168.100.1', 'admin', 'wrong1', { fresh: true }), /رفض الدخول: خطأ/);
  await assert.rejects(d.login('192.168.100.1', 'admin', 'wrong1'), /رفضها الراوتر قبل/);
  assert.equal(st.logins, 1);
});

test('OAM: الفيرموير القديم (/rest/ يرد JSON) ما ينمسك', async () => {
  (globalThis as any).fetch = async (url: string) => {
    const u = new URL(url);
    const res = (status: number, text: string) => ({ ok: status < 400, status, url, headers: { get: () => null }, text: async () => text } as any);
    if (u.pathname === '/') return res(200, ROOT);
    return res(404, '');
  };
  assert.equal(await new AtelOamDriver().detect('192.168.100.1'), false);
});
