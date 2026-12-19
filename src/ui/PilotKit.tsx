/**
 * قطع شاشة «اضبط لي كل شي» (١٩ ديسمبر ٢٠٢٦ — تصميم حسن): كحلي عميق بتوهج أزرق، بطاقات زجاجية، حبات خضراء.
 * الألوان ثابتة للوضعين (الفاتح والداكن) مثل قسم الفنيين — ما تمر على tBg/tFg.
 */
import type { ReactNode } from 'react';
import { View as RNView } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Defs, Ellipse, G, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { View, Text, Pressable } from '../i18n/rn';
import { sheet } from '../i18n';
import { Icon } from './Icon';

export const PK = {
  bg: ['#060c24', '#0a1538', '#0c1d52'] as [string, string, string],
  card: '#0d1a47',
  cardEdge: '#1d3a8f',
  inner: '#11204f',
  line: '#223a7c',
  text: '#f3f6ff',
  sub: '#aebbe6',
  muted: '#7f8fc4',
  blue: '#3b7bff',
  violet: '#7c5cff',
  green: '#22c55e',
  greenDeep: '#0c3b2a',
  greenEdge: '#16a34a',
  red: '#ef4444',
  amber: '#f59e0b',
  cta: ['#5a8bff', '#6a4bff'] as [string, string],
};

/** تدرّج الخلفية + توهج أزرق أسفل الصفحة */
export function PilotPage({ children }: { children: ReactNode }) {
  return (
    <View style={{ flex: 1, backgroundColor: PK.bg[0] }}>
      <LinearGradient colors={PK.bg} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
      <Svg style={{ position: 'absolute', bottom: 0, left: 0, right: 0 }} width="100%" height={220} viewBox="0 0 400 220" preserveAspectRatio="none">
        <Defs>
          <RadialGradient id="glow" cx="50%" cy="100%" r="70%">
            <Stop offset="0" stopColor="#2f6bff" stopOpacity="0.5" />
            <Stop offset="1" stopColor="#2f6bff" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect x={0} y={0} width={400} height={220} fill="url(#glow)" />
      </Svg>
      {children}
    </View>
  );
}

/** الروبوت المتوهّج (رأس أبيض بوجه كحلي وعيون زرق) */
export function Robot({ size = 112 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120">
      <Defs>
        <RadialGradient id="rg" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor="#3b7bff" stopOpacity="0.55" />
          <Stop offset="1" stopColor="#3b7bff" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Circle cx={60} cy={62} r={58} fill="url(#rg)" />
      <Circle cx={60} cy={62} r={50} stroke="#3b7bff" strokeOpacity={0.35} strokeWidth={1.2} fill="none" />
      <Circle cx={60} cy={62} r={42} stroke="#3b7bff" strokeOpacity={0.25} strokeWidth={1} fill="none" />
      <Path d="M60 22v10" stroke="#e8efff" strokeWidth={3} strokeLinecap="round" />
      <Circle cx={60} cy={19} r={4.5} fill="#5aa0ff" />
      <Rect x={20} y={54} width={9} height={22} rx={4.5} fill="#dfe8ff" />
      <Rect x={91} y={54} width={9} height={22} rx={4.5} fill="#dfe8ff" />
      <Rect x={28} y={32} width={64} height={54} rx={22} fill="#f2f6ff" />
      <Rect x={35} y={40} width={50} height={38} rx={15} fill="#0c1a4a" />
      <Ellipse cx={50} cy={56} rx={4.6} ry={5.4} fill="#4fb2ff" />
      <Ellipse cx={70} cy={56} rx={4.6} ry={5.4} fill="#4fb2ff" />
      <Path d="M52 66q8 6 16 0" stroke="#4fb2ff" strokeWidth={2.6} strokeLinecap="round" fill="none" />
      <Rect x={40} y={88} width={40} height={8} rx={4} fill="#c9d6ff" />
    </Svg>
  );
}

/** درع مع علامة صح */
export function ShieldCheck({ size = 40 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <Path d="M20 3l14 5v10c0 9-6 15.5-14 19C12 33.500 6 27 6 18V8z" fill="#2c5cff" stroke="#7aa4ff" strokeWidth={1.5} strokeLinejoin="round" />
      <Path d="M13.500 20.500l4.500 4.500 9-10" stroke="#fff" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

/** بطاقة زجاجية داكنة */
export function GlassCard({ children, style, glow }: { children: ReactNode; style?: any; glow?: string }) {
  return <View style={[s.card, glow ? { borderColor: glow } : null, style]}>{children}</View>;
}

/** «مفعّل ✓» / «غير متاح» / نص حر — حبة صغيرة */
export function Pill({ text, tone = 'green', check }: { text: string; tone?: 'green' | 'grey' | 'amber' | 'red' | 'blue'; check?: boolean }) {
  const t = {
    green: { bg: '#0f4a2e', fg: '#7df0a8', bd: '#1b7a4b' },
    grey: { bg: '#1a2656', fg: '#9fb0e6', bd: '#2b3c80' },
    amber: { bg: '#4a3410', fg: '#ffcf70', bd: '#8a6118' },
    red: { bg: '#4a1620', fg: '#ff9aa5', bd: '#8a2634' },
    blue: { bg: '#15296b', fg: '#9bbcff', bd: '#2c4fb8' },
  }[tone];
  return (
    <View style={[s.pill, { backgroundColor: t.bg, borderColor: t.bd }]}>
      <Text style={[s.pillTxt, { color: t.fg }]} numberOfLines={1}>{text}</Text>
      {check && <Icon name="check" size={13} color={t.fg} stroke={3} />}
    </View>
  );
}

/** زر رئيسي بتدرّج أزرق ← بنفسجي (حبة عريضة) */
export function CtaButton({ text, icon, onPress, busy, danger, disabled }: {
  text: string; icon?: 'power' | 'spark' | 'refresh'; onPress: () => void; busy?: boolean; danger?: boolean; disabled?: boolean;
}) {
  return (
    <Pressable onPress={onPress} disabled={busy || disabled} accessibilityRole="button" accessibilityLabel={text}
      style={({ pressed }) => [s.ctaWrap, (pressed || busy || disabled) && { opacity: disabled ? 0.5 : 0.8 }]}>
      <LinearGradient colors={danger ? ['#ef4444', '#b91c1c'] : PK.cta} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.cta}>
        {!!icon && <Icon name={icon} size={22} color="#fff" stroke={2.4} />}
        <Text style={s.ctaTxt} numberOfLines={1} adjustsFontSizeToFit>{text}</Text>
      </LinearGradient>
    </Pressable>
  );
}

/** سهم رجوع داخل دائرة (يسار الترويسة) */
export function BackCircle({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button" accessibilityLabel="رجوع" style={s.back}>
      <RNView style={{ transform: [{ rotate: '180deg' }] }}>
        <Svg width={22} height={22} viewBox="0 0 24 24"><G><Path d="M4 12h16M13 5l7 7-7 7" stroke="#fff" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" /></G></Svg>
      </RNView>
    </Pressable>
  );
}

const s = sheet({
  card: { backgroundColor: PK.card, borderColor: PK.cardEdge, borderWidth: 1.2, borderRadius: 22, padding: 12, gap: 8 },
  pill: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5, borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, alignSelf: 'flex-start' },
  pillTxt: { fontSize: 12.5, fontWeight: '800' },
  ctaWrap: { borderRadius: 999, overflow: 'hidden', alignSelf: 'stretch', marginHorizontal: 6 },
  cta: { minHeight: 56, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 24, borderRadius: 999 },
  ctaTxt: { color: '#fff', fontSize: 19, fontWeight: '800', flexShrink: 1 },
  back: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#16255f', alignItems: 'center', justifyContent: 'center' },
});
