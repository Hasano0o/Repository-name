/** أعطال OutOfMemoryError في 1.1.6 (قوقل بلاي، ٢٦ ديسمبر): كل تنزيل للقياس لازم يتحرر من الذاكرة الأصلية بأندرويد */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
const { afterEach } = require('node:test');
const drain = require('../src/utils/drain');
const nrprobe = require('../src/utils/nrprobe');
const live = require('../src/utils/speedLive');
const speedtest = require('../src/utils/speedtest');
const G = globalThis as any;
const realFetch = G.fetch;

/** مخزن أصلي وهمي: كل رد يحجز مكانه لين close() */
let held = 0, peak = 0, sizes: number[] = [], ups: number[] = [];
class FakeXhr {
  readyState = 0; responseType = ''; upload = {}; url = ''; aborted = false; closed = false; hang = false;
  onload: any; onerror: any; ontimeout: any; onprogress: any; onreadystatechange: any; response: any;
  method = '';
  static delay = 3; static hangAll = false; static fail = false;
  open(m: string, u: string) { this.method = m; this.url = u; }
  setRequestHeader() {}
  abort() { this.aborted = true; }
  send(b?: string) {
    if (b) ups.push(b.length);
    if (FakeXhr.hangAll) return;
    setTimeout(() => {
      if (this.aborted) return;
      if (FakeXhr.fail) { this.onerror?.(); return; }
      this.readyState = 4; this.onreadystatechange?.();
      if (this.method === 'POST') { this.response = ''; this.onload?.(); return; }
      const size = Number(this.url.match(/bytes=(\d+)/)?.[1] ?? 0);
      sizes.push(size); held += size; peak = Math.max(peak, held);
      this.response = { size, close: () => { assert.equal(this.closed, false); this.closed = true; held -= size; } };
      this.onprogress?.({ loaded: Math.floor(size / 2) });
      this.onload?.();
    }, FakeXhr.delay);
  }
}
const android = () => {
  held = 0; peak = 0; sizes = []; ups = []; FakeXhr.hangAll = false; FakeXhr.fail = false;
  G.XMLHttpRequest = FakeXhr; drain._setAndroid(true);
  G.fetch = () => { throw new Error('أندرويد ما يستخدم fetch للتنزيل'); };
};
afterEach(() => { drain._setAndroid(null); delete G.XMLHttpRequest; G.fetch = realFetch; });

test('أندرويد: يرجع الحجم ويحرر الذاكرة', async () => {
  android();
  assert.equal(await drain.drainGet('https://x/__down?bytes=5000000'), 5_000_000);
  assert.equal(held, 0);
});

test('أندرويد: الإلغاء والتعليق والخطأ كلها ترجع خطأ وما تعلّق', async () => {
  android(); FakeXhr.hangAll = true;
  const c = new AbortController();
  const p = drain.drainGet('https://x/__down?bytes=1', c.signal);
  setTimeout(() => c.abort(), 5);
  await assert.rejects(p, (e: any) => e.name === 'AbortError');
  await assert.rejects(drain.drainGet('https://x/__down?bytes=1', undefined, 10), (e: any) => e.name === 'AbortError');
  await assert.rejects(drain.drainGet('https://x/__down?bytes=1', c.signal), (e: any) => e.name === 'AbortError');
  FakeXhr.hangAll = false; FakeXhr.fail = true;
  await assert.rejects(drain.drainGet('https://x/__down?bytes=1'));
});

test('السقف: أندرويد ٥ ميقا، وغيره ما يتغير', () => {
  drain._setAndroid(true);
  assert.equal(drain.capChunk(20_000_000), 5_000_000);
  assert.equal(drain.capChunk(60_000), 60_000);
  drain._setAndroid(false);
  assert.equal(drain.capChunk(20_000_000), 20_000_000);
});

test('غير أندرويد: fetch مثل قبل ويقفل الـ blob', async () => {
  drain._setAndroid(false);
  let closed = 0;
  G.fetch = async () => ({ blob: async () => ({ size: 77, close: () => { closed++; } }) });
  assert.equal(await drain.drainGet('https://x'), 77);
  assert.equal(closed, 1);
});

test('غير أندرويد: الإلغاء بعد وصول الرد يوقف التنزيل', async () => {
  drain._setAndroid(false);
  G.fetch = async (_u: string, o: any) => ({
    blob: () => new Promise((_, rej) => o.signal.addEventListener('abort', () => rej(new Error('stop')))),
  });
  const c = new AbortController();
  setTimeout(() => c.abort(), 5);
  await assert.rejects(drain.drainGet('https://x', c.signal), /stop/);
});

test('تصحية 5G بأندرويد: توقف عند السقف وما يبقى شي في الذاكرة', async () => {
  android();
  const n = await nrprobe.trafficBurst(2000, 20_000_000);
  assert.ok(n >= 20_000_000 && n <= 30_000_000, `n=${n}`);
  assert.equal(held, 0);
  assert.ok(sizes.every(s => s === 5_000_000));
});

test('تصحية 5G بأندرويد: الراوتر ما يرد ← ترجع بالوقت', async () => {
  android(); FakeXhr.hangAll = true;
  const t0 = Date.now();
  assert.equal(await nrprobe.trafficBurst(300, 1_000_000), 0);
  assert.ok(Date.now() - t0 < 2000);
});

test('بطاقة السرعة: كل قطعة تتحرر (كانت تبقى لين يقفل التطبيق) والحساب من الحجم الكامل', async () => {
  for (const and of [true, false]) {
    android(); drain._setAndroid(and);
    const r = await live.quickDown(3000, 60_000_000);
    await new Promise(x => setTimeout(x, 30));
    assert.equal(held, 0);
    assert.ok(sizes.length >= 3);
    assert.ok(sizes.every(s => s === (and ? 8_000_000 : 25_000_000)));
    assert.ok(r.mb >= 60, `mb=${r.mb}`);
  }
});

test('الرفع بأندرويد: XHR مو fetch، ويرجع الحجم', async () => {
  android();
  assert.equal(await drain.pushUp('https://x/__up', '0'.repeat(1000)), 1000);
  assert.deepEqual(ups, [1000]);
  FakeXhr.fail = true;
  await assert.rejects(drain.pushUp('https://x/__up', '0'));
  FakeXhr.fail = false; FakeXhr.hangAll = true;
  await assert.rejects(drain.pushUp('https://x/__up', '0', undefined, 10), (e: any) => e.name === 'AbortError');
});

test('الرفع غير أندرويد: fetch مثل قبل', async () => {
  drain._setAndroid(false);
  let sent: any;
  G.fetch = async (_u: string, o: any) => { sent = o; return { text: async () => '' }; };
  assert.equal(await drain.pushUp('https://x/__up', 'abcd'), 4);
  assert.equal(sent.method, 'POST'); assert.equal(sent.body, 'abcd');
});

test('نصوص الرفع: أحجام مقرّبة تتكرر، والمحفوظ ما يتعدى سقفه', () => {
  const u = drain.upPayloads();
  assert.equal(u.size(10), 250_000);
  assert.equal(u.size(1_234_567), 1_000_000);
  assert.equal(u.size(2_000_000), 2_000_000);
  for (let n = 250_000; n <= 10_000_000; n += 123_457) {
    const z = u.size(n);
    assert.equal(u.get(z).length, z);
    assert.ok(u.held() <= 12_000_000, `held=${u.held()}`);
  }
});

test('اختبار السرعة كامل بأندرويد: قطع الرفع ما تتعدى ٢ ميقا والذاكرة ترجع صفر', async () => {
  android();
  G.fetch = async (_u: string, o: any) => {
    assert.ok(!o?.body, 'الرفع ما يستخدم fetch بأندرويد');
    return { ok: true, json: async () => ({}), text: async () => '' };
  };
  FakeXhr.delay = 40;
  try {
    const r = await speedtest.runSpeedTest();
    await new Promise(x => setTimeout(x, 100));
    assert.equal(held, 0);
    assert.ok(ups.length > 10);
    assert.ok(ups.every(n => n >= 250_000 && n <= 2_000_000 && n % 250_000 === 0), `max=${Math.max(...ups)}`);
    assert.equal(Math.max(...ups), 2_000_000);
    assert.ok(r.uploadMbps > 0 && r.downloadMbps > 0);
  } finally { FakeXhr.delay = 3; }
});

test('dropBody: أندرويد يقرا الرد المتروك مرة وحدة، وغيره ما يلمسه', async () => {
  let n = 0;
  const r = () => ({ bodyUsed: false, text: async () => { n++; throw new Error('x'); } });
  drain._setAndroid(true); drain.dropBody(r()); assert.equal(n, 1);
  drain.dropBody({ bodyUsed: true, text: async () => { n++; } }); assert.equal(n, 1);
  drain.dropBody(null); drain.dropBody({});
  drain._setAndroid(false); drain.dropBody(r()); assert.equal(n, 1);
});
