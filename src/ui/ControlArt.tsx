/** رسمات «مركز التحكم» و«آي بي جديد» — تصميم حسن ٢٩ ديسمبر ٢٠٢٦ (صورتين، ليلي ونهاري): الترويسة العريضة · دبوس IP · الدرع · الهدف · صفوف الإعدادات */
import type { ReactNode } from 'react';
import { Image, View as RNView } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Defs, Ellipse, LinearGradient as SvgGrad, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { View, Text, Pressable } from '../i18n/rn';
import { EN_MODE, sheet } from '../i18n';
import { FONT } from './fonts';
import { NeonCard } from './HomeArt';
import { Icon } from './Icon';
import { K } from './PageKit';
import { BoxArt, CpeArt, routerArtKind } from './RouterArt';
import { isDark as D } from './theme';

type G3 = [string, string, ...string[]];
const MIFI = require('../../assets/images/router-mifi.png');

/** البطاقة العريضة فوق: رسمة يمين والكلام يسارها، وخلفها أمواج */
export function HeroCard({ kicker, title, sub, art, onLongPress }: { kicker?: string; title: string; sub: string; art: ReactNode; onLongPress?: () => void }) {
  return (
    <NeonCard glow="#5a4cff" style={s.hero} edge={D ? ['#2a8cff', '#5a4cf0', '#c04dff'] : ['#a9d2ff', '#bcd4ff', '#c9bcff']}
      panel={D ? ['#0a2a72', '#0a1248', '#3a1690'] : ['#d3e9ff', '#eaf5ff', '#d9e4ff']}
      bg={
        <Svg width="100%" height="100%" viewBox="0 0 360 130" preserveAspectRatio="none">
          <Defs><SvgGrad id="caW" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={D ? '#0a6cff' : '#4aa3ff'} /><Stop offset="1" stopColor={D ? '#a63cff' : '#a9b8ff'} /></SvgGrad></Defs>
          <Path d="M0 62C40 92 110 112 200 104S320 86 360 98V130H0z" fill="url(#caW)" opacity={D ? 0.3 : 0.32} /><Path d="M0 84C60 112 140 126 220 116S330 106 360 114V130H0z" fill="url(#caW)" opacity={D ? 0.42 : 0.42} />
          <Path d="M0 62C40 92 110 112 200 104S320 86 360 98" stroke={D ? '#4fc3ff' : '#ffffff'} strokeWidth={1.2} fill="none" opacity={0.28} />
        </Svg>
      }>
      {art}
      <Pressable onLongPress={onLongPress} delayLongPress={3000} disabled={!onLongPress} style={{ flex: 1, minWidth: 0 }}>
        {!!kicker && <Text style={s.kick} numberOfLines={1} maxFontSizeMultiplier={1.1}>{kicker}</Text>}
        <Text style={s.heroT} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1}>{title}</Text>
        <Text style={s.heroS} maxFontSizeMultiplier={1.15}>{sub}</Text>
      </Pressable>
    </NeonCard>
  );
}

export function RouterHero({ driverId }: { driverId?: string }) {
  const k = routerArtKind(driverId);
  return (
    <RNView style={{ width: 112, height: 92, alignItems: 'center', justifyContent: 'flex-end' }}>
      <Svg width={112} height={30} viewBox="0 0 112 30" style={{ position: 'absolute', bottom: 0 }}><Ellipse cx={56} cy={15} rx={54} ry={13} fill={D ? '#7a3cff' : '#5ea2ff'} opacity={D ? 0.35 : 0.25} stroke={D ? '#c07bff' : '#7fb6ff'} strokeWidth={1.3} /></Svg>
      <RNView style={{ marginBottom: 10 }}>{k === 'mifi' ? <Image source={MIFI} style={{ width: 98, height: 72 }} resizeMode="contain" /> : k === 'cpe' ? <CpeArt width={98} height={74} /> : <BoxArt width={102} height={77} />}</RNView>
    </RNView>
  );
}

/** دبوس بنفسجي مكتوب فيه IP على منصة */
export const IpPin = ({ w = 96 }: { w?: number }) => (
  <Svg width={w} height={w} viewBox="0 0 100 100">
    <Defs>
      <SvgGrad id="ipA" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#a06bff" /><Stop offset="1" stopColor="#4a1fd0" /></SvgGrad>
      <SvgGrad id="ipB" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={D ? '#2aa6ff' : '#5fb4ff'} /><Stop offset="1" stopColor={D ? '#1a3fd0' : '#1f7cf5'} /></SvgGrad>
      <RadialGradient id="ipG" cx="0.5" cy="0.5" r="0.5"><Stop offset="0" stopColor="#2aa6ff" stopOpacity={D ? 0.8 : 0.35} /><Stop offset="1" stopColor="#2aa6ff" stopOpacity={0} /></RadialGradient>
    </Defs>
    <Ellipse cx={50} cy={86} rx={50} ry={14} fill="url(#ipG)" />
    <Path d="M12 80v5c0 6 17 10 38 10s38-4 38-10v-5z" fill="url(#ipB)" />
    <Ellipse cx={50} cy={80} rx={38} ry={10} fill={D ? '#0b2a86' : '#bfe0ff'} stroke={D ? '#4fc3ff' : '#ffffff'} strokeWidth={1.6} /><Ellipse cx={50} cy={80} rx={22} ry={5.500} fill="none" stroke={D ? '#7fdcff' : '#5ea2ff'} strokeWidth={1.4} />
    <Path d="M50 80C38 62 24 50 24 33a26 26 0 0 1 52 0c0 17-14 29-26 47z" fill="url(#ipA)" stroke={D ? '#c9a6ff' : '#ffffff'} strokeWidth={1.4} />
    <Circle cx={50} cy={33} r={17.500} fill={D ? '#2a0f8a' : '#6d3cf0'} stroke="#d9c2ff" strokeWidth={1.2} />
    <SvgText x={50} y={39.500} fontSize={18} fontFamily={FONT.numHeavy} fill="#ffffff" textAnchor="middle">IP</SvgText>
  </Svg>
);
export const IpShield = ({ w = 44 }: { w?: number }) => (
  <Svg width={w} height={w} viewBox="0 0 48 48">
    <Defs><SvgGrad id="ipS" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={D ? '#1a4bc8' : '#2f9bff'} /><Stop offset="1" stopColor={D ? '#0a1a5c' : '#0a55e0'} /></SvgGrad></Defs>
    <Path d="M24 3c5 4 11 5.500 17 5.500V23c0 11-7 18.500-17 22C14 41.500 7 34 7 23V8.500C13 8.500 19 7 24 3z" fill="url(#ipS)" stroke={D ? '#5fa8ff' : '#8fc4ff'} strokeWidth={2} strokeLinejoin="round" />
    <SvgText x={24} y={29.500} fontSize={16} fontFamily={FONT.numHeavy} fill="#ffffff" textAnchor="middle">IP</SvgText>
  </Svg>
);
export const TargetArt = ({ w = 34 }: { w?: number }) => (
  <Svg width={w} height={w} viewBox="0 0 40 40">
    <Circle cx={18} cy={22} r={16} fill="#f0357a" /><Circle cx={18} cy={22} r={11.500} fill="#ffffff" /><Circle cx={18} cy={22} r={7.500} fill="#f0357a" /><Circle cx={18} cy={22} r={3} fill="#ffffff" />
    <Path d="M18 22L33 7" stroke={D ? '#e0c8ff' : '#5a22d8'} strokeWidth={2.600} strokeLinecap="round" /><Path d="M29 11l.6-6.500L35 1l1 4 4 1-3.500 5.400z" fill="#8a4dff" />
  </Svg>
);
export const RiseBars = () => (
  <Svg width={30} height={28} viewBox="0 0 30 28"><Rect x={1} y={16} width={7} height={11} rx={2} fill="#ff9f2e" /><Rect x={11.500} y={9} width={7} height={18} rx={2} fill="#ffc83d" /><Rect x={22} y={1} width={7} height={26} rx={2} fill="#1fbf7a" /></Svg>
);

/** عنوان قسم خارج البطاقات */
export const SecTitle = ({ icon, title }: { icon: ReactNode; title: string }) => <View style={s.sec}>{icon}<Text style={s.secT} accessibilityRole="header">{title}</Text></View>;

/** ألوان مربعات الأيقونات */
export const HUE: Record<string, G3> = D
  ? { violet: ['#8a4dff', '#4a1fb8'], orange: ['#c8760f', '#7a4308'], indigo: ['#5a5cf0', '#2a2a9c'], teal: ['#1a9ab0', '#0b5570'], blue: ['#2f8cff', '#1548b8'], amber: ['#e09018', '#8f5206'], purple: ['#b04cf0', '#6a1fa0'], red: ['#d8365c', '#7c1636'], green: ['#16a88a', '#0a5f58'], night: ['#4a58d8', '#1f2470'] }
  : { violet: ['#a06bff', '#6d2fe0'], orange: ['#ffb238', '#ef8a0a'], indigo: ['#5fa8ff', '#1f6cf5'], teal: ['#2cc4c0', '#0a8f98'], blue: ['#3fb0ff', '#0a76ee'], amber: ['#ffbf3a', '#f09a0a'], purple: ['#b06bff', '#7a35e0'], red: ['#ff5f7c', '#dc1f42'], green: ['#22c5a4', '#0a937c'], night: ['#7a88ff', '#3f48d0'] };

/**
 * صف إعداد: أيقونة ملوّنة · عنوان · وصف · وبآخره مفتاح (right) أو سهم.
 * open غير undefined ← السهم يفتح المحتوى تحته بمكانه.
 */
export function SetRow({ icon, hue, title, sub, warn, right, open, onPress, disabled, children }: {
  icon: ReactNode; hue: keyof typeof HUE | string; title: string; sub?: string; /** الوصف تنبيه */ warn?: boolean; right?: ReactNode; open?: boolean; onPress?: () => void; disabled?: boolean; children?: ReactNode;
}) {
  const head = (
    <View style={s.rowTop}>
      <LinearGradient colors={HUE[hue]} start={{ x: 0, y: 0 }} end={{ x: 0.7, y: 1 }} style={s.tile}>{icon}</LinearGradient>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.rowT}>{title}</Text>
        {!!sub && <Text style={[s.rowS, warn && { color: D ? '#ffc98a' : '#a34a00' }]}>{sub}</Text>}
      </View>
      {right}
      {!!onPress && <RNView style={{ transform: [{ rotate: open ? '90deg' : EN_MODE ? '0deg' : '180deg' }] }}><Icon name="chevron" size={19} color={D ? '#ffffff' : '#0b1259'} stroke={2.6} /></RNView>}
    </View>
  );
  return (
    <View style={[s.row, open && { borderColor: D ? '#6a5cf0' : '#9db8f5' }]}>
      {onPress
        ? <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={title} accessibilityState={open === undefined ? undefined : { expanded: open }} style={({ pressed }) => pressed && { opacity: 0.7 }}>{head}</Pressable>
        : head}
      {children}
    </View>
  );
}

/** أمواج آخر الصفحة */
export const FootWaves = ({ w }: { w: number }) => (
  <Svg width={w} height={74} viewBox="0 0 390 74" preserveAspectRatio="none">
    <Defs><SvgGrad id="cfW" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={D ? '#0a6cff' : '#6fb8ff'} /><Stop offset="1" stopColor={D ? '#a63cff' : '#a9d4ff'} /></SvgGrad></Defs>
    <Path d="M0 30C70 4 130 52 210 44S330 6 390 14V74H0z" fill="url(#cfW)" opacity={D ? 0.25 : 0.4} /><Path d="M0 48C80 24 150 68 230 58S340 30 390 36V74H0z" fill="url(#cfW)" opacity={D ? 0.35 : 0.6} />
    <Path d="M0 30C70 4 130 52 210 44S330 6 390 14" stroke={D ? '#4fc3ff' : '#ffffff'} strokeWidth={1.3} fill="none" opacity={0.8} />
  </Svg>
);

const s = sheet({
  hero: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 13, minHeight: 124 },
  kick: { color: D ? '#cfe0ff' : '#1f3fb8', fontSize: 12.5, lineHeight: 20, fontWeight: '700', textAlign: 'right' },
  heroT: { color: D ? '#ffffff' : '#101a7a', fontSize: 23, lineHeight: 35, fontWeight: '800', textAlign: 'right' },
  heroS: { color: D ? '#dbe4ff' : '#26357a', fontSize: 12.5, lineHeight: 20, fontWeight: '500', textAlign: 'right' },
  sec: { flexDirection: 'row-reverse', alignItems: 'center', gap: 9, paddingHorizontal: 5, marginTop: 3 },
  secT: { flex: 1, minWidth: 0, color: K.text, fontSize: 16.5, lineHeight: 26, fontWeight: '800', textAlign: 'right' },
  row: { backgroundColor: D ? '#07143c' : '#ffffff', borderRadius: 19, borderWidth: 1.2, borderColor: D ? '#2b4488' : '#cfdcf5', paddingHorizontal: 11, paddingVertical: 10, gap: 11 },
  rowTop: { flexDirection: 'row-reverse', alignItems: 'center', gap: 11 },
  tile: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  rowT: { color: K.text, fontSize: 15.5, lineHeight: 24, fontWeight: '800', textAlign: 'right' },
  rowS: { color: K.sub, fontSize: 12.5, lineHeight: 20, fontWeight: '500', textAlign: 'right' },
});
