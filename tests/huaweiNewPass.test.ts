/**
 * «كلمة دخول جديدة» لـ H155 على كلمة المصنع (٢٧ ديسمبر) — راوتر محاكى بمفتاح RSA حقيقي يفك الطلب مثل الراوتر،
 * ويمنع القراءة لين تتغيّر الكلمة. يغطي: النجاح، الرفض، ضياع الرد (تغيّرت/ما تغيّرت)، والموديلات الثانية.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any; declare const process: any; declare const Buffer: any;
const Module = require('module');
const origLoad = Module._load;
let OS = 'ios';
Module._load = function (req: string, ...rest: unknown[]) {
  if (req === 'react-native') return { Platform: { get OS() { return OS; }, select: (o: any) => o[OS] ?? o.default } };
  if (req === 'expo-crypto') return { getRandomBytes: (n: number) => Uint8Array.from(require('crypto').randomBytes(n)) };
  if (req === '@react-native-async-storage/async-storage') return { default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } };
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;
const realSet = setTimeout;
(globalThis as any).setTimeout = (fn: any, ms?: number) => realSet(fn, ms && ms >= 300 && ms < 3000 ? 1 : ms);

const nc = require('crypto');
const { sha256 } = require('@noble/hashes/sha2');
const { hmac } = require('@noble/hashes/hmac');
const { pbkdf2 } = require('@noble/hashes/pbkdf2');
const { bytesToHex, hexToBytes, utf8ToBytes } = require('@noble/hashes/utils');
const { newPassProblem, hwXss, canSetNewPass, changePassAndLogin } = require('../src/drivers/huawei/newPass');

const { privateKey } = nc.generateKeyPairSync('rsa', { modulusLength: 1024, publicExponent: 65537 });
const N = Buffer.from(privateKey.export({ format: 'jwk' }).n, 'base64url').toString('hex').padStart(256, '0');
const decrypt = (hex: string) => {
  let b = '';
  for (let i = 0; i < hex.length; i += 256) b += nc.privateDecrypt({ key: privateKey, padding: nc.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha1' }, Buffer.from(hex.slice(i, i + 256), 'hex')).toString('utf8');
  return Buffer.from(b, 'base64').toString('utf8');
};
const unx = (s: string) => s.replace(/&#40;/g, '(').replace(/&#41;/g, ')').replace(/&#x2F;/g, '/').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const rnd = () => Math.random().toString(36).slice(2, 12);
const OLD = 'Aa(a[A9=', NEW = 'Sharurah27';

function router(o: { model?: string; same?: boolean; refuse?: string; drop?: 'before' | 'after' } = {}) {
  type Sess = { tok: string[]; logged: boolean; scram?: { first: string; server: string } };
  const ses = new Map<string, Sess>(); const st = { pw: OLD, factory: true, changes: 0, logins: 0, bad: 0 };
  let jar = ''; const salt = bytesToHex(utf8ToBytes('salt-salt-salt-1'));
  const mk = () => { const id = rnd(); ses.set(id, { tok: [rnd()], logged: false }); return id; };
  const xml = (b: string) => `<?xml version="1.0" encoding="UTF-8"?><response>${b}</response>`;
  const err = (c: string) => `<?xml version="1.0" encoding="UTF-8"?><error><code>${c}</code><message></message></error>`;
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url), method = init?.method ?? 'GET', p = u.pathname.replace(/^\/api\//, ''), h = init?.headers ?? {};
    let sid = ((init?.credentials === 'omit' ? h.Cookie ?? '' : jar).match(/SessionID=([^;]+)/) ?? [])[1] ?? '';
    const out: Record<string, string> = {};
    const set = (id: string) => { out['set-cookie'] = `SessionID=${id}; path=/; HttpOnly`; if (init?.credentials !== 'omit') jar = `SessionID=${id}`; };
    const res = (b: string) => ({ ok: true, status: 200, url, headers: { get: (k: string) => out[k.toLowerCase()] ?? null }, text: async () => b }) as any;
    if (!ses.has(sid)) { sid = mk(); set(sid); }
    const s = ses.get(sid)!;
    if (u.pathname === '/html/home.html') { set(mk()); return res('<html></html>'); }
    if (p === 'webserver/SesTokInfo') return res(xml(`<SesInfo>SessionID=${sid}</SesInfo><TokInfo>${s.tok[0]}</TokInfo>`));
    if (p === 'webserver/token') return res(xml(`<token>${'x'.repeat(32)}${s.tok[0]}</token>`));
    if (p === 'webserver/publickey') return res(xml(`<encpubkeyn>${N}</encpubkeyn><encpubkeye>010001</encpubkeye>`));
    if (p === 'user/state-login') return res(xml(`<State>${s.logged ? '0' : '-1'}</State><password_type>4</password_type><firstlogin>${st.factory ? 0 : 1}</firstlogin><wifipwdsamewithwebpwd>${o.same ? 1 : 0}</wifipwdsamewithwebpwd>`));
    if (p === 'device/basic_information') return res(xml('<restore_default_status>0</restore_default_status>'));
    if (p === 'app/privacypolicy') return res('{"IsPrivacyPolicyUpdate":0,"IsEULAUpdate":0,"change_status":0}');
    if (method === 'GET') {
      if (p === 'monitoring/status') return res(xml('<CurrentNetworkTypeEx>101</CurrentNetworkTypeEx>'));
      if (p === 'device/information') return res(s.logged ? xml(`<DeviceName>${o.model ?? 'H155-383'}</DeviceName>`) : err('100003'));
      if (!s.logged || st.factory) return res(err('100003'));
      return res(p === 'device/signal' ? xml('<pci>134</pci><rsrp>-95dBm</rsrp><band>3</band>') : xml('<NetworkMode>00</NetworkMode>'));
    }
    if (!s.tok.includes(h.__RequestVerificationToken)) return res(err('125003'));
    s.tok = [rnd(), rnd()]; out['__requestverificationtokenone'] = s.tok[0]; out['__requestverificationtokentwo'] = s.tok[1];
    let body = String(init?.body ?? '');
    const tg = (n: string) => (body.match(new RegExp(`<${n}>([^<]*)</${n}>`)) ?? [])[1] ?? '';
    if (p === 'user/password_scram') {
      assert.equal(h['Content-Type'], 'application/x-www-form-urlencoded; charset=UTF-8;enc');
      assert.ok(s.logged);
      body = decrypt(body); st.changes++;
      assert.match(body, /^<\?xml version="1\.0" encoding="UTF-8"\?><request><username>admin<\/username><currentpassword>[^<]*<\/currentpassword><newpassword>[^<]*<\/newpassword><\/request>$/);
      if (o.drop === 'before') { s.logged = false; throw new Error('Network request failed'); }
      if (o.refuse) return res(err(o.refuse));
      if (unx(tg('currentpassword')) !== st.pw) return res(err('108008'));
      st.pw = unx(tg('newpassword')); st.factory = false;
      for (const x of ses.values()) x.logged = false;
      if (o.drop === 'after') throw new Error('Network request failed');
      return res(xml('OK'));
    }
    if (p === 'user/challenge_login') {
      s.scram = { first: tg('firstnonce'), server: tg('firstnonce') + rnd() };
      return res(xml(`<salt>${salt}</salt><iterations>100</iterations><servernonce>${s.scram.server}</servernonce><modeselected>1</modeselected>`));
    }
    if (p === 'user/authentication_login') {
      st.logins++;
      const ck0 = hmac(sha256, utf8ToBytes('Client Key'), pbkdf2(sha256, utf8ToBytes(st.pw), hexToBytes(salt), { c: 100, dkLen: 32 })), stored = sha256(ck0);
      const sig = hmac(sha256, utf8ToBytes(`${s.scram!.first},${s.scram!.server},${s.scram!.server}`), stored);
      const ck = hexToBytes(tg('clientproof')).map((b: number, i: number) => b ^ sig[i]);
      if (bytesToHex(sha256(ck)) !== bytesToHex(stored)) { st.bad++; return res(err('108006')); }
      const id = mk(); ses.get(id)!.logged = true; ses.get(id)!.tok = s.tok; set(id);
      return res(xml('OK'));
    }
    if (p === 'user/logout') s.logged = false;
    return res(xml('OK'));
  };
  return st;
}
function driver() { const { HuaweiDriver, _resetHuaweiGate } = require('../src/drivers/huawei/index'); _resetHuaweiGate(); return new HuaweiDriver(); }
const H = '192.168.8.1', now = async () => {};

for (const os of ['ios', 'android']) {
  test(`كلمة جديدة (${os}): تتغيّر مرة وحدة ← ندخل بالجديدة والقراءة تشتغل`, async () => {
    OS = os; const st = router(); const d = driver();
    await assert.rejects(d.login(H, 'admin', OLD, { fresh: true }), (e: any) => e.code === 'LIMITED' && e.canSet === true);
    assert.equal(st.changes, 0, 'بدون طلب العضو ما نغيّر شي');
    assert.deepEqual(await changePassAndLogin(d, H, 'admin', OLD, NEW, undefined, now), { state: 'changed', password: NEW, logged: true });
    assert.equal(st.pw, NEW); assert.equal(st.changes, 1); assert.equal(st.bad, 0);
    assert.equal((await d.getSignal()).pci, '134');
    assert.equal(d.newPassOnce, undefined);
  });
  test(`كلمة جديدة (${os}): الرد ضاع بس تغيّرت ← نعرف إنها الجديدة، وما نرسل الأمر مرتين`, async () => {
    OS = os; const st = router({ drop: 'after' });
    const r = await changePassAndLogin(driver(), H, 'admin', OLD, NEW, undefined, now);
    assert.equal(r.state, 'changed'); assert.equal(r.password, NEW); assert.equal(st.changes, 1);
  });
  test(`كلمة جديدة (${os}): انقطع قبل ما تتغيّر ← القديمة باقية، ومحاولة غلط وحدة بالكثير`, async () => {
    OS = os; const st = router({ drop: 'before' });
    const r = await changePassAndLogin(driver(), H, 'admin', OLD, NEW, undefined, now);
    assert.equal(r.state, 'same'); assert.equal(r.password, OLD); assert.equal(st.pw, OLD); assert.equal(st.changes, 1); assert.equal(st.bad, 1);
  });
}
test('كلمة جديدة: الراوتر رفض (108012) ← القديمة باقية وما نجرّب الجديدة', async () => {
  OS = 'ios'; const st = router({ refuse: '108012' });
  const r = await changePassAndLogin(driver(), H, 'admin', OLD, NEW, undefined, now);
  assert.equal(r.state, 'same'); assert.match(r.msg, /108012/); assert.equal(st.bad, 0); assert.equal(st.pw, OLD);
});
test('كلمة جديدة: موديل ثاني أو كلمته = كلمة الواي فاي ← ما نرسل الأمر', async () => {
  OS = 'ios';
  for (const o of [{ model: 'B311-221' }, { same: true }]) {
    const st = router(o); const d = driver();
    await assert.rejects(d.login(H, 'admin', OLD, { fresh: true }), (e: any) => e.needPw === true && e.canSet === false);
    assert.equal((await changePassAndLogin(d, H, 'admin', OLD, NEW, undefined, now)).state, 'same');
    assert.equal(st.changes, 0);
  }
});
test('كلمة جديدة: الشروط والترميز', () => {
  for (const b of ['short1A', 'alllower1', 'ALLUPPER1', 'NoDigitsHere', 'Has space1', 'Sym(bol12', 'كلمةA12345', OLD, '']) assert.ok(newPassProblem(b, OLD), b);
  assert.equal(newPassProblem(NEW, OLD), null);
  assert.ok(newPassProblem(NEW, NEW));
  assert.equal(hwXss(`a&b'"<>/()`), 'a&amp;b&#39;&quot;&lt;&gt;&#x2F;&#40;&#41;');
  assert.equal(canSetNewPass('H155-382', ''), true); assert.equal(canSetNewPass('H158-381', ''), false);
});
