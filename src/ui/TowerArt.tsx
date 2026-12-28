/** رسمات صفحة الأبراج (تصميم حسن ٢٨ ديسمبر): البرج المتوهج فوق التلال، وخريطة البرج المجسّمة — SVG، ليلي ونهاري */
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';
import { isDark } from './theme';

/** برج شبكي: قمته (0,0) وقاعدته على y=62 */
function Lattice({ D, id }: { D: boolean; id: string }) {
  return (
    <G strokeLinecap="round" strokeLinejoin="round" fill="none">
      <Path d="M-3 6L-17 62M3 6l14 56" stroke={`url(#${id})`} strokeWidth={3.6} />
      <Path d="M-5 16H5M-8.500 30H8.500M-12 44h24M-5 16L8.500 30-12 44l27 14M5 16L-8.500 30 12 44l-27 14" stroke={`url(#${id})`} strokeWidth={2.1} />
      <Path d="M0 0v7" stroke={`url(#${id})`} strokeWidth={3} />
      <Circle r={4.200} fill={D ? '#e9f4ff' : '#1f6cf5'} />
    </G>
  );
}

export function TowerScene({ w, h, hills = true, dark: D = isDark }: { w: number; h: number; hills?: boolean; /** فوق ترويسة كحلية بالنهاري */ dark?: boolean }) {
  const v = D ? 'd' : 'l';
  const ring = D ? '#b35cff' : '#5b8dff';
  return (
    <Svg width={w} height={h} viewBox="0 0 160 110" preserveAspectRatio="xMidYMax meet">
      <Defs>
        <LinearGradient id={`twB${v}`} x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={D ? '#5fc4ff' : '#2f7cf6'} /><Stop offset="1" stopColor={D ? '#a77bff' : '#5a35d8'} /></LinearGradient>
        <RadialGradient id={`twG${v}`} cx="0.5" cy="0.5" r="0.5"><Stop offset="0" stopColor={D ? '#b03cff' : '#9cc2ff'} stopOpacity={D ? 0.75 : 0.8} /><Stop offset="1" stopColor={D ? '#5a1fe0' : '#cfe0ff'} stopOpacity={0} /></RadialGradient>
      </Defs>
      <Ellipse cx={80} cy={78} rx={78} ry={38} fill={`url(#twG${v})`} />
      <Ellipse cx={80} cy={36} rx={54} ry={32} fill={`url(#twG${v})`} opacity={0.6} />
      {[[17, 9, 1], [32, 18, 0.7], [48, 28, 0.4]].map(([rx, ry, o]) => <Ellipse key={rx} cx={80} cy={36} rx={rx} ry={ry} stroke={ring} strokeWidth={1.600} fill={ring} fillOpacity={0.05} strokeOpacity={o} />)}
      {hills && <Path d="M4 104L28 84l16 10 14-6 22 9 24-8 14 5 20-15 20 25z" fill={D ? '#0d0a35' : '#b9cffb'} />}
      <Path d="M44 108c8-7 20-10 36-10s28 3 36 10z" fill={D ? '#151a5c' : '#8fb0f6'} />
      <G transform="translate(80 38)"><Lattice D={D} id={`twB${v}`} /></G>
    </Svg>
  );
}

export function MapArt({ w }: { w: number }) {
  const D = isDark;
  return (
    <Svg width={w} height={w * 0.86} viewBox="0 0 140 120">
      <Defs>
        <LinearGradient id="maB" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={D ? '#8fd6ff' : '#2f7cf6'} /><Stop offset="1" stopColor={D ? '#c9a2ff' : '#6d2fe0'} /></LinearGradient>
        <LinearGradient id="maT" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={D ? '#1d6fe8' : '#7db4ff'} /><Stop offset="1" stopColor={D ? '#3a1f8c' : '#b9a2ff'} /></LinearGradient>
        <LinearGradient id="maR" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#ff7be0" /><Stop offset="1" stopColor="#b02cf0" /></LinearGradient>
        <RadialGradient id="maG" cx="0.5" cy="0.5" r="0.5"><Stop offset="0" stopColor="#8a3cff" stopOpacity={D ? 0.55 : 0.28} /><Stop offset="1" stopColor="#5a1fe0" stopOpacity={0} /></RadialGradient>
      </Defs>
      <Ellipse cx={70} cy={86} rx={70} ry={34} fill="url(#maG)" />
      <Path d="M6 80v7l64 31 64-31v-7L70 111z" fill={D ? '#2f7cf6' : '#3d7ff0'} /><Path d="M70 111v7l64-31v-7z" fill={D ? '#8a45f0' : '#7a4bf0'} />
      <Path d="M70 49l64 31-64 31L6 80z" fill={D ? '#e6ecff' : '#ffffff'} /><Path d="M70 54.500L123 80l-53 25.500L17 80z" fill="url(#maT)" />
      <Path d="M43 67.500l24 11-24 14M96 67l-18 9 22 15M55 98l18-10 12 10" stroke={D ? '#9ec4ff' : '#ffffff'} strokeWidth={2} fill="none" opacity={0.75} />
      <Circle cx={70} cy={24} r={18} stroke="url(#maR)" strokeWidth={9} fill="none" />
      <G transform="translate(70 26) scale(0.95)"><Lattice D={D} id="maB" /></G>
    </Svg>
  );
}
