/** أعطال OutOfMemoryError في 1.1.6 (قوقل بلاي، ٢٦ ديسمبر): كل تنزيل للقياس لازم يتحرر من الذاكرة الأصلية بأندرويد */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
const { afterEach } = require('node:test');
const drain = require('../src/utils/drain');
const nrprobe = require('../src/utils/nrprobe');
const live = require('../src/utils/speedLive');
const G = globalThis as any;
const realFetch = G.fetch;

/** مخزن أصلي وهمي: كل رد يحجز مكانه لين close() */
let held = 0, peak = 0, sizes: number[] = [];
class FakeXhr {
  readyState = 0; responseType = ''; upload = {}; url = ''; aborted = false; closed = false; hang = false;
  onload: any; onerror: any; ontimeout: any; onprogress: any; onreadystatechange: any; response: any;
  static delay = 3; static hangAll = false; static fail = false;
  open(_m: string, u: string) { this.url = u; }
  setRequestHeader() {}
  abort() { this.aborted = true; }
  send() {
    if (FakeXhr.hangAll) return;
    setTimeout(() => {
      if (this.aborted) return;
      if (FakeXhr.fail) { this.onerror?.(); return; }
      this.readyState = 4; this.onreadystatechange?.();
      const size = Number(this.url.match(/bytes=(\d+)/)?.[1] ?? 0);
      sizes.push(size); held += size; peak = Math.max(peak, held);
      this.response = { size, close: () => { assert.equal(this.closed, false); this.closed = true; held -= size; } };
      this.onprogress?.({ loaded: Math.floor(size / 2) });
      this.onload?.();
    }, FakeXhr.delay);
  }
}
const android = () => {
  held = 0; peak = 0; sizes = []; FakeXhr.hangAll = false; FakeXhr.fail = false;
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
