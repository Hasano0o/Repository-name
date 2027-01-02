/**
 * إطار صفحات «اختبار السرعة» و«العائلة» و«محسّن الألعاب» — تصميم حسن ٢٨ ديسمبر ٢٠٢٦ (٦ صور: ليلي ونهاري).
 * الترويسات *-top-*.webp مقصوصة من صوره بدون كتابة. الألوان والبطاقات من LockDeck. عرض بس.
 */
import { ReactElement, ReactNode, useState } from 'react';
import { Image, ScrollView as RNScroll, useWindowDimensions, View as RNView, type RefreshControlProps } from 'react-native';
import { router, Href, useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { View, Text, Pressable } from '../i18n/rn';
import { EN_MODE, sheet } from '../i18n';
import { Icon } from './Icon';
import { DeckCtx } from './GlassCard';
import { fitW, FONT } from './fonts';
import { isDark } from './theme';
import { L } from './LockDeck';

/** w×h مقاس الرسمة · s0 السطر اللي يجي تحت شريط الحالة · c0/c1 لونها فوق وتحت · navy ترويسة كحلية */
const TOP = isDark
  ? {
      speed: { img: require('../../assets/images/speed-top-dark.webp'), w: 1024, h: 140, s0: 10, c0: '#010b2e', c1: '#0b1d6b', navy: true },
      family: { img: require('../../assets/images/family-top-dark.webp'), w: 852, h: 178, s0: 26, c0: '#05103c', c1: '#101a5c', navy: true },
      game: { img: require('../../assets/images/game-top-dark.webp'), w: 852, h: 143, s0: 12, c0: '#031549', c1: '#0c227c', navy: true },
      merge: { img: require('../../assets/images/merge-top-dark.webp'), w: 852, h: 146, s0: 12, c0: '#020f3a', c1: '#031754', navy: true },
      best: { img: require('../../assets/images/best-top-dark.webp'), w: 852, h: 142, s0: 8, c0: '#020d37', c1: '#061855', navy: true },
      tune: { img: require('../../assets/images/tune-top-dark.webp'), w: 813, h: 288, s0: 58, c0: '#00081e', c1: '#010e32', navy: true },
    }
  : {
      speed: { img: require('../../assets/images/speed-top-light.webp'), w: 887, h: 158, s0: 18, c0: '#021b60', c1: '#3463c8', navy: true },
      family: { img: require('../../assets/images/family-top-light.webp'), w: 1024, h: 149, s0: 4, c0: '#d7e6fb', c1: '#b9d6fb', navy: false },
      game: { img: require('../../assets/images/game-top-light.webp'), w: 852, h: 154, s0: 14, c0: '#dfebfd', c1: '#b9d6fb', navy: false },
      merge: { img: require('../../assets/images/merge-top-light.webp'), w: 852, h: 147, s0: 10, c0: '#e5f1fd', c1: '#a8d4fc', navy: false },
      best: { img: require('../../assets/images/best-top-light.webp'), w: 852, h: 146, s0: 10, c0: '#e0edfc', c1: '#a3d0fb', navy: false },
      tune: { img: require('../../assets/images/tune-top-light.webp'), w: 813, h: 288, s0: 58, c0: '#0747a6', c1: '#0750cd', navy: true },
    };
const TUNE_PAGE: [string, string, string] = isDark ? ['#000717', '#020a20', '#000719'] : ['#e6ecfd', '#e8edfd', '#d8e4fd'];
export type SceneArt = keyof typeof TOP;

export function ScenePage({ art, title, sub, icon, children, refreshControl, onBack }: {
  art: SceneArt; title: string; sub: string; icon: ReactNode; children: ReactNode; refreshControl?: ReactElement<RefreshControlProps>; onBack?: () => void;
}) {
  const t = TOP[art];
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const focused = useIsFocused();
  const [past, setPast] = useState(false);
  const small = width < 370;
  const k = width / t.w;
  const h = Math.min(t.h * k, 150);
  const y = insets.top - t.s0 * k;
  const head = Math.max(y + h, insets.top + (small ? 46 : 52));
  /** «ولّف على كيفك»: ترويسة أطول وعنوان أكبر، والصفحة أغمق بالليل (صور حسن ٢ يناير) */
  const tall = art === 'tune';
  const navyBack = t.navy && !(tall && !isDark);
  const fg = t.navy ? '#ffffff' : L.text;
  return (
    <LinearGradient colors={tall ? TUNE_PAGE : L.page} style={{ flex: 1 }}>
      {focused && <StatusBar style={isDark || (t.navy && !past) ? 'light' : 'dark'} />}
      <RNScroll contentContainerStyle={{ paddingBottom: insets.bottom + 36 }} showsVerticalScrollIndicator={false} refreshControl={refreshControl} keyboardShouldPersistTaps="handled"
        scrollEventThrottle={64} onScroll={e => { const p = e.nativeEvent.contentOffset.y > 45; if (p !== past) setPast(p); }}>
        <LinearGradient colors={[t.c1, t.c1 + '00']} style={{ position: 'absolute', left: 0, right: 0, top: y + h - 1, height: isDark ? 60 : 130 }} />
        <RNView style={{ position: 'absolute', left: 0, right: 0, top: 0, height: Math.max(0, y + 1), backgroundColor: t.c0 }} />
        <Image source={t.img} resizeMode="cover" style={{ position: 'absolute', left: 0, top: y, width, height: h }} />
        <RNView style={{ height: head, paddingTop: insets.top + (tall ? 42 * k : 0), alignItems: 'center' }}>
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 7 }}>
            <Text style={[s.title, { color: fg }, small && { fontSize: 18, lineHeight: 27 }, tall && { fontSize: EN_MODE ? (small ? 18 : 22) : small ? 22 : 26, lineHeight: small ? 32 : 37 }]} maxFontSizeMultiplier={1} accessibilityRole="header">{title}</Text>
            {icon}
          </View>
          <Text style={[s.sub, { color: t.navy ? '#d6e0ff' : L.sub }, small && { fontSize: 10.5, lineHeight: 16 }, tall && { fontSize: EN_MODE ? (small ? 10.5 : 12) : small ? 11.8 : 13.5, lineHeight: small ? 18 : 21 }]} maxFontSizeMultiplier={1} numberOfLines={1}>{sub}</Text>
          <RNView style={{ position: 'absolute', left: 12, top: insets.top + (tall ? 10 : 6) }}>
            <Pressable onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/' as Href)))} hitSlop={10} accessibilityRole="button" accessibilityLabel="رجوع">
              <RNView style={[s.back, navyBack ? s.backNavy : s.backLight]}><Icon name="back" size={18} color={navyBack ? '#fff' : '#23209a'} stroke={3} /></RNView>
            </Pressable>
          </RNView>
        </RNView>
        <View style={s.body}><DeckCtx.Provider value={true}>{children}</DeckCtx.Provider></View>
      </RNScroll>
    </LinearGradient>
  );
}

const P = {
  swap: 'M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4',
  hourglass: 'M6 3h12M6 21h12M7.500 3v3.500c0 2.500 4.500 4 4.500 5.500s-4.500 3-4.500 5.500V21M16.500 3v3.500c0 2.500-4.500 4-4.500 5.500s4.500 3 4.500 5.500V21',
  cloudDown: 'M7 18.500a4.500 4.500 0 0 1-.6-8.900A6 6 0 0 1 18 8.800a4.900 4.900 0 0 1-.5 9.700zM12 9.500v5.500M9.500 12.800l2.500 2.500 2.500-2.500',
  cloudUp: 'M7 18.500a4.500 4.500 0 0 1-.6-8.900A6 6 0 0 1 18 8.800a4.900 4.900 0 0 1-.5 9.700zM12 15.500V10M9.500 12.200L12 9.700l2.500 2.500',
  history: 'M4 12a8.200 8.200 0 1 0 2.600-6L4 8.500M4 4v4.500h4.500M12 8v4.300l3 1.700',
  play: 'M7 4.200v15.600c0 .8.900 1.300 1.600.9l12-7.800c.6-.4.6-1.300 0-1.700l-12-7.800c-.7-.5-1.600 0-1.600.8z',
  bolt: 'M13.500 2.500L5 13.500h6L10 21.500l9-12h-6.200z',
  scale: 'M12 4v16M8 20h8M5 7h14M5 7l-2.800 6.500h5.600zM19 7l-2.800 6.500h5.600z',
  nodes: 'M12 7.500L6.500 16M12 7.500l5.500 8.500M8.500 18h7',
  cube: 'M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9',
  updown: 'M8 20V5M4 9l4-4 4 4M16 4v15M12 15l4 4 4-4',
  people: 'M9 11.500a3.700 3.700 0 1 0 0-7.400 3.700 3.700 0 0 0 0 7.400zM2.500 20c0-3.800 2.700-6 6.500-6s6.500 2.200 6.500 6zM15.500 4.400a3.500 3.500 0 0 1 0 6.800M17.500 14.300c2.500.6 4 2.700 4 5.700h-2.500',
  stopwatch: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4.200l2.500 1.500M10 2.200h4M12 2.200V5M18.500 5.500L20 7',
  calendar: 'M5 5h14a1.500 1.500 0 0 1 1.500 1.500v12A1.500 1.500 0 0 1 19 20H5a1.500 1.500 0 0 1-1.500-1.500v-12A1.500 1.500 0 0 1 5 5zM3.500 10h17M8 2.800V7M16 2.800V7',
  bookmark: 'M6 3.500h12V21l-6-4.500L6 21z',
  infinity: 'M7 8.500c4 0 6 7 10 7a3.500 3.500 0 0 0 0-7c-4 0-6 7-10 7a3.500 3.500 0 0 1 0-7z',
  monitor: 'M3.500 4.500h17v12h-17zM9 20.500h6M12 16.500v4',
  laptop: 'M5 5h14v10.500H5zM2.500 19h19',
  tablet: 'M5 3h14v18H5zM11 18.300h2',
  phone: 'M7.500 2.500h9v19h-9zM11 18.800h2',
  router: 'M3.500 13h17v6h-17zM7 13V6M17 13V6M7 16h.01M10 16h.01',
  tv: 'M3 6.500h18v11H3zM8 21h8M8.500 2.500l3.500 4 3.500-4',
};
export type SGlyph = keyof typeof P;
export const SG = ({ n, color, size = 22, w = 1.900, fill }: { n: SGlyph; color: string; size?: number; w?: number; fill?: string }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d={P[n]} stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" fill={fill ?? 'none'} />
    {n === 'nodes' && <><Circle cx={12} cy={5} r={2.500} stroke={color} strokeWidth={w} fill="none" /><Circle cx={5.500} cy={18} r={2.500} stroke={color} strokeWidth={w} fill="none" /><Circle cx={18.500} cy={18} r={2.500} stroke={color} strokeWidth={w} fill="none" /></>}
  </Svg>
);
/** نوع الجهاز من اسمه — تخمين للأيقونة بس */
export function devGlyph(name: string): SGlyph {
  const n = name.toLowerCase();
  if (/ipad|آيباد|ايباد|تابلت|tablet|\btab\b|pad[-_ ]|matepad|galaxy-?tab/.test(n)) return 'tablet';
  if (/tv|تلفزيون|شاشة|roku|chromecast|shield|bravia/.test(n)) return 'tv';
  if (/^re\d|router|extender|repeater|mesh|deco|\bap\b/.test(n)) return 'router';
  if (/لابتوب|book|laptop|thinkpad|desktop-|win/.test(n)) return 'laptop';
  if (/phone|android|galaxy|redmi|xiaomi|infinix|honor|huawei|oppo|vivo|realme|pixel|tecno|جوال|\bs\d\d/.test(n)) return 'phone';
  return 'monitor';
}
/** سحابة برتقالية عامة لخادم القياس */
export const OrangeCloud = ({ size = 34 }: { size?: number }) => (
  <Svg width={size} height={size * 0.62} viewBox="0 0 34 21"><Path d="M8 20a6 6 0 0 1-.8-11.900A9 9 0 0 1 24.300 6.500 7 7 0 0 1 27 20z" fill="#ff8a1f" /><Path d="M19 20h9a5 5 0 0 0 .5-9.900c-.9 0-1.800.2-2.500.6-.8 4.300-3.500 7.300-7 9.300z" fill="#ffb347" /></Svg>
);
export function Warn({ size = 24 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M12 3L1.900 20.500h20.200z" fill={isDark ? '#ffc21f' : '#ff9416'} stroke={isDark ? '#ffc21f' : '#ff9416'} strokeWidth={2} strokeLinejoin="round" /><Rect x={11} y={9} width={2} height={6} rx={1} fill={isDark ? '#5a3200' : '#fff'} /><Circle cx={12} cy={17.500} r={1.200} fill={isDark ? '#5a3200' : '#fff'} />
    </Svg>
  );
}
/** مربع أيقونة بنفسجي */
export function VBox({ children, size = 46 }: { children: ReactNode; size?: number }) {
  return <LinearGradient colors={isDark ? ['#6a2fd0', '#3a1c98'] : ['#8a4bf0', '#5a28d0']} style={{ width: size, height: size, borderRadius: size * 0.27, alignItems: 'center', justifyContent: 'center', borderWidth: isDark ? 1 : 0, borderColor: '#9a6bff' }}>{children}</LinearGradient>;
}
/** زر عريض بتدرّج */
export function SceneBtn({ text, icon, onPress, busy, colors, flex, height = 46 }: { text: string; icon?: ReactNode; onPress: () => void; busy?: boolean; colors?: [string, string, ...string[]]; flex?: boolean; height?: number }) {
  return (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button" accessibilityLabel={text} style={({ pressed }) => [s.btn, flex && { flex: 1 }, busy && { opacity: 0.5 }, pressed && { opacity: 0.85 }]}>
      <LinearGradient colors={colors ?? (isDark ? ['#2f9cff', '#4a2bf0', '#c05cff'] : ['#0a6cff', '#3a40f0', '#8a35f0'])} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.3 }} style={[s.btnIn, { minHeight: height }]}>
        {icon}
        <Text style={[s.btnT, { minWidth: 0, width: fitW(text, 16), textAlign: 'center' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{text}</Text>
      </LinearGradient>
    </Pressable>
  );
}
/** عنوان بطاقة: أيقونة يمين وعنوان، وتحته سطر */
export function CardHead({ icon, title, sub, right }: { icon: ReactNode; title: string; sub?: string; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 9 }}>
      {icon}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.cardT}>{title}</Text>
        {!!sub && <Text style={s.cardS}>{sub}</Text>}
      </View>
      {right}
    </View>
  );
}
export const VLine = ({ h = 34 }: { h?: number }) => <RNView style={{ width: 1.2, height: h, backgroundColor: isDark ? '#34539c' : '#b3c3ea' }} />;
export const VIOLET = isDark ? '#b583ff' : '#6a30e0';

const s = sheet({
  title: { fontSize: 21, lineHeight: 31, fontWeight: '800' },
  sub: { fontSize: 11.5, lineHeight: 18, fontWeight: '600', textAlign: 'center' },
  back: { width: 36, height: 32, borderRadius: 11, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  backNavy: { backgroundColor: '#0b1a55', borderColor: '#3a4f9c' },
  backLight: { backgroundColor: '#f6f9ff', borderColor: '#ffffff' },
  body: { paddingTop: 3, paddingHorizontal: 11, gap: 9, width: '100%', maxWidth: 620, alignSelf: 'center' },
  btn: { borderRadius: 999, shadowColor: '#4a35f0', shadowOpacity: isDark ? 0.5 : 0.25, shadowRadius: 9, shadowOffset: { width: 0, height: 3 }, elevation: 3, backgroundColor: '#4a35e0' },
  btnIn: { borderRadius: 999, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 9, paddingHorizontal: 14, borderWidth: isDark ? 1 : 0, borderColor: '#b0a8ff88' },
  btnT: { color: '#fff', fontSize: 16, lineHeight: 25, fontWeight: '800', flexShrink: 1 },
  cardT: { color: L.text, fontSize: 15, lineHeight: 24, fontWeight: '800', textAlign: 'right' },
  cardS: { color: L.sub, fontSize: 11.5, lineHeight: 18, fontWeight: '600', textAlign: 'right' },
});
export const NUM = FONT.num;

/** ألوان صفحة العائلة (نفس مفاتيح K في TechKit عشان المنطق ما يتغيّر) */
export const FK = isDark
  ? { inner: '#0a1646', soft: '#1a2560', line: '#22397c', text: '#ffffff', sub: '#c3cdf0', violet: '#b583ff', on: ['#6a2be0', '#3a1590'] as [string, string], onLine: '#c79bff', poor: '#ff6b7a' }
  : { inner: '#ffffff', soft: '#dfe7fb', line: '#d3def5', text: '#0b1259', sub: '#3a4380', violet: '#6a30e0', on: ['#7a40ee', '#5a22d0'] as [string, string], onLine: '#8a55f0', poor: '#d92d3a' };
export function Toggle({ on, onPress, disabled, label }: { on: boolean; onPress: () => void; disabled?: boolean; label: string }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={10} accessibilityRole="switch" accessibilityState={{ checked: on, disabled: !!disabled }} accessibilityLabel={label}>
      <RNView style={{ width: 36, height: 20, borderRadius: 10, padding: 2, flexDirection: 'row', justifyContent: on ? 'flex-end' : 'flex-start', backgroundColor: on ? '#7a40ee' : isDark ? '#46507a' : '#a7b0cb', opacity: disabled ? 0.55 : 1 }}>
        <RNView style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: '#fff' }} />
      </RNView>
    </Pressable>
  );
}
