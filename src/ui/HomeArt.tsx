/** بطاقات صفحة الراوتر بتصميم حسن ٢٨ ديسمبر (صورة): الإطار المضيء · النجمة على منصتها · أيقونات القراءات — ليلي ونهاري */
import type { ReactNode } from 'react';
import { View as RNView, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Defs, Ellipse, LinearGradient as SvgGrad, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { shade } from './Cards';
import { isDark as D } from './theme';
import { EN_MODE } from '../i18n';

type G3 = [string, string, ...string[]];
/** إطار بحافة متدرّجة وتوهج خفيف — لون العضو («رتّب صفحتي») يحل محل الحافة */
export function NeonCard({ edge, panel, glow, tint, bg, style, children }: { edge: G3; panel: G3; glow: string; tint?: string; bg?: ReactNode; style?: any; children: ReactNode }) {
  return (
    <RNView style={[s.wrap, { shadowColor: tint ?? glow, backgroundColor: panel[0] }]}>
      <LinearGradient colors={tint ? [tint, shade(tint)] : edge} start={{ x: 0, y: 0.2 }} end={{ x: 1, y: 0.8 }} style={s.edge}>
        <LinearGradient colors={panel} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={[s.card, style]}>
          {!!bg && <RNView pointerEvents="none" style={StyleSheet.absoluteFill}>{bg}</RNView>}
          {children}
        </LinearGradient>
      </LinearGradient>
    </RNView>
  );
}
const s = StyleSheet.create({
  wrap: { borderRadius: 24, shadowOpacity: D ? 0.55 : 0.2, shadowRadius: D ? 12 : 9, shadowOffset: { width: 0, height: D ? 0 : 3 }, elevation: D ? 7 : 3 },
  edge: { borderRadius: 24, padding: 1.8 },
  card: { borderRadius: 22.2, overflow: 'hidden' },
});

/** موجة أسفل يسار البطاقة */
export const CornerWave = () => (
  <Svg width="100%" height="100%" viewBox="0 0 362 78" preserveAspectRatio="none" style={EN_MODE ? { transform: [{ scaleX: -1 }] } : undefined}>
    <Defs>
      <SvgGrad id="hwF" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={D ? '#0a55ff' : '#8fc0ff'} stopOpacity={D ? 0.75 : 0.5} /><Stop offset="0.6" stopColor={D ? '#7a35ff' : '#c4adff'} stopOpacity={D ? 0.7 : 0.45} /><Stop offset="1" stopColor={D ? '#a63cff' : '#dccbff'} stopOpacity={0} /></SvgGrad>
      <SvgGrad id="hwL" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={D ? '#1fa8ff' : '#5ea2ff'} /><Stop offset="0.6" stopColor={D ? '#9a5cff' : '#a583f5'} /><Stop offset="1" stopColor="#b04cff" stopOpacity={0} /></SvgGrad>
    </Defs>
    <Path d="M0 70C30 72 45 55 72 55S118 74 165 77L165 78H0z" fill="url(#hwF)" />
    <Path d="M0 70C30 72 45 55 72 55S118 74 165 77" stroke="url(#hwL)" strokeWidth={1.4} fill="none" />
  </Svg>
);

/** نجمة ذهبية على منصة بنفسجية */
export const StarStage = ({ w }: { w: number }) => (
  <Svg width={w} height={w * 1.02} viewBox="0 0 100 102">
    <Defs>
      <SvgGrad id="hsS" x1="0" y1="0" x2="0.4" y2="1"><Stop offset="0" stopColor="#ffe985" /><Stop offset="0.55" stopColor="#ffc62e" /><Stop offset="1" stopColor="#f59a12" /></SvgGrad>
      <SvgGrad id="hsB" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={D ? '#b57bff' : '#b99bff'} /><Stop offset="0.35" stopColor={D ? '#5a23c9' : '#8a5cf0'} /><Stop offset="1" stopColor={D ? '#a45cff' : '#a67cff'} /></SvgGrad>
      <SvgGrad id="hsT" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={D ? '#5a2bc4' : '#e6dbff'} /><Stop offset="1" stopColor={D ? '#8d4dff' : '#bfa3ff'} /></SvgGrad>
      <RadialGradient id="hsG" cx="0.5" cy="0.5" r="0.5"><Stop offset="0" stopColor="#a63cff" stopOpacity={D ? 0.8 : 0.35} /><Stop offset="1" stopColor="#a63cff" stopOpacity={0} /></RadialGradient>
    </Defs>
    <Ellipse cx={50} cy={86} rx={50} ry={16} fill="url(#hsG)" />
    <Path d="M7 68v16c0 6 19 11 43 11s43-5 43-11V68z" fill="url(#hsB)" />
    <Ellipse cx={50} cy={68} rx={43} ry={11} fill="url(#hsT)" stroke={D ? '#d3a8ff' : '#ffffff'} strokeWidth={1.4} />
    <Ellipse cx={50} cy={69} rx={22} ry={4.5} fill="#2a0a70" opacity={D ? 0.45 : 0.2} />
    <Path d="M50 5l11 22.500 24.500 3.500-17.700 17.300 4.200 24.400L50 61.200 28 72.700l4.200-24.400L14.500 31 39 27.500z" fill="url(#hsS)" stroke="#ffcf45" strokeWidth={4} strokeLinejoin="round" />
    <Path d="M50 8l9.500 20.500L50 44 18 32.500l22-3.500z" fill="#ffffff" opacity={0.2} />
  </Svg>
);

const FAN = D ? '#b06bff' : '#7a35e0', CHIP = D ? '#38b6ff' : '#0f6fe6';
/** أيقونة القراءة حسب مكانها: الجهاز مروحة · المودم والمعالج شريحة · المرسل سهم · الواي فاي · البطارية */
export function HeatIcon({ label, size = 13 }: { label: string; size?: number }) {
  const kind = /داخل|لوح|board/.test(label) ? 'fan' : /مرسل/.test(label) ? 'up' : /واي/.test(label) ? 'wifi' : /بطار/.test(label) ? 'bat' : 'chip';
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {kind === 'fan' && <>
        {[0, 72, 144, 216, 288].map(a => <Path key={a} transform={`rotate(${a} 12 12)`} d="M12 11C7.500 9.500 7 2 12.500 1.200 17 1 16.500 7 12 11z" fill={FAN} />)}
        <Circle cx={12} cy={12} r={2.400} fill={D ? '#e3c8ff' : '#ffffff'} />
      </>}
      {kind === 'up' && <><Path d="M12 2l9.500 10H16v5H8v-5H2.500z" fill={CHIP} stroke={CHIP} strokeWidth={1.500} strokeLinejoin="round" /><Rect x={8} y={19} width={8} height={3} rx={1} fill={CHIP} /></>}
      {kind === 'chip' && <><Path d="M8 1v22M12 1v22M16 1v22M1 8h22M1 12h22M1 16h22" stroke={CHIP} strokeWidth={1.800} /><Rect x={4.500} y={4.500} width={15} height={15} rx={3} fill={D ? '#0c2a5c' : '#ffffff'} stroke={CHIP} strokeWidth={2} /><Rect x={8.500} y={8.500} width={7} height={7} rx={1.500} fill={CHIP} /></>}
      {kind === 'wifi' && <><Path d="M2 9.500a15 15 0 0 1 20 0M5.500 13.500a10 10 0 0 1 13 0M9 17.300a5 5 0 0 1 6 0" stroke={CHIP} strokeWidth={2.400} strokeLinecap="round" fill="none" /><Circle cx={12} cy={20.500} r={1.800} fill={CHIP} /></>}
      {kind === 'bat' && <><Rect x={1.500} y={6} width={18} height={12} rx={3} stroke={CHIP} strokeWidth={2} fill="none" /><Rect x={4.500} y={9} width={9} height={6} rx={1} fill={CHIP} /><Path d="M22 10v4" stroke={CHIP} strokeWidth={2.400} strokeLinecap="round" /></>}
    </Svg>
  );
}
export const Thermo = () => (
  <Svg width={21} height={27} viewBox="0 0 18 23" fill="none">
    <Path d="M9 1.500a2.900 2.900 0 0 0-2.900 2.900v8.200a5 5 0 1 0 5.800 0V4.400A2.900 2.900 0 0 0 9 1.500z" stroke="#ffffff" strokeWidth={1.700} /><Circle cx={9} cy={16.600} r={2.500} fill="#ffffff" /><Rect x={8.100} y={7} width={1.800} height={8} rx={0.900} fill="#ffffff" />
  </Svg>
);
export const TickDot = ({ color, bang, inv = D }: { color: string; bang?: boolean; /** دائرة بيضاء وعلامة ملوّنة (فوق خلفية غامقة) */ inv?: boolean }) => (
  <Svg width={14} height={14} viewBox="0 0 24 24"><Circle cx={12} cy={12} r={11} fill={inv ? '#ffffff' : color} /><Path d={bang ? 'M12 6v7M12 17.200v.1' : 'M7 12.500l3.500 3.500L17 9'} stroke={inv ? color : '#ffffff'} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
);
