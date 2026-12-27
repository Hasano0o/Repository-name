/**
 * قسم الفنيين (تصميم حسن ٢٨ ديسمبر ٢٠٢٦ — صورتين: ليلي ونهاري): الدليل، وزن الإشارة، صيد الإشارة، طلباتي والتقييم، التسجيل كفني، رفع طلب تركيب.
 * الرسمات مقصوصة من الصورتين بدون كتابة. rid = الراوتر المفتوح (من صفحة الراوتر)؛ بدونه أول راوتر، ولو أكثر من واحد نسأله.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Alert, Dimensions, Image, useWindowDimensions, View as RNView } from 'react-native';
import { router, Href, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { ScrollView, View, Text, Pressable } from '../src/i18n/rn';
import { sheet, EN_MODE } from '../src/i18n';
import { listRouters, SavedRouter } from '../src/store/routers';
import { Icon } from '../src/ui/Icon';
import { TI } from '../src/ui/TechDir';
import { Helmet } from '../src/ui/TechKit';
import { FONT } from '../src/ui/fonts';
import { isDark } from '../src/ui/theme';

const SMALL = Dimensions.get('window').width < 375;
type G2 = [string, string];
type Tone = 'violet' | 'blue' | 'weigh' | 'req' | 'orders' | 'join';
interface T { bg: [string, string, string]; bd: string; tile: G2; wave: string; chev: string }
const TONE: Record<Tone, T> = isDark
  ? {
      violet: { bg: ['#1d0f5c', '#1a0c52', '#4a1ba6'], bd: '#8a4dff', tile: ['#8b45e6', '#4a1c9c'], wave: '#8b3dff', chev: '#4b2394' },
      blue: { bg: ['#0a1c66', '#06154f', '#0a3f9c'], bd: '#35c3ff', tile: ['#1590ff', '#0a3fb0'], wave: '#1d7dff', chev: '#1c3f9c' },
      weigh: { bg: ['#120d4a', '#140d4c', '#43168f'], bd: '#8a4dff', tile: ['#4a48d8', '#241f7c'], wave: '#2f6bff', chev: '#4b2394' },
      req: { bg: ['#150f55', '#160e52', '#3f1a96'], bd: '#5b6bff', tile: ['#8b45e6', '#4a1c9c'], wave: '#a03dff', chev: '#4b2394' },
      orders: { bg: ['#3a1385', '#2a0f6b', '#3a1385'], bd: '#a94dff', tile: ['#8b45e6', '#4a1c9c'], wave: '#8b3dff', chev: '#5a2399' },
      join: { bg: ['#07286b', '#062057', '#083a80'], bd: '#22b8f0', tile: ['#1590ff', '#0a3fb0'], wave: '#1d7dff', chev: '#1c3f8c' },
    }
  : {
      violet: { bg: ['#f0e8ff', '#ece3ff', '#f1ecff'], bd: '#ffffff', tile: ['#a86bff', '#5b2bd0'], wave: '#b79bff', chev: '#d9ccfa' },
      blue: { bg: ['#dcebff', '#e3efff', '#d3e6ff'], bd: '#ffffff', tile: ['#18a8ff', '#0a58d8'], wave: '#7db4ff', chev: '#c6d6fa' },
      weigh: { bg: ['#e6fbf3', '#dcf8ec', '#d9f6ee'], bd: '#ffffff', tile: ['#34dd97', '#059a55'], wave: '#7fdcc8', chev: '#bfe3e4' },
      req: { bg: ['#e9e8ff', '#eae9ff', '#dfe8ff'], bd: '#ffffff', tile: ['#9a62ff', '#5b2bd0'], wave: '#8fb0ff', chev: '#ccd5fa' },
      orders: { bg: ['#fff3df', '#ffeeda', '#ffe0c6'], bd: '#ffffff', tile: ['#ffb84d', '#f08a0c'], wave: '#ffc9a0', chev: '#ffd9a0' },
      join: { bg: ['#e9f2ff', '#e3eeff', '#d9e9ff'], bd: '#ffffff', tile: ['#18a8ff', '#0a58d8'], wave: '#a9ccff', chev: '#c6d6fa' },
    };
const FG = isDark ? '#ffffff' : '#0b1259', SUB = isDark ? '#cdd4f5' : '#3a3f86', CHEV = isDark ? '#ffffff' : '#0b1259';
const IMG = isDark
  ? { hero: require('../assets/images/tech-hub-hero-dark.webp'), top: require('../assets/images/tech-top-dark.webp'), people: require('../assets/images/tech-art-people-dark.webp'), hunt: require('../assets/images/tech-art-hunt-dark.webp'), weigh: require('../assets/images/tech-art-weigh-dark.webp'), req: require('../assets/images/tech-art-req-dark.webp') }
  : { hero: require('../assets/images/tech-hub-hero-light.webp'), top: require('../assets/images/tech-top-light.webp'), people: require('../assets/images/tech-art-people-light.webp'), hunt: require('../assets/images/tech-art-hunt-light.webp'), weigh: require('../assets/images/tech-art-weigh-light.webp'), req: require('../assets/images/tech-art-req-light.webp') };
const HERO_R = isDark ? 754 / 343 : 863 / 389;
const TOP_R = isDark ? 211 / 172 : 231 / 200;

const Chev = ({ t }: { t: T }) => (
  <View style={[s.chev, { backgroundColor: t.chev }]}><Icon name="chevron" size={13} color={CHEV} stroke={3} /></View>
);
function Card({ t, onPress, label, style, children }: { t: T; onPress: () => void; label: string; style?: any; children: ReactNode }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => [s.card, { borderColor: t.bd, shadowColor: isDark ? t.bd : '#3b62b8', backgroundColor: t.bg[1] }, style, pressed && { opacity: 0.86, transform: [{ scale: 0.985 }] }]}>
      <View style={s.clip} pointerEvents="none">
        <LinearGradient colors={t.bg} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={s.fill} />
        <Svg width="100%" height={34} viewBox="0 0 400 46" preserveAspectRatio="none" style={s.wave}>
          <Path d="M0 38C60 22 110 20 170 32S290 40 400 26V46H0z" fill={t.wave} fillOpacity={isDark ? 0.2 : 0.22} />
          <Path d="M0 38C60 22 110 20 170 32S290 40 400 26" stroke={t.wave} strokeOpacity={isDark ? 0.75 : 0.25} strokeWidth={1.4} fill="none" />
        </Svg>
      </View>
      {children}
    </Pressable>
  );
}
/** صف عريض: الأيقونة، النص، الرسمة، السهم */
function Row({ icon, title, sub, art, ratio, onPress, tone }: { icon: ReactNode; title: string; sub: string; art: number; ratio: number; onPress: () => void; tone: Tone }) {
  const t = TONE[tone], ah = SMALL ? 54 : 64;
  return (
    <Card t={t} onPress={onPress} label={title} style={s.row}>
      <LinearGradient colors={t.tile} style={s.tile}>{icon}</LinearGradient>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={s.rowT} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{title}</Text>
        <Text style={s.rowS} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>{sub}</Text>
      </View>
      <Image source={art} resizeMode="contain" style={{ width: Math.min(ah * ratio, SMALL ? 62 : 78), height: ah }} />
      <Chev t={t} />
    </Card>
  );
}
/** بطاقة صغيرة (طلباتي · أنت فني؟) */
function Small({ icon, title, sub, onPress, tone }: { icon: ReactNode; title: string; sub: string; onPress: () => void; tone: Tone }) {
  const t = TONE[tone];
  return (
    <Card t={t} onPress={onPress} label={title} style={s.small}>
      <View style={{ flex: 1, minWidth: 0, alignItems: 'center', gap: 1 }}>
        {icon}
        <Text style={s.smallT} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
        <Text style={s.smallS} numberOfLines={3}>{sub}</Text>
      </View>
      <Chev t={t} />
    </Card>
  );
}
const Line = ({ d, color, size }: { d: string; color: string; size: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24"><Path d={d} stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
);
const USERS = 'M9 11a3.6 3.6 0 1 0 0-7.2A3.6 3.6 0 0 0 9 11zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6zM16 4.2a3.3 3.3 0 0 1 0 6.4M18 14.3c2.2.6 3.5 2.8 3.5 5.7';
const PLUS = 'M9.5 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2.5 21c0-4 3.1-6.5 7-6.5 2 0 3.7.6 5 1.8M19 13v7M15.5 16.5h7';

type Go = 'signalpro' | 'hunt';
const NEED: Record<Go, string> = {
  signalpro: 'وزن الإشارة يقرأ من الراوتر نفسه. اتصل بالواي فاي حقه وأضفه.',
  hunt: 'صيد الإشارة يقرأ من الراوتر نفسه. اتصل بالواي فاي حقه وأضفه.',
};

export default function TechHub() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { rid } = useLocalSearchParams<{ rid?: string }>();
  const [list, setList] = useState<SavedRouter[] | null>(null);
  const [pick, setPick] = useState<Go | null>(null);
  useEffect(() => { listRouters().then(l => setList(l.filter(r => r.driverId !== 'device'))).catch(() => setList([])); }, []);

  /** أداة تحتاج راوتر: المفتوح، أو الوحيد، أو نسأله أي واحد */
  const open = (go: Go) => () => {
    const to = (id: string) => router.push(`/${go}/${id}` as Href);
    if (rid) return to(rid);
    if (!list) return;
    if (!list.length) {
      return Alert.alert('أضف الراوتر أول', NEED[go], [
        { text: 'إلغاء', style: 'cancel' }, { text: 'إضافة راوتر', onPress: () => router.push('/add-router' as Href) }]);
    }
    if (list.length === 1) return to(list[0].id);
    setPick(p => (p === go ? null : go));
  };
  const picker = (go: Go) => pick === go && list && (
    <View style={s.pick}>
      <Text style={s.pickT}>أي راوتر؟</Text>
      {list.map(r => (
        <Pressable key={r.id} onPress={() => router.push(`/${go}/${r.id}` as Href)} accessibilityRole="button" style={({ pressed }) => [s.pickRow, pressed && { opacity: 0.7 }]}>
          <Icon name="router" size={18} color={FG} />
          <Text style={[s.pickT, { flex: 1 }]} numberOfLines={1}>{r.name}</Text>
        </Pressable>
      ))}
    </View>
  );
  const w = Math.min(width, 620) - 20, heroH = w / HERO_R, z = w / 370, topW = Math.min(118, width * 0.29);

  return (
    <LinearGradient colors={isDark ? ['#030a2c', '#040a30', '#06104a'] : ['#c3dcfd', '#e6f0ff', '#dbe8fd']} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 28 }} showsVerticalScrollIndicator={false}>
        <Image source={IMG.top} resizeMode="stretch" style={{ position: 'absolute', right: 0, top: insets.top, width: topW, height: topW / TOP_R }} />
        <RNView style={[F.bar, { marginTop: insets.top + 6 }]}>
          <Image source={require('../assets/images/icon.png')} style={s.logo} />
          <Text style={s.brand}>Bandly</Text>
          <RNView style={F.back}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={8} accessibilityRole="button" accessibilityLabel="رجوع"
            style={({ pressed }) => [F.backBtn, pressed && { opacity: 0.7 }]}>
            <Icon name="back" size={21} color={FG} stroke={3} />
          </Pressable>
          </RNView>
        </RNView>
        <View style={{ alignItems: 'center', gap: 6 }}>
          <LinearGradient colors={isDark ? ['#0a0f3a', '#150f45'] : ['#0b2f9c', '#0a1f74']} style={s.gold}>
            <Helmet size={27} />
            <Text style={s.goldT} numberOfLines={1} accessibilityRole="header">قسم الفنيين</Text>
          </LinearGradient>
          <Text style={s.lead}>دليلك لخدمات تركيب وصيانة الراوتر وتحسين الشبكة</Text>
        </View>
        <RNView style={{ width: w, height: heroH, alignSelf: 'center', marginTop: 6 }}>
          <Image source={IMG.hero} resizeMode="stretch" style={{ width: w, height: heroH }} />
          <RNView pointerEvents="none" style={[F.heroTxt, { top: heroH * 0.21, left: w * 0.058, width: w * 0.37 }]}>
            <Image source={require('../assets/images/icon.png')} style={{ width: 31 * z, height: 31 * z, borderRadius: 9 * z }} />
            <Text style={[F.heroB, { fontSize: 23 * z, lineHeight: 30 * z }]} maxFontSizeMultiplier={1}>Bandly</Text>
            <Text style={[F.heroS, { fontSize: (EN_MODE ? 11 : 12.5) * z, lineHeight: (EN_MODE ? 15 : 18.5) * z }]} numberOfLines={3} maxFontSizeMultiplier={1}>{'شبكة فنيين معتمدين\nفي خدمتك'}</Text>
            <RNView style={F.heroL} />
          </RNView>
        </RNView>
        <View style={s.body}>
          <Row tone="violet" art={IMG.people} ratio={1.04} icon={<Line d={USERS} color="#ffffff" size={29} />} title="الفنيون والتقييمات" sub={'دليل الفنيين المعتمدين\nمع التقييمات والخدمات'} onPress={() => router.push('/techs' as Href)} />
          <Row tone="weigh" art={IMG.weigh} ratio={isDark ? 1.42 : 1.17} icon={<TI n="bars" size={28} c="#ffffff" />} title="وزن الإشارة المتقدم" sub={'قراءات 4G و 5G وتحليل شامل\nلجودة الشبكة'} onPress={open('signalpro')} />
          {picker('signalpro')}
          <Row tone="blue" art={IMG.hunt} ratio={1.2} icon={<Icon name="aim" size={31} color="#ffffff" stroke={2.1} />} title="صيد الإشارة" sub={'تحديد أفضل اتجاه للبرج\nورفع قوة الإشارة خطوة بخطوة'} onPress={open('hunt')} />
          {picker('hunt')}
          <View style={s.two}>
            <Small tone="orders" icon={<Icon name="star" size={25} color={isDark ? '#ff7be5' : '#f08a0c'} stroke={2} />} title="طلباتي والتقييم" sub="تابع طلباتك وتقييماتك" onPress={() => router.push('/techs?tab=orders' as Href)} />
            <Small tone="join" icon={<Line d={PLUS} color={isDark ? '#22d3f5' : '#0a9be8'} size={25} />} title="أنت فني ؟" sub={'سجل معنا الآن\nوانضم إلى شبكة Bandly'} onPress={() => router.push('/techs?me=1' as Href)} />
          </View>
          <Row tone="req" art={IMG.req} ratio={1.06} icon={<Icon name="video" size={28} color="#ffffff" stroke={2} />} title="رفع طلب تركيب" sub="اطلب زيارة فني معتمد إلى موقعك" onPress={() => router.push('/techs?req=1' as Href)} />
        </View>
      </ScrollView>
    </LinearGradient>
  );
}

/** أماكن ثابتة باللغتين (الصورة ما تنقلب) — خارج sheet */
const F = {
  bar: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, gap: 9, height: 46 },
  back: { position: 'absolute' as const, left: 14, top: 2 },
  backBtn: { width: 42, height: 42, borderRadius: 13, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: isDark ? '#0b1a4a' : '#eaf2ff', borderWidth: 1, borderColor: isDark ? '#24408a' : '#ffffff' },
  heroTxt: { position: 'absolute' as const, alignItems: 'flex-start' as const },
  heroB: { color: FG, fontFamily: FONT.num, transform: [{ skewX: '-9deg' }], marginTop: 3, marginLeft: 2 },
  heroS: { color: isDark ? '#ffffff' : '#14246b', fontWeight: '700' as const, textAlign: 'left' as const },
  heroL: { width: 38, height: 3.5, borderRadius: 2, backgroundColor: isDark ? '#9b4dff' : '#7a35ea', marginTop: 6 },
};
const FILL = { position: 'absolute' as const, left: 0, right: 0, top: 0, bottom: 0 };
const s = sheet({
  fill: FILL,
  clip: { ...FILL, borderRadius: 17, overflow: 'hidden' },
  logo: { width: 31, height: 31, borderRadius: 9 },
  brand: { color: FG, fontSize: 24, lineHeight: 32, fontFamily: FONT.num, transform: [{ skewX: '-9deg' }] },
  gold: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, borderWidth: 1.6, borderColor: '#f5bf4f', borderRadius: 999, paddingVertical: 3, paddingHorizontal: 24 },
  goldT: { color: '#ffc94d', fontSize: 19, lineHeight: 29, fontWeight: '800' },
  lead: { color: isDark ? '#d5dcf8' : '#0b1259', fontSize: SMALL ? 11.5 : 12.5, lineHeight: 20, fontWeight: '600', textAlign: 'center', paddingHorizontal: 12 },
  body: { paddingHorizontal: 10, gap: 9, marginTop: 9, width: '100%', maxWidth: 620, alignSelf: 'center' },
  card: { borderRadius: 18.5, borderWidth: isDark ? 1.4 : 2, shadowOpacity: isDark ? 0.45 : 0.16, shadowRadius: isDark ? 8 : 7, shadowOffset: { width: 0, height: isDark ? 0 : 3 }, elevation: isDark ? 0 : 3 },
  wave: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: SMALL ? 7 : 9, minHeight: 78, paddingVertical: 6, paddingRight: 11, paddingLeft: 13 },
  tile: { width: SMALL ? 44 : 50, height: SMALL ? 44 : 50, borderRadius: 13, alignItems: 'center', justifyContent: 'center', borderWidth: isDark ? 1 : 0, borderColor: '#ffffff40' },
  rowT: { color: FG, fontSize: SMALL || EN_MODE ? 14.5 : 16.5, lineHeight: 25, fontWeight: '800', textAlign: 'right' },
  rowS: { color: SUB, fontSize: SMALL ? 10.5 : 11.5, lineHeight: 17, fontWeight: '600', textAlign: 'right' },
  chev: { width: 23, height: 23, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  two: { flexDirection: 'row-reverse', gap: 9 },
  small: { flex: 1, minWidth: 0, flexDirection: 'row-reverse', alignItems: 'center', gap: 2, minHeight: 94, paddingVertical: 7, paddingHorizontal: 11 },
  smallT: { color: FG, fontSize: EN_MODE ? 12 : SMALL ? 13.5 : 15, lineHeight: 23, fontWeight: '800', textAlign: 'center' },
  smallS: { color: SUB, fontSize: SMALL ? 9.5 : 10.5, lineHeight: 15.5, fontWeight: '600', textAlign: 'center' },
  pick: { gap: 8, borderRadius: 18, backgroundColor: isDark ? '#0d1a52' : '#ffffff', padding: 12 },
  pickRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, minHeight: 44, borderRadius: 12, paddingHorizontal: 12, backgroundColor: isDark ? '#ffffff1f' : '#e6eeff' },
  pickT: { color: FG, fontSize: 15, fontWeight: '800', textAlign: 'right' },
});
