import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cityKm, cityPos, sortTechs, bestInRegion, mostRated, serviceTags, searchTechs, sameCity, servicesOf, satisfaction, starRows, yearsNum, rateState, orderToRate, RATE_WAIT, mapXY, cityPos as pos } from '../src/utils/techRank';

const T = (name: string, city: string, rating: number | null, rating_n: number, note = '') => ({ name, city, phone: '', rating, rating_n, note });

test('المسافة بين المدن: نفس المدينة ٠، وحي داخل المدينة ٠، وغير معروفة null', () => {
  assert.equal(cityKm('شرورة', 'شرورة - حي الفيصلية'), 0);
  const km = cityKm('شرورة', 'نجران')!;
  assert.ok(km > 280 && km < 350, String(km));
  assert.equal(cityKm('شرورة', 'قرية ما نعرفها'), null);
  assert.equal(cityKm('', 'نجران'), null);
  assert.deepEqual(cityPos('جده'), cityPos('جدة'));
  assert.equal(sameCity('الرياض', 'الرياض - النرجس'), true);
});
test('الأقرب أول، والمدينة غير المعروفة آخر شي', () => {
  const l = [T('بعيد', 'تبوك', 5, 50), T('مجهول', 'حارتنا', 5, 90), T('قريب', 'شرورة', null, 0), T('نجراني', 'نجران', 4, 3)];
  assert.deepEqual(sortTechs(l, 'near', 'شرورة').map(t => t.name), ['قريب', 'نجراني', 'بعيد', 'مجهول']);
  assert.equal(sortTechs(l, 'rating', 'شرورة')[3].name, 'قريب');
});
test('أفضل فني: تقييم واحد ٥ نجوم ما يكفي، والبعيد ما ينحسب', () => {
  const l = [T('واحد', 'أبها', 5, 1), T('مجرّب', 'خميس مشيط', 4.6, 8), T('بعيد', 'تبوك', 5, 40)];
  assert.equal(bestInRegion(l, 'أبها')?.name, 'مجرّب');
  assert.equal(bestInRegion([l[0]], 'أبها'), null);
  assert.equal(bestInRegion(l, ''), null);
});
test('الأكثر تقييماً: التعادل ما يعطي شارة', () => {
  assert.equal(mostRated([T('ا', 'جدة', 4, 9), T('ب', 'جدة', 5, 4)])?.name, 'ا');
  assert.equal(mostRated([T('ا', 'جدة', 4, 4), T('ب', 'جدة', 5, 4)]), null);
  assert.equal(mostRated([T('ا', 'جدة', 4, 2)]), null);
});
test('الخدمات: القصيرة حبات، والجملة الطويلة تبقى نص', () => {
  assert.deepEqual(serviceTags('تركيب هوائي، ضبط الراوتر، صيانة'), ['تركيب هوائي', 'ضبط الراوتر', 'صيانة']);
  assert.deepEqual(serviceTags('تركيب جميع أنواع الأنتنا الخارجية والداخلية مع الضمان'), []);
});
test('البحث بالاسم أو المدينة بدون فرق الهمزات', () => {
  const l = [T('أحمد', 'أبها', null, 0), T('سالم', 'جدة', null, 0)];
  assert.equal(searchTechs(l, 'احمد')[0].name, 'أحمد');
  assert.equal(searchTechs(l, 'جده')[0].name, 'سالم');
  assert.equal(searchTechs(l, ' ').length, 2);
});

test('الخدمات: اختيار الفني أول، والقديم من تخصصه وكلامه', () => {
  assert.deepEqual(servicesOf({ svc: ['perf', 'زي كذا'], kinds: ['repair'] }), ['perf']);
  assert.deepEqual(servicesOf({ kinds: ['antenna'], note: 'تركيب وتوجيه الأنتنا وضبط الراوتر' }).sort(), ['antenna', 'router', 'weigh']);
  assert.deepEqual(servicesOf({}), ['antenna']);
});
test('الرضا والنسب والخبرة', () => {
  assert.equal(satisfaction([0, 0, 0, 1, 1]), null);
  assert.equal(satisfaction([1, 0, 0, 1, 2]), 75);
  assert.equal(satisfaction(undefined), null);
  assert.deepEqual(starRows([1, 0, 0, 0, 3]).map(r => r.pct), [75, 0, 0, 0, 25]);
  assert.deepEqual(['٥ سنوات', '+10 سنين', 'خبرة', undefined].map(yearsNum), [5, 10, null, null]);
});
test('الخريطة: المدن داخل الصندوق وشرورة جنوب الرياض', () => {
  const a = pos('شرورة')!, b = pos('الرياض')!;
  const p = mapXY(a.lon, a.lat), q = mapXY(b.lon, b.lat);
  assert.ok(p.y > q.y && p.x > 0 && p.x < 100 && p.y < 84);
});
test('تقييم الخدمة: ينفتح بعد ساعتين، ومرة وحدة، والطلب العام ما يتقيّم', () => {
  const at = 1e12, tech = { phone: '05', id: 'x' }, o = { at, token: 't', tech };
  const st = (x: object, ms: number) => rateState({ ...o, ...x }, at + ms);
  assert.equal(st({}, 1000), 'wait'); assert.equal(st({}, RATE_WAIT + 61_000), 'open'); assert.equal(st({ stars: 4 }, 1e9), 'done');
  assert.equal(st({ token: undefined }, 1e8), 'none'); assert.equal(st({ tech: undefined }, 1e8), 'none'); assert.equal(st({}, 91 * 864e5), 'none');
  const now = at + RATE_WAIT * 2;
  assert.equal(orderToRate([{ ...o, at: now }, o], '05', now), o); assert.equal(orderToRate([o], '06', now), undefined);
});
