import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cityKm, cityPos, sortTechs, bestInRegion, mostRated, serviceTags, searchTechs, sameCity } from '../src/utils/techRank';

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
