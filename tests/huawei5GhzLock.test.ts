/** ٢ يناير ٢٠٢٧ (0102-104225): واي فاي 5GHz يغيب مع القفل — القفل انحفظ والتطبيق قال «رفض» ورجّعه */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
declare const process: any;
const Module = require('module');
const origLoad = Module._load;
Module._load = function (req: string, ...rest: unknown[]) {
  if (req === 'react-native') return { Platform: { OS: 'ios', select: (o: any) => o.ios ?? o.default } };
  if (req === 'expo-crypto') return { getRandomBytes: (n: number) => new Uint8Array(n) };
  if (req === '@react-native-async-storage/async-storage') return { default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } };
  if (/^@noble\//.test(req)) return origLoad.call(this, require.resolve(req, { paths: [process.cwd()] }), ...rest);
  return origLoad.call(this, req, ...rest);
};
(globalThis as any).__DEV__ = false;
const RT = setTimeout, RN = Date.now; let skew = 0;
(globalThis as any).setTimeout = (f: any, ms = 0) => RT(ms >= 500 ? () => { skew += ms; f(); } : f, ms >= 500 ? 0 : ms);
Date.now = () => RN() + skew;
const { HuaweiDriver, HuaweiError } = require('../src/drivers/huawei/index');

const free = '<lte_info><lock_mode>0</lock_mode></lte_info><nr_info><lock_mode>0</lock_mode></nr_info>';
/** الراوتر: كل أمر يقطع الواي فاي · reply: هل وصل الرد قبل الانقطاع · saves: هل حفظ */
function router(o: { reply?: boolean; saves?: boolean; reject?: string } = {}) {
  const st = { lock: free, net: '<NetworkMode>00</NetworkMode><LTEBand>80000</LTEBand><networkOption>2</networkOption>', up: true, posts: 0 };
  const mk = (defer = true) => {
    const d = new HuaweiDriver(); d.host = '192.168.8.1'; d.deferVerify = defer; d.lockFreq = true;
    d.answers = async () => st.up;
    d.get = async (p: string) => {
      if (!st.up) throw new Error('الراوتر ما رد');
      if (p === 'ntwk/celllock') throw new HuaweiError('100002');
      return `<response>${p === 'net/net-mode' ? st.net : st.lock}</response>`;
    };
    d.post = async (p: string, b: string) => {
      st.posts++;
      if (o.reject) throw new HuaweiError(o.reject);
      if (o.saves !== false) { if (p === 'net/lock-freq') st.lock = b; else for (const m of b.matchAll(/<(\w+)>([^<]*)<\/\1>/g)) st.net = st.net.replace(new RegExp(`<${m[1]}>[^<]*<`), `<${m[1]}>${m[2]}<`); }
      st.up = false;
      if (!o.reply) throw new Error('fetch failed');
      return '<response>OK</response>';
    };
    return d;
  };
  return { st, mk };
}
const ops: [string, (d: any) => Promise<void>][] = [
  ['خلية', d => d.lockCell({ tech: 'LTE', band: 8, arfcn: '3700', pci: '120' })],
  ['قناة', d => d.lockChannel({ tech: 'LTE', band: 8, arfcn: '3700' })],
  ['ترددات', d => d.setBand([3, 20])],
  ['وضع الشبكة', d => d.setNetworkMode('03')],
  ['نوع 5G', d => d.setNetStandard('sa')],
];
for (const [name, op] of ops) for (const reply of [false, true]) {
  test(`${name}: الواي فاي غاب (${reply ? 'بعد OK' : 'بدون رد'}) ← ما يرمي، أمر واحد، والتأكد بعد الرجوع`, async () => {
    const a = router({ reply });
    await op(a.mk());
    assert.equal(a.st.posts, 1);
    a.st.up = true;
    await a.mk().verifyLastWrite();
    const b = router({ reply, saves: false });
    await op(b.mk());
    await assert.rejects(b.mk().verifyLastWrite(), (e: any) => !e.mismatch, 'لسا غايب: مو دليل');
    b.st.up = true;
    await assert.rejects(b.mk().verifyLastWrite(), (e: any) => e.mismatch === true);
    await b.mk().verifyLastWrite();   // انمسح
  });
}
test('رفض صريح من الراوتر ← يرمي مثل قبل وما نأجّل', async () => {
  for (const [, op] of ops) {
    const a = router({ reject: '100005' });
    await assert.rejects(op(a.mk()));
    await a.mk().verifyLastWrite();
  }
});
test('بدون safeApply ← يرمي مثل قبل', async () => {
  for (const [, op] of ops) await assert.rejects(op(router().mk(false)));
});
test('getCaRaw: بدون رقم خلية ولا هوية', async () => {
  const d = new HuaweiDriver();
  d.get = async (p: string) => { if (p === 'device/seccellinfo') throw new HuaweiError('100002'); return '<response><pci>84</pci><cell_id>99887766</cell_id><scc_x>1</scc_x><band>20MHz@1650(B3) + 10MHz@6300(B20)</band></response>'; };
  const r = await d.getCaRaw();
  assert.equal(r.sec, 'err 100002'); assert.equal(r.fields, 'scc_x'); assert.ok(!JSON.stringify(r).includes('99887766'));
});
