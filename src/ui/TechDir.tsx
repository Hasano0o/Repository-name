/**
 * قطع «دليل الفنيين المعتمدين» و«ملف الفني» (١٩ ديسمبر ٢٠٢٦ — صورة حسن طبق الأصل).
 * ترويسة كحلي ← بنفسجي فيها برج وجبال، وتحتها صفحة فاتحة. الداكن: نفس الترتيب على كحلي.
 */
import { useState, type ReactNode } from 'react';
import { Dimensions, Image, View as RNView } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import { View, Text, Pressable } from '../i18n/rn';
import { sheet, EN_MODE } from '../i18n';
import { isDark } from './theme';
import { FONT } from './fonts';
import { Icon, IconName } from './Icon';
import { K } from './TechKit';
import type { SvcId } from '../utils/techRank';

export const SMALL = Dimensions.get('window').width < 375;
export const D = {
  page: isDark ? '#0d1638' : '#e3e2fe',
  card: isDark ? '#16225c' : '#fbfbff',
  line: isDark ? '#34449c' : '#e3e5fb',
  soft: isDark ? '#26348a' : '#e6e6fd',
  text: K.text, sub: K.sub,
  violet: isDark ? '#b3a3ff' : '#4a1fd6',
  gold: '#f0c453',
  hot: (isDark ? ['#3a3113', '#16225c'] : ['#fff6dc', '#fffdf7']) as [string, string],
};

// ═══ أيقونات ما هي في Icon ═══
export type TIcon = 'tools' | 'wrench' | 'gear' | 'mast' | 'router' | 'bars' | 'users' | 'cal' | 'chat' | 'phone' | 'heart' | 'share' | 'bell' | 'like' | 'medal' | 'orders' | 'grid' | 'home' | 'pin' | 'star' | 'bag';
export function TI({ n, size = 22, c = D.violet, fill }: { n: TIcon; size?: number; c?: string; fill?: boolean }) {
  const p = { stroke: c, strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  const f = { fill: c };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {n === 'wrench' && <Path d="M21 6.2a5.6 5.6 0 0 1-7.6 5.6L7 18.2a2.4 2.4 0 1 1-3.4-3.4L10 8.4A5.6 5.6 0 0 1 17.4 1.500L14.200 4.700l.6 2.900 2.900.6z" {...f} transform="translate(-.4 1.400)" />}
      {n === 'tools' && <><Path d="M20.500 6.300a4.600 4.600 0 0 1-6.200 4.600L6.500 18.700a2 2 0 1 1-2.900-2.900l7.800-7.800a4.600 4.600 0 0 1 6-5.700L14.800 4.900l.5 2.400 2.400.5z" {...f} /><Path d="M3.200 3.200l3.200 1 1 2.200 3 3-1.500 1.500-3-3-2.200-1zM14.200 13.200l5.900 5.900a1.700 1.700 0 0 1-2.400 2.400l-5.900-5.900z" {...f} /></>}
      {n === 'gear' && <><Path d="M10.300 2h3.400l.6 2.700 1.600.7 2.400-1.500 2.400 2.400-1.500 2.400.7 1.600 2.700.6v3.400l-2.700.6-.7 1.600 1.500 2.400-2.400 2.400-2.400-1.500-1.600.7-.6 2.700h-3.400l-.6-2.700-1.600-.7-2.400 1.500-2.400-2.400 1.500-2.400-.7-1.600L1.400 13.700v-3.400l2.700-.6.7-1.600-1.500-2.400 2.400-2.400 2.400 1.500 1.600-.7z" {...f} transform="scale(.98) translate(.3 .3)" /><Circle cx={12} cy={12} r={3.600} fill={D.card} /></>}
      {n === 'mast' && <><Path d="M12 10.500L8.200 21M12 10.500L15.800 21M9.500 17.300h5" {...p} /><Circle cx={12} cy={8} r={1.800} {...f} /><Path d="M8.300 11.700a5.200 5.200 0 0 1 0-7.400M15.700 4.300a5.200 5.200 0 0 1 0 7.400M5.300 14a9 9 0 0 1 0-12M18.700 2a9 9 0 0 1 0 12" {...p} strokeWidth={1.700} /></>}
      {n === 'router' && <><Rect x={2.500} y={14} width={19} height={6.500} rx={2} {...p} /><Path d="M7 14V4M17 14V4M6.500 17.300h.1M10 17.300h.1M13.500 17.300h4" {...p} /></>}
      {n === 'bars' && <><Rect x={3} y={14} width={3.400} height={7} rx={1.200} {...f} /><Rect x={8.200} y={10.500} width={3.400} height={10.500} rx={1.200} {...f} /><Rect x={13.400} y={7} width={3.400} height={14} rx={1.200} {...f} /><Rect x={18.600} y={3} width={3.400} height={18} rx={1.200} {...f} /></>}
      {n === 'users' && <><Circle cx={12} cy={7.500} r={3.500} {...f} /><Path d="M5.500 20c0-4 2.800-6.800 6.500-6.800s6.500 2.800 6.500 6.800z" {...f} /><Circle cx={4.800} cy={9.500} r={2.200} {...f} /><Circle cx={19.200} cy={9.500} r={2.200} {...f} /><Path d="M.8 18.500c0-3 1.600-5 4-5.200-1 1.300-1.600 3-1.700 5.200zM23.200 18.500c0-3-1.600-5-4-5.200 1 1.300 1.600 3 1.700 5.200z" {...f} /></>}
      {n === 'cal' && <><Rect x={3} y={4.500} width={18} height={16.500} rx={3} {...p} /><Path d="M3 9.500h18M8 2.500v4M16 2.500v4M7.500 13.500h.1M12 13.500h.1M16.500 13.500h.1M7.500 17h.1M12 17h.1" {...p} /></>}
      {n === 'chat' && <><Path d="M3 21l1.400-4.600A9 9 0 1 1 8 19.700z" {...p} /><Path d="M9 8.200c-.8.8-.5 2.600 1.300 4.400s3.600 2.100 4.400 1.300l.5-.9-1.900-1.200-.8.6c-.9-.3-1.600-1-1.900-1.900l.6-.8-1.200-1.900z" {...f} /></>}
      {n === 'phone' && <Path d="M6.600 2.500l3 .9 1.300 4.200-2 1.900c1 2.300 3.200 4.500 5.600 5.600l1.900-2 4.200 1.300.9 3c-.3 2.200-2 4.100-4.300 4.100C9.600 21.500 2.500 14.400 2.500 6.800c0-2.300 1.900-4 4.100-4.300z" {...f} />}
      {n === 'heart' && <Path d="M12 20.500S3 15 3 8.800A4.800 4.800 0 0 1 12 6.500a4.800 4.800 0 0 1 9 2.300C21 15 12 20.500 12 20.500z" {...p} fill={fill ? c : 'none'} />}
      {n === 'share' && <><Circle cx={18} cy={5} r={2.700} {...p} /><Circle cx={6} cy={12} r={2.700} {...p} /><Circle cx={18} cy={19} r={2.700} {...p} /><Path d="M8.400 10.700l7.200-4.300M8.400 13.300l7.200 4.300" {...p} /></>}
      {n === 'bell' && <Path d="M12 2.500a6 6 0 0 0-6 6c0 5.500-2.500 7.500-2.500 8.500h17c0-1-2.500-3-2.500-8.500a6 6 0 0 0-6-6zM9.500 19a2.500 2.500 0 0 0 5 0z" {...f} />}
      {n === 'like' && <><Path d="M8 10.500l4-8c1.800 0 3 1.300 2.600 3.200L14 9h5c1.500 0 2.400 1.300 2 2.700l-1.900 7c-.3 1-1.100 1.800-2.200 1.800H8z" {...f} /><Rect x={2.500} y={10.500} width={4} height={10} rx={1.200} {...f} /></>}
      {n === 'medal' && <><Circle cx={12} cy={9} r={6.500} {...f} /><Circle cx={12} cy={9} r={2.600} fill={D.card} /><Path d="M8 14.500L6.500 22l5.500-2.700L17.500 22 16 14.500z" {...f} /></>}
      {n === 'orders' && <><Rect x={4} y={3.500} width={16} height={17} rx={4} {...p} /><Path d="M8.500 10h7M8.500 14h7" {...p} /></>}
      {n === 'grid' && <><Rect x={3.500} y={3.500} width={7} height={7} rx={2} {...p} /><Rect x={13.500} y={3.500} width={7} height={7} rx={2} {...p} /><Rect x={3.500} y={13.500} width={7} height={7} rx={2} {...p} /><Rect x={13.500} y={13.500} width={7} height={7} rx={2} {...p} /></>}
      {n === 'home' && <Path d="M3.500 10.500L12 3l8.500 7.500V19a2 2 0 0 1-2 2h-3.800v-6h-5.400v6H5.500a2 2 0 0 1-2-2z" {...p} />}
      {n === 'pin' && <><Path d="M12 22s-7.500-6.500-7.500-12.300a7.500 7.500 0 0 1 15 0C19.500 15.500 12 22 12 22z" {...f} /><Circle cx={12} cy={9.700} r={2.600} fill={isDark ? '#16225c' : '#fff'} /></>}
      {n === 'bag' && <><Path d="M5 8h14l-1 12.500H6z" {...p} /><Path d="M9 10.500V6.500a3 3 0 0 1 6 0v4" {...p} /></>}
      {n === 'star' && <Path d="M12 2l3 6.400 7 .9-5.100 4.800 1.300 6.900L12 17.600 5.800 21l1.300-6.900L2 9.300l7-.9z" {...f} />}
    </Svg>
  );
}
export const SVC_ICON: Record<SvcId, TIcon> = { repair: 'tools', perf: 'gear', antenna: 'mast', router: 'router', weigh: 'bars' };

export function Verified({ size = 19 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityLabel="فني معتمد">
      <Path d="M12 1.500l2.600 2 3.300-.2 1 3.100 2.700 1.900-1 3.200 1 3.200-2.700 1.900-1 3.100-3.300-.2-2.600 2-2.600-2-3.300.2-1-3.100-2.700-1.900 1-3.200-1-3.200 2.700-1.900 1-3.100 3.300.2z" fill="#3b8df5" />
      <Path d="M7.800 11.700l2.900 2.900 5.400-5.600" stroke="#fff" strokeWidth={2.300} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}
export function Crown({ size = 46 }: { size?: number }) {
  return (
    <Svg width={size} height={size * 0.8} viewBox="0 0 50 40">
      <Path d="M6 32L2 10l12 9L25 3l11 16 12-9-4 22z" fill="#f2c14b" stroke="#fbe3a0" strokeWidth={1.500} strokeLinejoin="round" />
      <Rect x={6} y={33.500} width={38} height={4.500} rx={2} fill="#d99a2b" />
      <Circle cx={25} cy={25} r={3} fill="#b9771a" /><Circle cx={14.500} cy={26} r={2} fill="#b9771a" /><Circle cx={35.500} cy={26} r={2} fill="#b9771a" />
    </Svg>
  );
}
export function Trophy({ size = 74 }: { size?: number }) {
  const leaf = (s: 1 | -1) => [0, 1, 2, 3, 4].map(i => {
    const a = (-38 + i * 30) * Math.PI / 180;
    return <Ellipse key={`${s}${i}`} cx={50 + s * Math.cos(a) * 41} cy={35 + Math.sin(a) * 30} rx={7} ry={3} fill="#dcae4f"
      transform={`rotate(${s * (52 + i * 30)} ${50 + s * Math.cos(a) * 41} ${35 + Math.sin(a) * 30})`} />;
  });
  return (
    <Svg width={size} height={size * 0.72} viewBox="0 0 100 72">
      {leaf(1)}{leaf(-1)}
      <Path d="M34 12h32v14c0 11-7 19-16 19S34 37 34 26z" fill="#f2c14b" />
      <Path d="M34 16h-8c0 9 3 15 10 16M66 16h8c0 9-3 15-10 16" stroke="#f2c14b" strokeWidth={3.500} fill="none" />
      <Path d="M47 44h6v9h-6z" fill="#d99a2b" /><Rect x={38} y={53} width={24} height={8} rx={2} fill="#d99a2b" />
      <Path d="M50 18l2.600 5.400 6 .7-4.400 4.100 1.100 5.900-5.300-2.900-5.300 2.900 1.100-5.900-4.400-4.100 6-.7z" fill="#a8691a" />
    </Svg>
  );
}
export function SmallCrown() {
  return <Svg width={20} height={16} viewBox="0 0 50 40"><Path d="M6 34L2 10l12 9L25 3l11 16 12-9-4 24z" fill="#8a5a0d" /></Svg>;
}

const DEF_AV = require('../../assets/images/tech-avatar.jpg');
/** صورة الفني — أو رسمة عامة (شماغ بدون ملامح شخص حقيقي) لو ما رفع صورته */
export function Avatar({ uri, size, ring }: { uri?: string | null; size: number; ring?: boolean }) {
  const [bad, setBad] = useState(false);
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', borderWidth: ring ? 1.5 : size > 90 ? 4 : 2.5, borderColor: ring ? '#c8c0f4' : '#ffffff', backgroundColor: '#ece9fb' }}>
      {uri && !bad ? <Image source={{ uri }} onError={() => setBad(true)} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : DEF_AV ? <Image source={DEF_AV} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : (
        <Svg width="100%" height="100%" viewBox="0 0 100 100">
          <Rect width={100} height={100} fill="#d9ddf6" />
          <Path d="M14 100c2-16 16-24 36-24s34 8 36 24z" fill="#ffffff" />
          <Path d="M42 70h16v12l-8 6-8-6z" fill="#c98f68" />
          <Path d="M22 44C20 20 34 10 50 10s30 10 28 34l5 40c-8 4-16 0-19-8l-3-30H39l-3 30c-3 8-11 12-19 8z" fill="#d94a52" />
          {[26, 34, 42, 50, 58, 66, 74].map(x => <Path key={x} d={`M${x} 14v70`} stroke="#ffffff" strokeWidth={1.600} opacity={0.5} />)}
          {[34, 44, 54, 64, 74].map(y => <Path key={y} d={`M16 ${y}h68`} stroke="#ffffff" strokeWidth={1.600} opacity={0.5} />)}
          <Path d="M35 40c0-9 6-13 15-13s15 4 15 13v10c0 12-7 21-15 21s-15-9-15-21z" fill="#dba37b" />
          <Path d="M35 49c1 3 3 5 6 5 5 1 13 1 18 0 3 0 5-2 6-5v4c0 11-7 19-15 19s-15-8-15-19z" fill="#2c211d" />
          <Path d="M44 58c4 2.500 8 2.500 12 0" stroke="#f4d5c0" strokeWidth={1.800} strokeLinecap="round" fill="none" />
          <Path d="M24 27c10-9 42-9 52 0l-1 5c-12-7-38-7-50 0z" fill="#1b1b22" />
          <Path d="M24 33c12-7 40-7 52 0l-1 4c-12-6-38-6-50 0z" fill="#2a2a33" />
        </Svg>
      )}
    </View>
  );
}

/** خلفية الترويسة: تدرج + جبال + البرج */
export function HeaderBack({ height, dim }: { height: number; dim?: boolean }) {
  const bg: [string, string, string] = isDark ? ['#0b1030', '#221c66', '#0d1638'] : ['#1c1c72', '#4a35b8', '#eeefff'];
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height }}>
      <LinearGradient colors={bg} locations={[0, 0.62, 1]} style={{ flex: 1 }} />
      <Svg width="100%" height={height * 0.6} viewBox="0 0 400 166" preserveAspectRatio="none" style={{ position: 'absolute', left: 0, right: 0, top: height * 0.4 }}>
        <Path d="M0 52l45-18 40 16 45-28 50 30 45-22 55 26 45-32 40 22 35-14v134H0z" fill={isDark ? '#1a1a5c' : '#3a2f9e'} opacity={0.45} />
        <Path d="M0 74l60-22 55 22 60-26 60 26 70-20 95 22v90H0z" fill={isDark ? '#14174a' : '#4a3db0'} opacity={0.4} />
      </Svg>
      <Image source={require('../../assets/images/tech-tower.png')} resizeMode="contain" style={{ position: 'absolute', [EN_MODE ? 'right' : 'left']: -2, opacity: dim ? 0.5 : 1, top: height * 0.15, width: height * 0.5, height: height * 0.55 }} />
      <LinearGradient colors={isDark ? ['#0d163800', '#0d1638'] : ['#eeefff00', '#eeefff']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: height * 0.45 }} />
    </View>
  );
}
/** سهم الرجوع — يسار دايماً مثل الصورة */
export function BackArrow({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button" accessibilityLabel="رجوع" style={s.hit}>
      <Svg width={26} height={26} viewBox="0 0 24 24"><Path d="M21 12H3.500M11 4.500L3.500 12l7.500 7.500" stroke="#fff" strokeWidth={2.200} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
    </Pressable>
  );
}

export function Stars5({ v, size = 16 }: { v: number; size?: number }) {
  return (
    <RNView style={{ flexDirection: EN_MODE ? 'row' : 'row-reverse', gap: 1 }}>
      {[1, 2, 3, 4, 5].map(i => <TI key={i} n="star" size={size} c={i <= Math.round(v) ? '#f5b63a' : isDark ? '#3a488f' : '#d6d9ec'} />)}
    </RNView>
  );
}
export function RateLine({ rating, n, light, big, small }: { rating: number | null; n: number; light?: boolean; big?: boolean; small?: boolean }) {
  const c = light ? '#ffffff' : D.text;
  if (!n || rating == null) return <Text style={[s.new, light && { color: '#e6e3ff' }]}>جديد — بدون تقييمات</Text>;
  return (
    <View style={s.rate}>
      <TI n="star" size={big ? 25 : small ? 14 : 21} c="#f5b63a" />
      <Text style={[s.rateN, { color: c }, big && { fontSize: 22 }, small && { fontSize: 14 }]}>{rating.toFixed(1)}</Text>
      <Text style={[s.rateC, light && { color: '#e6e3ff' }, small && { fontSize: 11 }]}>{`(${n} تقييم)`}</Text>
    </View>
  );
}

/** اتصال · واتساب · طلب خدمة */
/** زر التقييم الذهبي */
export function RateBtn({ text, onPress }: { text: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={text} style={({ pressed }) => pressed && { opacity: 0.8 }}>
      <LinearGradient colors={['#fbe08c', '#eebc48']} style={s.act}><TI n="star" size={19} c="#5b3a00" /><Text style={[s.actT, { color: '#2b1c02', fontSize: 14.5 }]}>{text}</Text></LinearGradient>
    </Pressable>
  );
}
export function ActBtn({ kind, onPress, big }: { kind: 'call' | 'wa' | 'req'; onPress: () => void; big?: boolean }) {
  const t = kind === 'call' ? 'اتصال' : kind === 'wa' ? 'واتساب' : 'طلب خدمة';
  const fg = kind === 'req' ? D.violet : '#ffffff';
  const body = (
    <>
      {!(SMALL && !big) || kind !== 'req' ? <TI n={kind === 'call' ? 'phone' : kind === 'wa' ? 'chat' : 'cal'} size={big ? 22 : 14} c={fg} /> : null}
      <Text style={[s.actT, { color: fg }, big && !SMALL && { fontSize: 16 }]} numberOfLines={1} adjustsFontSizeToFit>{t}</Text>
    </>
  );
  const box = [s.act, big && { minHeight: 52, borderRadius: 16 }];
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={t} style={({ pressed }) => [{ flex: 1 }, pressed && { opacity: 0.75 }]}>
      {kind === 'req' ? <View style={[box, s.req, big && { borderColor: D.violet, backgroundColor: D.card }]}>{body}</View>
        : <LinearGradient colors={kind === 'call' ? ['#7138ea', '#3f10b4'] : ['#3f9a35', '#1f6f1c']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={box as any}>{body}</LinearGradient>}
    </Pressable>
  );
}

export function GoldTag({ text, icon }: { text: string; icon?: ReactNode }) {
  return (
    <LinearGradient colors={['#fbe08c', '#eebc48']} style={s.gold}>
      {icon}
      <Text style={s.goldT} numberOfLines={1}>{text}</Text>
    </LinearGradient>
  );
}
/** light: شارة فاتحة (بطاقة الدليل — تصميم حسن ٢١ ديسمبر) */
export function GreenTag({ light }: { light?: boolean }) {
  return (
    <View style={[s.green, light && s.greenL]}>
      <Text style={[s.greenT, light && { color: isDark ? '#bff0c8' : '#1f6b2c', fontSize: 9.5 }]} numberOfLines={1}>فني معتمد</Text>
      <View style={[s.greenI, light && { backgroundColor: '#22a447', width: 11, height: 11, borderRadius: 6 }]}><Icon name="check" size={light ? 7 : 9} color={light ? '#ffffff' : '#2d8a2d'} stroke={4} /></View>
    </View>
  );
}
export function SvcTile({ id, label, on, onPress, glass }: { id: SvcId; label: string; on?: boolean; onPress?: () => void; glass?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={label} accessibilityState={{ selected: !!on }}
      style={({ pressed }) => [s.svc, glass && s.svcGlass, on && s.svcOn, pressed && { opacity: 0.8 }]}>
      <TI n={SVC_ICON[id]} size={glass ? 28 : 30} c={on ? '#ffffff' : D.violet} />
      <Text style={[s.svcT, on && { color: '#ffffff' }]} numberOfLines={EN_MODE ? 2 : 1} adjustsFontSizeToFit>{label}</Text>
    </Pressable>
  );
}

export type BarTab = 'home' | 'services' | 'techs' | 'orders' | 'more';
const BAR: { id: BarTab; t: string; i: TIcon }[] = [
  { id: 'home', t: 'الرئيسية', i: 'home' }, { id: 'services', t: 'الخدمات', i: 'bag' }, { id: 'techs', t: 'الفنيون', i: 'tools' },
  { id: 'orders', t: 'طلباتي', i: 'orders' }, { id: 'more', t: 'المزيد', i: 'grid' },
];
export function BottomBar({ on, pad, onTab, badge = 0 }: { on: BarTab; pad: number; onTab: (t: BarTab) => void; badge?: number }) {
  return (
    <View style={[s.bar, { marginBottom: Math.max(pad, 8) }]}>
      {BAR.map(b => {
        const sel = b.id === on;
        return (
          <Pressable key={b.id} onPress={() => onTab(b.id)} accessibilityRole="tab" accessibilityState={{ selected: sel }} accessibilityLabel={b.t} style={[s.barB, sel && s.barOn]}>
            <View>
              <TI n={b.i} size={22} c={sel ? D.violet : D.text} />
              {b.id === 'orders' && badge > 0 && <View style={s.badge}><Text style={s.badgeT}>{badge}</Text></View>}
            </View>
            <Text style={[s.barT, { color: sel ? D.violet : D.text }]} numberOfLines={1} adjustsFontSizeToFit>{b.t}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export const SHADOW = isDark ? {} : { shadowColor: '#4a3db0', shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2 };

const s = sheet({
  hit: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  new: { color: D.sub, fontSize: 12.5, fontWeight: '700', textAlign: 'right' },
  rate: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5 },
  rateN: { fontSize: 18, fontFamily: FONT.num },
  rateC: { color: D.sub, fontSize: 13 },
  act: { minHeight: 24, borderRadius: 11, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 6 },
  req: { backgroundColor: isDark ? '#1e2a78' : '#ebe8fd', borderWidth: 0, borderColor: isDark ? '#4a5ac0' : '#c9c8f4' },
  actT: { fontSize: SMALL ? 11 : 12.5, fontWeight: '800', flexShrink: 1 },
  gold: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 5, borderRadius: 11, paddingVertical: 4, paddingHorizontal: 10 },
  goldT: { color: '#2b1c02', fontSize: 12, fontWeight: '800' },
  green: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: '#2d8a2d', borderRadius: 999, paddingVertical: 3, paddingHorizontal: 8 },
  greenL: { backgroundColor: isDark ? '#173f2a' : '#d2f3d9', height: 16, paddingVertical: 0, paddingHorizontal: 8, gap: 4 },
  greenT: { color: '#ffffff', fontSize: 11, fontWeight: '800' },
  greenI: { width: 15, height: 15, borderRadius: 8, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  svc: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 72, borderRadius: 16, borderWidth: 1.5, borderColor: D.line, backgroundColor: D.card, paddingHorizontal: 2, paddingVertical: 8 },
  svcGlass: { minHeight: 70, height: 70, borderRadius: 15, gap: 5, backgroundColor: isDark ? 'rgba(38,52,138,0.92)' : 'rgba(244,242,255,0.96)', borderColor: isDark ? '#5a68c8' : '#ffffff' },
  svcOn: { backgroundColor: '#5b2ee0', borderColor: '#d9ceff' },
  svcT: { color: D.text, fontSize: EN_MODE ? 10.5 : SMALL ? 10.5 : 12.5, fontWeight: '800', textAlign: 'center' },
  bar: { flexDirection: 'row-reverse', alignItems: 'center', gap: 2, backgroundColor: D.card, borderRadius: 26, marginHorizontal: 8, paddingVertical: 5, paddingHorizontal: 8, borderWidth: 1, borderColor: D.line, ...SHADOW },
  barB: { flex: 1, minWidth: 0, height: 50, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: 20 },
  badge: { position: 'absolute', top: -6, right: -9, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: '#dc2626', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  badgeT: { color: '#ffffff', fontSize: 10.5, fontWeight: '800' },
  barOn: { backgroundColor: D.soft },
  barT: { color: D.sub, fontSize: 12, fontWeight: '700' },
});
