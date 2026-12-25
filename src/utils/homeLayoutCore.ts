/**
 * «رتّب صفحتي» (٢٥ ديسمبر ٢٠٢٦ — طلب حسن: العضو يسحب البطاقات على كيفه وبلونه) — منطق صافي (tests/homeLayout.test.ts).
 * ترتيب واحد لكل الرواترات: البطاقة اللي ما يدعمها الراوتر تنتخطى بدون ما يضيع مكانها.
 * ثابت دايماً (مو هنا): ترويسة الراوتر والإشارة والتنبيهات فوق، و«تعديل الراوتر» ولوحة الإعلانات تحت (قرار حسن).
 */
export type BaseId =
  | 'combo' | 'best' | 'modems' | 'temp' | 'ports' | 'esim'
  | 'autopilot' | 'family' | 'quick' | 'hunt' | 'towers' | 'finder' | 'games'
  | 'usage' | 'all';
/** ميزة ضافها العضو من «كل المزايا» — «f:» + مفتاحها في featureGroups (اسمها وأيقونتها ولونها منه وقت العرض) */
export type FeatId = `f:${string}`;
export type CardId = BaseId | FeatId;
export const isFeat = (id: string): id is FeatId => /^f:[a-z0-9]{1,24}$/i.test(id);
export const featKey = (id: FeatId) => id.slice(2);

export interface CardInfo { id: BaseId; title: string; icon: string; color: string; /** بلاطة نص عرض */ tile?: boolean; /** تطلع بس لو الراوتر يعطيها */ maybe?: boolean; /** ما تنخفي */ keep?: boolean }

/** الترتيب الأصلي */
export const CARDS: CardInfo[] = [
  { id: 'combo', title: 'الأساسي والثانوي', icon: 'layers', color: '#2f6bff' },
  { id: 'best', title: 'إعداداتي الممتازة', icon: 'star', color: '#b45309', maybe: true },
  { id: 'modems', title: 'الشرايح الثانية', icon: 'phone', color: '#475569', maybe: true },
  { id: 'temp', title: 'حرارة الراوتر', icon: 'fire', color: '#f43f5e', maybe: true },
  { id: 'ports', title: 'منافذ الأنتنا', icon: 'antenna', color: '#0ea5b7', maybe: true },
  { id: 'esim', title: 'الشريحة الإلكترونية', icon: 'phone', color: '#4f46e5', maybe: true },
  { id: 'autopilot', title: 'الضبط الشامل', icon: 'spark', color: '#7c5cff', tile: true },
  { id: 'family', title: 'العائلة', icon: 'clock', color: '#db2777', tile: true },
  { id: 'quick', title: 'الأوامر السريعة', icon: 'mic', color: '#0e7d93', tile: true },
  { id: 'hunt', title: 'صيد الإشارة', icon: 'aim', color: '#2f6bff', tile: true },
  { id: 'towers', title: 'الأبراج', icon: 'tower', color: '#12b76a', tile: true },
  { id: 'finder', title: 'أفضل إعداد', icon: 'spark', color: '#f97316', tile: true },
  { id: 'games', title: 'مُحسّن الألعاب', icon: 'game', color: '#ec4899', tile: true },
  { id: 'usage', title: 'استهلاك الباقة', icon: 'chart', color: '#16a34a', maybe: true },
  { id: 'all', title: 'كل المزايا', icon: 'grid', color: '#4f46e5', keep: true },
];
const INFO = new Map(CARDS.map(c => [c.id, c]));
export const cardInfo = (id: CardId): Omit<CardInfo, 'id'> =>
  isFeat(id) ? { title: featKey(id), icon: 'grid', color: '#2563eb', tile: true } : INFO.get(id)!;

/** ألوان جاهزة: نص أبيض فوقها مقروء (≥ 4.5) في الفاتح والداكن. الأحمر مو منها — محجوز للتنبيهات */
export const CARD_COLORS: { hex: string; name: string }[] = [
  { hex: '#2563eb', name: 'أزرق' }, { hex: '#7c3aed', name: 'بنفسجي' }, { hex: '#be185d', name: 'وردي' }, { hex: '#c2410c', name: 'برتقالي' },
  { hex: '#a16207', name: 'ذهبي' }, { hex: '#047857', name: 'أخضر' }, { hex: '#0e7490', name: 'تركوازي' }, { hex: '#475569', name: 'رمادي' },
];

export interface HomeLayout { order: CardId[]; hidden: CardId[]; colors: Partial<Record<CardId, string>> }
export const DEFAULT_LAYOUT: HomeLayout = { order: CARDS.map(c => c.id), hidden: [], colors: {} };

/** المحفوظ ممكن يكون من نسخة قديمة/خربان: نشيل الغريب والمكرر، والبطاقة الجديدة تنضاف بعد جارتها في الترتيب الأصلي */
export function cleanLayout(x: any): HomeLayout {
  const known = (l: any): CardId[] => (Array.isArray(l) ? [...new Set(l)] : []).filter((i): i is CardId => typeof i === 'string' && (INFO.has(i as BaseId) || isFeat(i)));
  const order = known(x?.order);
  if (!order.some(i => !isFeat(i))) order.unshift(...DEFAULT_LAYOUT.order);
  CARDS.forEach((c, i) => {
    if (order.includes(c.id)) return;
    const prev = i ? order.indexOf(CARDS[i - 1].id) : -1;
    order.splice(prev + 1, 0, c.id);
  });
  const colors: HomeLayout['colors'] = {};
  for (const id of order) {
    const v = x?.colors?.[id];
    if (CARD_COLORS.some(p => p.hex === v)) colors[id] = v;
  }
  return { order, hidden: known(x?.hidden).filter(i => !isFeat(i) && !cardInfo(i).keep), colors };
}

/** الترتيب الأصلي، والمضاف (لو فيه) بعد «مُحسّن الألعاب» على طول ← عناوين المجموعات تبقى صحيحة */
export const sameOrder = (l: HomeLayout) => {
  const f = l.order.filter(isFeat), at = l.order.indexOf('games') + 1;
  return l.order.filter(i => !isFeat(i)).every((id, i) => id === CARDS[i].id) && f.every((id, i) => l.order[at + i] === id);
};
export const isDefault = (l: HomeLayout) => sameOrder(l) && !l.order.some(isFeat) && !l.hidden.length && !Object.keys(l.colors).length;

/** إضافة ميزة: بعد آخر بلاطة (جنب أخواتها) — يسحبها بعدها وين ما يبي */
export function addFeat(l: HomeLayout, id: FeatId): HomeLayout {
  if (l.order.includes(id)) return l;
  let at = -1;
  l.order.forEach((x, i) => { if (cardInfo(x).tile) at = i; });
  const order = l.order.slice();
  order.splice(at + 1, 0, id);
  return { ...l, order };
}
export function removeFeat(l: HomeLayout, id: FeatId): HomeLayout {
  const colors = { ...l.colors };
  delete colors[id];
  return { ...l, order: l.order.filter(x => x !== id), colors };
}

/** نقل بطاقة ضمن الظاهر في شاشة الترتيب (shown) — اللي ما يدعمها الراوتر تبقى مكانها في الترتيب الكامل */
export function moveCard(order: CardId[], shown: CardId[], from: number, to: number): CardId[] {
  const s = shown.slice();
  if (from < 0 || from >= s.length) return order;
  const [x] = s.splice(from, 1);
  s.splice(Math.max(0, Math.min(s.length, to)), 0, x);
  let k = 0;
  return order.map(id => (shown.includes(id) ? s[k++] : id));
}

/** صفوف العرض: البلاطات المتجاورة مع بعض في شبكة، والبطاقة الكاملة لحالها */
export function layoutRows(ids: CardId[]): CardId[][] {
  const out: CardId[][] = [];
  for (const id of ids) {
    const last = out[out.length - 1];
    if (cardInfo(id).tile && last && cardInfo(last[0]).tile) last.push(id);
    else out.push([id]);
  }
  return out;
}
