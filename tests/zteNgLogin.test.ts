/**
 * ZTE الجيل الجديد (MU5250) — «الراوتر رفض … Access denied (-32002)» في مُحسّن الألعاب (٦ نوفمبر):
 *  1. web_login يرجّع ubus_rpc_session حتى لو رفض الدخول (result ≠ 0) — جلسة بدون صلاحيات.
 *     القديم يحسبها دخول ناجح ← كل كتابة Access denied. الجديد: رسالة دخول واضحة وما يرسل أوامر.
 *  2. ويب zwrt أحياناً يرد Access denied على أمر مسموح (الصفحة تعيده بنفس الجلسة) —
 *     القديم يعيد مرة وحدة بس بعد دخول جديد ← يفشل.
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
const sha = (s: string) => nc.createHash('sha256').update(s).digest('hex').toUpperCase();
const PW = 'Admin#5250';
const SALT = 'a1b2c3d4';

/** راوتر محاكى. flaky = كم مرة يرد Access denied على أمر مسموح قبل ما يقبله */
const { publicKey } = nc.generateKeyPairSync('rsa', { modulusLength: 1024, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs1', format: 'pem' } });

/** راوتر محاكى. flaky = كم مرة يرد Access denied على أمر مسموح قبل ما يقبله ·
 *  enstr = MU5250: الكتابة ما تنقبل إلا بعد web_http_enstr_set بنفس الجلسة */
function router(opts: { flaky?: number; enstr?: boolean; ext?: boolean; noStats?: boolean } = {}) {
  const good = new Set<string>();
  const keyed = new Set<string>();
  const log: string[] = [];
  let flaky = opts.flaky ?? 0;
  let netSelect = 'WL_AND_5G';
  let lteMask = '';
  const res = (body: unknown) => ({ ok: true, status: 200, headers: { get: () => null },
    json: async () => body, text: async () => JSON.stringify(body) } as any);
  (globalThis as any).fetch = async (_url: string, init?: any) => {
    const [{ params: [sess, obj, method, p] }] = JSON.parse(String(init.body));
    log.push(`${obj}.${method}`);
    const ok = (o: unknown) => res([{ jsonrpc: '2.0', id: 1, result: [0, o] }]);
    const denied = () => res([{ jsonrpc: '2.0', id: 1, error: { code: -32002, message: 'Access denied' } }]);
    if (method === 'web_login_info') return ok({ zte_web_sault: SALT });
    if (method === 'web_login') {
      const s = nc.randomBytes(16).toString('hex');
      if (p.password === sha(sha(PW) + SALT)) { good.add(s); return ok({ result: 0, ubus_rpc_session: s }); }
      return ok({ result: 1, ubus_rpc_session: s });       // جلسة بدون صلاحيات
    }
    if (method === 'nwinfo_get_netinfo') return ok({ network_type: 'LTE', lte_rsrp: '-90', net_select: netSelect });
    if (!good.has(sess)) return denied();
    if (method === 'web_crt_get') return opts.enstr ? ok({ result: publicKey }) : ok({});
    if (method === 'web_http_enstr_set') {
      if (Buffer.from(String(p.web_enstr), 'base64').length !== 128) return ok({ result: 'failure' });
      keyed.add(sess); return ok({ result: 'success' });
    }
    if (opts.enstr && /set_/.test(method) && !keyed.has(sess)) return denied();
    if (opts.ext && method === 'nwinfo_set_gwl_bandlock') return denied();          // مو في ACL «web» (MU5250)
    if (method === 'nwinfo_set_gwl_bandlock') { lteMask = 'dec:' + p.lte_band_mask; return ok({ result: 'success' }); }
    // فيرموير القناع (G5/MC888): صيغة القائمة { lte_band } ترجع [2]
    if (method === 'nwinfo_set_lte_ext_band') { if (!p.lte_band_mask) return res([{ jsonrpc: '2.0', id: 1, result: [2] }]); lteMask = 'ext:' + p.lte_band_mask; return ok({ result: 'success' }); }
    if (method === 'get_wwandst' && opts.noStats) return denied();
    if (method === 'router_get_user_list_num') return ok({ access_total_num: 1 });
    if (method === 'router_wireless_access_list') return ok({ wireless_access_list_info: [{ mac_address: 'aa:bb:cc:00:11:22', ip_address: '192.168.0.9', hostname: 'x' }] });
    if (flaky > 0) { flaky--; return denied(); }
    if (method === 'nwinfo_set_netselect') { netSelect = p.net_select; return ok({ result: 'success' }); }
    return ok({});
  };
  return { log, mode: () => netSelect, lte: () => lteMask, expire: () => good.clear() };
}

const { ZteNgDriver } = require('../src/drivers/zteng/index');

test('MU5250: كلمة غلط (result=1 مع جلسة) ← رسالة دخول، بدون أوامر كتابة', async () => {
  const r = router();
  const d = new ZteNgDriver();
  await d.login('192.168.0.1', 'admin', 'wrong-pass');
  await assert.rejects((d as any).write('zte_nwinfo_api', 'nwinfo_set_netselect', { net_select: 'Only_LTE' }) as Promise<unknown>,
    (e: any) => /رفض الدخول/.test(e.message) && /رمز 1/.test(e.message));
  assert.equal(r.log.filter(x => x.endsWith('nwinfo_set_netselect')).length, 0);
});

test('MU5250: كلمة غلط ← المحاولة الثانية بالخلفية ما ترسل دخول', async () => {
  const r = router();
  const d = new ZteNgDriver();
  await d.login('192.168.0.2', 'admin', 'wrong-pass');
  await assert.rejects((d as any).write('zte_nwinfo_api', 'nwinfo_set_netselect', { net_select: 'Only_LTE' }) as Promise<unknown>);
  const n = r.log.filter(x => x.endsWith('web_login')).length;
  await assert.rejects((d as any).write('zte_nwinfo_api', 'nwinfo_set_netselect', { net_select: 'Only_LTE' }) as Promise<unknown>);
  assert.equal(r.log.filter(x => x.endsWith('web_login')).length, n);
});

test('MU5250: Access denied عابر ← نعيد بنفس الجلسة وينجح', async () => {
  const r = router({ flaky: 3 });
  const d = new ZteNgDriver();
  await d.login('192.168.0.3', 'admin', PW);
  await (d as any).write('zte_nwinfo_api', 'nwinfo_set_netselect', { net_select: 'Only_LTE' });
  assert.equal(r.mode(), 'Only_LTE');
});

test('MU5250: الكلمة الصحيحة ← الكتابة تنجح من أول مرة', async () => {
  const r = router();
  const d = new ZteNgDriver();
  await d.login('192.168.0.4', 'admin', PW);
  await (d as any).write('zte_nwinfo_api', 'nwinfo_set_netselect', { net_select: 'Only_LTE' });
  assert.equal(r.mode(), 'Only_LTE');
  assert.equal(r.log.filter(x => x.endsWith('web_login')).length, 1);
});

test('MU5250 ملفه لحاله وغير مؤكد ← كرت FULL يطلع (U60 Pro يبقى مؤكد)', () => {
  const { identifyZte, MODELS } = require('../src/drivers/models');
  const { fullDumpEligible } = require('../src/services/fullDumpRule');
  const mu = identifyZte('BD_MU5250V1.0.0B05');
  assert.equal(mu.id, 'mu5250');
  assert.equal(fullDumpEligible('zte-ng', mu, 'huawei'), true);
  assert.equal(identifyZte('U60Pro_V1.0').id, 'u60-pro');
  assert.equal(fullDumpEligible('zte-ng', MODELS.u60Pro, 'huawei'), false);
});

test('zte-ng يطلب صفحات الشبكة (lte_ext_band) في FULL', () => {
  const pages: string[] = new ZteNgDriver().afterLoginPages();
  assert.ok(pages.includes('/js/auth/network/net_select.js'));
  assert.ok(pages.includes('/tmpl/auth/adm/developer_options.html'));
  assert.equal(typeof new ZteNgDriver().prepareAfterLogin, 'function');
});

test('MU5250: الكتابة تحتاج web_http_enstr_set بعد الدخول (مثل he() في صفحة الراوتر)', async () => {
  const r = router({ enstr: true });
  const d = new ZteNgDriver();
  await d.login('192.168.0.5', 'admin', PW);
  await (d as any).write('zte_nwinfo_api', 'nwinfo_set_netselect', { net_select: 'Only_5G' });
  assert.equal(r.mode(), 'Only_5G');
  assert.ok(r.log.indexOf('zwrt_web.web_http_enstr_set') < r.log.indexOf('zte_nwinfo_api.nwinfo_set_netselect'));
});

test('zte-ng: قبل سحب صفحات بعد الدخول ندخل (كوكي الجلسة) — مرة وحدة بس', async () => {
  const r = router();
  const d = new ZteNgDriver();
  await d.login('192.168.0.6', 'admin', PW);
  await d.prepareAfterLogin();
  await d.prepareAfterLogin();
  assert.equal(r.log.filter(x => x.endsWith('web_login')).length, 1);
});

test('فيرموير القناع: gwl_bandlock مرفوض ← lte_ext_band (القائمة [2]) ← قناع 0x hex، ومرة ثانية مباشرة', async () => {
  const r = router({ ext: true });
  const d = new ZteNgDriver();
  await d.login('192.168.0.7', 'admin', PW);
  await (d as any).lteLock([1, 3]);
  assert.equal(r.lte(), 'ext:0x0000000000000005');
  const n = r.log.filter(x => x.endsWith('gwl_bandlock')).length;
  await (d as any).lteLock([3]);
  assert.equal(r.lte(), 'ext:0x0000000000000004');
  assert.equal(r.log.filter(x => x.endsWith('gwl_bandlock')).length, n);   // ما نعيد gwl
});

test('U60 Pro: gwl_bandlock يمشي ← نفس القديم (عشري) وما نلمس ext', async () => {
  const r = router();
  const d = new ZteNgDriver();
  await d.login('192.168.0.8', 'admin', PW);
  await (d as any).lteLock([1, 3]);
  assert.equal(r.lte(), 'dec:5');
  assert.equal(r.log.filter(x => x.endsWith('lte_ext_band')).length, 0);
});

test('أندرويد: ProtocolException مرة على POST /ubus/ ← نعيد مرة وحدة (كان: «تعذر الاتصال» وقت الإضافة)', async () => {
  const r = router();
  const f0 = (globalThis as any).fetch;
  let failed = 0;
  (globalThis as any).fetch = async (u: string, init?: any) => {
    if (!failed && /nwinfo_get_netinfo/.test(String(init?.body))) { failed++; throw new Error('fetch failed: java.net.ProtocolException'); }
    return f0(u, init);
  };
  const d = new ZteNgDriver();
  assert.equal(await d.detect('192.168.0.9'), true);
  assert.equal(failed, 1);
  assert.ok(r.log.length >= 1);
});

/** راوتر يرد على web_login بردود جاهزة (الخانات من add-error ١١ ديسمبر) */
function scripted(info: any, replies: any[]) {
  let n = 0;
  (globalThis as any).fetch = async (_u: string, init?: any) => {
    const [{ params: [, , method] }] = JSON.parse(String(init.body));
    const res = (o: unknown) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => [{ result: [0, o] }], text: async () => '' } as any);
    await new Promise(r => setTimeout(r, 3));
    if (method === 'web_login_info') return res({ zte_web_sault: SALT, ...info });
    if (method === 'web_login') { const x = replies[Math.min(n++, replies.length - 1)]; if (x instanceof Error) throw x; return res(x); }
    return res({});
  };
  return () => n;
}

test('ZTE ng: القفل والانقطاع ما يحفظون الكلمة «مرفوضة»', async () => {
  const good = { result: 0, ubus_rpc_session: 'a'.repeat(32) };
  const n = scripted({}, [{ result: 2, msg: '', login_fail_lock_lefttime: 240 }, new Error('timeout'), good]);
  const d = new ZteNgDriver(); await d.login('192.168.0.41', 'admin', PW);
  await assert.rejects((d as any).doLogin(), /قافل الدخول.*4 دقيقة/);
  await assert.rejects((d as any).doLogin(), /ما رد على الدخول/);
  await (d as any).doLogin();
  assert.equal(n(), 3);
});

test('ZTE ng: مقفول من web_login_info ← ما نرسل محاولة', async () => {
  const n = scripted({ login_fail_num: 0, login_fail_lock_lefttime: 120 }, [{ result: 1 }]);
  const d = new ZteNgDriver(); await d.login('192.168.0.42', 'admin', PW);
  await assert.rejects((d as any).doLogin(true), /قافل الدخول.*2 دقيقة/);
  assert.equal(n(), 0);
});

test('ZTE ng: نسختين بنفس اللحظة بكلمة غلط ← محاولة وحدة بس، وعدد الباقي يطلع', async () => {
  const n = scripted({ login_fail_num: 5, login_fail_lock_lefttime: 0 }, [{ result: 1, msg: '', login_fail_num: 4 }]);
  const a = new ZteNgDriver(), b = new ZteNgDriver();
  await a.login('192.168.0.43', 'admin', 'wrong'); await b.login('192.168.0.43', 'admin', 'wrong');
  const r = await Promise.allSettled([(a as any).doLogin(true), (b as any).doLogin(true), (a as any).doLogin(true)]);
  assert.ok(r.every(x => x.status === 'rejected' && /باقي 4 محاولات/.test(String(x.reason))));
  assert.equal(n(), 1);
  await assert.rejects((a as any).doLogin(), /رفضها الراوتر قبل/);
  assert.equal(n(), 1);
});

test('الأجهزة المتصلة: الجلسة انتهت ← دخول واحد ويكمّل', async () => {
  const r = router();
  const d = new ZteNgDriver();
  const n = () => r.log.filter(x => x.endsWith('web_login')).length;
  await d.login('192.168.0.61', 'admin', PW);
  assert.equal((await d.getDevices()).length, 1);
  assert.equal(n(), 1);
  r.expire();
  assert.equal((await d.getDevices()).length, 1);
  assert.equal(n(), 2);
  // طردنا جهاز ثاني مباشرة ← ما نتطارد معه
  r.expire();
  await assert.rejects(d.getDevices());
  assert.equal(n(), 2);
});

test('استهلاك البيانات مرفوض حتى بعد الدخول ← ما ندخل مع كل قراءة', async () => {
  const r = router({ noStats: true });
  for (let i = 0; i < 4; i++) {
    const d = new ZteNgDriver();
    await d.login('192.168.0.62', 'admin', PW);
    await assert.rejects(d.getTraffic());
  }
  assert.equal(r.log.filter(x => x.endsWith('web_login')).length, 1);
});
