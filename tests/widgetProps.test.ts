/** ويدجت «إشارة راوترك» */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widgetProps, widgetChanged, clockAr } from '../src/utils/widgetProps';

test('الساعة بالعربي ١٢ ساعة', () => {
  assert.equal(clockAr(new Date(2026, 11, 5, 15, 7)), '3:07 م');
  assert.equal(clockAr(new Date(2026, 11, 5, 0, 30)), '12:30 ص');
});

test('البيانات: 4G أول ومعه 5G، والحكم نفس البطاقة', () => {
  const p = widgetProps({ band: '3', rsrp: -85, sinr: 14, nrBand: '78', nrRsrp: -90 }, 'راوتر البيت', 'STC', new Date(2026, 11, 5, 9, 5))!;
  assert.equal(p.tech, '4G+5G');
  assert.equal(p.band, 'B3 + n78');
  assert.equal(p.rsrp, '-85');
  assert.equal(p.verdict, 'إشارة جيدة');
  assert.equal(p.at, 'آخر قراءة 9:05 ص');
  assert.equal(widgetProps({ rsrp: 0 }, 'x', '', new Date()), null);
});

test('ما نكتب كل ثانية: بس لو تغيّر شي أو مرّت ١٠ دقايق', () => {
  const a = widgetProps({ band: '3', rsrp: -85 }, 'x', 'STC', new Date())!;
  const b = { ...a, at: 'آخر قراءة 9:06 ص' };
  assert.equal(widgetChanged(a, b, 0, 60_000), false);
  assert.equal(widgetChanged(a, { ...b, rsrp: '-86' }, 0, 60_000), true);
  assert.equal(widgetChanged(a, b, 0, 11 * 60_000), true);
  assert.equal(widgetChanged(null, b, 0, 0), true);
});
