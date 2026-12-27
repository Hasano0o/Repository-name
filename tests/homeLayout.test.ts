import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arfcnMhz } from '../src/utils/arfcn';
import { addFeat, removeFeat, CARDS, CARD_COLORS, CardId, DEFAULT_LAYOUT, cleanLayout, isDefault, layoutRows, moveCard, sameOrder } from '../src/utils/homeLayoutCore';

test('الترتيب المحفوظ: الغريب والمكرر ينشال، والناقص يرجع مكانه', () => {
  for (const bad of [null, {}, 'x', { order: 5 }, { order: ['zzz'] }]) assert.ok(isDefault(cleanLayout(bad)), JSON.stringify(bad));
  const l = cleanLayout({ order: ['all', 'games', 'games', 'zzz', 'combo'], hidden: ['temp', 'all', 'x'], colors: { games: '#7c3aed', temp: 'red', zzz: '#7c3aed' } });
  assert.equal(l.order.length, CARDS.length);
  assert.equal(new Set(l.order).size, CARDS.length);
  assert.equal(l.order[0], 'all');
  assert.equal(l.order[l.order.indexOf('combo') + 1], 'best');
  assert.deepEqual(l.hidden, ['temp'], '«كل المزايا» ما تنخفي');
  assert.deepEqual(l.colors, { games: '#7c3aed' });
});
test('النقل: بطاقة ما يدعمها الراوتر ما تتحرك من مكانها', () => {
  const o = DEFAULT_LAYOUT.order, shown: CardId[] = o.filter(x => x !== 'best' && x !== 'quick');
  const n = moveCard(o, shown, shown.indexOf('games'), 0);
  assert.equal(n[0], 'games');
  assert.equal(n.indexOf('best'), o.indexOf('best'));
  assert.equal(n.indexOf('quick'), o.indexOf('quick'));
  assert.equal(new Set(n).size, o.length);
  assert.deepEqual(moveCard(n, n.filter(x => shown.includes(x)), 0, shown.indexOf('games')), o, 'ذهاب ورجعة');
  assert.deepEqual(moveCard(o, shown, -1, 3), o);
  assert.equal(sameOrder({ ...DEFAULT_LAYOUT, order: n }), false);
});
test('البلاطات المتجاورة في شبكة وحدة، والكاملة لحالها', () => {
  assert.deepEqual(layoutRows(['hunt', 'towers', 'combo', 'games', 'all']), [['hunt', 'towers'], ['combo'], ['games'], ['all']]);
  assert.deepEqual(layoutRows([]), []);
});
test('ألوان البطاقات: الأبيض فوقها مقروء', () => {
  const f = (h: string) => { const v = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  for (const c of CARD_COLORS) assert.ok(1.05 / (f(c.hex) + 0.05) >= 4.5, c.hex);
});
test('ميزة من «كل المزايا»: تنضاف جنب البلاطات، تنحفظ، وتنشال بلونها', () => {
  let l = addFeat(addFeat(DEFAULT_LAYOUT, 'f:speed'), 'f:newip');
  assert.deepEqual(l.order.slice(l.order.indexOf('games')), ['games', 'f:speed', 'f:newip', 'usage', 'all']);
  assert.equal(addFeat(l, 'f:speed'), l, 'ما تتكرر');
  assert.equal(sameOrder(l), true, 'العناوين تبقى');
  assert.equal(isDefault(l), false);
  l = { ...l, colors: { 'f:speed': '#047857' } };
  assert.deepEqual(cleanLayout(JSON.parse(JSON.stringify(l))), l);
  const top = { ...l, order: moveCard(l.order, l.order, l.order.indexOf('f:speed'), 0) };
  assert.equal(top.order[0], 'f:speed');
  assert.equal(sameOrder(top), false);
  assert.deepEqual(layoutRows(['f:speed', 'hunt', 'combo']), [['f:speed', 'hunt'], ['combo']]);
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
