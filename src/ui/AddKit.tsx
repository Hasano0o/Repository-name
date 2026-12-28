/**
 * قطع صفحة «إضافة راوتر» — تصميم حسن ٢٨ ديسمبر ٢٠٢٦ (صورة وحدة: ليلي ونهاري).
 * الرسمات SVG (حادة على كل الشاشات، بدون ملفات صور). عرض بس، المنطق كله في app/add-router.tsx.
 */
import { ReactNode, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView as RNScroll, View as RNView } from 'react-native';
import { router, Href, useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient as Grad, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { View, Text, Pressable } from '../i18n/rn';
import { sheet } from '../i18n';
import { FONT } from './fonts';
import { PG } from './PageKit';
import { Icon } from './Icon';
import { isDark } from './theme';

type GC = [string, string, ...string[]];
export const A = isDark
  ? {
      page: ['#030f27', '#040f2c', '#020b23'] as GC, base: '#030f27', text: '#ffffff', sub: '#c3cbe6', muted: '#7f8bb0',
      card: ['#0a1837', '#07122f'] as GC, line: '#3f4e78', div: '#1c2a50',
      field: '#18233f', fieldLine: '#36426a', accent: '#a24df5', accent2: '#c07bff', num: ['#a855f7', '#7a2fe0'] as GC,
      hero: ['#3a1f8f', '#2a1a70', '#160f48'] as GC, heroLine: '#7a45e0', pill: '#6d4cd955', pillLine: '#8a63f0',
      ok: '#04302f', okLine: '#12805f', okText: '#1fe06a', okTick: '#4fe0a8',
      tile: '#182442', tileOn: '#241c4a', tileLine: '#36426a', tileOnLine: '#d05cf0',
      main: ['#a65cff', '#7a4dff', '#0a5cff'] as GC, row: ['#0c1f3c', '#0a1733'] as GC, rowLine: '#35496f',
      iconBg: '#1b1a4a',
    }
  : {
      page: ['#eef6ff', '#eaf3ff', '#e6f1ff'] as GC, base: '#eef6ff', text: '#0a1230', sub: '#33405f', muted: '#6b7898',
      card: ['#ffffff', '#f3f8fe'] as GC, line: '#c3dcf6', div: '#dbe5f5',
      field: '#edf2fc', fieldLine: '#c4cfe8', accent: '#0a6cff', accent2: '#0a6cff', num: ['#1a86ff', '#0560f0'] as GC,
      hero: ['#ffffff', '#eef6fe', '#d6ebfd'] as GC, heroLine: '#8fd0fb', pill: '#d5edfd', pillLine: '#a9d8f8',
      ok: '#dafae7', okLine: '#8fdcae', okText: '#07803a', okTick: '#0a8a3c',
      tile: '#f6faff', tileOn: '#f5efff', tileLine: '#c9d9f2', tileOnLine: '#a040e0',
      main: ['#0a84ff', '#0668fa'] as GC, row: ['#ffffff', '#f1f6fd'] as GC, rowLine: '#b9d6f5',
      iconBg: '#e6f0ff',
    };

/** راوتر أبيض بأنتينتين وعلامة + */
function HeroRouter({ edit }: { edit: boolean }) {
  const ant = isDark ? ['#ffffff', '#c9c4ee'] : ['#2a9bff', '#0560f0'];
  return (
    <Svg width={118} height={88} viewBox="0 0 150 112">
      <Defs>
        <Grad id="akA" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={ant[0]} /><Stop offset="1" stopColor={ant[1]} /></Grad>
        <Grad id="akTop" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#ffffff" /><Stop offset="1" stopColor="#e4e1fa" /></Grad>
        <Grad id="akFr" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#f6f4ff" /><Stop offset="1" stopColor="#c4bdec" /></Grad>
        <Grad id="akSide" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor="#b9b0e6" /><Stop offset="1" stopColor="#e3dffa" /></Grad>
        <Grad id="akP" x1="0" y1="0" x2="1" y2="1">{(isDark ? ['#c58bff', '#7f35ea'] : ['#2f9bff', '#0558ee']).map((c, i) => <Stop key={c} offset={i} stopColor={c} />)}</Grad>
        <RadialGradient id="akGl" cx="0.5" cy="0.5" r="0.5"><Stop offset="0" stopColor={isDark ? '#a34dff' : '#5fc0ff'} stopOpacity={0.55} /><Stop offset="1" stopColor={isDark ? '#6a2ae0' : '#a9dcff'} stopOpacity={0} /></RadialGradient>
      </Defs>
      <Ellipse cx={66} cy={86} rx={66} ry={25} fill="url(#akGl)" />
      <Path d="M20 21L29 63M103 16L95 57" stroke="url(#akA)" strokeWidth={8.5} strokeLinecap="round" />
      <Path d="M18.8 23L26.5 58M101.5 18L94.5 52" stroke="#ffffff" strokeWidth={1.6} strokeLinecap="round" opacity={0.6} />
      <Path d="M24.5 64.500h9M90.5 59h9" stroke="#51488c" strokeWidth={3.4} strokeLinecap="round" opacity={0.55} />
      <Path d="M12 71Q13 64 21 63L96 57Q103 56.5 109 60L125 68Q128 71 124 73L39 80Q33 80 29 78L14 72Z" fill="url(#akTop)" />
      <Path d="M12 70L30 78.500Q34 80 34 84V94Q34 97 30 95.500L15 88Q12 86 12 82Z" fill="url(#akSide)" />
      <Path d="M31 79Q35 80.2 39 80L121 73.300Q126 73 126 77V84Q126 89 121 89.500L40 96Q33 96.5 32 92Z" fill="url(#akFr)" />
      <Path d="M49 81.500L97 77.600Q101 77.3 101 81V86.500Q101 89.7 98 90L50 93.700Q46 94 46 90.500V85Q46 81.8 49 81.500Z" fill="#0b1240" />
      {[56, 65, 74, 83, 92].map((x, i) => <Circle key={x} cx={x} cy={87.4 - i * 0.8} r={2.1} fill={i < 3 ? '#35c4ff' : '#1f8df5'} />)}
      <Circle cx={122} cy={74} r={20} fill="url(#akP)" stroke={isDark ? '#d3a8ff' : '#7cc3ff'} strokeWidth={1.2} />
      {edit
        ? <Path d="M114 82l1.5-6.5 11-11 5 5-11 11z" stroke="#fff" strokeWidth={3} strokeLinejoin="round" fill="none" />
        : <Path d="M122 65v18M113 74h18" stroke="#fff" strokeWidth={4.6} strokeLinecap="round" />}
    </Svg>
  );
}

/** الراوتر الأزرق يمين الترويسة */
function TopRouter() {
  return (
    <Svg width={66} height={53} viewBox="0 0 90 72">
      <Defs>
        <Grad id="akB" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#5aaeff" /><Stop offset="0.45" stopColor="#1a7af5" /><Stop offset="1" stopColor="#0a4ec4" /></Grad>
        <Grad id="akT" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#eaf5ff" /><Stop offset="1" stopColor="#7cbcff" /></Grad>
        <Grad id="akN" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#3d9bff" /><Stop offset="1" stopColor="#1a62e0" /></Grad>
      </Defs>
      <Path d="M24 10C18 13 27 27 28 41M66 10C72 13 63 27 62 41" stroke="url(#akN)" strokeWidth={5} strokeLinecap="round" fill="none" />
      <Path d="M36.5 14a11 11 0 0 0 0 15M53.5 14a11 11 0 0 1 0 15M41 18a5.5 5.5 0 0 0 0 7M49 18a5.5 5.5 0 0 1 0 7" stroke="#2f8dff" strokeWidth={2.8} strokeLinecap="round" fill="none" />
      <Circle cx={45} cy={21.5} r={2.3} fill="#2f8dff" />
      <Path d="M17 41h56l7 7H10z" fill="url(#akT)" />
      <Rect x={8} y={45} width={74} height={18} rx={7} fill="url(#akB)" />
      <Path d="M17 63h11v3H17zM62 63h11v3H62z" fill="#0a3a96" />
      <Path d="M22 54h14M41 54h8M54 54h14" stroke="#eaf6ff" strokeWidth={3.4} strokeLinecap="round" />
    </Svg>
  );
}

const Wave = ({ h, k }: { h: number; k: string }) => (
  <Svg width="100%" height={h} viewBox="0 0 400 100" preserveAspectRatio="none">
    <Defs>
      <Grad id={k} x1="0" y1="0" x2="1" y2="0">{(isDark ? ['#8a3cff', '#5a2ad8', '#a24dff'] : ['#8ed2ff', '#cfeaff', '#7cc6ff']).map((c, i) => <Stop key={i} offset={i / 2} stopColor={c} />)}</Grad>
    </Defs>
    <Path d="M0 45C60 75 130 98 210 92S350 62 400 30V100H0z" fill={`url(#${k})`} opacity={isDark ? 0.32 : 0.38} />
    <Path d="M0 45C60 75 130 98 210 92S350 62 400 30" stroke={`url(#${k})`} strokeWidth={1.6} fill="none" opacity={0.8} />
    <Path d="M0 72C80 94 150 100 230 96S360 84 400 62V100H0z" fill={`url(#${k})`} opacity={isDark ? 0.4 : 0.42} />
  </Svg>
);

/** الصفحة: الترويسة داخل النزول (مثل باقي الصفحات الجديدة) */
export function AddPage({ title, children }: { title: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  return (
    <LinearGradient colors={A.page} style={{ flex: 1 }}>
      {focused && <StatusBar style={isDark ? 'light' : 'dark'} />}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <RNScroll keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: insets.bottom + 60 }}>
          <RNView pointerEvents="none" style={{ position: 'absolute', right: 0, top: insets.top, width: 210, height: 62, overflow: 'hidden' }}>
            <Svg width={210} height={62} viewBox="0 0 210 62">
              <Defs><RadialGradient id="akHg" cx="0.75" cy="0.9" r="0.7"><Stop offset="0" stopColor={isDark ? '#8a3cff' : '#7cc6ff'} stopOpacity={isDark ? 0.6 : 0.55} /><Stop offset="1" stopColor={A.base} stopOpacity={0} /></RadialGradient></Defs>
              <Rect width={210} height={62} fill="url(#akHg)" />
              <Path d="M60 62C100 58 120 34 160 38S200 30 210 26V62z" fill={isDark ? '#7a35ea' : '#9ad4ff'} opacity={0.28} />
            </Svg>
          </RNView>
          <RNView style={{ height: insets.top + 62, paddingTop: insets.top, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14 }}>
            <RNView style={{ width: 70 }}>
              <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/' as Href))} hitSlop={10} accessibilityRole="button" accessibilityLabel="رجوع"
                style={({ pressed }) => [s.back, pressed && { opacity: 0.7 }]}>
                <PG n="arrowL" size={19} color={A.text} w={2.6} />
              </Pressable>
            </RNView>
            <Text style={s.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1} accessibilityRole="header">{title}</Text>
            <RNView style={{ width: 70, alignItems: 'flex-end', alignSelf: 'flex-end' }}><TopRouter /></RNView>
          </RNView>
          <View style={s.body}>{children}</View>
          <RNView pointerEvents="none" style={{ marginTop: -8, height: 40, opacity: 0.55 }}><Wave h={40} k="akWp" /></RNView>
        </RNScroll>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

export function AddHero({ title, sub, pill, icon, edit = false }: { title: string; sub: string; pill: string; icon: ReactNode; edit?: boolean }) {
  return (
    <LinearGradient colors={A.hero} start={{ x: 0.3, y: 0 }} end={{ x: 0, y: 1 }} style={s.hero}>
      <RNView pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}><Wave h={40} k="akWh" /></RNView>
      <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.heroT} maxFontSizeMultiplier={1.1}>{title}</Text>
          <Text style={s.heroS} maxFontSizeMultiplier={1.1}>{sub}</Text>
        </View>
        <HeroRouter edit={edit} />
      </View>
      <View style={s.pill}>
        {icon}
        <Text style={s.pillT} maxFontSizeMultiplier={1.1}>{pill}</Text>
      </View>
    </LinearGradient>
  );
}

export const ACard = ({ children, style }: { children: ReactNode; style?: any }) => (
  <LinearGradient colors={A.card} style={[s.card, style]}>{children}</LinearGradient>
);
export function AHead({ icon, title, right, small }: { icon: ReactNode; title: string; right?: ReactNode; small?: boolean }) {
  return (
    <View style={s.head}>
      <View style={{ width: 24, alignItems: 'center' }}>{icon}</View>
      <Text style={[s.headT, small && { fontSize: 14, lineHeight: 22 }]}>{title}</Text>
      {right}
    </View>
  );
}
export function AStep({ n, icon, text, last }: { n: number; icon: ReactNode; text: string; last?: boolean }) {
  return (
    <View style={[s.step, !last && { borderBottomWidth: 1, borderBottomColor: A.div }]}>
      <LinearGradient colors={A.num} style={s.num}><Text style={s.numT} maxFontSizeMultiplier={1}>{n}</Text></LinearGradient>
      <View style={{ width: 26, alignItems: 'center' }}>{icon}</View>
      <Text style={s.stepT}>{text}</Text>
    </View>
  );
}
/** خانة كتابة: الإطار وأيقونته يمين، والعنوان الصغير فوقها */
export function AField({ label, labelIcon, icon, focused, children }: { label?: string; labelIcon?: ReactNode; icon?: ReactNode; focused?: boolean; children: ReactNode }) {
  return (
    <View style={{ gap: 3 }}>
      {!!label && <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 7, paddingHorizontal: 8 }}>{labelIcon}<Text style={s.label}>{label}</Text></View>}
      <View style={[s.field, focused && { borderColor: A.accent }]}>
        {icon}
        <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
      </View>
    </View>
  );
}
/** نوع الراوتر — راوتر صغير بلون الشركة واسمها (بدون شعارات) */
export function ABrand({ name, ip, color, on, other, onPress }: { name: string; ip: string; color: string; on: boolean; other?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${name} ${ip}`}
      style={({ pressed }) => [s.tile, on && s.tileOn, pressed && { opacity: 0.75 }]}>
      {other ? (
        <Svg width={26} height={26} viewBox="0 0 24 24">{[[4, 4], [13, 4], [4, 13], [13, 13]].map(([x, y]) => <Rect key={`${x}${y}`} x={x} y={y} width={7} height={7} rx={1.6} fill={color + '55'} stroke={color} strokeWidth={1.6} />)}</Svg>
      ) : (
        <Svg width={30} height={26} viewBox="0 0 30 26">
          <Path d="M7 15V4M23 15V4" stroke={color} strokeWidth={2.6} strokeLinecap="round" />
          <Path d="M11.5 8.500a5 5 0 0 1 7 0" stroke={color} strokeWidth={2} strokeLinecap="round" fill="none" opacity={0.7} />
          <Rect x={2} y={13} width={26} height={10} rx={3.5} fill={color} />
          <Path d="M7 18h.1M11.5 18h.1M17 18h6" stroke="#fff" strokeWidth={2.2} strokeLinecap="round" />
        </Svg>
      )}
      <Text style={s.tileN} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.1}>{name}</Text>
      <Text style={s.tileIp} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1}>{ip}</Text>
      {on && <RNView style={s.tick}><Icon name="check" size={10} color="#fff" stroke={4} /></RNView>}
    </Pressable>
  );
}
export function ARow({ icon, title, sub, onPress, off }: { icon: ReactNode; title: string; sub: string; onPress: () => void; off?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={off} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => [pressed && { opacity: 0.8 }]}>
      <LinearGradient colors={A.row} style={s.row}>
        <View style={s.rowIcon}>{icon}</View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.rowT}>{title}</Text>
          <Text style={s.rowS}>{sub}</Text>
        </View>
        <View style={s.chev}><Icon name="chevron" size={17} color={isDark ? '#ffffff' : A.accent} stroke={3} /></View>
      </LinearGradient>
    </Pressable>
  );
}

const V = isDark ? ['#d9a0ff', '#8f45ee'] : ['#4aa6ff', '#0a5cf0'];
const P2 = isDark ? ['#d9a0ff', '#8f45ee'] : ['#a56cf5', '#6a35d8'];
let uid = 0;
/** أيقونات ملوّنة بتدرّج مثل الصورة */
export function AIcon({ n, size = 24 }: { n: 'key' | 'net' | 'stack' | 'pen' | 'laptop' | 'user' | 'done' | 'phone' | 'pad' | 'camera' | 'signal' | 'globe' | 'chat' | 'help' | 'lock'; size?: number }) {
  const [id] = useState(() => `aki${++uid}`);
  const g = n === 'key' ? ['#ffd95a', '#f59a0a'] : n === 'done' ? ['#22b866', '#078a42'] : n === 'camera' ? (isDark ? ['#4ff0a0', '#17a863'] : ['#3fd8f5', '#0a8fe8'])
    : n === 'signal' || n === 'globe' ? ['#3fe0c0', '#0d9488'] : n === 'chat' ? ['#4fc3f7', '#1a8fd0'] : ['pad', 'pen', 'stack', 'lock'].includes(n) ? P2 : V;
  const f = `url(#${id})`;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Defs><Grad id={id} x1="0" y1="0" x2="0.4" y2="1"><Stop offset="0" stopColor={g[0]} /><Stop offset="1" stopColor={g[1]} /></Grad></Defs>
      {n === 'key' && <G><Path d="M11.5 12.500L3.5 20.500M5.5 18.500l2.6 2.600M8.6 15.400l2.2 2.2" stroke={f} strokeWidth={3} strokeLinecap="round" /><Circle cx={15.5} cy={8.5} r={5} stroke={f} strokeWidth={3.4} fill="none" /></G>}
      {n === 'net' && <G><Path d="M12 8v5M4.5 16v-3h15v3M12 13v3" stroke={f} strokeWidth={1.8} fill="none" />{[[8, 2], [1.5, 15.5], [9, 15.5], [16.5, 15.5]].map(([x, y]) => <Rect key={x} x={x} y={y} width={x === 8 ? 8 : 6} height={6.5} rx={1.6} fill={f} />)}</G>}
      {n === 'stack' && <G>{[2.5, 9, 15.5].map(y => <Rect key={y} x={2.5} y={y} width={19} height={5.6} rx={1.9} fill={f} />)}{[5.3, 11.8, 18.3].map(y => <Path key={y} d={`M6 ${y}h.1M9 ${y}h.1M14 ${y}h4`} stroke="#fff" strokeWidth={1.5} strokeLinecap="round" />)}</G>}
      {n === 'pen' && <G><Circle cx={12} cy={12} r={10.5} fill={f} /><Path d="M7.5 16.500l.9-3.6 6.6-6.6 2.7 2.7-6.6 6.600z" fill="#fff" /></G>}
      {n === 'laptop' && <G><Rect x={4} y={4.5} width={16} height={11.5} rx={1.6} stroke={f} strokeWidth={1.9} fill={g[1] + '44'} /><Path d="M1.5 18.500h21l-1.5 1.800H3z" fill={f} /></G>}
      {n === 'user' && <G><Circle cx={12} cy={7.5} r={4.5} fill={f} /><Path d="M3.5 20.500c0-5 3.5-7 8.5-7s8.5 2 8.5 7z" fill={f} /></G>}
      {n === 'done' && <G><Circle cx={12} cy={12} r={10.5} fill={f} /><Path d="M7 12.300l3.5 3.5 6.5-7" stroke="#fff" strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" fill="none" /></G>}
      {n === 'help' && <G><Circle cx={12} cy={12} r={11} fill={f} /><Path d="M9 9.300c0-4 6-3.9 6 0 0 2.3-3 2.4-3 4.700M12 17.400v.1" stroke="#fff" strokeWidth={2.3} strokeLinecap="round" fill="none" /></G>}
      {n === 'phone' && <G><Rect x={5} y={1.5} width={14} height={21} rx={3} fill={f} /><Rect x={7.2} y={4} width={9.6} height={13.5} rx={1} fill={isDark ? '#3a1a7a' : '#e8f4ff'} /><Circle cx={12} cy={20} r={1.1} fill="#fff" /></G>}
      {n === 'pad' && <G><Path d="M7 5.500c1.5 0 2 1 5 1s3.5-1 5-1c3 0 5.5 8 5.5 11.5 0 3.5-3.8 2.7-5.5-1.500H7C5.3 19.7 1.5 20.5 1.5 17 1.5 13.5 4 5.5 7 5.500z" fill={f} /><Path d="M7.7 8.500v4M5.7 10.500h4M15 11.800h.1M18 9.300h.1M16.5 8.200h.1M16.5 13h.1" stroke="#fff" strokeWidth={1.7} strokeLinecap="round" /></G>}
      {n === 'camera' && <G><Path d="M8 3.500h8l1.5 3H20a2.5 2.5 0 0 1 2.5 2.500v9A2.5 2.5 0 0 1 20 20.500H4A2.5 2.5 0 0 1 1.5 18V9A2.5 2.5 0 0 1 4 6.500h2.500z" fill={f} /><Circle cx={12} cy={13} r={4} stroke="#fff" strokeWidth={2} fill={g[1]} /></G>}
      {n === 'signal' && [5, 10, 15, 20].map((h, i) => <Rect key={h} x={2 + i * 5.3} y={22 - h} width={3.9} height={h} rx={1.3} fill={f} />)}
      {n === 'globe' && <G><Circle cx={12} cy={12} r={10} fill={f} /><Path d="M2.5 12h19M12 2.500c-6 6-6 13 0 19M12 2.500c6 6 6 13 0 19" stroke="#fff" strokeWidth={1.4} fill="none" /></G>}
      {n === 'chat' && <Path d="M21.5 3L1.8 11l5.7 2.200L18 6l-8 8.500v6l3.3-3.8 4.7 3.300z" fill={f} />}
      {n === 'lock' && <G><Path d="M7.5 11V7.500a4.5 4.5 0 0 1 9 0V11" stroke={f} strokeWidth={2.6} fill="none" /><Rect x={3.5} y={10} width={17} height={12} rx={3} fill={f} /><Circle cx={12} cy={16} r={1.9} fill="#fff" /></G>}
    </Svg>
  );
}

const glow = { shadowColor: isDark ? '#6a3cff' : '#3a8fe0', shadowOpacity: isDark ? 0.3 : 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: isDark ? 0 : 4 } };
const s = sheet({
  title: { flex: 1, color: A.text, fontSize: 21, lineHeight: 32, fontWeight: '800', textAlign: 'center' },
  back: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', borderWidth: 1.4, borderColor: isDark ? '#2e3b62' : '#c9d6ee', backgroundColor: isDark ? '#16213f' : '#ffffff' },
  body: { paddingHorizontal: 12, gap: 9, width: '100%', maxWidth: 620, alignSelf: 'center' },
  hero: { borderRadius: 22, borderWidth: 1.4, borderColor: A.heroLine, borderTopColor: A.heroLine, overflow: 'hidden', paddingHorizontal: 16, paddingTop: 10, paddingBottom: 9, gap: 5 },
  heroT: { color: A.text, fontSize: 22, lineHeight: 34, fontWeight: '800', textAlign: 'right' },
  heroS: { color: isDark ? '#e6e0ff' : A.sub, fontSize: 13, lineHeight: 20, fontWeight: '600', textAlign: 'right' },
  pill: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8, alignSelf: 'center', maxWidth: '100%', borderRadius: 999, borderWidth: 1, borderColor: A.pillLine, backgroundColor: A.pill, paddingHorizontal: 16, paddingVertical: 4 },
  pillT: { color: isDark ? '#ffffff' : '#12306e', fontSize: 11.5, lineHeight: 18, fontWeight: '600', flexShrink: 1, textAlign: 'center' },
  card: { borderRadius: 20, borderWidth: 1.2, borderColor: A.line, borderTopColor: A.line, padding: 12, gap: 8, ...glow },
  head: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  headT: { flex: 1, minWidth: 0, color: A.text, fontSize: 15.5, lineHeight: 25, fontWeight: '800', textAlign: 'right' },
  step: { flexDirection: 'row-reverse', alignItems: 'center', gap: 11, paddingVertical: 6 },
  num: { width: 24, height: 24, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  numT: { color: '#fff', fontSize: 13, lineHeight: 18, fontFamily: FONT.num },
  stepT: { flex: 1, minWidth: 0, color: A.text, fontSize: 12.5, lineHeight: 20, fontWeight: '600', textAlign: 'right' },
  label: { color: A.text, fontSize: 12, lineHeight: 19, fontWeight: '600', textAlign: 'right' },
  field: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, minHeight: 44, borderRadius: 13, borderWidth: 1.2, borderColor: A.fieldLine, backgroundColor: A.field, paddingHorizontal: 12 },
  tile: { flex: 1, minWidth: 0, alignItems: 'center', gap: 1, borderRadius: 12, borderWidth: 1.3, borderColor: A.tileLine, backgroundColor: A.tile, paddingTop: 9, paddingBottom: 7, paddingHorizontal: 3 },
  tileOn: { borderColor: A.tileOnLine, backgroundColor: A.tileOn },
  tileN: { color: A.text, fontSize: 11.5, lineHeight: 18, fontWeight: '800', textAlign: 'center' },
  tileIp: { color: A.sub, fontSize: 10, lineHeight: 15, fontWeight: '600', textAlign: 'center', writingDirection: 'ltr' },
  tick: { position: 'absolute', top: 4, right: 4, width: 17, height: 17, borderRadius: 9, backgroundColor: isDark ? '#d63cf0' : '#8a2fd0', alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 11, borderRadius: 17, borderWidth: 1.2, borderColor: A.rowLine, borderTopColor: A.rowLine, paddingHorizontal: 12, paddingVertical: 8 },
  rowIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: A.iconBg },
  rowT: { color: A.text, fontSize: 14, lineHeight: 22, fontWeight: '800', textAlign: 'right' },
  rowS: { color: A.sub, fontSize: 11, lineHeight: 17, fontWeight: '500', textAlign: 'right' },
  chev: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: isDark ? '#14264a' : '#eaf2ff' },
});
