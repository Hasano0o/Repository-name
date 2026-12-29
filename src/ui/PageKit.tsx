/**
 * إطار صفحات «الجهاز» و«إعدادات الشبكة» و«باقتي» و«ملفاتي» و«مشاركة الواي فاي» — تصميم حسن ٢٨ ديسمبر ٢٠٢٦ (٤ صور: ليلي ونهاري).
 * الترويسة (الأمواج والبرج) مرسومة SVG ← حادة على كل الشاشات وبدون ملفات صور. عرض بس، المنطق في الشاشات.
 */
import { ReactElement, ReactNode, RefObject, useState } from 'react';
import { ActivityIndicator, Image, RefreshControlProps, ScrollView as RNScroll, useWindowDimensions, View as RNView } from 'react-native';
import { router, Href, useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Ellipse, LinearGradient as SvgGrad, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { View, Text, Pressable, TextInput } from '../i18n/rn';
import { EN_MODE, sheet } from '../i18n';
import { Icon } from './Icon';
import { DeckCtx } from './GlassCard';
import { fitW, FONT } from './fonts';
import { isDark } from './theme';

type G3 = [string, string, ...string[]];
/** ألوان الصفحات */
export const K = isDark
  ? {
      page: ['#020617', '#040b26', '#020617'] as G3, text: '#ffffff', sub: '#bcc7ec', muted: '#8f9dcb',
      panel: ['#07143c', '#040a26'] as G3, edge: ['#a24dff', '#33459c', '#1fb4ff'] as G3,
      inner: '#0b1a46', innerLine: '#2b4488', div: '#22356f',
      blue: '#38b6ff', violet: '#c07bff', green: '#3ee08a', gold: '#ffc83d', red: '#ff7384',
      main: ['#b04cff', '#4a45ff', '#17a9ff'] as G3, on: ['#6a22e0', '#a63cff'] as G3, onLine: '#dba6ff',
      pick: ['#3a1690', '#160c50'] as G3, pickLine: '#a35cff', track: '#1a2a5e',
    }
  : {
      page: ['#e6eefe', '#eff4ff', '#e3ebfd'] as G3, text: '#0b1259', sub: '#3a4380', muted: '#626c9e',
      panel: ['#ffffff', '#f6f9ff'] as G3, edge: ['#ffffff', '#dfe8fb', '#ffffff'] as G3,
      inner: '#eef3fe', innerLine: '#c3d0ec', div: '#d7e0f4',
      blue: '#1565f0', violet: '#6d2fe0', green: '#0a8a3c', gold: '#e08600', red: '#d3283a',
      main: ['#0a6cff', '#2f48f0', '#5a22d8'] as G3, on: ['#0a6cff', '#1a50e8'] as G3, onLine: '#0a5fea',
      pick: ['#cfe2ff', '#e1edff'] as G3, pickLine: '#1f6cf5', track: '#d5e0f6',
    };
/** حبات مختارة: أزرق/بنفسجي/أخضر بالنهاري، وبنفسجي متوهج دايماً بالليلي (مثل الصور) */
const TONES = { blue: K.on, violet: isDark ? K.on : (['#7a35f0', '#5a22d8'] as G3), green: isDark ? K.on : (['#12a04a', '#0a8a3c'] as G3) };
export type Tone = keyof typeof TONES;

const G = {
  save: 'M5 3.500h11l4 4v13H4v-16a1 1 0 0 1 1-1zM8 3.500v5h7v-5M7.500 20.500v-7h9v7',
  crown: 'M3.500 8l4.300 3.800L12 5l4.200 6.800L20.500 8l-1.700 10.500H5.200z',
  briefcase: 'M3.500 7.500h17v12h-17zM9 7.500v-3h6v3M3.500 12.500h17M12 11.500v2.500',
  clapper: 'M3.500 9.500h17v11h-17zM3.500 9.500l-.6-3.600 16.700-2.700.6 3.500zM8 5l2 3.500M13 4.200l2 3.500',
  db: 'M4.500 6c0-1.700 3.400-3 7.500-3s7.500 1.300 7.500 3-3.400 3-7.500 3-7.500-1.300-7.500-3zM4.500 6v6c0 1.700 3.400 3 7.500 3s7.500-1.300 7.500-3V6M4.500 12v6c0 1.700 3.400 3 7.500 3s7.500-1.300 7.500-3v-6',
  trayUp: 'M12 15V3.500M7.500 8L12 3.500 16.500 8M4 15v4.500h16V15',
  trayDown: 'M12 3.500V15M7.500 10.500L12 15l4.500-4.500M4 15v4.500h16V15',
  server: 'M4 4h16v6.500H4zM4 13.500h16V20H4zM7.500 7.300h.01M7.500 16.800h.01M12 7.300h5M12 16.800h5',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.500v2.500H14zM20 14v2.500M14 20h2.500M20 19.900v.1',
  shield: 'M12 2.500l8 3v6c0 5-3.400 8.300-8 10-4.600-1.700-8-5-8-10v-6zM9 9.500l6 5M15 9.500l-6 5',
  block: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM5.700 5.700l12.600 12.600',
  pen: 'M4 20l1-4.500L16.500 4 20 7.500 8.500 19zM14 6.500l3.500 3.500',
  chevD: 'M6 9.500l6 6 6-6',
  copy: 'M8.500 8.500h12v12h-12zM15.500 8.500v-5h-12v12h5',
  arrowL: 'M20 12H4.500M11 5.500L4.500 12l6.500 6.500',
  bookmark: 'M6 3.500h12V21l-6-4.500L6 21z',
  book: 'M12 6.500C10 5 7 4.500 3.500 4.500v13.500c3.500 0 6.500.5 8.500 2 2-1.500 5-2 8.500-2V4.500C17 4.500 14 5 12 6.500zM12 6.500V20',
  pulse: 'M2.500 12.500h4l2.500-7 5 13 2.500-6h5',
  binoc: 'M8 5h-2.500L3 14.500M16 5h2.500L21 14.500M9.500 8h5M6.500 20a3.700 3.700 0 1 0 0-7.400 3.700 3.700 0 0 0 0 7.400zM17.500 20a3.700 3.700 0 1 0 0-7.400 3.700 3.700 0 0 0 0 7.400zM10.200 15.500h3.600M8 5v7M16 5v7',
  star: 'M12 3l2.700 5.800 6.300.8-4.600 4.300 1.200 6.200L12 17l-5.600 3.100 1.200-6.200L3 9.600l6.300-.8z',
  clip: 'M8.500 4.500H5.500v16.500h13V4.500h-3M8.500 3h7v3.500h-7zM8.500 11h7M8.500 15.500h5',
  target: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 1.500V6M12 18v4.500M1.500 12H6M18 12h4.500',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5.500M12 7.500v.1',
  link: 'M9 12h6M10 7.500H7.500a4.500 4.500 0 0 0 0 9H10M14 7.500h2.500a4.500 4.500 0 0 1 0 9H14',
  shieldOk: 'M12 2.500l8 3v6c0 5-3.400 8.300-8 10-4.600-1.700-8-5-8-10v-6zM8.500 12l2.500 2.500 4.500-4.800',
  ticket: 'M3.500 7h17v3.300a2 2 0 0 0 0 3.900V17.500h-17v-3.300a2 2 0 0 0 0-3.900zM14.500 7v2M14.500 11.200v2M14.500 15.500v2',
  restore: 'M4.500 12a8 8 0 1 1 2.600 5.900M4 6.500V12h5.500M12 8v4.500l3 2',
  net: 'M9.500 3h5v5h-5zM2.500 16h5v5h-5zM16.500 16h5v5h-5zM9.500 16h5v5h-5zM12 8v8M5 16v-4h14v4',
  monitor: 'M3 4h18v12.500H3zM8.500 20.500h7M12 16.500v4',
  tools: 'M14.700 6.300a1 1 0 0 0 0 1.400l1.600 1.600a1 1 0 0 0 1.400 0l3.770-3.770a6 6 0 0 1-7.940 7.940l-6.910 6.910a2.120 2.120 0 0 1-3-3l6.910-6.910a6 6 0 0 1 7.940-7.940l-3.760 3.760z',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.300 9.500c0-3.500 5.400-3.400 5.400 0 0 2-2.700 2.200-2.700 4.200M12 16.800v.1',
};
export type PGlyph = keyof typeof G;
export const PG = ({ n, color, size = 22, w = 1.9, fill = 'none' }: { n: PGlyph; color: string; size?: number; w?: number; fill?: string }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24"><Path d={G[n]} stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" fill={fill} /></Svg>
);

export type TopArt = 'tower' | 'data' | 'layers' | 'wifi' | 'none';
/** الرسمة يمين الترويسة وحولها حلقات البث */
function Motif({ art }: { art: Exclude<TopArt, 'none'> }) {
  const c = isDark ? '#e07bff' : '#3d8bff', ink = isDark ? '#5b6bff' : '#1f45d8', hot = isDark ? '#ffe9ff' : '#1f45d8';
  return (
    <Svg width={76} height={76} viewBox="0 0 76 76">
      <Defs><RadialGradient id="pkGlow" cx="0.5" cy="0.42" r="0.5"><Stop offset="0" stopColor={isDark ? '#c03cff' : '#8fc0ff'} stopOpacity={isDark ? 0.6 : 0.55} /><Stop offset="1" stopColor={isDark ? '#7a1fe0' : '#cfe2ff'} stopOpacity={0} /></RadialGradient></Defs>
      <Circle cx={38} cy={32} r={32} fill="url(#pkGlow)" />
      {art === 'tower' && <>
        {[[9, 0.95], [16, 0.65], [23, 0.35]].map(([r, o]) => (
          <Path key={r} d={`M${38 - r * 0.78} ${27 + r * 0.63}A${r} ${r} 0 1 1 ${38 + r * 0.78} ${27 + r * 0.63}`} stroke={c} strokeWidth={3} strokeLinecap="round" fill="none" opacity={o} />
        ))}
        <Path d="M38 27L25.500 68M38 27l12.500 41M34.500 38.500h7M31.700 48h12.600M28.700 58h18.600M34.500 38.500L44.300 48 28.700 58l18.800 10M41.500 38.500L31.700 48l15.600 10-18.800 10" stroke={ink} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <Circle cx={38} cy={27} r={4} fill={hot} />
      </>}
      {art === 'data' && <>
        <Circle cx={38} cy={34} r={22} stroke={isDark ? '#2a3a86' : '#cfe0ff'} strokeWidth={6} fill="none" />
        <Path d="M38 12a22 22 0 1 1-20.900 15.200" stroke={c} strokeWidth={6} strokeLinecap="round" fill="none" />
        <Path d="M29 28.500c0-2 4-3.500 9-3.500s9 1.500 9 3.500-4 3.500-9 3.500-9-1.500-9-3.500zM29 28.500v11c0 2 4 3.500 9 3.500s9-1.500 9-3.500v-11M29 34c0 2 4 3.500 9 3.500s9-1.500 9-3.500" stroke={isDark ? '#fff' : ink} strokeWidth={2.2} fill="none" />
      </>}
      {art === 'layers' && <>
        <Path d="M38 38L16 49l22 11 22-11z" fill={ink} opacity={0.35} /><Path d="M38 27L16 38l22 11 22-11z" fill={ink} opacity={0.7} /><Path d="M38 15L16 26l22 11 22-11z" fill={c} />
      </>}
      {art === 'wifi' && <>
        <Path d="M12 32a37 37 0 0 1 52 0" stroke={c} strokeWidth={5} strokeLinecap="round" fill="none" opacity={0.45} />
        <Path d="M20 41a25.500 25.500 0 0 1 36 0" stroke={c} strokeWidth={5} strokeLinecap="round" fill="none" opacity={0.75} />
        <Path d="M28 49.500a14 14 0 0 1 20 0" stroke={c} strokeWidth={5} strokeLinecap="round" fill="none" /><Circle cx={38} cy={58} r={4} fill={isDark ? '#fff' : ink} />
      </>}
    </Svg>
  );
}
export function Waves({ w, h, navy }: { w: number; h: number; navy: boolean }) {
  const deep = isDark || navy;
  const id = isDark ? 'd' : navy ? 'n' : 'l';
  return (
    <Svg width={w} height={h} viewBox="0 0 400 140" preserveAspectRatio="none">
      <Defs>
        <SvgGrad id={'pkBg' + id} x1="0" y1="0" x2="0" y2="1">{(isDark ? ['#020617', '#0a0f3c'] : navy ? ['#04114a', '#1c3fae'] : ['#eef4ff', '#dbe8ff']).map((c, i) => <Stop key={i} offset={i} stopColor={c} />)}</SvgGrad>
        <SvgGrad id={'pkW1' + id} x1="0" y1="0" x2="1" y2="0">{(deep ? ['#0a4dff', '#4a1fd0', '#c23cff'] : ['#a9cdff', '#cfe3ff', '#5fa6ff']).map((c, i) => <Stop key={i} offset={i / 2} stopColor={c} />)}</SvgGrad>
        <SvgGrad id={'pkL' + id} x1="0" y1="0" x2="1" y2="0">{(deep ? ['#1fb4ff', '#6a5cff', '#ff7bff'] : ['#6fb0ff', '#a9cdff', '#3d8bff']).map((c, i) => <Stop key={i} offset={i / 2} stopColor={c} />)}</SvgGrad>
      </Defs>
      <Rect width={400} height={140} fill={`url(#pkBg${id})`} />
      <Path d="M0 96C60 70 110 118 190 100S320 40 400 62V140H0z" fill={`url(#pkW1${id})`} opacity={deep ? 0.34 : 0.45} />
      <Path d="M0 112c70-24 130 14 210-4s130-44 190-22v54H0z" fill={`url(#pkW1${id})`} opacity={deep ? 0.42 : 0.55} />
      {[6, 3, 1.4].map((sw, i) => <Path key={sw} d="M0 112c70-24 130 14 210-4s130-44 190-22" stroke={`url(#pkL${id})`} strokeWidth={sw} fill="none" opacity={[0.12, 0.25, 0.95][i] * (deep ? 1 : 0.7)} />)}
    </Svg>
  );
}

/** ارتفاع الترويسة = وين تبدأ البطاقات (للنزول لبطاقة معيّنة) */
export const pageHead = (top: number, sub: boolean) => top + (sub ? 82 : 66);

export function WavePage({ title, sub, art = 'none', navy = false, children, scene, icon, right, foot, scrollRef, refreshControl }: {
  /** زاوية الترويسة المقابلة لزر الرجوع (بدل art) */ right?: ReactNode; /** رسمة آخر الصفحة بعرضها كامل */ foot?: ReactNode;
  /** رسمة عريضة يمين الترويسة بدل art */ scene?: ReactNode; /** جنب العنوان */ icon?: ReactNode; scrollRef?: RefObject<RNScroll | null>; refreshControl?: ReactElement<RefreshControlProps>;
  title: string; sub?: string; art?: TopArt; /** ترويسة كحلية حتى بالنهاري */ navy?: boolean; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const focused = useIsFocused();
  const [past, setPast] = useState(false);
  const head = pageHead(insets.top, !!sub), h = head + 34;
  const deep = isDark || navy, fg = deep ? '#ffffff' : K.text;
  const base = isDark ? '#020617' : '#e6eefe';
  return (
    <LinearGradient colors={K.page} style={{ flex: 1 }}>
      {focused && <StatusBar style={isDark || (navy && !past) ? 'light' : 'dark'} />}
      <RNScroll ref={scrollRef} refreshControl={refreshControl} contentContainerStyle={{ paddingBottom: insets.bottom + 36 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
        scrollEventThrottle={64} onScroll={e => { const p = e.nativeEvent.contentOffset.y > 60; if (p !== past) setPast(p); }}>
        <RNView pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: h }}>
          <Waves w={width} h={h} navy={navy} />
          <LinearGradient colors={[base + '00', base]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 30 }} />
          {!!scene && <RNView style={{ position: 'absolute', right: 0, bottom: 30 }}>{scene}</RNView>}
        </RNView>
        <RNView style={{ height: head, paddingTop: insets.top + 8, flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 12 }}>
          <RNView style={{ width: 70 }}>
            <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/' as Href))} hitSlop={10} accessibilityRole="button" accessibilityLabel="رجوع"
              style={({ pressed }) => [s.back, deep ? s.backDeep : s.backLight, pressed && { opacity: 0.7 }]}>
              <PG n="arrowL" size={20} color={deep ? '#fff' : '#0b1259'} w={2.5} />
            </Pressable>
          </RNView>
          <RNView style={{ flex: 1, minWidth: 0, alignItems: 'center' }}>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8, maxWidth: '100%' }}>
            {icon}
            <Text style={[s.title, { color: fg, flexShrink: 1 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1} accessibilityRole="header">{title}</Text>
            </View>
            {!!sub && <Text style={[s.titleSub, { color: deep ? '#d6e0ff' : K.sub }]} numberOfLines={2} maxFontSizeMultiplier={1}>{sub}</Text>}
          </RNView>
          <RNView style={{ width: 70, alignItems: 'flex-end', marginTop: right ? 0 : -7 }}>{right ?? (art !== 'none' && <Motif art={art} />)}</RNView>
        </RNView>
        <View style={s.body}><DeckCtx.Provider value={true}>{children}</DeckCtx.Provider></View>
        {!!foot && <RNView pointerEvents="none" style={{ marginTop: 14, marginBottom: -(insets.bottom + 36) }}>{foot}</RNView>}
      </RNScroll>
    </LinearGradient>
  );
}

/** بطاقة بحافة متدرّجة (متوهجة بالليلي) */
export function Glow({ children, style, colors, edge }: { children: ReactNode; style?: any; colors?: G3; edge?: G3 }) {
  return (
    <LinearGradient colors={edge ?? K.edge} start={{ x: 1, y: 0 }} end={{ x: 0, y: 0.6 }} style={s.edge}>
      <LinearGradient colors={colors ?? K.panel} style={[s.panel, style]}>{children}</LinearGradient>
    </LinearGradient>
  );
}
export const Tile = ({ children, size = 34, colors }: { children: ReactNode; size?: number; colors?: G3 }) => (
  <LinearGradient colors={colors ?? (isDark ? ['#7a35ea', '#3a1590'] : ['#9a5cff', '#5a28d8'])} style={{ width: size, height: size, borderRadius: size * 0.3, alignItems: 'center', justifyContent: 'center', borderWidth: isDark ? 1 : 0, borderColor: '#b88aff88' }}>{children}</LinearGradient>
);
/** عنوان البطاقة: مربع الأيقونة يمين ثم العنوان، وتحته خط */
export function Head({ icon, title, right, line = true, color, tile }: { icon: ReactNode; title: string; right?: ReactNode; line?: boolean; color?: string; tile?: G3 }) {
  return (
    <View style={[s.head, line && { borderBottomWidth: 1, borderBottomColor: K.div, paddingBottom: 9 }]}>
      <Tile colors={tile}>{icon}</Tile>
      <Text style={[s.headT, !!color && { color }]}>{title}</Text>
      {right}
    </View>
  );
}
export const Hint = ({ children, center, color }: { children: ReactNode; center?: boolean; color?: string }) => <Text style={[s.hint, center && { textAlign: 'center' }, !!color && { color }]}>{children}</Text>;

export function Chip({ label, on, onPress, disabled, tone = 'blue', basis }: { label: string; on: boolean; onPress: () => void; disabled?: boolean; tone?: Tone; /** أقل عرض قبل ما ينزل سطر */ basis?: any }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ selected: on, disabled: !!disabled }} accessibilityLabel={label}
      style={({ pressed }) => [{ flexGrow: 1, flexShrink: 1, flexBasis: basis ?? 0, minWidth: 0 }, pressed && { opacity: 0.75 }]}>
      <LinearGradient colors={on ? TONES[tone] : isDark ? ['#0e1d4e', '#0a1640'] : ['#ffffff', '#eaf0fc']} style={[s.chip, { borderColor: on ? (isDark ? K.onLine : TONES[tone][0]) : K.innerLine }, on && isDark && s.chipGlow]}>
        <Text style={[s.chipT, on && { color: '#fff' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{label}</Text>
      </LinearGradient>
    </Pressable>
  );
}
export const Chips = ({ children }: { children: ReactNode }) => <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 7 }}>{children}</View>;

/** الزر الكبير بتدرّج */
export function MainBtn({ text, icon, onPress, off, busy, flex }: { text: string; icon?: ReactNode; onPress: () => void; off?: boolean; busy?: boolean; flex?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={off || busy} accessibilityRole="button" accessibilityState={{ disabled: !!(off || busy) }} accessibilityLabel={text}
      style={({ pressed }) => [flex && { flex: 1, minWidth: 0 }, off && { opacity: 0.55 }, pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] }]}>
      <LinearGradient colors={K.main} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.25 }} style={[s.main, isDark && { borderWidth: 1, borderColor: '#d9b8ff99' }]}>
        {busy ? <ActivityIndicator color="#fff" /> : icon}
        <Text style={[s.mainT, { minWidth: 0, width: fitW(text, 16), textAlign: 'center' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{text}</Text>
      </LinearGradient>
    </Pressable>
  );
}
export function SoftBtn({ text, icon, onPress, off, color, flex = true }: { text: string; icon?: ReactNode; onPress: () => void; off?: boolean; color?: string; flex?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={off} accessibilityRole="button" accessibilityState={{ disabled: !!off }} accessibilityLabel={text}
      style={({ pressed }) => [s.soft, flex && { flex: 1, minWidth: 0 }, off && { opacity: 0.45 }, pressed && { opacity: 0.7 }]}>
      {icon}
      <Text style={[s.softT, { minWidth: 0, width: fitW(text, 14), textAlign: 'center' }, !!color && { color }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{text}</Text>
    </Pressable>
  );
}

export function Field({ label, value, onChange, placeholder, secret, numeric, icon, center, rtl, maxLength }: {
  label?: string; value: string; onChange: (v: string) => void; placeholder?: string; /** كلمة سر بزر العين */ secret?: boolean;
  numeric?: boolean; icon?: ReactNode; center?: boolean; /** نص عربي */ rtl?: boolean; maxLength?: number;
}) {
  const [show, setShow] = useState(false);
  const side = center ? 'center' : (value && !rtl) || EN_MODE ? 'left' : 'right';
  return (
    <View style={{ gap: 5 }}>
      {!!label && <Text style={s.label}>{label}</Text>}
      <RNView style={s.field}>
        {secret && (
          <Pressable onPress={() => setShow(v => !v)} hitSlop={12} accessibilityRole="button" accessibilityLabel={show ? 'أخفِ الكلمة' : 'أظهر الكلمة'}>
            <Icon name={show ? 'eye' : 'eye-off'} size={20} color={isDark ? '#a9b6e6' : '#5563a8'} />
          </Pressable>
        )}
        <TextInput
          style={[s.input, /* fx يقلبها بالإنجليزي */ { textAlign: EN_MODE && side === 'left' ? 'right' : side }, center && { fontFamily: FONT.num, fontSize: 18 }]} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={K.muted}
          secureTextEntry={!!secret && !show} keyboardType={numeric ? 'numbers-and-punctuation' : 'default'} autoCapitalize="none" autoCorrect={false} textAlign={side} accessibilityLabel={label} maxLength={maxLength}
        />
        {icon}
      </RNView>
    </View>
  );
}

/** راوتر أبيض وفوقه موجات الواي فاي، واسم الشركة الحقيقي على واجهته */
const ROUTER = require('../../assets/images/home-rt-ant.webp');
export function RouterStage({ label, w = 104 }: { label: string; w?: number }) {
  const h = w * 0.86, iw = w * 0.74, ih = iw * (339 / 354);
  const ltrName = !/[؀-ۿ]/.test(label);
  return (
    <RNView style={{ width: w, height: h, alignItems: 'center' }}>
      <Svg width={w} height={h} viewBox="0 0 104 89" style={{ position: 'absolute' }}>
        <Defs><RadialGradient id="pkSt" cx="0.5" cy="0.5" r="0.5"><Stop offset="0.3" stopColor="#b04cff" stopOpacity={0.55} /><Stop offset="1" stopColor="#5a1fe0" stopOpacity={0} /></RadialGradient></Defs>
        <Ellipse cx={52} cy={79} rx={52} ry={10} fill="url(#pkSt)" />
        <Ellipse cx={52} cy={79} rx={46} ry={7.5} stroke="#c06bff" strokeWidth={1.4} fill="none" opacity={0.9} />
        {[[8, 1], [16, 0.85], [24, 0.65]].map(([r, o]) => <Path key={r} d={`M${52 - r * 0.72} ${36 - r * 0.7}A${r} ${r} 0 0 1 ${52 + r * 0.72} ${36 - r * 0.7}`} stroke="#22a6ff" strokeWidth={4} strokeLinecap="round" fill="none" opacity={o} />)}
        <Circle cx={52} cy={38} r={3.2} fill="#5fc8ff" />
      </Svg>
      <Image source={ROUTER} style={{ position: 'absolute', bottom: h * 0.08, width: iw, height: ih }} resizeMode="contain" />
      {!!label && (
        <RNView style={{ position: 'absolute', bottom: h * 0.115, width: iw * 0.8, alignItems: 'center' }}>
          <Text style={{ color: '#0b1a5c', fontSize: 8.5, lineHeight: 12, fontWeight: '800', fontFamily: ltrName ? FONT.numSemi : undefined }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1}>{label}</Text>
        </RNView>
      )}
    </RNView>
  );
}
/** تنبيه أصفر */
export function WarnBar({ children, icon }: { children: ReactNode; icon: ReactNode }) {
  return <View style={s.warn}>{icon}<Text style={s.warnT}>{children}</Text></View>;
}

const s = sheet({
  title: { fontSize: 22, lineHeight: 33, fontWeight: '800' },
  titleSub: { fontSize: 12, lineHeight: 18, fontWeight: '600', textAlign: 'center' },
  back: { width: 42, height: 36, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  backDeep: { backgroundColor: '#0f1c4ecc', borderColor: '#33479a' },
  backLight: { backgroundColor: '#ffffff', borderColor: '#ffffff', shadowColor: '#2456b8', shadowOpacity: 0.16, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  body: { paddingHorizontal: 12, gap: 11, width: '100%', maxWidth: 620, alignSelf: 'center' },
  edge: { borderRadius: 22, padding: 1.3, shadowColor: isDark ? '#5a3cff' : '#2456b8', shadowOpacity: isDark ? 0.35 : 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: isDark ? 0 : 4 }, elevation: isDark ? 0 : 2 },
  panel: { borderRadius: 20.7, padding: 12, gap: 10, overflow: 'hidden' },
  head: { flexDirection: 'row-reverse', alignItems: 'center', gap: 9 },
  headT: { flex: 1, minWidth: 0, color: K.text, fontSize: 16, lineHeight: 25, fontWeight: '800', textAlign: 'right' },
  hint: { color: K.sub, fontSize: 12.5, lineHeight: 20, fontWeight: '500', textAlign: 'right' },
  chip: { minHeight: 40, borderRadius: 14, borderWidth: 1.2, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  chipGlow: { shadowColor: '#b04cff', shadowOpacity: 0.8, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } },
  chipT: { color: K.text, fontSize: 13.5, lineHeight: 21, fontWeight: '800' },
  main: { minHeight: 49, borderRadius: 17, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 9, paddingHorizontal: 14 },
  mainT: { color: '#fff', fontSize: 16, lineHeight: 25, fontWeight: '800', flexShrink: 1 },
  soft: { minHeight: 47, borderRadius: 17, borderWidth: 1.2, borderColor: K.innerLine, backgroundColor: isDark ? '#0a1640' : '#f4f7ff', flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 10 },
  softT: { color: K.text, fontSize: 14, lineHeight: 22, fontWeight: '800', flexShrink: 1 },
  label: { color: K.text, fontSize: 13, lineHeight: 20, fontWeight: '700', textAlign: 'right' },
  field: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 47, borderRadius: 14, borderWidth: 1.2, borderColor: K.innerLine, backgroundColor: K.inner, paddingHorizontal: 13 },
  input: { flex: 1, minWidth: 0, color: K.text, fontSize: 15.5, fontWeight: '700', paddingVertical: 9 },
  warn: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, borderRadius: 14, borderWidth: 1.2, borderColor: isDark ? '#a8701a' : '#f5c67a', backgroundColor: isDark ? '#2e1f0c' : '#fff1d9', paddingHorizontal: 12, paddingVertical: 9 },
  warnT: { flex: 1, minWidth: 0, color: isDark ? '#ffe2b0' : '#7a3d06', fontSize: 12.5, lineHeight: 20, fontWeight: '600', textAlign: 'right' },
});
