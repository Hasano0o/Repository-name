/**
 * «رتّب صفحتي» (٢٥ ديسمبر ٢٠٢٦): يسحب البطاقات من المقبض، يخفي، ويختار لونها. الحفظ فوري.
 * ٢٧ ديسمبر: يشمل كل الصفحة الجديدة ما عدا القراءة والإعلان — تبويب لبطاقات الصفحة وتبويب لأزرار كل بطاقة أدوات.
 * ويضيف أي ميزة من «كل المزايا» كبطاقة (طلب حسن) — نفس شروط ظهورها لراوتره.
 * PanResponder + reanimated (موجودين في كل النسخ) ← يوصل بالتحديث عن بُعد. الصفوف بارتفاع ثابت H عشان حساب السحب.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Modal, PanResponder, useWindowDimensions } from 'react-native';
import type { ScrollView as RNScrollView } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScrollView, View, Text, Pressable } from '../../src/i18n/rn';
import { sheet, tr } from '../../src/i18n';
import { Icon, IconName } from '../../src/ui/Icon';
import { C } from '../../src/ui/theme';
import { FONT } from '../../src/ui/fonts';
import { haptic } from '../../src/utils/haptic';
import { setHomeLayout, useHomeLayout } from '../../src/store/homeLayout';
import { getRouter, SavedRouter } from '../../src/store/routers';
import { getFeatCache } from '../../src/store/featCache';
import { useAssistantUnlocked } from '../../src/assistant/store';
import { buildFeatureGroups, FeatItem } from '../../src/ui/featureGroups';
import { CARDS, CARD_COLORS, CardId, DEFAULT_LAYOUT, FeatId, Group, addFeat, cardInfo, featKey, groupOf, isDefault, isFeat, moveCard, removeFeat } from '../../src/utils/homeLayoutCore';

const H = 66;
/** قرب الطرف بهالمسافة وقت السحب ← الصفحة تنزل/تطلع لحالها */
const EDGE = 110;
const SPRING = { damping: 22, stiffness: 260 };

const TABS: { id: Group; title: string }[] = [
  { id: 'page', title: 'بطاقات الصفحة' }, { id: 'tools', title: 'أدوات الراوتر' }, { id: 'pro', title: 'أدوات متقدمة' }, { id: 'tech', title: 'الفنيين' },
];

interface RowProps {
  id: CardId; item?: FeatItem; index: number; count: number; hidden: boolean; color?: string; active: boolean;
  onGrab: (id: CardId) => void; onDrag: (dy: number, pageY: number) => void; onDrop: () => void;
  onStep: (id: CardId, by: number) => void; onHide: (id: CardId) => void; onColor: (id: CardId) => void;
  dragY: { value: number };
}

function Row(p: RowProps) {
  const base = cardInfo(p.id);
  const info = p.item ? { ...base, title: p.item.title, icon: p.item.icon, color: p.item.color } : base;
  const live = useRef(p); live.current = p;
  const y = useSharedValue(p.index * H);
  const lift = useSharedValue(0);
  useEffect(() => { y.value = withSpring(p.index * H, SPRING); }, [p.index, y]);
  useEffect(() => { lift.value = withTiming(p.active ? 1 : 0, { duration: 120 }); }, [p.active, lift]);
  // وقت السحب المكان من الإصبع؛ وأول ما يترك يرجع لمكانه بنعومة من آخر نقطة
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !p.active) { y.value = p.dragY.value; y.value = withSpring(p.index * H, SPRING); }
    was.current = p.active;
  }, [p.active]); // eslint-disable-line react-hooks/exhaustive-deps
  const active = p.active, dragY = p.dragY;
  const st = useAnimatedStyle(() => ({
    transform: [{ translateY: active ? dragY.value : y.value }, { scale: 1 + lift.value * 0.025 }],
    zIndex: active ? 10 : 0, elevation: lift.value * 8, shadowOpacity: lift.value * 0.22,
  }), [active]);

  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onStartShouldSetPanResponderCapture: () => true,
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
    onPanResponderGrant: () => live.current.onGrab(live.current.id),
    onPanResponderMove: (e, g) => live.current.onDrag(g.dy, e.nativeEvent.pageY),
    onPanResponderRelease: () => live.current.onDrop(),
    onPanResponderTerminate: () => live.current.onDrop(),
  }), []);

  const col = p.color ?? info.color;
  return (
    <Animated.View style={[s.rowPos, st]}>
      <View style={[s.row, p.active && { borderColor: col }]}>
        <View {...pan.panHandlers} style={s.grip} accessible accessibilityRole="adjustable" accessibilityLabel={`انقل ${info.title}`}
          accessibilityValue={{ text: `${p.index + 1} / ${p.count}` }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={e => p.onStep(p.id, e.nativeEvent.actionName === 'increment' ? 1 : -1)}>
          <View style={s.gripBar} /><View style={s.gripBar} /><View style={s.gripBar} />
        </View>
        <View style={[s.ic, { backgroundColor: col }, p.hidden && s.dim]}><Icon name={info.icon as IconName} size={18} color="#ffffff" stroke={2.2} /></View>
        <View style={[s.txt, p.hidden && s.dim]}>
          <Text style={s.title} numberOfLines={1}>{info.title}</Text>
          {(p.hidden || info.maybe) && <Text style={s.sub} numberOfLines={1}>{p.hidden ? 'مخفية' : 'تطلع لو راوترك يعطيها'}</Text>}
        </View>
        {!base.plain && (
          <Pressable onPress={() => p.onColor(p.id)} hitSlop={4} accessibilityRole="button" accessibilityLabel={`لون ${info.title}`} style={s.btn}>
            <View style={[s.dot, { backgroundColor: col }]} />
          </Pressable>
        )}
        {p.item ? (
          <Pressable onPress={() => p.onHide(p.id)} hitSlop={4} accessibilityRole="button" accessibilityLabel={`شيل ${info.title}`} style={s.btn}>
            <Icon name="trash" size={19} color={C.red} />
          </Pressable>
        ) : info.keep ? <View style={s.btn}><Icon name="lock" size={17} color={C.muted} /></View> : (
          <Pressable onPress={() => p.onHide(p.id)} hitSlop={4} accessibilityRole="switch" accessibilityState={{ checked: !p.hidden }}
            accessibilityLabel={`إظهار ${info.title}`} style={s.btn}>
            <Icon name={p.hidden ? 'eye-off' : 'eye'} size={20} color={p.hidden ? C.muted : C.blue} />
          </Pressable>
        )}
      </View>
    </Animated.View>
  );
}

function Fixed({ text }: { text: string }) {
  return (
    <View style={s.fixed}>
      <Icon name="lock" size={14} color={C.sub} />
      <Text style={s.fixedTxt}>{text}</Text>
    </View>
  );
}

export default function Arrange() {
  const { id: rid, have } = useLocalSearchParams<{ id: string; have?: string }>();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const layout = useHomeLayout();
  // بطاقات هالراوتر بس — الباقي يحتفظ بمكانه
  const can = useMemo(() => {
    const l = (typeof have === 'string' ? have : '').split(',');
    const ok = CARDS.map(c => c.id).filter(id => l.includes(id));
    return new Set<CardId>(ok.length ? ok : CARDS.map(c => c.id));
  }, [have]);
  /** صفحة 4G/5G فيها بطاقات أدوات ← تبويب لكل وحدة */
  const deck = can.has('tools');
  const [tab, setTab] = useState<Group>('page');
  // «كل المزايا» لهالراوتر — اللي هي أصلاً بطاقة في صفحته ما تتكرر
  const [router, setRouter] = useState<SavedRouter | null>(null);
  const quick = useAssistantUnlocked();
  useEffect(() => { if (rid) getRouter(rid).then(setRouter).catch(() => {}); }, [rid]);
  const groups = useMemo(() => !router ? [] : buildFeatureGroups(router, { ...getFeatCache(router.id), quick }, () => () => {}, () => {})
    .map(g => ({ ...g, items: g.items.filter(i => !can.has(i.key as CardId)) })).filter(g => g.items.length), [router, quick, can]);
  const items = useMemo(() => new Map(groups.flatMap(g => g.items).map(i => [i.key, i] as const)), [groups]);
  const tabs = TABS.filter(t => t.id === 'page' || (deck && [...can].some(c => groupOf(c, deck) === t.id)));
  const onPage = (id: CardId) => groupOf(id, deck) === tab && (isFeat(id) ? items.has(featKey(id)) : can.has(id));
  const shown = layout.order.filter(onPage);
  const [adding, setAdding] = useState(false);
  const added = useRef<FeatId | null>(null);
  const toggle = (key: string) => {
    const id: FeatId = `f:${key}`, has = layout.order.includes(id);
    added.current = has ? null : id;
    haptic.tick();
    setHomeLayout(has ? removeFeat(layout, id) : addFeat(layout, id));
  };
  /** بعد الإضافة ننزل للي انضاف عشان يسحبه */
  const doneAdding = () => {
    setAdding(false);
    const id = added.current;
    added.current = null;
    if (!id) return;
    const g = groupOf(id, deck);
    setTab(g);
    const i = layout.order.filter(c => groupOf(c, deck) === g && (isFeat(c) ? items.has(featKey(c)) : can.has(c))).indexOf(id);
    if (i >= 0) setTimeout(() => scroller.current?.scrollTo({ y: Math.max(0, i * H - viewH.current / 3), animated: true }), 450); // بعد ما تنقفل النافذة
  };

  const [drag, setDrag] = useState<CardId | null>(null);
  const [pick, setPick] = useState<CardId | null>(null);
  const dragY = useSharedValue(0);
  const scroller = useRef<RNScrollView>(null);
  const scrollY = useRef(0);
  const maxScroll = useRef(0);
  const viewH = useRef(0);
  const d = useRef({ from: 0, at: 0, dy: 0, pageY: 0, scroll0: 0, timer: null as ReturnType<typeof setInterval> | null });
  const live = useRef({ layout, shown }); live.current = { layout, shown };
  useEffect(() => () => { if (d.current.timer) clearInterval(d.current.timer); }, []);

  const place = () => {
    const L = live.current, t = d.current;
    const y = Math.max(0, Math.min((L.shown.length - 1) * H, t.from * H + t.dy + scrollY.current - t.scroll0));
    dragY.value = y;
    const to = Math.round(y / H);
    if (to !== t.at) {
      const order = moveCard(L.layout.order, L.shown, t.at, to);
      t.at = to;
      live.current = { layout: { ...L.layout, order }, shown: order.filter(onPage) };
      setHomeLayout(live.current.layout);
      haptic.tick();
    }
  };
  const onGrab = (id: CardId) => {
    const i = live.current.shown.indexOf(id);
    const t = d.current;
    if (t.timer) clearInterval(t.timer);
    t.from = t.at = i; t.dy = 0; t.pageY = height / 2; t.scroll0 = scrollY.current;
    dragY.value = i * H;
    setDrag(id);
    haptic.tick();
    t.timer = setInterval(() => {
      const up = insets.top + EDGE, down = height - insets.bottom - EDGE;
      const v = t.pageY < up ? -(up - t.pageY) : t.pageY > down ? t.pageY - down : 0;
      if (!v) return;
      const next = Math.max(0, Math.min(maxScroll.current, scrollY.current + Math.max(-14, Math.min(14, v / 5))));
      if (next === scrollY.current) return;
      scrollY.current = next;
      scroller.current?.scrollTo({ y: next, animated: false });
      place();
    }, 16);
  };
  const onDrag = (dy: number, pageY: number) => { d.current.dy = dy; d.current.pageY = pageY; place(); };
  const onDrop = () => {
    if (d.current.timer) { clearInterval(d.current.timer); d.current.timer = null; }
    setDrag(null);
  };
  const onStep = (id: CardId, by: number) => {
    const i = shown.indexOf(id);
    setHomeLayout({ ...layout, order: moveCard(layout.order, shown, i, i + by) });
  };
  const onHide = (id: CardId) => {
    if (isFeat(id)) { setHomeLayout(removeFeat(layout, id)); return; }
    const hidden = layout.hidden.includes(id) ? layout.hidden.filter(x => x !== id) : [...layout.hidden, id];
    setHomeLayout({ ...layout, hidden });
  };
  const paint = (hex: string | null) => {
    if (!pick) return;
    const colors = { ...layout.colors };
    if (hex) colors[pick] = hex; else delete colors[pick];
    setHomeLayout({ ...layout, colors });
    setPick(null);
  };
  const reset = () => Alert.alert('نرجّع الأصلي؟', 'الترتيب والألوان والمخفي — كلها ترجع مثل أول.', [
    { text: 'لا', style: 'cancel' },
    { text: 'رجّع الأصلي', style: 'destructive', onPress: () => setHomeLayout(DEFAULT_LAYOUT) },
  ]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView ref={scroller as any} scrollEnabled={!drag} scrollEventThrottle={16}
        onScroll={e => { if (!d.current.timer) scrollY.current = e.nativeEvent.contentOffset.y; }}
        onLayout={e => { viewH.current = e.nativeEvent.layout.height; }}
        onContentSizeChange={(_w, h) => { maxScroll.current = Math.max(0, h - viewH.current); }}
        contentContainerStyle={{ padding: 14, paddingBottom: insets.bottom + 32, gap: 10 }}>
        <Text style={s.hint}>اسحب من ☰ عشان ترتّب، واضغط الدائرة تغيّر اللون، والعين تخفي. ينحفظ لحاله لكل راوتراتك.</Text>
        <Pressable onPress={() => setAdding(true)} accessibilityRole="button" style={({ pressed }) => [s.add, pressed && { opacity: 0.85 }]}>
          <Icon name="plus" size={18} color="#ffffff" stroke={2.6} />
          <Text style={s.addTxt}>أضف ميزة من «كل المزايا»</Text>
        </Pressable>
        {tabs.length > 1 && (
          <View style={s.tabs} accessibilityRole="tablist">
            {tabs.map(t => {
              const on = t.id === tab;
              return (
                <Pressable key={t.id} onPress={() => setTab(t.id)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.title}
                  style={({ pressed }) => [s.tab, on && s.tabOn, pressed && { opacity: 0.8 }]}>
                  <Text style={[s.tabTxt, on && s.tabTxtOn]} numberOfLines={1} adjustsFontSizeToFit>{t.title}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
        {tab === 'page' && <Fixed text={deck ? 'ثابت: قراءة الإشارة والتنبيهات فوق، والإعلان مكانه' : 'ثابت فوق: الإشارة والتنبيهات'} />}
        <View style={{ height: shown.length * H }}>
          {/* ترتيب العناصر ثابت (CARDS) والمكان بالحركة — لو تبدّل ترتيبها بالشجرة ينقطع السحب */}
          {[...CARDS.map(c => c.id as CardId).filter(id => can.has(id) && groupOf(id, deck) === tab), ...shown.filter(isFeat).sort()].map(id => (
            <Row key={id} id={id} item={isFeat(id) ? items.get(featKey(id)) : undefined} index={shown.indexOf(id)} count={shown.length} active={drag === id} dragY={dragY}
              hidden={layout.hidden.includes(id)} color={layout.colors[id]}
              onGrab={onGrab} onDrag={onDrag} onDrop={onDrop} onStep={onStep} onHide={onHide} onColor={setPick} />
          ))}
        </View>
        {tab === 'page' && !deck && <Fixed text="ثابت تحت: لوحة الإعلانات" />}
        {!isDefault(layout) && (
          <Pressable onPress={reset} accessibilityRole="button" style={({ pressed }) => [s.reset, pressed && { opacity: 0.8 }]}>
            <Icon name="refresh" size={16} color={C.blue} />
            <Text style={s.resetTxt}>رجّع الأصلي</Text>
          </Pressable>
        )}
      </ScrollView>

      <Modal visible={adding} transparent animationType="slide" onRequestClose={doneAdding}>
        <View style={s.back}>
          <Pressable style={{ flex: 1 }} onPress={doneAdding} accessibilityLabel="إغلاق" />
          <View style={[s.sheet, { maxHeight: height * 0.8, paddingBottom: insets.bottom + 14 }]}>
            <Text style={s.sheetTitle}>اختر ميزة تطلع في صفحتك</Text>
            <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 14 }}>
              {!groups.length && <Text style={s.hint}>افتح صفحة راوترك لين تتحمّل، وارجع هنا.</Text>}
              {groups.map(g => (
                <View key={g.key} style={{ gap: 8 }}>
                  <Text style={s.grp}>{g.title}</Text>
                  <View style={s.pal}>
                    {g.items.map(it => {
                      const on = layout.order.includes(`f:${it.key}`);
                      return (
                        <Pressable key={it.key} onPress={() => toggle(it.key)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={it.title}
                          style={({ pressed }) => [s.palCell, pressed && { opacity: 0.7 }]}>
                          <View style={[s.pickIc, { backgroundColor: it.color }, on && s.palOn]}>
                            <Icon name={it.icon} size={21} color="#ffffff" stroke={2.2} />
                            {on && <View style={s.badge}><Icon name="check" size={12} color="#ffffff" stroke={3.4} /></View>}
                          </View>
                          <Text style={s.pickTxt} numberOfLines={2}>{it.title}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ))}
            </ScrollView>
            <Pressable onPress={doneAdding} accessibilityRole="button" style={({ pressed }) => [s.add, pressed && { opacity: 0.85 }]}><Text style={s.addTxt}>تم</Text></Pressable>
          </View>
        </View>
      </Modal>

      <Modal visible={!!pick} transparent animationType="fade" onRequestClose={() => setPick(null)}>
        <Pressable style={s.back} onPress={() => setPick(null)} accessibilityLabel="إغلاق">
          <Pressable style={[s.sheet, { paddingBottom: insets.bottom + 18 }]} onPress={() => {}}>
            <Text style={s.sheetTitle}>{pick ? `لون ${tr((isFeat(pick) ? items.get(featKey(pick)) : undefined)?.title ?? cardInfo(pick).title)}` : ''}</Text>
            <View style={s.pal}>
              {CARD_COLORS.map(c => {
                const on = !!pick && layout.colors[pick] === c.hex;
                return (
                  <Pressable key={c.hex} onPress={() => paint(c.hex)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={c.name} style={s.palCell}>
                    <View style={[s.palDot, { backgroundColor: c.hex }, on && s.palOn]}>{on && <Icon name="check" size={20} color="#ffffff" stroke={3} />}</View>
                    <Text style={s.palTxt}>{c.name}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Pressable onPress={() => paint(null)} accessibilityRole="button" style={s.reset}><Text style={s.resetTxt}>لونها الأصلي</Text></Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const s = sheet({
  tabs: { flexDirection: 'row-reverse', gap: 6, borderRadius: 16, padding: 4, backgroundColor: C.card, borderWidth: 1, borderColor: C.cardBorder },
  tab: { flexGrow: 1, flexShrink: 1, minHeight: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  tabOn: { backgroundColor: '#2563eb' },
  tabTxt: { color: C.sub, fontFamily: FONT.semibold, fontSize: 12.5 },
  tabTxtOn: { color: '#ffffff' },
  add: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 16, paddingVertical: 13, backgroundColor: '#2563eb' },
  addTxt: { color: '#ffffff', fontFamily: FONT.bold, fontSize: 14.5 },
  grp: { color: C.text, fontFamily: FONT.bold, fontSize: 14, textAlign: 'right' },
  pickIc: { width: 50, height: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -7, right: -7, width: 22, height: 22, borderRadius: 11, backgroundColor: '#047857', alignItems: 'center', justifyContent: 'center' },
  pickTxt: { color: C.text, fontFamily: FONT.medium, fontSize: 11.5, textAlign: 'center', paddingHorizontal: 2 },
  hint: { color: C.sub, fontFamily: FONT.medium, fontSize: 13, lineHeight: 21, textAlign: 'right' },
  fixed: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: C.line, paddingHorizontal: 14, paddingVertical: 11 },
  fixedTxt: { color: C.sub, fontFamily: FONT.semibold, fontSize: 13, textAlign: 'right', flex: 1 },
  rowPos: { position: 'absolute', left: 0, right: 0, top: 0, height: H, shadowColor: '#0b1530', shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, borderRadius: 18 },
  row: { height: H - 8, flexDirection: 'row-reverse', alignItems: 'center', gap: 8, backgroundColor: C.card, borderRadius: 18, borderWidth: 1.5, borderColor: C.cardBorder, paddingHorizontal: 6 },
  grip: { width: 40, height: H - 12, alignItems: 'center', justifyContent: 'center', gap: 4 },
  gripBar: { width: 18, height: 2.5, borderRadius: 2, backgroundColor: C.muted },
  ic: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  txt: { flex: 1, alignItems: 'flex-end' },
  title: { color: C.text, fontFamily: FONT.bold, fontSize: 14.5, textAlign: 'right' },
  sub: { color: C.sub, fontFamily: FONT.regular, fontSize: 11.5, textAlign: 'right' },
  dim: { opacity: 0.42 },
  btn: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: 'rgba(255,255,255,0.75)' },
  reset: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 16, borderWidth: 1.5, borderColor: C.line, paddingVertical: 13 },
  resetTxt: { color: C.blue, fontFamily: FONT.bold, fontSize: 14 },
  back: { flex: 1, backgroundColor: 'rgba(8,12,30,0.5)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: C.card, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 18, gap: 16 },
  sheetTitle: { color: C.text, fontFamily: FONT.bold, fontSize: 17, textAlign: 'center' },
  pal: { flexDirection: 'row-reverse', flexWrap: 'wrap', rowGap: 14 },
  palCell: { width: '25%', alignItems: 'center', gap: 5 },
  palDot: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  palOn: { borderWidth: 3, borderColor: C.text },
  palTxt: { color: C.sub, fontFamily: FONT.medium, fontSize: 12 },
});
