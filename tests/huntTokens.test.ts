import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HUNT_BRAND, huntPalette, contrast, contrastPairs } from '../src/ui/hunt/tokens';

test('الألوان الأربعة المقترحة كما هي', () => {
  assert.deepEqual(HUNT_BRAND, { primary: '#2F6BFF', accent: '#7C5CFF', field: '#07182F', found: '#20D98A' });
  for (const dark of [true, false]) {
    const p = huntPalette(dark);
    assert.equal(p.primary, '#2F6BFF');
    assert.equal(p.accent, '#7C5CFF');
    assert.equal(p.field, '#07182F', 'سطح الأداة كحلي بالوضعين');
    assert.equal(p.found, '#20D98A');
  }
});

test('contrast: قيم معروفة', () => {
  assert.equal(contrast('#FFFFFF', '#000000').toFixed(1), '21.0');
  assert.equal(contrast('#FFFFFF', '#2F6BFF').toFixed(2), '4.50');
  assert.equal(contrast('#07182F', '#20D98A').toFixed(2), '9.62');
  assert.equal(contrast('#FFFFFF', '#20D98A').toFixed(2), '1.85');
});

for (const dark of [true, false]) {
  test(`كل تركيبات النص تعدّي الحد — ${dark ? 'داكن' : 'فاتح'}`, () => {
    const bad = contrastPairs(huntPalette(dark))
      .map(c => ({ ...c, r: contrast(c.fg, c.bg) }))
      .filter(c => c.r < c.min)
      .map(c => `${c.role}: ${c.fg} على ${c.bg} = ${c.r.toFixed(2)} (< ${c.min})`);
    assert.deepEqual(bad, []);
  });
}

test('ما فيه نص أبيض على الأخضر — النص كحلي', () => {
  for (const dark of [true, false]) {
    const p = huntPalette(dark);
    assert.notEqual(p.onFound.toUpperCase(), '#FFFFFF');
    assert.ok(contrast(p.onFound, p.found) >= 7);
  }
});

test('الزر الأزرق بنص أبيض يستخدم primaryStrong (أبيض على 2F6BFF = 4.497)', () => {
  const p = huntPalette(false);
  assert.ok(contrast('#FFFFFF', p.primary) < 4.5);
  assert.ok(contrast(p.onPrimary, p.primaryStrong) >= 4.5);
});

test('الزر البنفسجي بنص أبيض يستخدم accentStrong (7C5CFF ما يكفي للنص العادي)', () => {
  const p = huntPalette(true);
  assert.ok(contrast('#FFFFFF', p.accent) < 4.5);
  assert.ok(contrast(p.onAccent, p.accentStrong) >= 4.5);
});

test('حلقة الحرارة: ٧ درجات، أولها أغمق وآخرها found', () => {
  const p = huntPalette(true);
  assert.equal(p.heat.length, 7);
  assert.equal(p.heat[p.heat.length - 1], p.found);
  assert.ok(contrast(p.heat[0], p.field) < contrast(p.heat[6], p.field));
});

test('النص الملوّن على الفاتح أغمق من نسخة الداكن', () => {
  const l = huntPalette(false), d = huntPalette(true);
  assert.notEqual(l.foundText, d.foundText);
  assert.ok(contrast(l.foundText, l.surface) >= 4.5);
  assert.ok(contrast(l.primaryText, l.surface) >= 4.5);
});
