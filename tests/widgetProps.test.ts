/** ويدجتات «إشارة راوترك» */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widgetProps, widgetChanged, widgetBands, clockAr, barPos, splitBands, shortBand, dropNulls } from '../src/utils/widgetProps';

const O = { id: 'r1', name: 'راوتر البيت', carrier: 'Mobily' };

test('الساعة بالعربي ١٢ ساعة والمؤشر محصور', () => {
  assert.equal(clockAr(new Date(2026, 11, 5, 15, 7)), '3:07 م');
  assert.equal(clockAr(new Date(2026, 11, 5, 0, 30)), '12:30 ص');
  assert.equal(barPos(-130), 0);
  assert.equal(barPos(-60), 1);
  assert.equal(barPos(-95), 0.5);
});

test('4G و5G: كل وحدة بطاقتها، والحكم نفس صفحة الراوتر', () => {
  const p = widgetProps({ band: '20', rsrp: -92, sinr: 9, rsrq: -11, nrBand: '78', nrRsrp: -85, nrSinr: 14, nrRsrq: -10 }, O, new Date(2026, 11, 5, 17, 5))!;
  assert.equal(p.tech, '4G / 5G');
  assert.equal(p.rsrp, '-92');
  assert.equal(p.verdict, 'إشارة متوسطة');
  assert.deepEqual([p.r4!.band, p.r4!.sinr, p.r4!.rsrq], ['B20', 9, -11]);
  assert.deepEqual([p.r5!.band, p.r5!.rsrp, p.r5!.rsrq], ['n78', -85, -10]);
  assert.equal(p.at, '5:05 م');
});

test('4G بس: بطاقة 5G فاضية، وبدون قراءة ما نكتب شي', () => {
  const p = widgetProps({ band: '20', rsrp: -92 }, O, new Date())!;
  assert.equal(p.tech, '4G');
  assert.equal(p.r5, null);
  assert.equal(widgetProps({ rsrp: 0 }, O, new Date()), null);
});

test('الشرائح: الأساسي ثم الثانوي ثم 5G — ٣ بالكثير', () => {
  const b = widgetBands({ band: '20', rsrp: -90 }, [
    { tech: 'NR', band: 78, role: 'SCC' }, { tech: 'LTE', band: 3, role: 'SCC' }, { tech: 'LTE', band: 20, role: 'PCC' }, { tech: 'LTE', band: 1, role: 'SCC' },
  ]);
  assert.deepEqual(b.map(x => `${x.label}:${x.kind}`), ['B20:p', 'B3:s', 'B1:s']);
  assert.deepEqual(widgetBands({ band: '3', rsrp: -90, nrBand: '78', nrRsrp: -80 }).map(x => x.label), ['B3', 'n78']);
});

test('ما نكتب كل ثانية: بس لو تغيّر شي أو مرّت ١٠ دقايق', () => {
  const a = widgetProps({ band: '3', rsrp: -85 }, O, new Date())!;
  const b = { ...a, at: '9:06 ص' };
  assert.equal(widgetChanged(a, b, 0, 60_000), false);
  assert.equal(widgetChanged(a, { ...b, r4: { ...b.r4!, rsrp: -86 } }, 0, 60_000), true);
  assert.equal(widgetChanged(a, b, 0, 11 * 60_000), true);
  assert.equal(widgetChanged(null, b, 0, 0), true);
});

test('دمج هواوي الطويل يصير ترددات قصيرة (صورة حسن ٥ ديسمبر)', () => {
  const raw = '15MHz@124(B1) + 10MHz@6300(B20) + 20MHz@1650(B3)';
  assert.deepEqual(splitBands(raw), { bands: ['B1', 'B20', 'B3'], mhz: 45 });
  assert.equal(shortBand(raw), 'B1 + B20 + B3');
  assert.equal(shortBand('B1'), 'B1');
  assert.equal(shortBand('n78'), 'n78');
  const p = widgetProps({ band: raw, rsrp: -93, sinr: 22, rsrq: -9 }, O, new Date())!;
  assert.equal(p.r4!.band, 'B1 + B20 + B3');
  assert.deepEqual(p.bands.map(x => `${x.label}:${x.kind}`), ['B1:p', 'B20:s', 'B3:s']);
  assert.equal(p.sub, 'دمج 3 · 45MHz');
  const one = widgetProps({ band: '3', rsrp: -85 }, O, new Date())!;
  assert.equal(one.r4!.band, 'B3');
  assert.equal(one.sub, '');
});

test('dropNulls: ويدجت الآيفون ما يوصله null (٧ ديسمبر — كان أسود)', () => {
  const o = dropNulls({ a: 1, b: null, c: { d: null, e: 'x', f: NaN }, g: [1, null, { h: null }], r5: null } as any);
  assert.deepEqual(o, { a: 1, c: { e: 'x' }, g: [1, {}] });
  assert.ok(!JSON.stringify(o).includes('null'));
});
