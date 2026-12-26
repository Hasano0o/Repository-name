/**
 * شكوى عضو (٢٦ ديسمبر): بعد تغيير التردد الراوتر يرجع ويشتغل والتطبيق لسا «ننتظر».
 * السجل nsacombo-1226-161245: ZTE ما يرد ← سلسلة دخول كاملة، كل طلب ٨ث = ٥٥ث ضايعة.
 * ساعة وهمية: الراوتر يسكت مدة معيّنة ونقيس كم يتأخر التطبيق بعد ما يرجع.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
declare const process: any;
const Module = require('module');
const origLoad = Module._load;
let driver: any = null;
const T: any = new Proxy({}, { get: () => () => T });
const url0 = 'http://192.168.0.1/';
const stubs: Record<string, unknown> = {
  'react-native': { Alert: { alert() {} }, Platform: { OS: 'android' } },
  '@react-native-async-storage/async-storage': { __esModule: true, default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } },
  '../store/sessions': {
    withSession: async (_r: unknown, fn: (d: unknown) => unknown) => fn(driver),
    withSessionPatient: async (_r: unknown, fn: (d: unknown) => unknown) => fn(driver),
    withRouterLock: async (_r: unknown, fn: (op: unknown) => unknown) => fn({}),
    dropSession() {}, isRouterBusyAnywhere: async () => false,
    reachable: async (_h: string, ms: number) => { try { await require('../src/drivers/http').http(url0, {}, ms); return true; } catch { return false; } },
  },
  '../services/errors': { reportError() {}, reportStat() {} },
  '../store/baseline': { getBaseline: async () => null },
  '../drivers/registry': { driverById: () => driver },
  './nrprobe': { trafficBurst: async () => 0 },
  './signal': { isNoService: () => false },
  '../ui/Progress': { progress: { start: () => T, none: T } },
};
Module._load = function (req: string, ...rest: unknown[]) {
  if (req in stubs) return stubs[req];
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;

/** ساعة وهمية: تقفز لأقرب مؤقّت لما ما يبقى شغل */
const realSetTimeout = setTimeout, realClear = clearTimeout, realNow = Date.now;
async function virtual<X>(fn: () => Promise<X>): Promise<X> {
  let now = 1_800_000_000_000, id = 1;
  const q = new Map<number, { at: number; f: () => void }>();
  (globalThis as any).setTimeout = (f: any, ms = 0) => { q.set(id, { at: now + ms, f }); return id++; };
  (globalThis as any).clearTimeout = (i: any) => { q.delete(i); };
  Date.now = () => now;
  try {
    let done = false;
    const p = fn().finally(() => { done = true; });
    p.catch(() => {});
    while (!done) {
      for (let i = 0; i < 5; i++) await new Promise<void>(r => setImmediate(() => r()));
      if (done) break;
      const nx = [...q.entries()].sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
      if (!nx) continue;
      q.delete(nx[0]); now = Math.max(now, nx[1].at); nx[1].f();
    }
    return await p;
  } finally { (globalThis as any).setTimeout = realSetTimeout; (globalThis as any).clearTimeout = realClear; Date.now = realNow; }
}

/** راوتر يسكت (بدون أي رد — الطلب يعلق لين مهلته) بين from وto */
function router(from: number, to: number) {
  const t0 = Date.now();
  const s = { reqs: 0, inside: true };
  const st: Record<string, string> = { wa_inner_version: 'BD_SASTCMC801AV1.0.0B15', LD: 'AB', RD: 'r', psw_fail_num_str: '5', login_lock_time: '-1', network_type: 'LTE', modem_main_state: 'modem_init_complete', net_select: 'WL_AND_5G', lte_rsrp: '-88', lte_pci: '17' };
  const res = (t: string) => ({ ok: true, status: 200, url: url0, headers: { get: () => null }, text: async () => t, json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) } as any);
  (globalThis as any).fetch = (url: string, init?: any) => {
    s.reqs++;
    const at = Date.now() - t0;
    if (at >= from && at < to) {
      s.inside = false;
      return new Promise((_r, rej) => init?.signal?.addEventListener('abort', () => rej(Object.assign(new Error('x'), { name: 'AbortError' }))));
    }
    const u = new URL(url);
    if (u.pathname.endsWith('goform_set_cmd_process')) {
      if (/goformId=LOGIN(&|$)/.test(String(init?.body))) { s.inside = true; return Promise.resolve(res('{"result":"0"}')); }
      return Promise.resolve(res('{"result":"success"}'));
    }
    const o: Record<string, string> = {};
    for (const k of (u.searchParams.get('cmd') ?? '').split(',')) o[k] = k === 'loginfo' ? (s.inside ? 'ok' : '') : st[k] ?? '';
    return Promise.resolve(res(JSON.stringify(o)));
  };
  return s;
}
const make = () => { const d = new (require('../src/drivers/zte/index').ZteDriver)(); d.host = '192.168.0.1'; d.password = 'pw'; return d; };
const R = { id: 'r1', driverId: 'zte', host: '192.168.0.1', name: 'ZTE' };

test('انقطع وقت الانتظار ← نكمّل خلال ١٢ث من رجوعه', async () => {
  const { waitOnline } = require('../src/utils/safeLock');
  for (const down of [20_000, 60_000]) {
    const late = await virtual(async () => {
      driver = make(); router(1000, 1000 + down);
      const t = Date.now();
      assert.equal(await waitOnline(R, 45_000, () => false), true);
      return Date.now() - t - 1000 - down;
    });
    assert.ok(late <= 12000, `تأخر ${late}ms بعد رجوع الراوتر (${down})`);
  }
});

test('إعادة تشغيل (rebootAndWait): نكمّل خلال ٦ث من رجوع الراوتر', async () => {
  for (const up of [40_000, 71_000, 95_000]) {
    const late = await virtual(async () => {
      const d = make(); router(3000, up);
      const t = Date.now();
      await d.rebootAndWait();
      return Date.now() - t - up;
    });
    assert.ok(late <= 6000, `تأخر ${late}ms بعد رجوع الراوتر (${up})`);
  }
});

test('الراوتر ما يرد أبداً ← الدخول يوقف بدري وبدون أي LOGIN', async () => {
  await virtual(async () => {
    const d = make(); const r = router(0, 1e12);
    await assert.rejects(d.login('192.168.0.1', 'admin', 'pw'), /ما رد|تعذر الاتصال/);
    assert.equal(r.reqs, 1);
  });
});

test('الراوتر ما رجع أبداً ← ننتظر نفس الحد الأعلى ونرجّع false (المهلة ما نقصت)', async () => {
  const { waitOnline, LAN_GRACE_MS } = require('../src/utils/safeLock');
  const took = await virtual(async () => {
    driver = make(); router(0, 1e12);
    const t = Date.now();
    assert.equal(await waitOnline(R, 45_000, () => false), false);
    return Date.now() - t;
  });
  assert.ok(took >= 45_000 + LAN_GRACE_MS, String(took));
});

/** جهاز ثاني على 192.168.0.1: أي GET صفحة HTML، وPOST ‏404 (نفس سجل cell-1226-215256) — لين backAt */
function foreignUntil(backAt: number) {
  const s = router(-1, -1);
  const zte = (globalThis as any).fetch;
  const t0 = Date.now();
  (globalThis as any).fetch = (url: string, init?: any) => {
    if (Date.now() - t0 >= backAt) return zte(url, init);
    const post = init?.method === 'POST';
    return Promise.resolve({ ok: !post, status: post ? 404 : 200, url: url0, headers: { get: () => null }, text: async () => (post ? '' : '<!DOCTYPE html><html></html>'), json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) } as any);
  };
  return s;
}

test('الجوال على واي فاي ثاني ← ينتبه فوراً، ويكمّل لما يرجع', async () => {
  const { waitOnline } = require('../src/utils/safeLock');
  await virtual(async () => {
    driver = make(); foreignUntil(50_000);
    const t = Date.now(); let told = -1; const out: any = {};
    assert.equal(await waitOnline(R, 45_000, () => false, (f?: boolean) => { if (f) told = Date.now() - t; }, undefined, out), true);
    assert.ok(told >= 0 && told <= 4000, `انتبه بعد ${told}ms`);
    assert.ok(Date.now() - t <= 56_000);
  });
});

test('الجوال ما رجع لشبكته ← نوقف بعد دقيقة سماح (مو ٥ دقايق)، وrebootAndWait يطلع بدري', async () => {
  const { waitOnline, FOREIGN_GRACE_MS } = require('../src/utils/safeLock');
  await virtual(async () => {
    driver = make(); foreignUntil(1e12);
    let t = Date.now(); const out: any = {};
    assert.equal(await waitOnline(R, 45_000, () => false, undefined, undefined, out), false);
    assert.equal(out.foreign, true);
    assert.ok(Date.now() - t <= 45_000 + FOREIGN_GRACE_MS + 5000);
    t = Date.now();
    await driver.rebootAndWait();
    assert.ok(Date.now() - t <= 45_000, String(Date.now() - t));
  });
});

test('safeApply والجوال على شبكة ثانية ← رسالة واضحة، ولا أمر إرجاع على الجهاز الغلط، والإعداد محفوظ', async () => {
  const pend = require('../src/store/pendingRestore');
  const { safeApply } = require('../src/utils/safeLock');
  const AS = stubs['@react-native-async-storage/async-storage'] as any; const m = new Map<string, string>();
  AS.default.getItem = async (k: string) => m.get(k) ?? null; AS.default.setItem = async (k: string, v: string) => { m.set(k, v); }; AS.default.removeItem = async (k: string) => { m.delete(k); };
  let away = false, restores = 0;
  driver = {
    id: 'zte', readLockState: async () => ({ driver: 'zte', at: 1, summary: 'x', data: { a: '1' } }),
    restoreLockState: async () => { restores++; }, setBand: async () => { away = true; },
    getSignal: async () => { if (away) throw Object.assign(new Error('الراوتر ما رد — غالباً جوالك انتقل لواي فاي ثاني.'), { foreign: true }); return { rsrp: -88, sinr: 10, band: 'B3' }; },
  };
  (globalThis as any).fetch = async () => ({ ok: true, status: 200, url: url0, text: async () => '', json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) });
  await virtual(async () => {
    await assert.rejects(safeApply({ r: R, key: 'k', label: 'L', apply: (d: any) => d.setBand([3]), revert: async () => {} }), /واي فاي ثاني/);
  });
  assert.equal(restores, 0);
  assert.ok(await pend.getPending('r1'), 'الإعداد لازم يبقى محفوظ');
});
