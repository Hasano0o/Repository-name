/** رسمات صفحة البداية (تصميم حسن ٢٨ ديسمبر): صاروخ · صورة · قفل · يد ألعاب · سماعة · شعار — SVG، ليلي ونهاري */
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { isDark as D } from './theme';

const Grad = ({ id, c, v }: { id: string; c: string[]; v?: boolean }) => (
  <LinearGradient id={id} x1="0" y1="0" x2={v ? '0' : '1'} y2="1">{c.map((x, i) => <Stop key={i} offset={i / (c.length - 1)} stopColor={x} />)}</LinearGradient>
);

export const RocketArt = ({ w }: { w: number }) => (
  <Svg width={w} height={w * 0.82} viewBox="0 0 110 90">
    <Defs><Grad id="waR" c={['#ffffff', '#e6ecff', '#a9b8f0']} /><Grad id="waF" c={['#fff2a8', '#ffb01f', '#ff5a1f']} /><Grad id="waW" c={['#7db4ff', '#3a5cf0']} v /></Defs>
    <G fill="#ffffff" opacity={0.28}><Circle cx={22} cy={82} r={13} /><Circle cx={42} cy={86} r={11} /><Circle cx={84} cy={78} r={16} /><Circle cx={102} cy={84} r={13} /><Circle cx={64} cy={88} r={10} /></G>
    <G transform="translate(60 40) rotate(42)">
      <Path d="M-7 27Q-11 42 0 54Q11 42 7 27z" fill="url(#waF)" /><Path d="M-3.500 27Q-5 36 0 43Q5 36 3.500 27z" fill="#fff6c8" />
      <Path d="M-13 6Q-27 14-25 31L-11 23zM13 6Q27 14 25 31L11 23z" fill="url(#waW)" />
      <Path d="M0-38C15-24 17-4 11 24H-11C-17-4-15-24 0-38z" fill="url(#waR)" />
      <Path d="M0-38C7-31 11-24 13-16H-13C-11-24-7-31 0-38z" fill="#6f8cff" />
      <Circle cy={-3} r={7.500} fill="#1f3fc0" stroke="#8fb0ff" strokeWidth={3} /><Circle cx={-2} cy={-5} r={2.200} fill="#9fd0ff" />
      <Rect x={-9} y={22} width={18} height={6} rx={2.500} fill="#5a6cd8" />
    </G>
  </Svg>
);
export const PhotoArt = ({ w }: { w: number }) => (
  <Svg width={w} height={w * 0.86} viewBox="0 0 80 69">
    <Defs><Grad id="waP" c={['#8fd0ff', '#3f8cf8', '#4a4be8']} /><Grad id="waQ" c={['#5fb0ff', '#2f6cf0']} v /></Defs>
    <G transform="translate(40 35) skewX(-7)">
      <Rect x={-34} y={-28} width={68} height={60} rx={12} fill="#2a3fc8" /><Rect x={-34} y={-31} width={68} height={60} rx={12} fill="url(#waP)" />
      <Rect x={-26} y={-23} width={52} height={44} rx={7} fill="url(#waQ)" stroke="#bfe0ff" strokeWidth={1.500} />
      <Circle cx={13} cy={-11} r={5.500} fill="#ffb84d" /><Path d="M-24 17L-8-5 4 9l7-8 13 16q0 2-3 2h-42q-3 0-3-2z" fill="#d6ecff" />
    </G>
  </Svg>
);
export const LockArt = ({ w }: { w: number }) => (
  <Svg width={w} height={w * 0.92} viewBox="0 0 88 81">
    <Defs><Grad id="waL" c={D ? ['#d59bff', '#8a3cf0'] : ['#6fb2ff', '#2456e8']} v /><Grad id="waM" c={D ? ['#b45cff', '#5a22c8'] : ['#3f8cff', '#1a3fd0']} v /></Defs>
    <Path d="M30 30V20a14 14 0 0 1 28 0v10" stroke={D ? '#e3c2ff' : '#7f9ff5'} strokeWidth={6.500} fill="none" />
    <Rect x={20} y={28} width={48} height={32} rx={9} fill="url(#waL)" /><Circle cx={44} cy={40} r={4} fill="#12124e" /><Path d="M42.300 41h3.400l1.300 9h-6z" fill="#12124e" />
    <Rect x={3} y={52} width={82} height={26} rx={13} fill="url(#waM)" stroke={D ? '#dcb0ff' : '#9cc4ff'} strokeWidth={1.500} />
    {[20, 36, 52, 68].map(x => <Path key={x} d={`M${x} 60v10M${x - 4.300} 62.500l8.600 5M${x + 4.300} 62.500l-8.600 5`} stroke="#fff" strokeWidth={2.300} strokeLinecap="round" />)}
  </Svg>
);
export const PadArt = ({ w }: { w: number }) => (
  <Svg width={w} height={w * 0.7} viewBox="0 0 100 70">
    <Defs><Grad id="waG" c={['#ffffff', '#e4e8ff', '#b0b6f0']} v /></Defs>
    <Path d="M27 7Q34 4 39 9h22q5-5 12-2 12 4 18 27 6 24-3 30-9 4-17-7-4-6-9-6H38q-5 0-9 6-8 11-17 7-9-6-3-30Q15 11 27 7z" fill="#8a90e0" transform="translate(0 3)" />
    <Path d="M27 7Q34 4 39 9h22q5-5 12-2 12 4 18 27 6 24-3 30-9 4-17-7-4-6-9-6H38q-5 0-9 6-8 11-17 7-9-6-3-30Q15 11 27 7z" fill="url(#waG)" />
    <Path d="M26 17h7v6h6v7h-6v6h-7v-6h-6v-7h6z" fill="#3a4be0" />
    <Circle cx={70} cy={18} r={4.300} fill="#b45cff" /><Circle cx={79} cy={26} r={4.300} fill="#8a4bf0" /><Circle cx={61} cy={26} r={4.300} fill="#8a4bf0" /><Circle cx={70} cy={34} r={4.300} fill="#b45cff" />
  </Svg>
);
export const HeadsetArt = ({ w }: { w: number }) => (
  <Svg width={w} height={w * 0.92} viewBox="0 0 80 74">
    <Defs><Grad id="waH" c={D ? ['#ff7be8', '#8a5cff', '#5fa8ff'] : ['#7a4bf0', '#5a6cf8', '#4fa8ff']} /></Defs>
    <Path d="M11 42V36a29 29 0 0 1 58 0v6" stroke="url(#waH)" strokeWidth={7} fill="none" strokeLinecap="round" />
    <Rect x={4} y={34} width={16} height={26} rx={8} fill={D ? '#e04cf0' : '#6a3ce8'} /><Rect x={60} y={34} width={16} height={26} rx={8} fill={D ? '#6f8cff' : '#4a8cf8'} />
    <Path d="M69 58q-2 9-20 9.500" stroke={D ? '#9fb0ff' : '#5a8cf8'} strokeWidth={3.500} fill="none" strokeLinecap="round" /><Ellipse cx={43} cy={67} rx={9} ry={5.500} fill={D ? '#c9b4ff' : '#2f56e8'} />
  </Svg>
);
export const AskArt = ({ w }: { w: number }) => (
  <Svg width={w} height={w} viewBox="0 0 50 50">
    <Defs><Grad id="waA" c={['#ffbe4d', '#ff8a0a', '#f06a00']} v /></Defs>
    <Path d="M26 3a21 21 0 1 1-9 40L4 46l4-11A21 21 0 0 1 26 3z" fill="url(#waA)" />
    <Path d="M19.500 19c0-8.500 13-8.300 13 0 0 5.200-6.500 5-6.500 10.500M26 35.500v.2" stroke="#fff" strokeWidth={4.600} strokeLinecap="round" fill="none" />
  </Svg>
);
export const BarsLogo = ({ h }: { h: number }) => (
  <Svg width={h * 1.18} height={h} viewBox="0 0 59 50">
    <Defs><Grad id="waB" c={['#22d0ff', '#1f7cff']} v /><Grad id="waC" c={['#3f9cff', '#2f56f0']} v /><Grad id="waD" c={['#8a5cff', '#4a35e8']} v /></Defs>
    <Path d="M6 32q1-3 5-4l5-2q3-1 2 2l-5 17q-1 3-4 3H3q-3 0-2-3z" fill="url(#waB)" /><Path d="M24 20q1-3 5-4l5-2q3-1 2 2L27 45q-1 3-4 3h-5q-3 0-2-3z" fill="url(#waC)" /><Path d="M42 8q1-3 5-4l7-3q4-1 3 2L43 45q-1 3-4 3h-5q-3 0-2-3z" fill="url(#waD)" />
  </Svg>
);
