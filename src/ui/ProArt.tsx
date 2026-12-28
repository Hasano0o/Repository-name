/** رسمات Bandly Pro (تصميم حسن ٢٨ ديسمبر): التاج · التاج على منصة PRO · الألماسة — SVG، ليلي ونهاري */
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { FONT } from './fonts';
import { isDark as D } from './theme';

const Gold = ({ id }: { id: string }) => <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#ffe680" /><Stop offset="0.5" stopColor="#ffc02e" /><Stop offset="1" stopColor="#f08c10" /></LinearGradient>;
/** عرض ١٠٠ × ارتفاع ٧٠ */
const Crown = ({ id }: { id: string }) => (
  <G>
    <Path d="M14 58L5 22q12 14 25 10Q42 26 50 8q8 18 20 24 13 4 25-10l-9 36q-36 9-72 0z" fill={`url(#${id})`} stroke="#ffe9a0" strokeWidth={1.5} strokeLinejoin="round" />
    <Path d="M13.500 53q36.500 9 73 0l-2 10q-34.500 8-69 0z" fill="#f59a1a" stroke="#ffd86b" strokeWidth={1.200} />
    <Path d="M50 14q-7 15-17 21l4 17q7 1 13 1z" fill="#ffffff" opacity={0.25} />
    {[[6, 20], [31, 24], [50, 8], [69, 24], [94, 20]].map(([x, y], i) => i % 2 ? null : <Circle key={x} cx={x} cy={y} r={6} fill="#ffc83d" stroke="#ffeeb0" strokeWidth={1.500} />)}
  </G>
);
export const CrownArt = ({ w }: { w: number }) => (
  <Svg width={w} height={w * 0.7} viewBox="0 0 100 70"><Defs><Gold id="crG" /></Defs><Crown id="crG" /></Svg>
);
export function ProArt({ w }: { w: number }) {
  return (
    <Svg width={w} height={w * 0.95} viewBox="0 0 150 142">
      <Defs>
        <Gold id="paC" />
        <RadialGradient id="paG" cx="0.5" cy="0.5" r="0.5"><Stop offset="0" stopColor={D ? '#b04cff' : '#8fc0ff'} stopOpacity={0.75} /><Stop offset="1" stopColor={D ? '#5a1fe0' : '#cfe2ff'} stopOpacity={0} /></RadialGradient>
        <LinearGradient id="paT" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={D ? '#a45cff' : '#bcd8ff'} /><Stop offset="0.5" stopColor={D ? '#4a1fb0' : '#eaf4ff'} /><Stop offset="1" stopColor={D ? '#a45cff' : '#9cc4ff'} /></LinearGradient>
        <LinearGradient id="paB" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={D ? '#3a1a8c' : '#3f9cff'} /><Stop offset="1" stopColor={D ? '#160a4c' : '#0a55e8'} /></LinearGradient>
      </Defs>
      <Ellipse cx={75} cy={92} rx={75} ry={48} fill="url(#paG)" />
      <G stroke={D ? '#d59bff' : '#8fb8ff'} strokeWidth={1.600} strokeLinecap="round" opacity={0.6}><Path d="M12 84L4 62M22 76l-5-20M138 84l8-22M128 76l5-20" /></G>
      <Path d="M5 112v10c0 11 31 19 70 19s70-8 70-19v-10z" fill={D ? '#5a22c8' : '#7fb4ff'} /><Ellipse cx={75} cy={112} rx={70} ry={19} fill="url(#paT)" stroke={D ? '#e6c2ff' : '#ffffff'} strokeWidth={1.500} />
      <G transform="translate(20 8) scale(1.1)"><Crown id="paC" /></G>
      <Rect x={29} y={79} width={92} height={39} rx={16} fill="url(#paB)" stroke={D ? '#c08bff' : '#a9d2ff'} strokeWidth={2} />
      <SvgText x={75} y={107} fill="#ffffff" fontSize={24} fontFamily={FONT.numHeavy} textAnchor="middle">PRO</SvgText>
    </Svg>
  );
}
export const GemArt = ({ w }: { w: number }) => (
  <Svg width={w} height={w * 0.88} viewBox="0 0 50 44">
    <Path d="M12 2h26l11 13-24 28L1 15z" fill="#8a45f0" /><Path d="M12 2l5 13H1zM38 2l-5 13h16z" fill="#c08bff" /><Path d="M12 2h26l-5 13H17z" fill="#a968ff" /><Path d="M17 15h16l-8 28z" fill="#b980ff" /><Path d="M12 2l13 0-8 13z" fill="#e3c8ff" opacity={0.7} />
  </Svg>
);
