/**
 * قطع شاشة «اضبط لي كل شي» — تصميم حسن ٢٨ ديسمبر ٢٠٢٦ (صورتين: ليلي ونهاري).
 * الترويسة pilot-top-* مقصوصة من صوره بدون كتابة.
 */
import type { ReactNode } from 'react';
import { Image, useWindowDimensions, View as RNView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Defs, G, LinearGradient as SvgGrad, Path, Stop } from 'react-native-svg';
import { View, Text, Pressable } from '../i18n/rn';
import { EN_MODE, sheet } from '../i18n';
import { Icon, IconName } from './Icon';
import { Glyph } from './LockDeck';
import { isDark } from './theme';

export const PK = isDark
  ? {
      bg: ['#01092c', '#030c38', '#021044'] as [string, string, string], top: '#01092b',
      card: '#0a1440', cardEdge: '#2b3a80', inner: '#101d52', line: '#26367a',
      text: '#ffffff', sub: '#c2cbea', muted: '#8f9dcb', link: '#8aa8ff', chev: '#dfe6ff',
      ok: '#7df0a8', warn: '#ffcf70', bad: '#ff9aa5', info: '#9bbcff', track: '#2a3a7a',
      okEdge: '#1b7a4b', warnEdge: '#8a6118', badEdge: '#8a2634', infoEdge: '#2c4fb8',
      before: '#12205a', after: '#0c3b2a', afterEdge: '#16a34a', afterCell: '#15613f', afterText: '#d8ffe8',
      cta: ['#2fb4ff', '#3a2be8', '#7a35ee', '#d05cf0'] as [string, string, ...string[]],
    }
  : {
      bg: ['#e4ebfb', '#eaf0fd', '#f1f4ff'] as [string, string, string], top: '#deebfd',
      card: '#f8faff', cardEdge: '#ffffff', inner: '#eef3ff', line: '#d5e0f7',
      text: '#0b1259', sub: '#2f3a78', muted: '#5f6a9c', link: '#1a55e0', chev: '#1a3fc8',
      ok: '#0b7a35', warn: '#8a5a00', bad: '#c62a3a', info: '#1a55e0', track: '#a9b6d8',
      okEdge: '#8fdcae', warnEdge: '#f0cf80', badEdge: '#f3aab3', infoEdge: '#a8c4fb',
      before: '#e6edfd', after: '#dcf7e6', afterEdge: '#8fdcae', afterCell: '#bdeecf', afterText: '#075a26',
      cta: ['#0a80ff', '#2a4df0', '#6a35e8', '#8a35f0'] as [string, string, ...string[]],
    };

const TOP = isDark
  ? { img: require('../../assets/images/pilot-top-dark.webp'), r: 333 / 852 }
  : { img: require('../../assets/images/pilot-top-light.webp'), r: 320 / 852 };
/** مكان الترويسة: الرسمة تبدأ ورا شريط الحالة، والكتابة فوق الروبوت */
function useTop() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const h = Math.min(width * TOP.r, 270);
  const y = insets.top - Math.min(14, width * 0.036);
  return { inset: insets.top, y, h, width };
}

/** الخلفية: لون الصفحة وموجتين تحت */
export function PilotPage({ children }: { children: ReactNode }) {
  const A = isDark ? ['#2b6bff', '#a03cf0'] : ['#8fc4ff', '#cdb6fb'];
  return (
    <View style={{ flex: 1, backgroundColor: PK.top }}>
      <LinearGradient colors={PK.bg} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
      <Svg style={{ position: 'absolute', bottom: 0, left: 0, right: 0 }} width="100%" height={100} viewBox="0 0 400 100" preserveAspectRatio="none">
        <Path d="M0 32C70 40 120 84 210 88S350 40 400 28V100H0z" fill={A[0]} opacity={isDark ? 0.16 : 0.35} />
        <Path d="M0 74C80 92 190 98 270 72S370 44 400 46V100H0z" fill={A[1]} opacity={isDark ? 0.14 : 0.4} />
        {isDark && <Path d="M0 32C70 40 120 84 210 88S350 40 400 28" stroke={A[0]} strokeWidth={1.2} opacity={0.7} fill="none" />}
        {isDark && <Path d="M0 74C80 92 190 98 270 72S370 44 400 46" stroke={A[1]} strokeWidth={1.2} opacity={0.6} fill="none" />}
      </Svg>
      {children}
    </View>
  );
}

/** الترويسة: الروبوت والراوتر والبرج، وفوقها العنوان وزر الرجوع (يسار دايماً) */
export function PilotTop({ title, sub, onBack }: { title: string; sub: string; onBack: () => void }) {
  const t = useTop();
  const small = t.width < 370;
  return (
    <RNView style={{ height: t.y + t.h }}>
      <RNView style={{ position: 'absolute', left: 0, right: 0, top: 0, height: Math.max(0, t.y + 1), backgroundColor: PK.top }} />
      <Image source={TOP.img} resizeMode="cover" style={{ position: 'absolute', left: 0, top: t.y, width: t.width, height: t.h }} />
      <RNView style={{ alignItems: 'center', paddingTop: t.inset }}>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 7 }}>
          <Text style={[s.title, small && { fontSize: 19, lineHeight: 27 }]} maxFontSizeMultiplier={1} accessibilityRole="header">{title}</Text>
          <Sparkles size={17} />
        </View>
        <Text style={[s.titleSub, small && { fontSize: 11, lineHeight: 16 }]} maxFontSizeMultiplier={1} numberOfLines={1}>{sub}</Text>
      </RNView>
      <RNView style={{ position: 'absolute', left: 14, top: t.inset + 8 }}><Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="رجوع">
        <RNView style={s.back}><Icon name="back" size={19} color={isDark ? '#fff' : '#1a4fd8'} stroke={3} /></RNView>
      </Pressable></RNView>
    </RNView>
  );
}

export function Sparkles({ size = 16 }: { size?: number }) {
  const c = isDark ? ['#b9a5ff', '#e4d9ff', '#f0a8e8'] : ['#2a6af0', '#5b8cff', '#2a55d8'];
  const star = (x: number, y: number, r: number) => `M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}z`;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={star(15, 6.500, 6.500)} fill={c[0]} /><Path d={star(5.500, 11.500, 5.500)} fill={c[1]} /><Path d={star(14.500, 18.500, 5.500)} fill={c[2]} />
    </Svg>
  );
}

/** وش تستفيد: استقرار · سرعة · ألعاب */
export function Goals() {
  const small = useWindowDimensions().width < 370, z = small ? 15 : 19;
  const V = isDark ? '#c58bff' : '#7a35e8', B = isDark ? '#7fb8ff' : '#1a7bf0';
  const G: { t: string; i: ReactNode }[] = [
    { t: 'استقرار أكبر', i: <Glyph n="shield" size={z} color={B} w={2.1} /> },
    { t: 'سرعة أعلى', i: <Glyph n="rocket" size={z} color={B} w={2} /> },
    { t: 'ألعاب أفضل', i: <Icon name="game" size={z + 1} color={V} stroke={2.2} /> },
  ];
  return (
    <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
      {G.map(g => (
        <View key={g.t} style={s.goal}>
          <RNView style={[s.goalTick, small && { width: 13, height: 13 }]}><Icon name="check" size={small ? 8 : 10} color="#fff" stroke={4} /></RNView>
          <Text style={[s.goalT, small && { fontSize: 9.5 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{g.t}</Text>
          {g.i}
        </View>
      ))}
    </View>
  );
}

/** بطاقة بإطار متدرّج متوهّج */
export function GlowCard({ children }: { children: ReactNode }) {
  return (
    <LinearGradient colors={isDark ? ['#48e0ff', '#3a6bff', '#a050ff', '#ff8ae8'] : ['#6fb4ff', '#8fc0ff', '#7fa8ff']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.4 }} style={s.glow}>
      <LinearGradient colors={isDark ? ['#0a3aa0', '#0c1c66', '#2a1480'] : ['#dcebff', '#eef4ff', '#e6edff']} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={s.glowIn}>{children}</LinearGradient>
    </LinearGradient>
  );
}
export function GearBox() {
  return (
    <LinearGradient colors={isDark ? ['#1c3fc0', '#4a28b8'] : ['#6a4be8', '#5a2fd0']} style={s.gear}>
      <Icon name="settings" size={31} color={isDark ? '#dfe0ff' : '#fff'} stroke={2.1} />
    </LinearGradient>
  );
}
export function BigSwitch({ on, onPress, label }: { on: boolean; onPress: () => void; label: string }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={label}>
      <RNView style={{ width: 48, height: 27, borderRadius: 14, padding: 2.5, flexDirection: 'row', justifyContent: on ? 'flex-end' : 'flex-start', backgroundColor: on ? '#1f62ff' : PK.track }}>
        <RNView style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff' }} />
      </RNView>
    </Pressable>
  );
}
export function Heading({ text }: { text: string }) {
  const l = <RNView style={{ flex: 1, maxWidth: 66, height: 1.3, backgroundColor: isDark ? '#4a4fb0' : '#2a4bb0' }} />;
  return <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 11 }}>{l}<Text style={s.heading}>{text}</Text>{l}</View>;
}
const TONES = isDark
  ? { orange: { c: '#ffb648', g: ['#3a2430', '#0c1238'], e: '#7a5a48' }, pink: { c: '#dd78ff', g: ['#2c1560', '#0c1238'], e: '#6a3aa8' }, blue: { c: '#5fe0ff', g: ['#073070', '#0b1440'], e: '#2c62b0' }, violet: { c: '#c878ff', g: ['#281660', '#0c1238'], e: '#54388f' } }
  : { orange: { c: '#ff9412', g: ['#ffefd9', '#fdf0e2'], e: '#ffffff' }, pink: { c: '#8a2be2', g: ['#f3dcfb', '#f0defc'], e: '#ffffff' }, blue: { c: '#0a80f5', g: ['#d6ebff', '#dff0ff'], e: '#ffffff' }, violet: { c: '#7a35e8', g: ['#e9e3fd', '#ece8fe'], e: '#ffffff' } };
export function GainTile({ icon, title, tone, on }: { icon: IconName; title: string; tone: keyof typeof TONES; on: boolean }) {
  const t = TONES[tone];
  return (
    <LinearGradient colors={t.g as [string, string]} style={[s.gain, { borderColor: t.e }]}>
      <Icon name={icon} size={32} color={on ? t.c : PK.muted} stroke={2.2} />
      <Text style={s.gainT} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{title}</Text>
      <RNView style={[s.gainP, { backgroundColor: on ? (isDark ? '#0a5a30' : '#0a9a3c') : isDark ? '#1a2656' : '#c9d3ea' }]}>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
          <Text style={[s.gainPT, { color: on ? (isDark ? '#b9ffd2' : '#fff') : isDark ? '#9fb0e6' : '#46527f' }]} numberOfLines={1} maxFontSizeMultiplier={1.1}>{on ? 'مفعّل' : 'غير متاح'}</Text>
          {on && <Icon name="check" size={11} color={isDark ? '#b9ffd2' : '#fff'} stroke={3.4} />}
        </View>
      </RNView>
    </LinearGradient>
  );
}
/** عدّاد الفحص */
export function Gauge({ size = 92 }: { size?: number }) {
  return (
    <Svg width={size} height={size * 0.66} viewBox="0 0 100 66">
      <Defs><SvgGrad id="pg" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={isDark ? '#d070f0' : '#2a7bff'} /><Stop offset="0.5" stopColor={isDark ? '#7a7bff' : '#4a62f0'} /><Stop offset="1" stopColor={isDark ? '#35c8ff' : '#7a45e8'} /></SvgGrad></Defs>
      <Path d="M10 53A40 40 0 0 1 90 53" stroke="url(#pg)" strokeWidth={isDark ? 6 : 11} fill="none" />
      <Path d="M20 53l5-.5M29 32l3.500 3.500M50 23v5M71 32l-3.500 3.500M80 53l-5-.5" stroke={isDark ? '#a8b4ff' : '#9fb8f8'} strokeWidth={1.4} />
      {isDark
        ? <Path d="M63 32L42 50h8l-5 13 21-18h-8z" fill="#ffb04a" />
        : <G><Path d="M73 29L46 48l8 7z" fill="#ffa826" /><Circle cx={50} cy={53} r={7} fill="#5a4a48" /><Circle cx={50} cy={53} r={4} fill="#ffa826" /></G>}
    </Svg>
  );
}
export function InfoDot() {
  const c = isDark ? '#8fb0ff' : '#1a5be8';
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24">
      <Circle cx={12} cy={12} r={9.500} stroke={c} strokeWidth={2} fill="none" />
      <Path d="M12 11v5.500" stroke={c} strokeWidth={2.200} strokeLinecap="round" /><Circle cx={12} cy={7.800} r={1.300} fill={c} />
    </Svg>
  );
}
export function FootShield() {
  return (
    <RNView style={!isDark && { width: 38, height: 38, borderRadius: 11, backgroundColor: '#e6dcfc', alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={25} height={25} viewBox="0 0 24 24">
        <Path d="M12 2l8.500 3v6.500c0 5-3.700 8.500-8.500 10.500z" fill={isDark ? '#ff5a68' : '#6a35d8'} /><Path d="M12 2L3.500 5v6.500c0 5 3.700 8.500 8.500 10.500z" fill={isDark ? '#6a7bff' : '#8a5cf0'} />
        <Path d="M12 2l8.500 3v6.500c0 5-3.700 8.500-8.500 10.500-4.800-2-8.500-5.500-8.500-10.500V5z" stroke={isDark ? '#dfe4ff' : '#6a35d8'} strokeWidth={1.2} fill="none" />
        {!isDark && <Path d="M8.300 12l2.700 2.700 4.800-5.400" stroke="#fff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />}
      </Svg>
    </RNView>
  );
}

export function GlassCard({ children, style, glow }: { children: ReactNode; style?: any; glow?: string }) {
  return <View style={[s.card, glow ? { borderColor: glow } : null, style]}>{children}</View>;
}

/** «ننصح ✓» / «غير متاح» / نص حر — حبة صغيرة */
export function Pill({ text, tone = 'green', check }: { text: string; tone?: 'green' | 'grey' | 'amber' | 'red' | 'blue'; check?: boolean }) {
  const t = (isDark
    ? { green: ['#0f4a2e', '#7df0a8', '#1b7a4b'], grey: ['#1a2656', '#9fb0e6', '#2b3c80'], amber: ['#4a3410', '#ffcf70', '#8a6118'], red: ['#4a1620', '#ff9aa5', '#8a2634'], blue: ['#15296b', '#9bbcff', '#2c4fb8'] }
    : { green: ['#d3f5df', '#0b6b30', '#a5e3bb'], grey: ['#e3e9f6', '#55608f', '#cdd7ee'], amber: ['#fff0cc', '#805300', '#f0cf80'], red: ['#ffe0e4', '#b8202f', '#f3aab3'], blue: ['#dbe7ff', '#1a4fd0', '#a8c4fb'] })[tone];
  return (
    <View style={[s.pill, { backgroundColor: t[0], borderColor: t[2] }]}>
      <Text style={[s.pillTxt, { color: t[1] }]} numberOfLines={1}>{text}</Text>
      {check && <Icon name="check" size={13} color={t[1]} stroke={3} />}
    </View>
  );
}

/** زر رئيسي بتدرّج أزرق ← بنفسجي (حبة عريضة) */
export function CtaButton({ text, icon, onPress, busy, danger, disabled }: {
  text: string; icon?: IconName; onPress: () => void; busy?: boolean; danger?: boolean; disabled?: boolean;
}) {
  return (
    <Pressable onPress={onPress} disabled={busy || disabled} accessibilityRole="button" accessibilityLabel={text}
      style={({ pressed }) => [s.ctaWrap, (pressed || busy || disabled) && { opacity: disabled ? 0.5 : 0.8 }]}>
      <LinearGradient colors={danger ? ['#ef4444', '#b91c1c'] : PK.cta} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.cta}>
        {!!icon && <Icon name={icon} size={25} color="#fff" stroke={2.4} />}
        <Text style={s.ctaTxt} numberOfLines={1} adjustsFontSizeToFit>{text}</Text>
      </LinearGradient>
    </Pressable>
  );
}

const soft = { shadowColor: isDark ? '#1d4fd0' : '#3b62b8', shadowOpacity: isDark ? 0.2 : 0.12, shadowRadius: 7, shadowOffset: { width: 0, height: isDark ? 0 : 3 }, elevation: isDark ? 0 : 2 };
const s = sheet({
  title: { color: PK.text, fontSize: 22, lineHeight: 30, fontWeight: '800' },
  titleSub: { color: PK.sub, fontSize: 12.5, lineHeight: 18, fontWeight: '600', textAlign: 'center' },
  back: { width: 38, height: 33, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: isDark ? '#0e1a4c' : '#f4f8ff', borderWidth: 1, borderColor: isDark ? '#2f3f86' : '#ffffff' },
  goal: { flex: 1, minWidth: 0, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: isDark ? 14 : 18, borderWidth: 1, borderColor: PK.cardEdge, backgroundColor: isDark ? '#0b1745' : '#fbfcff', minHeight: 35, paddingHorizontal: 3, ...soft },
  goalT: { color: PK.text, fontSize: EN_MODE ? 10 : 10.8, lineHeight: 18, fontWeight: '800', flexShrink: 1 },
  goalTick: { width: 16, height: 16, borderRadius: 8, backgroundColor: isDark ? '#14b858' : '#0a9a3c', alignItems: 'center', justifyContent: 'center' },
  glow: { borderRadius: 20, padding: 1.6, shadowColor: isDark ? '#3a6bff' : '#3b7bff', shadowOpacity: isDark ? 0.6 : 0.2, shadowRadius: 11, shadowOffset: { width: 0, height: isDark ? 0 : 3 }, elevation: isDark ? 0 : 2, backgroundColor: PK.card },
  glowIn: { borderRadius: 18.4, padding: 12, gap: 8 },
  gear: { width: 50, height: 50, borderRadius: 13, alignItems: 'center', justifyContent: 'center', borderWidth: isDark ? 1 : 0, borderColor: '#6a55e0' },
  heading: { color: PK.text, fontSize: 15.5, lineHeight: 24, fontWeight: '800' },
  gain: { flex: 1, minWidth: 0, alignItems: 'center', gap: 5, borderRadius: 16, borderWidth: 1.3, paddingVertical: 9, paddingHorizontal: 4, ...soft },
  gainT: { color: PK.text, fontSize: 12, lineHeight: 19, fontWeight: '800', textAlign: 'center' },
  gainP: { borderRadius: 11, alignSelf: 'stretch', marginHorizontal: EN_MODE ? 1 : 7, height: 21, alignItems: 'center', justifyContent: 'center' },
  gainPT: { fontSize: EN_MODE ? 9.8 : 11, lineHeight: 17, fontWeight: '800' },
  card: { backgroundColor: PK.card, borderColor: PK.cardEdge, borderWidth: 1.2, borderRadius: 18, padding: 12, gap: 8, ...soft },
  pill: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5, borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'center' },
  pillTxt: { fontSize: 12, fontWeight: '800' },
  ctaWrap: { borderRadius: 999, alignSelf: 'stretch', shadowColor: '#5a35f0', shadowOpacity: isDark ? 0.55 : 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 3 }, elevation: 3, backgroundColor: '#5a35e0' },
  cta: { minHeight: 50, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 24, borderRadius: 999, borderWidth: isDark ? 1.2 : 0, borderColor: '#9fc4ff88' },
  ctaTxt: { color: '#fff', fontSize: 19, lineHeight: 29, fontWeight: '800', flexShrink: 1 },
});
