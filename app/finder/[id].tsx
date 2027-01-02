/** «ولّف على كيفك» (كان «أفضل إعداد») — تصميم حسن ٢ يناير ٢٠٢٧: وش أهم شي عندك؟ · تحكّم بنفسك · الدمج ينطوي في سطر */
import { useEffect, useState } from 'react';
import { Image, useWindowDimensions, View as RNView } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, router, Href } from 'expo-router';
import { View, Text, Pressable } from '../../src/i18n/rn';
import { bandsAvailable } from '../../src/store/bandsAvail';
import { getRouter } from '../../src/store/routers';
import { devLab, loadDevLab } from '../../src/utils/devLab';
import { homeReady } from '../../src/utils/homeTune';
import { Icon, IconName } from '../../src/ui/Icon';
import { isDark } from '../../src/ui/theme';
import { Glyph, L, Panel } from '../../src/ui/LockDeck';
import { ScenePage, VIOLET } from '../../src/ui/SceneKit';
import { Hi, Hue, HUES, InfoCard, MT, Tag } from '../../src/ui/MergeKit';
import { EN_MODE, sheet } from '../../src/i18n';

const HERO = isDark ? require('../../assets/images/best-hero-dark.webp') : require('../../assets/images/best-hero-light.webp');

interface Item { key: string; icon: IconName; hue: Hue; title: string; sub: string; isNew?: boolean; path: string; /** باراميتر إضافي للشاشة (مثل ?t=lte) */ query?: string }

const USES: Item[] = [
  { key: 'game', icon: 'game', hue: 'pink', title: 'لعب', sub: 'أقل بنق لسيرفر لعبتك', path: 'ping' },
  { key: 'speed', icon: 'speed', hue: 'violet', title: 'سرعة', sub: 'أعلى تحميل يقدر عليه راوترك', path: 'optimize' },
  { key: 'home', icon: 'homeplay', hue: 'green', title: 'مقاطع وبيت', sub: 'نت ثابت لكل الأجهزة', path: 'optimize', query: '?use=home' },
];
const MANUAL: Item[] = [
  { key: 'bands', icon: 'sliders', hue: 'blue', title: 'تثبيت الترددات', sub: 'اختيار يدوي ووضع الشبكة', path: 'bands' },
  { key: 'advisor', icon: 'antenna', hue: 'green', title: 'أقوى برج', sub: 'يقارن الأبراج حولك، وما يغيّر إلا بإذنك', path: 'advisor' },
];
const MERGE: Item[] = [
  { key: 'ca', icon: 'layers', hue: 'blue', title: 'دمج 4G + 4G', sub: 'مثل B1+B3 و B3+B20', path: 'calab' },
  { key: 'nsa', icon: 'layers', hue: 'amber', title: 'دمج 4G + 5G (NSA)', sub: 'مثل B20+n78 و B1+n41', path: 'nsacombo' },
  { key: 'nrdual', icon: 'layers', hue: 'violet', title: 'دمج 5G المزدوج', sub: 'مثل n77+n77 و n78+n78', path: 'nrdual' },
  { key: 'nrprimary', icon: 'layers', hue: 'teal', title: 'دمج 5G الأساسي', sub: 'n77 أو غيره أساسي، والرفع يمشي عليه', isNew: true, path: 'nrprimary' },
  { key: 'ltedual', icon: 'layers', hue: 'green', title: 'دمج 4G المزدوج', sub: 'مثل B3+B3 و B1+B1', isNew: true, path: 'nrdual', query: '?t=lte' },
];
/** الأدوات اللي تثبّت ترددات — تنخفي لو الراوتر ما يسمح */
const BAND_PATHS = ['optimize', 'ping', 'bands', 'calab', 'nsacombo', 'nrdual', 'nrprimary'];

function Row({ hue, icon, title, sub, isNew, big, open, onPress }: Omit<Item, 'key' | 'path'> & { big?: boolean; /** سطر ينطوي: مفتوح؟ */ open?: boolean; onPress: () => void }) {
  const h = HUES[hue], fold = open !== undefined, box = big ? 46 : 40;
  const g: [string, string] = !fold ? h.g : isDark ? ['#1c1258', '#141048'] : ['#f6f1ff', '#f9f6ff'];
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} accessibilityHint={sub} accessibilityState={fold ? { expanded: open } : undefined} style={({ pressed }) => [pressed && { opacity: 0.8 }]}>
      <LinearGradient colors={g} start={{ x: 1, y: 0.5 }} end={{ x: 0, y: 0.5 }} style={[s.row, big && s.rowBig, { borderColor: h.line }]}>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 11 }}>
          <RNView style={[s.ic, { width: box, height: box, backgroundColor: isDark ? h.box : '#ffffffa6' }]}><Icon name={icon} size={big ? 26 : 24} color={h.fg} stroke={2} /></RNView>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 7 }}>
              <Text style={[s.rowT, big && s.rowTBig]}>{title}</Text>
              {isNew && <Tag text="جديد" />}
            </View>
            <Hi text={sub} color={h.fg} style={s.rowS} />
          </View>
          <RNView style={{ transform: [{ rotate: fold ? (open ? '-90deg' : '90deg') : EN_MODE ? '0deg' : '180deg' }] }}><Icon name="chevron" size={18} color={h.fg} stroke={2.4} /></RNView>
        </View>
      </LinearGradient>
    </Pressable>
  );
}

export default function Finder() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const small = useWindowDimensions().width < 370;
  const [merge, setMerge] = useState(false);
  // راوتر صفحته ما فيها تثبيت ترددات (نوكيا 3.1 / 5G-24W-A…) ← نخفي الأدوات اللي تحتاجه بدل ما تفتح وتطلّع خطأ
  const [noBands, setNoBands] = useState(false);
  /** «مقاطع وبيت» تحت التجربة (utils/homeTune) */
  const [home, setHome] = useState(false);
  useEffect(() => {
    bandsAvailable(String(id)).then(v => setNoBands(v === false)).catch(() => {});
    (async () => {
      const r = await getRouter(String(id));
      await loadDevLab();
      setHome(homeReady(r?.driverId, devLab.zteDns));
    })().catch(() => {});
  }, [id]);
  const can = (it: Item) => !(noBands && BAND_PATHS.includes(it.path)) && (it.key !== 'home' || home);
  const uses = USES.filter(can), manual = MANUAL.filter(can), merges = MERGE.filter(can);
  const row = (it: Item, big?: boolean) => (
    <Row key={it.key} hue={it.hue} icon={it.icon} title={it.title} sub={it.sub} isNew={it.isNew} big={big}
      onPress={() => router.push(`/${it.path}/${id}${it.query ?? ''}` as Href)} />
  );
  const line = isDark ? '#2f56c0' : '#fff';
  return (
    <ScenePage art="best" title="ولّف على كيفك" sub="أفضل إعداد لاستخدامك" icon={null}>
      {noBands && <Text style={MT.warn}>راوترك ما يسمح بتثبيت الترددات من صفحته، فأخفينا الأدوات اللي تحتاجه.</Text>}
      {uses.length > 0 && (
        <Panel line={line} style={s.card}>
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.lead}>وش أهم شي عندك؟</Text>
              <Text style={s.leadS}>اختر، والتطبيق يجرّب ويقيس ويثبّت لك الأفضل</Text>
            </View>
            <Image source={HERO} resizeMode="cover" style={{ width: small ? 104 : 126, height: small ? 62 : 70, borderRadius: 15 }} />
          </View>
          {uses.map(it => row(it, true))}
          <Text style={s.note}>التجربة تاخذ وقت والنت بيقطع ويرجع، لا تبدأ وأنت في قيم</Text>
        </Panel>
      )}
      <Panel line={line} style={s.card}>
        <Text style={s.lead}>تحكّم بنفسك</Text>
        {manual.map(it => row(it))}
        {merges.length > 0 && (
          <Row hue="violet" icon="layers" title="الدمج (متقدّم)" sub="5 أنواع · لسرعة أعلى لو برجك يدعمه" open={merge} onPress={() => setMerge(v => !v)} />
        )}
        {merge && merges.map(it => row(it))}
      </Panel>
      <InfoCard icon={<Glyph n="shield" size={33} color={VIOLET} w={1.9} />} text="«القفل الآمن»: نقيس قبل وبعد، ولو صار أسوأ نرجّع وضعك تلقائياً." />
    </ScenePage>
  );
}

const s = sheet({
  card: { gap: 10, borderRadius: 20, padding: 14 },
  lead: { color: L.text, fontSize: 17, lineHeight: 28, fontWeight: '800', textAlign: 'right' },
  leadS: { color: L.sub, fontSize: 12.5, lineHeight: 20, fontWeight: '600', textAlign: 'right' },
  note: { color: L.sub, fontSize: 11.8, lineHeight: 19, fontWeight: '600', textAlign: 'center' },
  row: { borderRadius: 17, borderWidth: 1.2, paddingVertical: 9, paddingHorizontal: 12 },
  rowBig: { borderWidth: 1.8, paddingVertical: 12 },
  ic: { borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  rowT: { color: L.text, fontSize: 14.5, lineHeight: 24, fontWeight: '800', textAlign: 'right', flexShrink: 1 },
  rowTBig: { fontSize: 16.5, lineHeight: 27 },
  rowS: { color: L.sub, fontSize: 12, lineHeight: 19, fontWeight: '600', textAlign: 'right' },
});
