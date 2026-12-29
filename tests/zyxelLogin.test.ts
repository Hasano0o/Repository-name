/**
 * زيكسل — دخول متوازي (تقرير setup-login من NR5103EV2، ٣٠ أكتوبر، أندرويد):
 *   13:55:01 خمس «POST /UserLogin → 200» بنفس اللحظة ← «كلمة المرور غلط» ← «GET /cgi-bin/DAL → 401».
 *   السبب: كل قراءة كانت تدخل لحالها لو ما فيه جلسة؛ القراءات المتوازية = دخولات متوازية، كل وحدة تغيّر مفتاح AES
 *   المشترك (الرد ما ينفك ← نحسبه كلمة غلط) والراوتر يلغي الجلسة اللي قبلها (401).
 * راوتر محاكى: نفس تشفير الصفحة (RSA PKCS#1 لمفتاح AES-256-CBC)، جلسة وحدة بس (الدخول الجديد يلغي القديم).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
declare const process: any;
const Module = require('module');
const origLoad = Module._load;
Module._load = function (req: string, ...rest: unknown[]) {
  if (req === 'expo-crypto') return { getRandomBytes: (n: number) => Uint8Array.from(require('crypto').randomBytes(n)) };
  if (req === '@react-native-async-storage/async-storage') {
    const m = new Map<string, string>();
    return { default: { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); }, removeItem: async (k: string) => { m.delete(k); } } };
  }
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;

const nc = require('node:crypto');
const { aesCbcEncrypt, aesCbcDecrypt, b64, unb64, utf8, fromUtf8 } = require('../src/drivers/zyxel/crypto');

/** فك RSA PKCS#1 v1.5 للاختبار بس (node السيرفر ما يسمح بـ privateDecrypt مع PKCS#1) */
function rsaDecrypt(privPem: string, ct: Uint8Array): Uint8Array {
  const jwk: any = nc.createPrivateKey(privPem).export({ format: 'jwk' });
  const B = (s: string) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  const n = BigInt('0x' + B(jwk.n).toString('hex')), d = BigInt('0x' + B(jwk.d).toString('hex'));
  let base = BigInt('0x' + Buffer.from(ct).toString('hex')) % n, e = d, r = 1n;
  while (e > 0n) { if (e & 1n) r = (r * base) % n; base = (base * base) % n; e >>= 1n; }
  const w = B(jwk.n).length;
  const block = Buffer.from(r.toString(16).padStart(w * 2, '0'), 'hex');
  return block.subarray(block.indexOf(0, 2) + 1);
}

const PW = 'Secret123';
const { publicKey, privateKey } = nc.generateKeyPairSync('rsa', { modulusLength: 1024, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs1', format: 'pem' } });

function router(model = 'NR5103EV2', cell: any = undefined) {
  let valid = '';                       // جلسة وحدة بس
  const keys = new Map<string, Uint8Array>();
  const log: string[] = [];
  const res = (status: number, body: unknown) => ({ ok: status < 400, status, headers: { get: () => null },
    json: async () => (typeof body === 'string' ? JSON.parse(body) : body), text: async () => JSON.stringify(body) } as any);
  const enc = (key: Uint8Array, obj: unknown) => { const iv = nc.randomBytes(32); return { content: b64(aesCbcEncrypt(key, iv, utf8(JSON.stringify(obj)))), iv: b64(iv) }; };
  (globalThis as any).fetch = async (url: string, init?: any) => {
    const u = new URL(url);
    const m = init?.method ?? 'GET';
    log.push(`${m} ${u.pathname}`);
    await new Promise(r => setTimeout(r, 5));   // الراوتر ياخذ وقت ← الطلبات تتداخل فعلاً
    if (u.pathname === '/getBasicInformation') return res(200, { result: 'ZCFG_SUCCESS', ModelName: model });
    if (u.pathname === '/GetInfoNoLogin') return res(200, { result: 'ZCFG_SUCCESS' });
    if (u.pathname === '/getRSAPublickKey') return res(200, { result: 'ZCFG_SUCCESS', RSAPublicKey: publicKey });
    if (u.pathname === '/UserLogin') {
      const b = JSON.parse(String(init.body));
      const aes = unb64(fromUtf8(rsaDecrypt(privateKey, unb64(b.key))));
      const p = JSON.parse(fromUtf8(aesCbcDecrypt(aes, unb64(b.iv), unb64(b.content))));
      if (p.Input_Account !== 'admin' || fromUtf8(unb64(p.Input_Passwd)) !== PW) return res(401, { result: 'Invalid Username or Password' });
      valid = nc.randomBytes(8).toString('hex');
      keys.set(valid, aes);
      return res(200, enc(aes, { result: 'ZCFG_SUCCESS', sessionkey: valid, ThemeColor: 'blue' }));
    }
    if (u.pathname === '/cgi-bin/DAL') {
      const sk = u.searchParams.get('sessionkey') ?? '';
      if (sk !== valid) return res(401, { result: 'Invalid Session' });
      const oid = u.searchParams.get('oid');
      const obj = oid === 'cellwan_status'
        ? cell !== undefined ? cell : { INTF_Current_Access_Technology: 'NR5G-NSA', INTF_RSRP: -92, INTF_RSRQ: -11, INTF_SINR: 14, INTF_Current_Band: 'LTE_BC3', INTF_Cell_ID: '1234', INTF_PhyCell_ID: 134 }
        : oid === 'Traffic_Status' ? { ipIfaceSt: [] } : { lanhosts: [] };
      return res(200, enc(keys.get(sk)!, { result: 'ZCFG_SUCCESS', Object: obj === null ? [] : [obj] }));
    }
    return res(404, {});
  };
  return { log, logins: () => log.filter(x => x === 'POST /UserLogin').length };
}

async function driver() {
  const { ZyxelDriver } = require('../src/drivers/zyxel/index');
  const d = new ZyxelDriver();
  (d as any).host = '192.168.1.1';
  (d as any).user = 'admin';
  (d as any).password = PW;
  return d;
}

test('زيكسل: قراءات متوازية بدون جلسة ← دخول واحد بس وكلها تنجح (كان: ٥ دخولات ← «كلمة غلط» ← 401)', async () => {
  const r = router();
  const d = await driver();
  const out = await Promise.all([d.getSignal(), d.getUsage().catch((e: any) => e), d.getDevices().catch((e: any) => e), d.getSignal()]);
  assert.equal(r.logins(), 1, 'دخول واحد: ' + r.log.join(', '));
  assert.ok(!(out[1] instanceof Error) && !(out[2] instanceof Error), 'ولا قراءة فشلت');
  assert.equal(out[0].rsrp, -92);
  assert.equal(out[3].rsrp, -92);
});

test('زيكسل: login من الشاشة وقراءة بنفس الوقت ← دخول واحد (ما يلغي واحد الثاني)', async () => {
  const r = router();
  const d = await driver();
  (d as any).sessionkey = '';
  const [, sig] = await Promise.all([d.login('192.168.1.1', 'admin', PW), d.getSignal()]);
  assert.equal(r.logins(), 1, r.log.join(', '));
  assert.equal(sig.rsrp, -92);
});

test('زيكسل: الجلسة انتهت (401) والقراءات متوازية ← دخول جديد واحد بس', async () => {
  const r = router();
  const d = await driver();
  await d.getSignal();
  (d as any).sessionkey = 'expired-key';
  await Promise.all([d.getSignal(), d.getSignal(), d.getSignal()]);
  assert.equal(r.logins(), 2, 'الأول + دخول واحد بعد الانتهاء: ' + r.log.join(', '));
});

test('زيكسل: كلمة غلط ← خطأ واضح ومحاولة وحدة حتى مع قراءات متوازية', async () => {
  const r = router();
  const d = await driver();
  (d as any).password = 'wrong-pass';
  const out = await Promise.all([d.getSignal().catch((e: any) => e), d.getSignal().catch((e: any) => e)]);
  assert.ok(out.every((e: any) => /كلمة المرور/.test(String(e?.message))));
  assert.equal(r.logins(), 1);
});

// عضو ٢٦ ديسمبر: EX3301-T0 (إيثرنت بدون شريحة) طلع له «الأبراج طايحة — رجّع الإشارة» والراوتر شغّال
test('زيكسل EX3301-T0: بدون شريحة ← ما فيه إشارة ولا أبراج ولا أوامر شبكة، والأجهزة وإعادة التشغيل باقية', async () => {
  for (const empty of [null, {}, { INTF_Status: '', INTF_RSRP: 0 }]) {
    const r = router('EX3301-T0', empty);
    const d = await driver();
    await d.login('192.168.1.1', 'admin', PW);
    for (const k of ['getSignal', 'getSnapshot', 'isConnected', 'getBandConfig', 'setBand', 'restoreAll', 'readLockState', 'lockCell', 'listSms', 'setUpnp', 'setDmz', 'getLabs']) assert.equal(d[k], undefined, k);
    assert.equal(typeof d.getDevices, 'function'); assert.equal(typeof d.reboot, 'function');
    assert.ok(Array.isArray(await d.getDevices()));
    assert.ok(!r.log.some((x: string) => /^PUT|Reboot/.test(x)));
    // تجديد الجلسة ما يرجّع الدوال
    d.lhP = null; d.sessionkey = 'expired-key'; await d.getDevices();
    assert.equal(d.getSignal, undefined); assert.equal(r.logins(), 2);
  }
});
test('زيكسل: مودم USB على EX، أو NR بقراءة فاضية ← يبقى راوتر شريحة', async () => {
  router('EX3301-T0', { INTF_Status: 'Up', INTF_Current_Access_Technology: 'LTE' });
  const a = await driver(); await a.login('192.168.1.1', 'admin', PW);
  assert.equal(typeof a.getSignal, 'function');
  router('NR5103E', null);
  const b = await driver(); await b.login('192.168.1.1', 'admin', PW);
  assert.equal(typeof b.getSignal, 'function'); assert.equal(typeof b.setBand, 'function');
});
test('زيكسل: الكتابة لـ EX3301-T0 بس — DX يقرأ حالة الخط بدون أوامر حفظ', async () => {
  router('EX3301-T0', null);
  const a = await driver(); await a.login('192.168.1.1', 'admin', PW);
  for (const k of ['getUplink', 'getDeviceDetails', 'getNetworkInfo', 'getExtras', 'setWifiNames', 'setBandOn', 'setGuest', 'blockDevice']) assert.equal(typeof a[k], 'function', k);
  assert.equal(await a.getUplink(), null);
  assert.equal(a.afterLoginPages().length, 4);
  router('DX3301-T0', null);
  const b = await driver(); await b.login('192.168.1.1', 'admin', PW);
  assert.equal(typeof b.getUplink, 'function');
  for (const k of ['getExtras', 'setWifiNames', 'setBandOn', 'setGuest', 'blockDevice']) assert.equal(b[k], undefined, k);
});
// تشخيص عضو ٢٦ ديسمبر 17:44: ٤ قراءات ثقيلة مع بعض ← 15 ث ومهلة، والشاشة واقفة على «نتصل بالراوتر»
test('زيكسل بدون شريحة: طلب واحد في نفس الوقت، والأجهزة والمحظورين والحالة ما تتكرر', async () => {
  router('EX3301-T0', null);
  const d = await driver(); await d.login('192.168.1.1', 'admin', PW);
  const real = globalThis.fetch as any; let now = 0, max = 0; const oids: string[] = [];
  (globalThis as any).fetch = async (u: string, i: any) => {
    const oid = new URL(u).searchParams.get('oid'); if (oid) oids.push(oid);
    max = Math.max(max, ++now);
    try { return await real(u, i); } finally { now--; }
  };
  await Promise.all([d.getUplink(), d.getNetworkInfo(), d.getDeviceDetails(), d.getDevices(), d.getBlockedDevices(), d.getWifiRadios(), d.identify()]);
  assert.equal(max, 1); assert.deepEqual([...oids].sort(), ['lanhosts', 'macfilter', 'status', 'wifi_macfilter', 'wlan']);
  // الجلسة انتهت وفيه طلبات تنتظر دورها ← دخول واحد وكلها تكمّل بالمفتاح الجديد
  d.stP = null; d.lhP = null; d.sessionkey = 'expired-key';
  await Promise.all([d.getUplink(), d.getDevices(), d.getWifiRadios()]);
  assert.equal(await d.getMods(), null);
});
test('زيكسل بشريحة: القراءات مثل ما هي (مع بعض)', async () => {
  router('NR5103E'); const d = await driver(); await d.login('192.168.1.1', 'admin', PW);
  assert.equal(d.noModem, false); assert.equal(d.wait(8000), 8000);
});

test('زيكسل: سبب رفض UserLogin مثل app.js — القفل والجهاز الثاني مو «كلمة غلط»', async () => {
  const { zxLoginFail } = require('../src/drivers/zyxel/loginFail');
  assert.deepEqual(zxLoginFail({ result: 'Locked User', replyMsg: 'LockTime=180' }), { kind: 'locked', secs: 180 });
  assert.equal(zxLoginFail({ result: 'Duplicated login' }).kind, 'busy');
  assert.equal(zxLoginFail({ result: 'Maxium number of login account has reached' }).kind, 'busy');
  assert.equal(zxLoginFail({ result: 'Invalid Username or Password' }).kind, 'password');
  assert.equal(zxLoginFail(null).kind, 'other');
  router();
  const real = globalThis.fetch as any; let lock = true;
  (globalThis as any).fetch = async (u: string, i: any) => (lock && u.endsWith('/UserLogin')
    ? { ok: false, status: 401, headers: { get: () => null }, json: async () => ({ result: 'Locked User', replyMsg: 'LockTime=180' }), text: async () => '' } : real(u, i));
  const d = await driver();
  await assert.rejects(d.login('192.168.1.77', 'admin', PW), /قافل الدخول.*3 دقيقة/);
  lock = false;
  await d.login('192.168.1.77', 'admin', PW);
});
// عضو ٢٨ ديسمبر: حظر جهاز ← PUT lanhosts 403 مرتين (المفتاح كان في الرابط، والصفحة ترسله في CSRFToken)
test('زيكسل بدون شريحة: الحظر وفكه وإعادة التشغيل بترويسة CSRFToken مثل الصفحة · بدونها 403', async () => {
  router('EX3301-T0', null);
  const d = await driver(); await d.login('192.168.1.1', 'admin', PW);
  const real = globalThis.fetch as any; let blocked = false, writes = 0;
  const host = () => ({ lanhosts: [{ PhysAddress: 'aa:bb:cc:00:00:01', DeviceName: 'tv', curHostName: 'TV', icon: 'iTV', Active: true, Internet_Blocking_Enable: blocked }] });
  const res = (status: number, body: unknown) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => { if (body === null) throw new Error('empty'); return body; }, text: async () => JSON.stringify(body) });
  (globalThis as any).fetch = async (url: string, i: any = {}) => {
    const u = new URL(url), m = i.method ?? 'GET';
    if (u.pathname === '/cgi-bin/Reboot' || (u.searchParams.get('oid') === 'lanhosts' && m !== 'GET')) {
      if (i.headers?.CSRFToken !== d.sessionkey || u.searchParams.has('sessionkey')) return res(403, null);
      writes++;
      if (m === 'PUT') {
        const b = JSON.parse(i.body); assert.deepEqual(Object.keys(b).sort(), ['content', 'iv']);
        blocked = JSON.parse(fromUtf8(aesCbcDecrypt(d.aesKey, unb64(b.iv), unb64(b.content)))).Internet_Blocking_Enable;
      }
      return res(200, { result: 'ZCFG_SUCCESS' });
    }
    if (u.searchParams.get('oid') === 'lanhosts') return res(200, { result: 'ZCFG_SUCCESS', Object: [host()] });
    return real(url, i);
  };
  await d.blockDevice('AA:BB:CC:00:00:01', true); assert.equal(blocked, true);
  await d.blockDevice('AA:BB:CC:00:00:01', false); assert.equal(blocked, false);
  await d.reboot(); assert.equal(writes, 3);
  (globalThis as any).fetch = async () => res(403, null);
  await assert.rejects(d.reboot(), /403/);
});
// عضو ٢٨ ديسمبر ٨:١١ م: العلامة انحفظت والنت شغال ← نمنع الجهاز من الواي فاي/الكيبل نفسه
test('زيكسل بدون شريحة: الحظر يضيف الجهاز لفلتر كل واي فاي شغال (أو الكيبل)، وفك الحظر يشيله', async () => {
  const realST = globalThis.setTimeout;
  (globalThis as any).setTimeout = (f: any, ms?: number, ...a: any[]) => realST(f, (ms ?? 0) >= 2000 && (ms ?? 0) <= 8000 ? 0 : ms, ...a);
  try {
    router('EX3301-T0', null);
    const d = await driver(); await d.login('192.168.1.1', 'admin', PW);
    const W = 'aa:bb:cc:00:00:01', E = 'aa:bb:cc:00:00:02', X = 'aa:bb:cc:00:00:99';
    const lan = [[W, 'Wi-Fi 5GHz'], [E, 'Ethernet']].map(([m, t]) => ({ PhysAddress: m, DeviceName: m.slice(-2), curHostName: '', icon: 'iTV', Active: true, Internet_Blocking_Enable: false, X_ZYXEL_ConnectionType: t }));
    const wlan = [{ Index: 1, SSID: 'A', wlEnable: true }, { Index: 2, SSID: 'G', wlEnable: false }, { Index: 5, SSID: 'A', wlEnable: true }];
    const auth = [{ ssid: 'A', mode: 1, list: X }, { ssid: 'G', mode: 0, list: '' }, { ssid: 'A', mode: 0, list: '' }];
    const mf: any = { MAC: { Filter_Enable: false, Restrict: true }, whitelist: [] };
    const obj: any = { lanhosts: () => [{ lanhosts: lan }], wlan: () => wlan, wifi_macfilter: () => auth, macfilter: () => [mf] };
    (globalThis as any).fetch = async (url: string, i: any = {}) => {
      const u = new URL(url), oid = u.searchParams.get('oid') ?? '', ok = (b: unknown) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => b, text: async () => JSON.stringify(b) });
      if ((i.method ?? 'GET') === 'GET') return ok({ result: 'ZCFG_SUCCESS', Object: obj[oid]?.() ?? [] });
      const e = JSON.parse(i.body), b = JSON.parse(fromUtf8(aesCbcDecrypt(d.aesKey, unb64(e.iv), unb64(e.content))));
      if (oid === 'lanhosts') { const h = lan.find(h => h.PhysAddress === b.MacAddress)!; h.Internet_Blocking_Enable = b.Internet_Blocking_Enable; h.curHostName = b.HostName; }
      if (oid === 'wifi_macfilter') { const a = auth[wlan.findIndex(w => w.Index === b.Index)]; a.mode = Number(b.FilterMode); a.list = b.FilterLists; }
      if (oid === 'macfilter') { mf.MAC = b[0]; if (b[1].Action === 'ADD') mf.whitelist.push(b[1]); else mf.whitelist.splice(b[1].Index - 1, 1); }
      return ok({ result: 'ZCFG_SUCCESS' });
    };
    await d.blockDevice(W.toUpperCase(), true);
    assert.deepEqual(auth.map(a => [a.mode, a.list.toLowerCase()]), [[1, `${X},${W}`], [0, ''], [1, W]]); assert.equal(mf.whitelist.length, 0);
    assert.deepEqual((await d.getBlockedDevices()).map((x: any) => x.mac).sort(), [W, X].map(m => m.toUpperCase()).sort());
    await d.blockDevice(W.toUpperCase(), false);
    assert.deepEqual(auth.map(a => [a.mode, a.list]), [[1, X], [0, ''], [0, '']]);
    await d.blockDevice(E.toUpperCase(), true, 'my tv');
    assert.equal(mf.whitelist[0].HostName, 'my-tv'); assert.equal(mf.MAC.Filter_Enable, true); assert.deepEqual(auth.map(a => a.mode), [1, 0, 0]);
    await d.blockDevice(E.toUpperCase(), false); assert.equal(mf.whitelist.length, 0);
    assert.equal(await d.canRenameDevice(), true);
    await d.renameDevice(E.toUpperCase(), 'كمبيوتر');
    assert.equal(lan[1].curHostName, 'كمبيوتر'); assert.equal(lan[1].Internet_Blocking_Enable, false); assert.equal(mf.whitelist.length, 0);
    assert.deepEqual((await d.getDevices()).map((x: any) => x.wifi), ['5', 'wired']);
    await assert.rejects(d.renameDevice(E.toUpperCase(), 'a'.repeat(17)), (e: any) => e.noChange === true);
    // «السماح فقط» ما ينلمس، وردين ما يتطابقون ← ما نكتب
    const { zxwWifiDeny } = require('../src/drivers/zyxel/wired');
    assert.deepEqual(zxwWifiDeny([wlan[0]], [{ ssid: 'A', mode: 2, list: X }], W, true), { puts: [], allow: 1, full: false });
    assert.equal(zxwWifiDeny(wlan, [auth[0]], W, true), null);
  } finally { (globalThis as any).setTimeout = realST; }
});
