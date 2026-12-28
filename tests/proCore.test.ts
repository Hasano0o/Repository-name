/** Bandly Pro — ١٣ ديسمبر */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanCode, linkUntil, perMonth, priceText, proState, rcKey, routeFeature, toMs, yearlySave } from '../src/utils/proCore';

const L = Date.parse('2026-12-20T00:00:00+03:00');
const DAY = 24 * 3600_000;
const cfg = { on: true, launchAt: '2026-12-20T00:00:00+03:00', giftDays: 7 };

test('proState: بدون إعداد / طافي / قبل الإطلاق ← كل شي مفتوح', () => {
  for (const c of [null, undefined, {}, { ...cfg, on: false }, { on: true }]) {
    const s = proState(c as any, 0, false, L + DAY);
    assert.equal(s.pro, true); assert.equal(s.active, false); assert.equal(s.why, 'off');
  }
  const s = proState(cfg, 0, false, L - 1);
  assert.equal(s.pro, true); assert.equal(s.active, false);
});

test('proState: المشترك Pro', () => {
  const s = proState(cfg, L + 5 * DAY, true, L + 30 * DAY);
  assert.deepEqual([s.pro, s.why, s.active], [true, 'sub', true]);
});

test('proState: هدية أسبوع للأعضاء القدامى بس', () => {
  const old = L - 30 * DAY;
  const a = proState(cfg, old, false, L + DAY);
  assert.deepEqual([a.pro, a.why, a.giftLeft], [true, 'gift', 6]);
  const end = proState(cfg, old, false, L + 7 * DAY);
  assert.deepEqual([end.pro, end.why], [false, 'free']);
  assert.equal(end.giftEnd, L + 7 * DAY);
  const fresh = proState(cfg, L + 1, false, L + DAY);
  assert.deepEqual([fresh.pro, fresh.why, fresh.giftEnd], [false, 'free', 0]);
  const unknown = proState(cfg, 0, false, L + DAY);
  assert.equal(unknown.pro, false);
  const noGift = proState({ ...cfg, giftDays: 0 }, old, false, L + 1);
  assert.equal(noGift.pro, false);
});

test('rcKey: يقبل مفاتيح RevenueCat العامة بس', () => {
  const c = { rc: { ios: 'appl_abcdEFGH1234', android: 'goog_xyzXYZ987654' } };
  assert.equal(rcKey(c, 'ios'), 'appl_abcdEFGH1234');
  assert.equal(rcKey(c, 'android'), 'goog_xyzXYZ987654');
  assert.equal(rcKey(c, 'web'), null);
  assert.equal(rcKey({ rc: { ios: 'sk_secret123456789' } }, 'ios'), null);
  assert.equal(rcKey(null, 'ios'), null);
});

test('routeFeature: شاشات Pro من المسار', () => {
  assert.equal(routeFeature('/ping/abc'), 'games');
  assert.equal(routeFeature('gameboost/x?y=1'), 'games');
  assert.equal(routeFeature('/towers/abc'), null);
  assert.equal(routeFeature(''), null);
});

test('الأسعار: السنوي ٧٩٫٩٩ مقابل ٩٫٩٩ شهري', () => {
  assert.equal(yearlySave(9.99, 79.99), 33);
  assert.equal(perMonth(79.99), 6.67);
  assert.equal(yearlySave(0, 79.99), 0);
  assert.equal(toMs('x'), 0);
  assert.equal(toMs(5), 5);
});

test('الربط: يفتح لين نهايته، والاشتراك نفسه أولى', () => {
  const now = L + 30 * DAY;
  assert.deepEqual([proState(cfg, 0, false, now, now + 1).why, proState(cfg, 0, false, now, now).why, proState(cfg, 0, true, now, now + 1).why], ['link', 'free', 'sub']);
  assert.equal(linkUntil(now + 300 * DAY, now), now + 7 * DAY);
  assert.equal(linkUntil(now + DAY, now), now + DAY);
  for (const bad of [0, now - 1, null, 'x', NaN]) assert.equal(linkUntil(bad, now), 0);
});

test('cleanCode: أرقام عربية ومسافات', () => {
  assert.equal(cleanCode('١٢٣ ٤٥٦'), '123456');
  assert.equal(cleanCode('12-34-56789'), '123456');
  assert.equal(cleanCode('۱۲a'), '12');
});

test('priceText: أرقام المتجر العربية تصير 0-9 والقيمة ما تتغير', () => {
  assert.equal(priceText('٧٩٫٩٩ ر.س.'), '79.99 ر.س.');
  assert.equal(priceText('١٬٢٣٤٫٥٠ ر.س.'), '1,234.50 ر.س.');
  assert.equal(priceText('SAR 9.99'), 'SAR 9.99');
  assert.equal(priceText('9,99 €'), '9,99 €');
});
