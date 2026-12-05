/** «جديد لراوترك» */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newsFor, hasOwnNews, latestAt, popupNews, ROUTER_NEWS, RouterNews } from '../src/utils/routerNewsCore';

const L: RouterNews[] = [
  { at: '2026-12-05', drivers: ['srt'], text: 'a' },
  { at: '2026-12-05', drivers: '*', text: 'all' },
  { at: '2026-12-04', drivers: ['srt', 'zte'], text: 'b' },
  { at: '2026-10-01', drivers: ['srt'], text: 'old' },
];
const NOW = Date.parse('2026-12-05T21:00:00+03:00');

test('يعرض جديد الدرايفر + العام، الأحدث أول، بدون القديم', () => {
  assert.deepEqual(newsFor('srt', null, NOW, L).map(n => n.text), ['a', 'all', 'b']);
  assert.deepEqual(newsFor('zte', null, NOW, L).map(n => n.text), ['all', 'b']);
});

test('بعد ما يقفلها: يرجع بس لو فيه أحدث', () => {
  assert.deepEqual(newsFor('srt', '2026-12-05', NOW, L), []);
  assert.deepEqual(newsFor('srt', '2026-12-04', NOW, L).map(n => n.text), ['a', 'all']);
  assert.equal(latestAt(newsFor('srt', null, NOW, L)), '2026-12-05');
});

test('راوتر ما له شي خاص ← ما تطلع البطاقة', () => {
  const l = newsFor('huawei-lte', null, NOW, L);
  assert.deepEqual(l.map(n => n.text), ['all']);
  assert.equal(hasOwnNews('huawei-lte', l), false);
  assert.equal(hasOwnNews('srt', newsFor('srt', null, NOW, L)), true);
});

test('القائمة الحقيقية: تواريخ صحيحة ونصوص قصيرة', () => {
  for (const n of ROUTER_NEWS) {
    assert.match(n.at, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(n.text.length <= 70, n.text);
  }
});

test('نافذة «وش الجديد»: العام + قسم لكل درايفر محفوظ، بدون تكرار', () => {
  const rs = [{ id: '1', name: 'A', driverId: 'srt' }, { id: '2', name: 'B', driverId: 'srt' }, { id: '3', name: 'C', driverId: 'huawei-lte' }];
  const p = popupNews(rs, null, NOW, L);
  assert.deepEqual(p.general.map(n => n.text), ['all']);
  assert.deepEqual(p.routers.map(r => [r.id, r.items.map(n => n.text)]), [['1', ['a', 'b']]]);
  assert.equal(p.latest, '2026-12-05');
  const q = popupNews(rs, '2026-12-05', NOW, L);
  assert.equal(q.general.length + q.routers.length, 0);
  assert.equal(q.latest, '');
});

test('العام في القائمة الحقيقية له عنوان وأيقونة', () => {
  for (const n of ROUTER_NEWS) if (n.drivers === '*') assert.ok(n.title && n.icon, n.text);
});
