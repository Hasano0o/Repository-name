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
/** بلوكات الإعدادات — بنفس خانات DataBlock حق الـ C50 */
const CFG = (): Record<string, string> => {
  const radio = (b: number, ch: string) => `id 32|${b},0,0\r\nuBand ${b - 1}\r\nbEnabled 1\r\nuRegionIndex 5\r\nuChannel ${ch}\r\nuBgnMode 5\r\nuChannelWidth 2\r\nuPower 1\r\ncBridgedSsid \r\ncurrentCountryName SA\r\n`;
  const net = (l: string, on: string, ssid: string, sec: string, pw: string) => `id 33|${l}\r\nuUnit 0\r\nuKeyLength 0 0\r\nuKeyLength 1 0\r\ncKeyVal 0 \r\nbEnable ${on}\r\nbBcastSsid 1\r\ncSsid ${ssid}\r\ncPskSecret ${pw}\r\nbEnabled 1\r\nSecurityType ${sec}\r\neffectiveTime 0\r\n`;
  return {
    '32|1,0,0': radio(1, '6'), '32|2,0,0': radio(2, '36'),
    '33|1,1,0': net('1,1,0', '1', '5 home%20%D8%A8%D9%8A%D8%AA', '3', 'old%25pass1'), '33|2,1,0': net('2,1,0', '1', 'Home5G', '3', 'oldpass12'),
    '33|1,2,0': net('1,2,0', '0', 'Guest', '1', ''), '33|2,2,0': net('2,2,0', '0', 'Guest5', '1', ''),
    '8|1,0,0': 'id 8|1,0,0\r\nenable 1\r\npoolStart 192.168.0.100\r\npoolEnd 192.168.0.199\r\nleaseTime 120\r\ndns 0 0.0.0.0\r\ndns 1 0.0.0.0\r\ngateway 192.168.0.1\r\nhostName \r\n',
    '18|1,0,0': 'id 18|1,0,0\r\ndmzEnable 0\r\ndmzClient 0.0.0.0\r\n', '19|1,0,0': 'id 19|1,0,0\r\nigdEnable 1\r\n',
    '51|1,0,0': 'id 51|1,0,0\r\nenable 0\r\nhour 0\r\nminute 0\r\nrepeat 1\r\ndate 1\r\n',
    '54|1,0,0': 'id 54|1,0,0\r\nenable 0\r\n', '58|1,0,0': 'id 58|1,0,0\r\nctrlEnable 0\r\nisWhiteList 0\r\nguestNotInCtrl 0\r\n',
    '64|1,0,0': 'id 64|1,0,0\r\nenable 1\r\n', '73|1,0,0': 'id 73|1,0,0\r\ndevName 0 \r\nmac 0 00-00-00-00-00-00\r\n',
    '85|1,0,0': 'id 85|1,0,0\r\nmultiCountryCodeSwitch 0\r\nspeedLimit 1\r\n',
    '13|1,0,0': 'id 13|1,0,0\r\nip 0 192.168.0.100\r\nmac 0 02-00-00-00-00-01\r\nonline 0 1\r\nblocked 0 0\r\nup 0 8192\r\ndown 0 1048576\r\nupLimit 0 0\r\ndownLimit 0 0\r\nname 0 Hasan%20Phone\r\nslEnable 0 0\r\n'
      + 'ip 1 192.168.0.101\r\nmac 1 02-00-00-00-00-02\r\nonline 1 1\r\nblocked 1 0\r\nup 1 0\r\ndown 1 1048576\r\nupLimit 1 0\r\ndownLimit 1 0\r\nname 1 TV\r\nslEnable 1 0\r\ntype 0 3\r\ntype 1 0\r\n',
  };
};
function router(o: { cfg?: Record<string, string>; refuse?: string; password?: string; gdpr?: boolean; wrong?: number; state?: number; expireAfter?: number } = {}) {
  const gdpr = o.gdpr !== false, seq = 4123073757;
  const cfg = o.cfg ?? {}, get = (id: string) => cfg[id] ?? BLOCKS[id];
  const st = { writes: [] as string[], cmds: [] as string[], reboots: 0, logins: 0, reads: 0, id: '', k: '', iv: '', wrong: o.wrong ?? 0, state: o.state ?? 4 };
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
    if (code === '0' || code === '1' || code === '6' || code === '8') {
      assert.equal(id, st.id);
      let q = body;
      if (gdpr) {
        const m = /^sign=([0-9a-f]+)\r\ndata=(\S+)$/.exec(body)!;
        assert.equal(unpad(m[1]), `k=${st.k}&i=${st.iv}&s=${seq + m[2].length}`);
        q = aes(false, m[2], st.k, st.iv);
      }
      const say = (t: string) => res(200, gdpr ? aes(true, t, st.k, st.iv) : t);
      if (code === '8') return say('00000\r\n02-00-00-00-00-01\r\n');
      if (code === '6') { assert.equal(q, ''); st.reboots++; return say('00000\r\n'); }
      if (o.refuse) return say(o.refuse + '\r\n');
      if (code === '1') {
        st.writes.push(q);
        for (const b of q.split(/(?=^id )/m)) cfg[/^id (\S+)/.exec(b)![1]] = b;
        return say('00000\r\n');
      }
      st.cmds.push(q);
      if (/^wlan channelList/.test(q)) return say(`00000\r\n${/5g$/.test(q) ? '0 36 40 44 48' : '0 1 2 3 4 5 6 7 8 9 10 11'}\r\n`);
      if (q === 'wlan getRemTime') return say('00000\r\n{"remainingTime":7200}');
      const set = (b: string, k: string, v: string) => { cfg[b] = cfg[b].replace(new RegExp(`^${k} .*$`, 'm'), `${k} ${v}`); };
      if (q === 'advanced bm -enable') set('58|1,0,0', 'ctrlEnable', '1');
      let m = /^advanced bm -add list:black name:(\S+) mac:([0-9A-F-]{17})$/.exec(q);
      if (m) { set('73|1,0,0', 'devName 0', m[1]); set('73|1,0,0', 'mac 0', m[2]); }
      if (/^advanced bm rule -del list:black mac:[0-9A-F-]{17}$/.test(q)) set('73|1,0,0', 'mac 0', '00-00-00-00-00-00');
      m = /^main staMgt -add mac:02-00-00-00-00-02 name:TV upload:(\d+) download:(\d+) slEnable:([01])$/.exec(q);
      const nm = /^main staMgt -add mac:02-00-00-00-00-02 name:(\S+)$/.exec(q); if (nm) set('13|1,0,0', 'name 1', nm[1]);
      if (m) { set('13|1,0,0', 'upLimit 1', m[1]); set('13|1,0,0', 'downLimit 1', m[2]); set('13|1,0,0', 'slEnable 1', m[3]); }
      return say('00000\r\n');
    }
    if (code === '2') {
      if (!id) return body === '0|1,0,0' ? res(200, '00000\r\n' + get(body)) : chal(st.state);
      if (id !== st.id || (o.expireAfter !== undefined && st.logins === 1 && st.reads >= o.expireAfter)) return chal(4);
      st.reads++;
      let q = body;
      if (gdpr) {
        const m = /^sign=([0-9a-f]+)\r\ndata=(\S+)$/.exec(body)!;
        assert.equal(unpad(m[1]), `k=${st.k}&i=${st.iv}&s=${seq + m[2].length}`);
        q = aes(false, m[2], st.k, st.iv);
      }
      // بلوك ما يعرفه الراوتر ← رمز خطأ للطلب كله
      const t = q.split('#').some(x => !get(x)) ? '00003\r\n' : '00000\r\n' + q.split('#').map(x => get(x)).join('');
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

const inside = async (o: any = {}) => {
  const cfg = o.cfg ?? CFG();
  const st = router({ ...o, cfg });
  const d = new TplinkSuDriver();
  await d.login('192.168.0.1', 'admin', 'pass1234', { fresh: true });
  return { st, d, cfg };
};

test('tpsu: الكتابة ترجّع البلوك كامل — الاسم اللي يبدأ برقم والترميز ما يخربون', () => {
  const t = CFG()['33|1,1,0'];
  assert.equal(P.suVals(t, '33|1,1,0').cSsid, '5 home بيت');
  // بدون تغيير: نفس القيم ونفس عدد الأسطر، و% في الكلمة تبقى %25
  const same = P.suPatch(t, '33|1,1,0', {});
  assert.deepEqual(P.suVals(same, '33|1,1,0'), P.suVals(t, '33|1,1,0'));
  assert.equal(same.split('\r\n').length, t.split('\r\n').length);
  assert.match(same, /^cPskSecret old%25pass1$/m);
  assert.match(same, /^uKeyLength 1 0$/m);
  assert.throws(() => P.suPatch(t, '33|1,1,0', { nope: '1' }), /ما فيه هالإعداد/);
});

test('tpsu: مركز التحكم — القراءة، وبلوك ناقص ما يطيّح الباقي ولا يعيد الدخول', async () => {
  const { d } = await inside();
  const x = await d.getExtras();
  assert.deepEqual(x.wifiNets, [{ index: '1', band: '2.4', name: '5 home بيت', secured: true }, { index: '2', band: '5', name: 'Home5G', secured: true }]);
  assert.deepEqual(x.bands, [{ band: '2.4', on: true }, { band: '5', on: true }]);
  assert.deepEqual(x.guest, { on: false, name: 'Guest', open: true, offHours: 0 });
  assert.equal(x.upnp, true); assert.equal(x.led, true); assert.equal(x.dmz?.on, false); assert.equal(x.ledNight, undefined);
  const cfg = CFG(); for (const k of ['33|2,1,0', '33|2,2,0', '32|2,0,0', '64|1,0,0', '54|1,0,0']) delete cfg[k];
  const b = await inside({ cfg });
  const y = await b.d.getExtras();
  assert.equal(y.wifiNets.length, 1); assert.equal(y.led, undefined); assert.equal(y.upnp, true); assert.equal(b.st.logins, 1);
});

test('tpsu: UPnP وDMZ والأنوار وإعادة التشغيل المجدولة', async () => {
  const { d } = await inside();
  await d.setUpnp(false); await d.setLed(false); await d.setDmz(true, '192.168.0.101'); await d.setAutoReboot(true);
  const x = await d.getExtras();
  assert.equal(x.upnp, false); assert.equal(x.led, false);
  assert.deepEqual(x.dmz, { on: true, ip: '192.168.0.101' });
  assert.deepEqual(x.autoReboot, { on: true, everyDays: 1, from: 240, to: 240 });
  await assert.rejects(d.setDmz(true, '999.1.1.1'), /غير صحيح/);
  await assert.rejects(d.setLedNight(true, '22:00', '06:00'), /ما فيه هالإعداد/);
});

test('tpsu: اسم الواي فاي وكلمته — الراديو والشبكة مع بعض، والباقي ما يتغيّر', async () => {
  const { d, st, cfg } = await inside();
  await d.setWifiNames([{ index: '1', name: 'بيت حسن' }, { index: '2', name: 'Hasan & 5G' }], 'new#pass%1');
  assert.equal(st.writes.length, 1);
  assert.deepEqual([...st.writes[0].matchAll(/^id (\S+)/gm)].map(m => m[1]), ['32|1,0,0', '33|1,1,0', '32|2,0,0', '33|2,1,0']);
  const v = P.suVals(cfg['33|2,1,0'], '33|2,1,0');
  assert.equal(v.cSsid, 'Hasan & 5G'); assert.equal(v.cPskSecret, 'new#pass%1'); assert.equal(v.SecurityType, '3');
  assert.equal(P.suVals(cfg['32|1,0,0'], '32|1,0,0').uChannel, '6');
  await assert.rejects(d.setWifiNames([{ index: '1', name: 'x' }], 'كلمة عربية'), /إنجليزي/);
});

test('tpsu: القناة — من قائمة الراوتر بس، وSmart Connect يمنعها', async () => {
  const { d, cfg } = await inside();
  const r = await d.getWifiRadios();
  assert.deepEqual(r.map((x: any) => [x.band, x.channel, x.writable]), [['2.4', '6', true], ['5', '36', true]]);
  await d.setWifiChannel('5', '44');
  assert.equal((await d.getWifiRadios())[1].channel, '44');
  assert.equal(P.suVals(cfg['33|2,1,0'], '33|2,1,0').cPskSecret, 'oldpass12');
  await assert.rejects(d.setWifiChannel('5', '149'), /مو من قنوات/);
  const c = CFG(); c['54|1,0,0'] = 'id 54|1,0,0\r\nenable 1\r\n';
  const s = await inside({ cfg: c });
  assert.ok((await s.d.getWifiRadios()).every((x: any) => !x.writable));
  await assert.rejects(s.d.setBandOn('5', false), /Smart Connect/);
  await s.d.setWifiNames([{ index: '1', name: 'One' }]);
  assert.equal(P.suVals(c['33|2,1,0'], '33|2,1,0').cSsid, 'One');
});

test('tpsu: إطفاء شبكة — آخر وحدة شغّالة ما تنطفي', async () => {
  const { d } = await inside();
  await d.setBandOn('5', false);
  assert.deepEqual((await d.getExtras()).bands, [{ band: '2.4', on: true }, { band: '5', on: false }]);
  await assert.rejects(d.setBandOn('2.4', false), /الوحيدة/);
  await d.setGuest(true, 4);
  const g = (await d.getExtras()).guest;
  assert.equal(g.on, true); assert.equal(g.offHours, 4); assert.equal(g.remainSecs, 7200);
});

test('tpsu: الحظر — يشغّل القائمة ويتأكد، وما يحظر جوالك', async () => {
  const { d, st } = await inside();
  await assert.rejects(d.blockDevice('02:00:00:00:00:01', true), /هذا جوالك/);
  assert.equal(st.cmds.length, 0);
  await d.blockDevice('02:00:00:00:00:02', true, 'TV');
  assert.deepEqual(st.cmds, ['advanced bm -add list:black name:TV mac:02-00-00-00-00-02', 'advanced bm -enable']);
  assert.deepEqual(await d.getBlockedDevices(), [{ mac: '02:00:00:00:00:02', name: 'TV', blocked: true }]);
  await d.blockDevice('02:00:00:00:00:02', false);
  assert.deepEqual(await d.getBlockedDevices(), []);
  const c = CFG(); c['58|1,0,0'] = c['58|1,0,0'].replace('isWhiteList 0', 'isWhiteList 1');
  const w = await inside({ cfg: c });
  await assert.rejects(w.d.blockDevice('02:00:00:00:00:02', true), /المسموح لهم بس/);
  assert.equal(w.st.cmds.length, 0);
});

test('tpsu: تحديد السرعة والسرعة اللحظية — بس لو الراوتر يدعمها', async () => {
  const { d } = await inside();
  assert.deepEqual(await d.getTraffic(), { downBytesPerSec: 262144, upBytesPerSec: 1024, connectedSecs: 0 });
  await d.setSpeedLimit('02:00:00:00:00:02', { downKbps: 5120, upKbps: 0 });
  assert.deepEqual(await d.getSpeedLimit('02:00:00:00:00:02'), { downKbps: 5120, upKbps: 0 });
  await d.setSpeedLimit('02:00:00:00:00:02', { downKbps: 0, upKbps: 0 });
  assert.deepEqual(await d.getSpeedLimit('02:00:00:00:00:02'), { downKbps: 0, upKbps: 0 });
  const c = CFG(); c['85|1,0,0'] = 'id 85|1,0,0\r\nspeedLimit 0\r\n';
  const n = await inside({ cfg: c });
  assert.equal(await n.d.getSpeedLimit('02:00:00:00:00:02'), null);
  await assert.rejects(n.d.getTraffic());
});

test('tpsu: DNS + رفض الراوتر يوصل العضو + إعادة التشغيل', async () => {
  const { d, st } = await inside();
  assert.deepEqual(await d.getDns(), { manual: false, primary: undefined, secondary: undefined });
  await d.setDns({ manual: true, primary: '1.1.1.1', secondary: '8.8.8.8' });
  assert.deepEqual(await d.getDns(), { manual: true, primary: '1.1.1.1', secondary: '8.8.8.8' });
  assert.match(st.writes[0], /^leaseTime 120$/m);
  await d.setDns({ manual: false });
  assert.equal((await d.getDns()).manual, false);
  await d.reboot();
  assert.equal(st.reboots, 1);
  const r = await inside({ refuse: '00003' });
  await assert.rejects(r.d.setUpnp(false), /رفض التغيير \(رمز 3\)/);
});

/* ═══ Archer MR505 (شريحة) — أسماء الخانات من DataBlock في frame2.js حق الراوتر؛ القيم افتراضية بنفس وحدات صفحته ═══ */
const MR = (over: Record<string, string> = {}): Record<string, string> => {
  const cell = (i: number, f: Record<string, string>) => Object.entries(f).map(([k, v]) => `${k} ${i} ${v}\r\n`).join('');
  return {
    '0|1,0,0': 'id 0|1,0,0\r\nfullName 4G+%20Cat6%20AC1200%20Wireless%20Dual%20Band%20Gigabit%20Router\r\nmodelName Archer%20MR505\r\nsoftVer 1.14.2%20Build%20260114\r\nhardVer Archer%20MR505%201.0\r\nserialNumber 22522W0001\r\n',
    '139|1,0,0': 'id 139|1,0,0\r\nenableDataLimit 0\r\ntotalStatistics 5000000000\r\ncurTxSpeed 2048\r\ncurRxSpeed 1048576\r\n',
    '140|1,0,0': 'id 140|1,0,0\r\nsimStatus 3\r\nnetworkType 7\r\nroamingStatus 0\r\nsignalStrength 3\r\n',
    '144|1,0,0': 'id 144|1,0,0\r\nispName STC\r\nspn \r\nispMcc 420\r\nispMnc 1\r\n',
    '151|1,0,0': 'id 151|1,0,0\r\n'
      + cell(0, { networkType: '7', cellConnectionStatus: '1', band: '3', cid: '25856257', PCI: '0', TAC: '1201', upBandWidth: '20000', downBandWidth: '20000', signalStrength: '3', RSRP: '-95', RSRQ: '-11', SNR: '125', ARFCN: '1650', CQI: '11', RI: '2', downMCS: '17', upMCS: '9' })
      + cell(1, { networkType: '7', cellConnectionStatus: '2', band: '1', cid: '', PCI: '88', TAC: '', upBandWidth: '0', downBandWidth: '15000', signalStrength: '2', RSRP: '-101', RSRQ: '-13', SNR: '-20', ARFCN: '300', CQI: '0', RI: '0', downMCS: '', upMCS: '' })
      + cell(2, { networkType: '0', cellConnectionStatus: '0', band: '0', cid: '0', PCI: '0', TAC: '0', upBandWidth: '0', downBandWidth: '0', signalStrength: '0', RSRP: '0', RSRQ: '0', SNR: '0', ARFCN: '0', CQI: '0', RI: '0', downMCS: '0', upMCS: '0' }),
    '153|1,0,0': 'id 153|1,0,0\r\nip 10.1.2.3\r\nstatus 2\r\ninternetDnsDetect 1\r\n',
    '143|1,0,0': 'id 143|1,0,0\r\napn jawalnet\r\nusername hasan\r\npassword secret99\r\nantennaType 1\r\n',
    ...over,
  };
};

test('tpsu: MR505 — نفس الواجهة بس فيه شريحة ← إشارة ودمج وشبكة', async () => {
  router({ cfg: MR() });
  const d = new TplinkSuDriver();
  assert.equal(await d.detect('192.168.0.1'), true);
  assert.equal(typeof d.getSignal, 'function');
  assert.equal((await d.identify()).id, 'tplink-su-sim-archer-mr505');
  // راوتر محفوظ: نسخة جديدة تدخل بدون detect
  const s2 = new TplinkSuDriver();
  assert.equal(s2.getSignal, undefined);
  await s2.login('192.168.0.1', 'admin', 'pass1234', { fresh: true });
  const s = await s2.getSignal();
  assert.deepEqual([s.network, s.band, s.pci, s.rsrp, s.rsrq, s.sinr, s.dlBandwidth, s.enodebId, s.tac, s.earfcn, s.nrRsrp], ['4G+', 'B3', '0', -95, -11, 12.5, '20MHz', '101001', '1201', '1650', undefined]);
  const c = await s2.getCarriers();
  assert.deepEqual(c.map((x: any) => [x.role, x.band, x.bandwidth, x.sinr]), [['PCC', 3, 20, 12.5], ['SCC', 1, 15, -2]]);
  assert.deepEqual((await s2.getCells()).map((x: any) => x.kind), ['serving', 'secondary']);
  assert.deepEqual(await s2.getNetworkInfo(), { operator: 'STC', mode: '4G+', supports5g: false, connected: true });
  assert.deepEqual(await s2.getTraffic(), { downBytesPerSec: 1048576, upBytesPerSec: 2048, connectedSecs: 0 });
  assert.equal(await s2.getUplink(), null);
  assert.equal(s2.getBandConfig, undefined);
});

test('tpsu: MR505 — الصفحة تطلب كل شي مع بعض ← قراءة وحدة للشريحة', async () => {
  const st = router({ cfg: MR() });
  const d = new TplinkSuDriver();
  await d.login('192.168.0.1', 'admin', 'pass1234', { fresh: true });
  const n = st.reads;
  await Promise.all([d.getSignal(), d.getNetworkInfo(), d.getCarriers(), d.getCells()]);
  assert.equal(st.reads - n, 1);
});

test('tpsu: MR505 — بدون شريحة / PIN، وكل القيم فاضية ما تطلع أرقام وهمية', async () => {
  router({ cfg: MR({ '140|1,0,0': 'id 140|1,0,0\r\nsimStatus 4\r\nnetworkType 0\r\n', '151|1,0,0': 'id 151|1,0,0\r\nnetworkType 0 0\r\ncellConnectionStatus 0 0\r\nRSRP 0 0\r\n', '153|1,0,0': 'id 153|1,0,0\r\nstatus 0\r\n' }) });
  const d = new TplinkSuDriver();
  await d.login('192.168.0.1', 'admin', 'pass1234', { fresh: true });
  const s = await d.getSignal();
  assert.ok(Object.values(s).every(v => v === undefined), JSON.stringify(s));
  const n = await d.getNetworkInfo();
  assert.equal(n.sim, 'pin'); assert.equal(n.connected, false);
});

test('tpsu: MR505 — FULL فيه بلوكات الشريحة بدون IMSI/IMEI، والكلمات مخفية وينحسب حقيقي', async () => {
  router({ cfg: MR() });
  const d = new TplinkSuDriver();
  await d.login('192.168.0.1', 'admin', 'pass1234', { fresh: true });
  const pages = d.afterLoginPages();
  assert.ok(pages.some((p: string) => /151_1/.test(p)));
  assert.ok(!pages.some((p: string) => /tpsu\/(137|142|164)_/.test(p)));
  const t = (await d.fetchAuthPage('/_bandly/tpsu/143_1-0-0.txt')).text;
  assert.ok(/antennaType 1/.test(t) && !/hasan|secret99/.test(t), t);
  assert.ok(!/22522W0001/.test((await d.fetchAuthPage('/_bandly/tpsu/0_1-0-0.txt')).text));
  const Q = require('../src/utils/dumpQuality');
  assert.equal(Q.isRealFile({ p: '/_bandly/tpsu/143_1-0-0.txt', t }), true);
  assert.equal(Q.isRealFile({ p: '/_bandly/diag.txt', t: 'x'.repeat(200) }), false);
});

test('tpsu: MR505 — نفس أرقام صورة العضو (B7+B3 · -89 · -16 · SNR 0) ما تضيع', async () => {
  const row = (i: number, f: Record<string, string>) => Object.entries(f).map(([k, v]) => `${k} ${i} ${v}\r\n`).join('');
  router({ cfg: MR({ '144|1,0,0': 'id 144|1,0,0\r\nispName we\r\nispMcc 425\r\nispMnc 9\r\n', '151|1,0,0': 'id 151|1,0,0\r\n'
    + row(0, { networkType: '7', cellConnectionStatus: '1', band: '7', RSRP: '-89', RSRQ: '-16', SNR: '0' }) + row(1, { networkType: '7', cellConnectionStatus: '2', band: '3', RSRP: '-88', RSRQ: '-15', SNR: '0' }) }) });
  const d = new TplinkSuDriver();
  await d.login('192.168.0.1', 'admin', 'pass1234', { fresh: true });
  const s = await d.getSignal();
  assert.deepEqual([s.band, s.rsrp, s.rsrq, s.sinr], ['B7', -89, -16, 0]);
  assert.deepEqual((await d.getCarriers()).map((c: any) => c.band), [7, 3]);
  assert.equal((await d.getCarriers())[1].sinr, undefined);
  assert.deepEqual(await d.getRoaming(), { flag: false, serving: '42509' });
  const x = await d.getDeviceDetails();
  assert.deepEqual([x.operator, x.wanIp, x.simStatus], ['we', '10.1.2.3', 'جاهزة']);
});

test('tpsu: MR505 — الرسائل: الأوامر حرف بحرف من كود الصفحة، والفشل يوصل العضو', async () => {
  const box = (id: string, who: string, m: string[][]) => `id ${id}\r\npageNumber 1\r\ntotalNumber ${m.length}\r\n` + m.map((r, i) => `index ${i} ${r[0]}\r\n${who} ${i} ${r[1]}\r\ncontent ${i} ${encodeURIComponent(r[2])}\r\nrecvTime ${i} ${encodeURIComponent(r[3])}\r\nunread ${i} ${r[4]}\r\n`).join('');
  const cfg = MR({
    '156|1,0,0': box('156|1,0,0', 'from', [['1', 'STC', 'قديمة', '2026-12-01 10:00', '0'], ['2', '900', 'سطر\x12ثاني', '2026-12-29 10:00', '1'], ['0', '', '', '', '0']]),
    '159|1,0,0': box('159|1,0,0', 'from', [['1', '900', 'سطر\x12ثاني', '2026-12-29 10:00', '1']]),
    '157|1,0,0': box('157|1,0,0', 'to', [['1', '0500000000', 'مرحبا', '', '0']]),
    '141|1,0,0': 'id 141|1,0,0\r\nregStat 1\r\nsmsSendResult 1\r\n',
  });
  const st = router({ cfg });
  const d = new TplinkSuDriver();
  await d.login('192.168.0.1', 'admin', 'pass1234', { fresh: true });
  const l = await d.listSms('inbox');
  assert.deepEqual(l.map((m: any) => [m.phone, m.content, m.unread]), [['STC', 'قديمة', false], ['900', 'سطر\nثاني', true]]);
  assert.equal((await d.listSms('sent'))[0].phone, '0500000000');
  await d.markSmsRead('2');
  await d.sendSms('050 000-0000', 'رصيد\nالحين');
  assert.deepEqual(st.cmds, ['sms -refresh unreadBox pageNum:1', 'sms -refresh sendBox pageNum:1', 'sms -read index:2', 'sms -send index:-1 to:0500000000 content:رصيد الحين']);
  await assert.rejects(d.sendSms('abc', 'x'), /رقم/);
  await assert.rejects(d.sendSms('0500000000', 'ا'.repeat(336)), /335/);
  await assert.rejects(d.deleteSms('1'), /لسا ما انفتح/);
  assert.equal(st.cmds.length, 4);
  cfg['141|1,0,0'] = 'id 141|1,0,0\r\nsmsSendResult 2\r\n';
  await assert.rejects(d.sendSms('0500000000', 'x'), /رفضت/);
});

test('tpsu: MR505 — FULL يسحب كود صفحة الترددات لحاله؛ وموديلات الواي فاي ما تتغيّر', async () => {
  router({ cfg: MR({ '149|1,0,0': 'id 149|1,0,0\r\nselectedMode 0\r\nsupportBandList W1;W3;B1;B3;B7\r\nselectedBand 3,7\r\n' }) });
  const d = new TplinkSuDriver();
  await d.login('192.168.0.1', 'admin', 'pass1234', { fresh: true });
  const pg = '/modules/advanced/network/mobileWan/controllers.js';
  assert.ok(d.afterLoginPages().includes(pg));
  assert.equal((await d.fetchAuthPage(pg)).ok, true);
  assert.equal((await d.fetchAuthPage('/modules/advanced/system/reboot/controllers.js')).ok, false);
  const labs = await d.getLabs();
  assert.deepEqual(labs.map((x: any) => x.id), ['su-usage', 'su-bands']);
  assert.equal(labs[1].rows[2].value, 'B1 · B3 · B7');
  router();
  const w = new TplinkSuDriver();
  await w.login('192.168.0.1', 'admin', 'pass1234', { fresh: true });
  assert.ok(!w.listSms && !w.getLabs && !w.sendSms && !w.getSignal && !w.afterLoginPages().some((p: string) => /modules/.test(p)));
});
