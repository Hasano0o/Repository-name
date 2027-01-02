/** هواوي — ٢ يناير ٢٠٢٧: القفل ينقبل والراوتر ينشغل عن قراءة التأكيد (050620) · فك 5G لحاله ينرفض -1 (050110) */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
declare const process: any;
const Module = require('module');
const origLoad = Module._load;
Module._load = function (req: string, ...rest: unknown[]) {
  if (req === 'react-native') return { Platform: { OS: 'android', select: (o: any) => o.android ?? o.default } };
  if (req === 'expo-crypto') return { getRandomBytes: (n: number) => Uint8Array.from(require('crypto').randomBytes(n)) };
  if (req === '@react-native-async-storage/async-storage') {
    const m = new Map<string, string>();
    return { default: { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); }, removeItem: async (k: string) => { m.delete(k); } } };
  }
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;
const realSet = setTimeout;
(globalThis as any).setTimeout = (fn: any, ms?: number) => realSet(fn, ms && ms >= 500 ? 1 : ms);

const { HuaweiDriver, HuaweiError } = require('../src/drivers/huawei/index');


const free = (n: string) => `<${n}><lock_mode>0</lock_mode><freq_infos></freq_infos><all_bands></all_bands></${n}>`;
const cell = (n: string, b: number, f: number, p: number) => `<${n}><lock_mode>2</lock_mode><freq_infos><freq_info><band>${b}</band><freq>${f}</freq><pci>${p}</pci></freq_info></freq_infos><all_bands>${b}</all_bands></${n}>`;
function fake(state: string, o: { busy?: number; err?: any; mode?: string } = {}) {
  const d = new HuaweiDriver(); const posts: string[] = []; let busy = 0;
  d.get = async (p: string) => {
    if (p === 'net/net-mode') return `<response><NetworkMode>${o.mode ?? '00'}</NetworkMode></response>`;
    if (p === 'ntwk/celllock') throw new HuaweiError('100002');
    if (busy > 0) { busy--; throw o.err ?? new Error('الراوتر ما رد'); }
    return `<response>${state}</response>`;
  };
  // الراوتر في وضع 00 يبي القسمين (رفض قسم واحد -1)
  d.post = async (_p: string, b: string) => {
    posts.push(b);
    if ((o.mode ?? '00') === '00' && !(b.includes('<lte_info>') && b.includes('<nr_info>'))) throw new HuaweiError('-1');
    state = b; busy = o.busy ?? 0; return '<response>OK</response>';
  };
  return { d, posts, now: () => state };
}
const T = { tech: 'LTE', band: 1, arfcn: '124', pci: '308' };

test('القفل انقبل والقراءة علّقت مرتين ← نعيد القراءة وينجح، والأمر مرة وحدة', async () => {
  const f = fake(free('lte_info') + free('nr_info'), { busy: 2 });
  await f.d.lockCell(T);
  assert.equal(f.posts.length, 1);
  assert.ok(f.now().includes('<pci>308</pci>'));
});
test('100006 (مشغول) بعد القفل ← نعيد القراءة', async () => {
  const f = fake(free('lte_info') + free('nr_info'), { busy: 1, err: new HuaweiError('100006') });
  await f.d.lockCell(T);
  assert.equal(f.posts.length, 1);
});
test('ما رد أبد ← خطأ (safeApply يرجّع) وبدون إعادة الأمر', async () => {
  const f = fake(free('lte_info') + free('nr_info'), { busy: 99 });
  await assert.rejects(f.d.lockCell(T), /ما قدرنا نتأكد/);
  assert.equal(f.posts.length, 1);
});
test('قفل القناة: نفس الصبر', async () => {
  const f = fake(free('lte_info') + free('nr_info'), { busy: 1 });
  await f.d.lockChannel({ tech: 'LTE', band: 1, arfcn: '124' }).catch((e: any) => assert.ok(!/ما قدرنا نتأكد/.test(e.message), e.message));
  assert.equal(f.posts.length, 1);
});
test('فك 5G: القسمين مع بعض وقفل 4G يبقى كما هو', async () => {
  const lte = cell('lte_info', 3, 1650, 308);
  const f = fake(lte + cell('nr_info', 41, 528996, 90));
  await f.d.unlockCell('NR');
  assert.equal(f.now(), lte + free('nr_info'));
});
test('فك 4G وقفل 5G يبقى', async () => {
  const nr = cell('nr_info', 41, 528996, 90);
  const f = fake(cell('lte_info', 3, 1650, 308) + nr);
  await f.d.unlockCell('LTE');
  assert.equal(f.now(), free('lte_info') + nr);
});
test('فك 4G على وضع 4G فقط ← قسم 4G بس', async () => {
  const f = fake(cell('lte_info', 3, 1650, 308), { mode: '03' });
  await f.d.unlockCell('LTE');
  assert.equal(f.posts[0], free('lte_info'));
});
test('ما انقرأ القفل وقت الفك ← ما نرسل شي', async () => {
  const f = fake('');
  f.d.get = async () => { throw new Error('الراوتر ما رد'); };
  await assert.rejects(f.d.unlockCell('NR'), (e: any) => e.noChange === true);
  assert.equal(f.posts.length, 0);
});
