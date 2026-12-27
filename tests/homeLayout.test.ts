import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFeatureGroups, onPageKeys, withoutKeys } from '../src/ui/featureGroups';
import { arfcnMhz } from '../src/utils/arfcn';
import { adIndex, groupOf, toolRows, addFeat, removeFeat, CARDS, CARD_COLORS, CardId, DEFAULT_LAYOUT, cleanLayout, isDefault, layoutRows, moveCard, sameOrder } from '../src/utils/homeLayoutCore';

test('الترتيب المحفوظ: الغريب والمكرر ينشال، والناقص يرجع مكانه', () => {
  for (const bad of [null, {}, 'x', { order: 5 }, { order: ['zzz'] }]) assert.ok(isDefault(cleanLayout(bad)), JSON.stringify(bad));
  const l = cleanLayout({ order: ['all', 'ca', 'games', 'games', 'zzz', 'quick', 'best'], hidden: ['temp', 'all', 'x'], colors: { games: '#7c3aed', temp: 'red', zzz: '#7c3aed' } });
  assert.equal(l.order.length, CARDS.length);
  assert.equal(new Set(l.order).size, CARDS.length);
  assert.equal(l.order[0], 'all');
  assert.equal(l.order[l.order.indexOf('best') + 1], 'modems');
  assert.deepEqual(l.hidden, ['temp'], '«كل المزايا» ما تنخفي');
  assert.deepEqual(l.colors, { games: '#7c3aed' });
});
test('النقل: بطاقة ما يدعمها الراوتر ما تتحرك من مكانها', () => {
  const o = DEFAULT_LAYOUT.order, shown: CardId[] = o.filter(x => x !== 'best' && x !== 'family');
  const n = moveCard(o, shown, shown.indexOf('games'), 0);
  assert.equal(n[0], 'games');
  assert.equal(n.indexOf('best'), o.indexOf('best'));
  assert.equal(n.indexOf('family'), o.indexOf('family'));
  assert.equal(new Set(n).size, o.length);
  assert.deepEqual(moveCard(n, n.filter(x => shown.includes(x)), 0, shown.indexOf('games')), o, 'ذهاب ورجعة');
  assert.deepEqual(moveCard(o, shown, -1, 3), o);
  assert.equal(sameOrder({ ...DEFAULT_LAYOUT, order: n }), false);
});
test('البلاطات المتجاورة في شبكة وحدة، والكاملة لحالها', () => {
  assert.deepEqual(layoutRows(['finder', 'lock', 'combo', 'games', 'all']), [['finder', 'lock'], ['combo'], ['games'], ['all']]);
  assert.deepEqual(layoutRows([]), []);
});
test('ألوان البطاقات: الأبيض فوقها مقروء', () => {
  const f = (h: string) => { const v = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  for (const c of CARD_COLORS) assert.ok(1.05 / (f(c.hex) + 0.05) >= 4.5, c.hex);
});
test('ميزة من «كل المزايا»: تنضاف جنب البلاطات، تنحفظ، وتنشال بلونها', () => {
  let l = addFeat(addFeat(DEFAULT_LAYOUT, 'f:speed'), 'f:newip');
  assert.deepEqual(l.order.slice(l.order.indexOf('games')), ['games', 'f:speed', 'f:newip', 'usage', 'all', 'manage']);
  assert.equal(addFeat(l, 'f:speed'), l, 'ما تتكرر');
  assert.equal(sameOrder(l), true, 'العناوين تبقى');
  assert.equal(isDefault(l), false);
  l = { ...l, colors: { 'f:speed': '#047857' } };
  assert.deepEqual(cleanLayout(JSON.parse(JSON.stringify(l))), l);
  const top = { ...l, order: moveCard(l.order, l.order, l.order.indexOf('f:speed'), 0) };
  assert.equal(top.order[0], 'f:speed');
  assert.equal(sameOrder(top), false);
  assert.deepEqual(layoutRows(['f:speed', 'lock', 'combo']), [['f:speed', 'lock'], ['combo']]);
  assert.ok(isDefault(removeFeat(removeFeat(l, 'f:speed'), 'f:newip')));
  assert.equal(cleanLayout({ order: ['f:../x', 'f:', 'f:speed'] }).order.filter(i => i.startsWith('f:')).join(), 'f:speed');
});

test('التردد المركزي من رقم القناة (صفحة الراوتر) — والرقم الغريب ما ينعرض', () => {
  assert.equal(arfcnMhz('LTE', '1300'), 1815);
  assert.equal(arfcnMhz('LTE', 300), 2140);
  assert.equal(Math.round(arfcnMhz('NR', '636666')!), 3550);
  assert.equal(arfcnMhz('NR', 0), undefined);
  assert.equal(arfcnMhz('LTE', 'abc'), undefined);
  assert.equal(arfcnMhz('LTE', undefined), undefined);
});

test('مجموعات الصفحة: ترتيب أدوات الراوتر من حسن، والمضاف معها، والفايبر كل شي في الصفحة', () => {
  const of = (g: string) => DEFAULT_LAYOUT.order.filter(c => groupOf(c, true) === g);
  assert.deepEqual(of('tools'), ['autopilot', 'reboot', 'finder', 'lock', 'bandinfo', 'family', 'reset']);
  assert.deepEqual(of('pro'), ['details', 'speed', 'games']);
  assert.equal(groupOf('f:newip', true), 'tools');
  assert.equal(groupOf('f:newip', false), 'page');
  assert.equal(groupOf('games', false), 'page');
});
test('نقل زر داخل بطاقته ما يحرك بطاقات الصفحة ولا أزرار غيرها', () => {
  const o = DEFAULT_LAYOUT.order, tools = o.filter(c => groupOf(c, true) === 'tools');
  const n = moveCard(o, tools, 0, 2);
  assert.deepEqual(n.filter(c => groupOf(c, true) === 'tools').slice(0, 3), ['reboot', 'finder', 'autopilot']);
  assert.deepEqual(n.filter(c => groupOf(c, true) !== 'tools'), o.filter(c => groupOf(c, true) !== 'tools'));
});
test('الإعلان مكانه ثابت مهما رتّب العضو', () => {
  const page = DEFAULT_LAYOUT.order.filter(c => groupOf(c, true) === 'page');
  assert.equal(page[adIndex(page) - 1], 'pro');
  assert.equal(adIndex([...page].reverse()), adIndex(page));
  assert.equal(adIndex(['tools', 'tech', 'all']), 1);
});
test('صفوف الأزرار: بدون زر يتيم', () => {
  const z = (n: number, c: number) => toolRows(Array.from({ length: n }, (_, i) => i), c).map(r => r.length);
  assert.deepEqual(z(6, 3), [3, 3]);
  assert.deepEqual(z(7, 3), [3, 2, 2]);
  assert.deepEqual(z(5, 4), [3, 2]);
  assert.deepEqual(z(3, 4), [3]);
  assert.deepEqual(z(0, 3), []);
});
const go = () => () => {};
const flags = { cellular: true, bands: true, reboot: true, network: true, family: true, quick: true };
const info: any = { id: 'x', driverId: 'zte' };
test('«كل المزايا»: المفاتيح والأسماء ما تتكرر، ولا ميزة تضيع', () => {
  const all = buildFeatureGroups(info, flags, go, () => {}).flatMap(g => g.items);
  assert.equal(new Set(all.map(i => i.key)).size, all.length);
  assert.equal(new Set(all.map(i => i.title)).size, all.length);
  const skip = onPageKeys(info, flags, []);
  for (const k of skip) assert.ok(all.some(i => i.key === k), `${k} له زر في الصفحة وما يلقاه البحث`);
  const left = withoutKeys(buildFeatureGroups(info, flags, go, () => {}), skip).flatMap(g => g.items.map(i => i.key));
  for (const k of ['profiles', 'network']) assert.ok(left.includes(k), `${k} انشال من الصفحة ولازم يكون هنا`);
  assert.ok(left.includes('hunt'), 'صيد الإشارة زرها داخل قسم الفنيين ← لازم تبقى هنا');
  assert.ok(!left.includes('tech'));
});
test('زر أخفاه العضو يرجع يطلع في «كل المزايا»', () => {
  assert.ok(!onPageKeys(info, flags, ['tech']).has('tech'));
  assert.ok(!onPageKeys(info, flags, ['tools']).has('lock'));
  assert.equal(onPageKeys(info, undefined, []).size, 0);
  assert.deepEqual([...onPageKeys(info, { cellular: false }, [])], ['games']);
});
