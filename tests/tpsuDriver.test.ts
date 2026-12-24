/**
 * TP-Link واي فاي بالواجهة الجديدة — راوتر محاكى بمفتاح RSA حقيقي: يتأكد من رمز الجلسة، يفك التوقيع (PKCS1) و AES، ويرد مشفّر مثل C64/C80.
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
  if (req === 'react-native') return { Platform: { OS: 'ios', select: (o: any) => o.ios ?? o.default } };
  if (req === '@react-native-async-storage/async-storage') {
    const m = new Map<string, string>();
    return { __esModule: true, default: { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); }, removeItem: async (k: string) => { m.delete(k); } } };
  }
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;
const P = require('../src/drivers/tpsu/parse');
const { TplinkSuDriver } = require('../src/drivers/tpsu/index');

const { privateKey } = (ncrypto as any).generateKeyPairSync('rsa', { modulusLength: 512, publicExponent: 65537 });
const jwk = privateKey.export({ format: 'jwk' });
const big = (s: string) => BigInt('0x' + Buffer.from(s, 'base64url').toString('hex'));
const N = big(jwk.n), D = big(jwk.d);
function pow(b: bigint, e: bigint, m: bigint) { let r = 1n; b %= m; while (e > 0n) { if (e & 1n) r = r * b % m; b = b * b % m; e >>= 1n; } return r; }
function unpad(hex: string): string {
  assert.equal(hex.length % 128, 0);
  let out = '';
  for (let i = 0; i < hex.length; i += 128) {
    const m = Buffer.from(pow(BigInt('0x' + hex.slice(i, i + 128)), D, N).toString(16).padStart(128, '0'), 'hex');
    assert.equal(m[0], 0); assert.equal(m[1], 2);
    out += m.subarray(m.indexOf(0, 2) + 1).toString();
  }
  return out;
}
const aes = (enc: boolean, s: string, k: string, iv: string) => {
  const c = enc ? (ncrypto as any).createCipheriv('aes-128-cbc', k, iv) : (ncrypto as any).createDecipheriv('aes-128-cbc', k, iv);
  return enc ? Buffer.concat([c.update(s, 'utf8'), c.final()]).toString('base64') : Buffer.concat([c.update(Buffer.from(s, 'base64')), c.final()]).toString();
};

const PAGE = '<html><script src="js/libs/tpEncrypt.new.js?t=1"></script><script src="js/su/frame1.js?t=1"></script></html>';
const KEY = 'mILq4WXdE3dObIBOB(pYcJ)GjyPKhA|{';
const DICT = 'n^3aO]0tUluuhIkE6!8Vf)vW*y+0.)~Nu*VNV7Ie>0yp9M{>rG8qVTj<9nTVETEOWWr3DBy(KuGWXn|,.ncil8h)|LJnPRSc';
const BLOCKS: Record<string, string> = {
  '0|1,0,0': 'id 0|1,0,0\r\nfullName AC1200%20Wi-Fi%20Router\r\nfacturer TP-Link\r\nmodelName Archer%20C50\r\nsoftVer 1.13.2%20Build%20230824\r\nhardVer Archer%20C50%206.0\r\nreserved \r\n',
  '13|1,0,0': 'id 13|1,0,0\r\n' + [['192.168.0.100', '02-00-00-00-00-01', '1', 'Hasan%20Phone', '0'], ['192.168.0.101', '02-00-00-00-00-02', '0', 'Old', '0'], ['192.168.0.102', '02-00-00-00-00-03', '1', '', '1'], ['0.0.0.0', '00-00-00-00-00-00', '0', '', '0']]
    .map((r, i) => `ip ${i} ${r[0]}\r\nmac ${i} ${r[1]}\r\nonline ${i} ${r[2]}\r\nname ${i} ${r[3]}\r\nblocked ${i} ${r[4]}\r\n`).join(''),
  '23|1,0,0': 'id 23|1,0,0\r\nip 192.168.8.120\r\nmask 255.255.255.0\r\ngateway 192.168.8.1\r\ndns 0 192.168.8.1\r\ndns 1 0.0.0.0\r\nstatus 1\r\ncode 0\r\n',
};
function router(o: { password?: string; gdpr?: boolean; wrong?: number; state?: number; expireAfter?: number } = {}) {
  const gdpr = o.gdpr !== false, seq = 4123073757;
  const st = { logins: 0, reads: 0, id: '', k: '', iv: '', wrong: o.wrong ?? 0, state: o.state ?? 4 };
  const res = (status: number, text: string) => ({ ok: status < 400, status, url: 'http://192.168.0.1/', headers: { get: () => null }, text: async () => text } as any);
  const chal = (s: number) => res(401, `00007\r\n0000${s}\r\n${String(st.wrong).padStart(5, '0')}\r\n${KEY}\r\n${DICT}\r\n00000\r\n`);
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url), code = u.searchParams.get('code'), id = u.searchParams.get('id'), body = String(init?.body ?? '');
    if (!code) return res(200, PAGE);
    if (code === '16') {
      if (body === 'enable') return res(200, gdpr ? '00000\r\n' : '00005\r\n');
      if (body === 'get') return res(200, `00000\r\n010001\r\n${N.toString(16).toUpperCase().padStart(128, '0')}\r\n${seq}\r\n`);
      assert.equal(id, st.id);
      const m = /^set ([0-9a-f]+)$/.exec(body)!;
      const p = /^k=(\d{16})&i=(\d{16})$/.exec(unpad(m[1]))!;
      st.k = p[1]; st.iv = p[2];
      return res(200, '00000\r\n');
    }
    if (code === '7') {
      st.logins++;
      if (id !== P.suEncode(KEY, P.suEncode(o.password ?? 'pass1234'), DICT)) { st.wrong++; return chal(3); }
      st.id = id!; st.reads = 0;
      return res(200, '00000\r\n');
    }
    if (code === '2') {
      if (!id) return body === '0|1,0,0' ? res(200, '00000\r\n' + BLOCKS[body]) : chal(st.state);
      if (id !== st.id || (o.expireAfter !== undefined && st.logins === 1 && st.reads >= o.expireAfter)) return chal(4);
      st.reads++;
      let q = body;
      if (gdpr) {
        const m = /^sign=([0-9a-f]+)\r\ndata=(\S+)$/.exec(body)!;
        assert.equal(unpad(m[1]), `k=${st.k}&i=${st.iv}&s=${seq + m[2].length}`);
        q = aes(false, m[2], st.k, st.iv);
      }
      const t = '00000\r\n' + q.split('#').map(x => BLOCKS[x] ?? '').join('');
      return res(200, gdpr ? aes(true, t, st.k, st.iv) : t);
    }
    return res(404, '');
  };
  return st;
}

test('tpsu: الردود — رمز، بلوكات، أسطر مفهرسة وقيم فاضية', () => {
  assert.deepEqual(P.suSplit('00007\r\nx'), { code: 7, data: 'x' });
  assert.equal(P.suSplit('<html>'), null);
  const b = P.suBlocks(BLOCKS['13|1,0,0'] + BLOCKS['0|1,0,0']);
  assert.equal(b['13|1,0,0'].rows.length, 4);
  assert.equal(b['0|1,0,0'].f.modelName, 'Archer C50');
  assert.equal(b['0|1,0,0'].f.reserved, '');
  assert.equal(P.suAuth('00004\r\n00000'), null);
});

test('tpsu: التشفير الثابت — طول ١٥ على الأقل وذيل الكلمة القصيرة معروف', () => {
  assert.equal(P.suEncode('admin'), 'WaQ7xbhc9TefbwK');
  assert.equal(P.suEncode('a'.repeat(20)).length, 20);
});

test('tpsu: تعرّف ← دخول مشفّر ← أجهزة + النت جاي من وين', async () => {
  const st = router();
  const d = new TplinkSuDriver();
  assert.equal(await d.detect('192.168.0.1'), true);
  assert.equal(d.name, 'TP-Link Archer C50');
  await d.login('192.168.0.1', 'admin', 'pass1234', { fresh: true });
  assert.equal(st.logins, 1);
  assert.equal(d.getSignal, undefined);
  assert.deepEqual(await d.getDevices(), [
    { mac: '02:00:00:00:00:01', ip: '192.168.0.100', name: 'Hasan Phone' },
    { mac: '02:00:00:00:00:03', ip: '192.168.0.102', name: undefined, blocked: true },
  ]);
  const up = await d.getUplink();
  assert.equal(up?.connected, true); assert.equal(up?.upstream, '192.168.8.1');
  assert.match(String((await d.getDeviceDetails()).software), /^1\.13\.2/);
  // نسخة ثانية تكمّل على نفس الجلسة
  await new TplinkSuDriver().login('192.168.0.1', 'admin', 'pass1234');
  assert.equal(st.logins, 1);
});

test('tpsu: بدون تشفير (code=16 مرفوض) ← قراءة عادية', async () => {
  router({ gdpr: false });
  const d = new TplinkSuDriver();
  await d.login('192.168.0.1', 'admin', 'pass1234', { fresh: true });
  assert.equal((await d.getDevices()).length, 2);
});

test('tpsu: كلمة غلط ← رسالة + الباقي، وما نعيدها بالخلفية', async () => {
  const st = router({ password: 'right123' });
  const d = new TplinkSuDriver();
  await assert.rejects(d.login('192.168.0.1', 'admin', 'nope1234', { fresh: true }), /غلط.*باقي 9 محاولات/);
  await assert.rejects(d.login('192.168.0.1', 'admin', 'nope1234'), /رفضها الراوتر قبل/);
  assert.equal(st.logins, 1);
});

test('tpsu: باقي محاولة وحدة أو مقفول ← ما نرسل الكلمة', async () => {
  const a = router({ wrong: 9 });
  await assert.rejects(new TplinkSuDriver().login('192.168.0.1', 'admin', 'pass1234', { fresh: true }), (e: any) => e.code === 'LAST_TRY' && e.left === 1);
  assert.equal(a.logins, 0);
  const b = router({ state: 1 });
  await assert.rejects(new TplinkSuDriver().login('192.168.0.1', 'admin', 'pass1234', { fresh: true }), /قافل الدخول/);
  assert.equal(b.logins, 0);
});

test('tpsu: الجلسة انتهت ← دخول جديد مرة ويكمّل', async () => {
  const st = router({ expireAfter: 1 });
  const d = new TplinkSuDriver();
  await d.login('192.168.0.1', 'admin', 'pass1234', { fresh: true });
  assert.equal((await d.getDevices()).length, 2);
  assert.equal(st.logins, 2);
});

test('tpsu: FULL — قراءات معروفة بس، والأسماء والـ MAC مخفية', async () => {
  router();
  const d = new TplinkSuDriver();
  await d.login('192.168.0.1', 'admin', 'pass1234', { fresh: true });
  const t = (await d.fetchAuthPage('/_bandly/tpsu/13_1-0-0.txt')).text;
  assert.ok(!/Hasan/.test(t) && !/00-00-01/.test(t), t);
  assert.ok(!d.afterLoginPages().some((p: string) => /tpsu\/33_/.test(p)));
  assert.equal((await d.fetchAuthPage('/_bandly/tpsu/33_1-1-0.txt')).ok, false);
});
