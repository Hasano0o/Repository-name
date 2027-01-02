/** نافذة «قفل الخلية» — ٢ يناير ٢٠٢٧ */
import { test } from 'node:test';
import assert from 'node:assert/strict';

declare const require: any;
const Module = require('module');
const orig = Module._load;
Module._load = function (q: string, ...a: unknown[]) {
  if (q === 'react-native') return { Platform: { OS: 'ios', select: (o: any) => o.ios ?? o.default }, Appearance: { getColorScheme: () => 'light' } };
  if (q === '@react-native-async-storage/async-storage') return { __esModule: true, default: { getItem: async () => null, setItem: async () => {} } };
  if (/ui\/theme$/.test(q)) return { isDark: false };
  return orig.call(this, q, ...a);
};
const { pickRows, pickTip, cellLockOpts } = require('../src/utils/cellPick') as typeof import('../src/utils/cellPick');

// أرقام H158 من فيديو حسن: B1 أساسي، B20 أقوى بس 10MHz، B3 مدموج
const cells: any[] = [
  { kind: 'serving', tech: 'LTE', band: 1, pci: '308', arfcn: '124', rsrp: -80, rsrq: -5, sinr: 27 },
  { kind: 'secondary', tech: 'LTE', band: 20, pci: '308', arfcn: '6300', rsrp: -69, rsrq: -6 },
  { kind: 'secondary', tech: 'LTE', band: 3, pci: '308', arfcn: '1650', rsrp: -81, rsrq: -9 },
  { kind: 'neighbor', tech: 'LTE', band: 3, pci: '412', arfcn: '1650', rsrp: -118, rsrq: -17, sinr: -4 },
  { kind: 'neighbor', tech: 'NR', band: 41, pci: '454', arfcn: '528990', rsrp: -122, rsrq: -14, sinr: -1 },
];
const ca: any[] = [
  { tech: 'LTE', band: 1, role: 'PCC', arfcn: '124', pci: '308', bandwidth: 15 },
  { tech: 'LTE', band: 20, role: 'SCC', arfcn: '6300', pci: '308', bandwidth: 10 },
  { tech: 'LTE', band: 3, role: 'SCC', arfcn: '1650', pci: '308', bandwidth: 20 },
];
const tags = (r: any[]) => Object.fromEntries(r.map(x => [`${x.band}/${x.pci}`, x.tag]));

test('الأقوى إشارة وقناته ضيقة ما يصير «الأنسب»، والضعيفة تنقال ضعيفة', () => {
  const r = pickRows('LTE', cells, ca, [], [], []);
  assert.deepEqual(tags(r), { '1/308': 'best', '20/308': 'slow', '3/308': 'ok', '3/412': 'weak' });
  assert.equal(r[0].kind, 'serving');
  assert.equal(r.find((x: any) => x.band === 3)!.bw, 20);
  assert.equal(r.find((x: any) => x.pci === '412')!.bw, undefined, 'المجاورة ما نعرف عرضها');
  assert.equal(r.filter((x: any) => x.tag === 'best').length, 1);
});
test('5G لحاله، وما فيه «أنسب» لو كلها ضعيفة', () => {
  assert.deepEqual(tags(pickRows('NR', cells, ca, [], [], [])), { '41/454': 'weak' });
});
test('المقفلة أول القائمة وما نعرض «أنسب» معها، واللي فشلت تنعلّم', () => {
  const r = pickRows('LTE', cells, ca, [], [{ tech: 'LTE', pci: '308', arfcn: '1650' }], [{ key: 'cell:LTE:412:1650', verdict: 'noconn' }]);
  assert.equal(r[0].band, 3);
  assert.deepEqual(tags(r), { '3/308': 'locked', '1/308': 'current', '20/308': 'slow', '3/412': 'failed' });
});
test('خلية بدون قناة: نقدّرها من اللي شفناه، وبدون تقدير ما تطلع', () => {
  const c: any[] = [{ kind: 'neighbor', tech: 'LTE', pci: '77', rsrp: -95 }];
  assert.equal(pickRows('LTE', c, [], [], [], []).length, 0);
  const r = pickRows('LTE', c, [], [{ tech: 'LTE', pci: '77', arfcn: '1650', lastSeen: 1 }], [], []);
  assert.equal(r[0].guess, true); assert.equal(r[0].band, 3);
});
test('كل وسم له نصيحة', () => {
  for (const r of pickRows('LTE', cells, ca, [], [], [])) assert.ok(pickTip(r).length > 10);
});
test('الإرجاع يرجّع التثبيت السابق على نفس النوع بس', async () => {
  const log: any[] = [];
  const d: any = { lockCell: async (t: any) => log.push(['lock', t.tech, t.pci]), unlockCell: async (t: any) => log.push(['un', t]) };
  const t = { tech: 'LTE' as const, band: 3, arfcn: '1650', pci: '308' };
  const o = cellLockOpts(t, [{ tech: 'LTE', pci: '9', arfcn: '100' }, { tech: 'NR', pci: '5' }]);
  assert.equal(o.key, 'cell:LTE:308:1650');
  await o.apply(d); await o.revert(d);
  await cellLockOpts(t, [{ tech: 'NR', pci: '5' }]).revert(d);
  assert.deepEqual(log, [['lock', 'LTE', '308'], ['lock', 'LTE', '9'], ['un', 'LTE']]);
});
