/** ويدجت الأندرويد «مرسوم من التطبيق» — حسن ٥ ديسمبر: تعديل التصميم بدون بناء (نفس الآيفون). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widgetArt, parseSizes, esc, textW, DEFAULT_SIZE, type WidgetKind } from '../src/utils/widgetSvg';
import { widgetProps } from '../src/utils/widgetProps';

const p = widgetProps({ rsrp: -93, sinr: 12, band: '15MHz@124(B1) + 20MHz@1650(B3)', nrRsrp: -88, nrSinr: 15, nrBand: 'n78' } as any,
  { id: 'r1', name: 'بيتي <الصالة>', carrier: 'STC' }, new Date(2026, 11, 5, 21, 30))!;
const KINDS: WidgetKind[] = ['hero', 'slim', 'duo', 'full'];

test('widgetSvg: كل حجم SVG سليم بمقاسه والنص مهرّب', () => {
  for (const k of KINDS) {
    const a = widgetArt(k, p, { w: 300, h: k === 'slim' ? 60 : k === 'full' ? 300 : 140 });
    assert.match(a.svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.ok(a.svg.endsWith('</svg>'));
    assert.match(a.svg, /viewBox="0 0 300 /);
    assert.ok(!a.svg.includes('<الصالة>'), k);
    assert.ok(!/NaN|undefined|Infinity/.test(a.svg), `${k}: قيمة خربانة`);
    assert.equal(a.open, 'router/r1');
    // ما نستخدم شي AndroidSVG ما يدعمه
    assert.ok(!/<filter|<foreignObject|<style|<image/.test(a.svg), k);
  }
  assert.match(widgetArt('full', p).svg, /الصالة/);
});

test('widgetSvg: المحتوى — الرقم والترددات والحكم', () => {
  const hero = widgetArt('hero', p).svg;
  assert.match(hero, />-93</);
  assert.match(hero, /4G \/ 5G/);
  const slim = widgetArt('slim', p).svg;
  assert.match(slim, /4G\+ (· )?B1/);
  assert.match(widgetArt('slim', p, { w: 420, h: 64 }).svg, /4G\+ · B1 \+ B3/);
  assert.match(slim, />5G -88</);
  const full = widgetArt('full', p).svg;
  assert.match(full, />الأساسي</);
  assert.match(full, />n78</);
});

test('widgetSvg: أزرار «تفاصيل متقدمة» بس', () => {
  assert.deepEqual(widgetArt('full', p).bottom, ['settings', 'router/r1', 'features/r1']);
  assert.equal(widgetArt('hero', p).bottom, null);
});

test('widgetSvg: بدون قراءة ← «افتح التطبيق مرة»', () => {
  for (const k of KINDS) {
    const a = widgetArt(k, null);
    assert.match(a.svg, /افتح التطبيق مرة/);
    assert.equal(a.open, '');
  }
});

test('widgetSvg: المقاسات من الجوال + حدود', () => {
  assert.deepEqual(parseSizes({ hero: '320,150', slim: 'x', full: '0,10' }), { hero: { w: 320, h: 150 } });
  assert.deepEqual(parseSizes(null), {});
  assert.match(widgetArt('hero', p, null).svg, new RegExp(`width="${DEFAULT_SIZE.hero.w}"`));
  assert.match(widgetArt('hero', p, { w: 5000, h: 10 }).svg, /width="600" height="40"/);
});

test('widgetSvg: أدوات', () => {
  assert.equal(esc('a<b>&"'), 'a&lt;b&gt;&amp;&quot;');
  assert.ok(textW('-93', 20, true) > textW('-9', 20, true));
});

test('widgetSvg: حالة الدمج تحت بطاقتي «4G و5G» (حسن ٦ ديسمبر)', () => {
  const duo = widgetArt('duo', p, { w: 360, h: 170 }).svg;
  assert.match(duo, />دمج \d</);
  assert.ok(!/>Bandly</.test(duo), 'الخانة اليسار صارت للدمج');
  const single = widgetArt('duo', { ...p, sub: '' }, { w: 360, h: 170 }).svg;
  assert.match(single, />Bandly</);
});
