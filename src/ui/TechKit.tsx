/**
 * قطع قسم الفنيين (١٩ ديسمبر ٢٠٢٦) — من «دليل الاستايل» حق حسن: ألوانه وتدرجاته وزواياه (١٦–٢٤) ومسافاته (٨/١٢/١٦/٢٤).
 * الخلفية كحلي ← بنفسجي فاتح، والبطاقات فاتحة فوقها. الوضع الداكن: نفس الكحلي وبطاقات #1E2A78.
 * الألوان هنا ثابتة لكل وضع (ما تمر على tBg) عشان تطلع مثل الدليل بالضبط.
 */
import type { ReactNode } from 'react';
import { Dimensions, Image, View as RNView } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { View, Text, Pressable } from '../i18n/rn';
import { sheet, EN_MODE } from '../i18n';
import { Icon, IconName } from './Icon';
import { FONT } from './fonts';
import { isDark } from './theme';
import type { Level } from '../utils/signalCore';

/** جوال صغير: ثلاث أزرار بالصف بدون أيقونات عشان النص يبان كامل */
const SMALL = Dimensions.get('window').width < 375;

/** sheet يقلب row بالإنجليزي — هذي الصفوف يسار←يمين باللغتين (على View الأصلي) */
export const LTR = { flexDirection: 'row' as const };

export const K = {
  bg: (isDark ? ['#0B1226', '#0F1B4D', '#141f5c'] : ['#101c62', '#3450d2', '#a9b8f8']) as [string, string, string],
  card: isDark ? '#16225c' : '#eef1ff',
  inner: isDark ? '#1E2A78' : '#ffffff',
  border: isDark ? '#34449c' : '#ffffff',
  line: isDark ? '#34449c' : '#d5dcfb',
  text: isDark ? '#f2f5ff' : '#131b47',
  sub: isDark ? '#b9c4f2' : '#54609a',
  violet: isDark ? '#a996ff' : '#5b2eff',
  soft: isDark ? '#2a378c' : '#dfe4fd',
  blue: '#2F6BFF',
  gold: '#ffc53d',
  primary: ['#7C5CFF', '#4a1fd6'] as [string, string],
  green: ['#16a34a', '#0b8a3c'] as [string, string],
};
/** ألوان الحالة من الدليل — pill أغمق شوي عشان النص الأبيض ينقرى */
export const LVL: Record<Level, { c: string; pill: string; t: string }> = {
  excellent: { c: '#22C55E', pill: '#15803d', t: 'ممتاز' },
  good: { c: '#10B981', pill: '#047857', t: 'جيدة' },
  fair: { c: '#F59E0B', pill: '#b45309', t: 'متوسطة' },
  poor: { c: '#EF4444', pill: '#dc2626', t: 'ضعيفة' },
  unknown: { c: '#9aa5d1', pill: '#64709f', t: '—' },
};

export function TechPage({ children }: { children: ReactNode }) {
  return <LinearGradient colors={K.bg} style={{ flex: 1 }}>{children}</LinearGradient>;
}

/** الترويسة: سهم الرجوع يسار، والعنوان بالنص */
export function TechHeader({ title, sub, icon, brand, badge }: { title?: string; sub?: string; icon?: IconName; brand?: boolean; badge?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.head, { paddingTop: insets.top + 8 }]}>
      <RNView style={[s.bar, LTR]}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={10} style={s.back}
          accessibilityRole="button" accessibilityLabel="رجوع">
          <View style={{ transform: [{ rotate: '180deg' }] }}><Arrow /></View>
        </Pressable>
        {brand ? (
          <RNView style={[s.brand, LTR]}>
            <Image source={require('../../assets/images/icon.png')} style={s.logo} />
            <Text style={s.brandTxt}>Bandly</Text>
          </RNView>
        ) : <View style={{ flexShrink: 1 }}><TitleRow title={title} icon={icon} /></View>}
        <View style={s.side}>{badge}</View>
      </RNView>
      {brand && !!title && <TitleRow title={title} icon={icon} />}
      {!!sub && <Text style={s.sub}>{sub}</Text>}
    </View>
  );
}
function TitleRow({ title, icon }: { title?: string; icon?: IconName }) {
  return (
    <View style={s.titleRow}>
      {!!icon && <Icon name={icon} size={24} color="#b7a6ff" stroke={2.3} />}
      <Text style={s.title} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
    </View>
  );
}
function Arrow() {
  return <Svg width={24} height={24} viewBox="0 0 24 24"><Path d="M4 12h16M13 5l7 7-7 7" stroke="#fff" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>;
}

export function GoldBadge({ text, small, mid }: { text: string; small?: boolean; mid?: boolean }) {
  return (
    <View style={[s.gold, small && { paddingVertical: 4, paddingHorizontal: 9, gap: 5 }, mid && { paddingVertical: 5, paddingHorizontal: 22, gap: 9 }]}>
      <Helmet size={small ? 16 : mid ? 26 : 30} />
      <Text style={[s.goldTxt, small && { fontSize: 12 }, mid && { fontSize: 18.5 }]} numberOfLines={1}>{text}</Text>
    </View>
  );
}
/** خوذة الفني */
export function Helmet({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M3 16a9 9 0 0 1 18 0z" fill={K.gold} />
      <Path d="M10 6.5V13M14 6.5V13" stroke="#a86a00" strokeWidth={1.5} strokeLinecap="round" />
      <Path d="M1.5 18h21" stroke={K.gold} strokeWidth={2.6} strokeLinecap="round" />
    </Svg>
  );
}

export function TechCard({ children, style }: { children: ReactNode; style?: any }) {
  return <View style={[s.card, style]}>{children}</View>;
}
export function CardTitle({ text, icon }: { text: string; icon: IconName }) {
  return (
    <View style={s.cardTitle}>
      <Icon name={icon} size={20} color={K.violet} stroke={2.3} />
      <Text style={s.cardTitleTxt} numberOfLines={1}>{text}</Text>
    </View>
  );
}

/** زر: fill (بنفسجي) · green (واتساب) · line (إطار) */
export function TechBtn({ text, icon, kind = 'fill', onPress, busy, flex = true }: {
  text: string; icon?: IconName; kind?: 'fill' | 'green' | 'line'; onPress: () => void; busy?: boolean; flex?: boolean;
}) {
  const fg = kind === 'line' ? K.violet : '#fff';
  const inner = (
    <>
      {!!icon && !(flex && SMALL) && <Icon name={icon} size={15} color={fg} stroke={2.3} />}
      <Text style={[s.btnTxt, { color: fg }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{text}</Text>
    </>
  );
  return (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button" accessibilityLabel={text}
      style={({ pressed }) => [flex && { flexGrow: 1, flexShrink: 1, flexBasis: 'auto' }, { borderRadius: 14, overflow: 'hidden' }, (pressed || busy) && { opacity: 0.7 }]}>
      {kind === 'line'
        ? <View style={[s.btn, s.btnLine]}>{inner}</View>
        : <LinearGradient colors={kind === 'green' ? K.green : K.primary} style={s.btn}>{inner}</LinearGradient>}
    </Pressable>
  );
}

/** عداد نصف دائرة متقطع — pct ٠–١ */
const SEGS = 11;
export function SegGauge({ pct, color, width = 74 }: { pct: number | null; color: string; width?: number }) {
  const on = pct === null ? 0 : Math.max(1, Math.round(Math.max(0, Math.min(1, pct)) * SEGS));
  const R = 40, cx = 50, cy = 48, gap = 0.07;
  const step = Math.PI / SEGS;
  const p = (a: number) => `${(cx - R * Math.cos(a)).toFixed(2)} ${(cy - R * Math.sin(a)).toFixed(2)}`;
  return (
    <Svg width={width} height={width * 0.52} viewBox="0 0 100 52">
      {Array.from({ length: SEGS }, (_, i) => (
        <Path key={i} d={`M${p(i * step + gap / 2)} A${R} ${R} 0 0 1 ${p((i + 1) * step - gap)}`}
          stroke={i < on ? color : isDark ? '#3a488f' : '#c9d0ee'} strokeWidth={8.5} fill="none" />
      ))}
    </Svg>
  );
}

export function StatusPill({ level, text, bg, icon }: { level: Level; text?: string; bg?: string; icon?: IconName }) {
  const l = LVL[level];
  return (
    <View style={[s.pill, { backgroundColor: bg ?? l.pill }]}>
      <Text style={s.pillTxt} numberOfLines={1} adjustsFontSizeToFit>{text ?? l.t}</Text>
      {!!icon && <Icon name={icon} size={11} color="#fff" stroke={2.6} />}
      {!icon && level !== 'unknown' && <Icon name={level === 'excellent' || level === 'good' ? 'check' : 'aim'} size={10} color="#fff" stroke={3} />}
    </View>
  );
}

export function Forward({ bg = 'rgba(255,255,255,0.92)', color = '#4a1fd6' }: { bg?: string; color?: string }) {
  return (
    <View style={[s.fwd, { backgroundColor: bg, transform: [{ scaleX: EN_MODE ? 1 : -1 }] }]}>
      <Icon name="chevron" size={18} color={color} stroke={2.8} />
    </View>
  );
}

const s = sheet({
  head: { paddingHorizontal: 14, paddingBottom: 12, gap: 6 },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 44 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  side: { minWidth: 44, alignItems: 'flex-end' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logo: { width: 30, height: 30, borderRadius: 9 },
  brandTxt: { color: '#fff', fontSize: 22, fontWeight: '800', fontFamily: FONT.num },
  titleRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8 },
  title: { color: '#fff', fontSize: 22, fontWeight: '800', textAlign: 'center', flexShrink: 1 },
  sub: { color: '#d9e0ff', fontSize: 13, textAlign: 'center' },
  gold: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, borderWidth: 1.5, borderColor: K.gold, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 22, backgroundColor: 'rgba(11,18,38,0.6)' },
  goldTxt: { color: K.gold, fontSize: 22, fontWeight: '800' },
  card: { backgroundColor: K.card, borderRadius: 22, borderWidth: 1.5, borderColor: K.border, padding: 12, gap: 10 },
  cardTitle: { flexDirection: 'row-reverse', alignItems: 'center', gap: 7, flexShrink: 1 },
  cardTitleTxt: { color: K.text, fontSize: 15.5, fontWeight: '800', textAlign: 'right', flexShrink: 1 },
  btn: { minHeight: 44, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 6, borderRadius: 14 },
  btnLine: { borderWidth: 1.5, borderColor: K.violet, backgroundColor: K.inner },
  btnTxt: { fontSize: SMALL ? 11.5 : 12.5, fontWeight: '800', flexShrink: 1 },
  pill: { alignSelf: 'stretch', flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: 999, paddingVertical: 3, paddingHorizontal: 5 },
  pillTxt: { color: '#fff', fontSize: 10.5, fontWeight: '800', flexShrink: 1 },
  fwd: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
