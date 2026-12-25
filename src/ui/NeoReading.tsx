/**
 * القراءة — التصميم الجديد (حسن ٢٥ ديسمبر ٢٠٢٦، صورة «نيون»): لوحة كحلية بعرض الشاشة، نفسها بالفاتح والداكن:
 * ترويسة الراوتر بتوهج · شريط التثبيت · برج وجبال · بطاقة 4G يسار و5G يمين · «اتصالك» · «شارك قراءتي» · ٤ أزرار.
 * التصميم القديم باقي كامل (TechCards / ReadingsHero) — العضو يبدّل بزر «التصميم القديم» (store/readingDesign).
 * المقاسات: u = بكسل من صورة حسن (عرض البطاقة ٣٩٨) محوّل لعرض البطاقة الفعلي.
 */
import { ReactNode, useState } from 'react';
import { Image, View as RNView, Pressable as RNPressable } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path, Circle, Ellipse, G, Defs, LinearGradient as SvgGrad, RadialGradient, Stop, Rect } from 'react-native-svg';
import { View, Text, Pressable } from '../i18n/rn';
import { sheet, tr, L as LL, EN_MODE } from '../i18n';
import { Icon, IconName } from './Icon';
import { FONT } from './fonts';
import { CpeArt, BoxArt, RouterArtKind } from './RouterArt';
import { TowerIcon, LinkIcon } from './ReadingsHero';
import { techRows, rsrpPos, STATUS } from './TechCards';
import { Level, rsrpLevel } from '../utils/signal';
import { friendlyBand } from '../utils/bands';
import type { Signal } from '../drivers/types';

const MIFI = require('../../assets/images/router-mifi.png');
const FS = 1.08; // الرسم مقاسه ثابت — تكبير خط الجوال محدود هنا
const ltr = (x: string) => '\u2066' + x + '\u2069';
export const LV: Record<Level, { c: string; bg: string }> = {
  excellent: { c: '#22e06b', bg: '#0b5a2c' }, good: { c: '#22e06b', bg: '#0b5a2c' },
  fair: { c: '#ffc53d', bg: '#5c430a' }, poor: { c: '#ff6b78', bg: '#5e1622' }, unknown: { c: '#a9b7d6', bg: '#26365c' },
};
const PAL = {
  LTE: { edge: '#1ea2ff', hi: '#7fd0ff', tab: ['#0b66d8', '#0b3f9c'], bg: ['#04204f', '#041436', '#06306e'], wave: '#1683ff', title: '#cfe9ff', sinr: '#63e2ff', rsrq: '#4ff0a5', rsrqBg: '#0b5a4a', box: '#0f4c94', glow: '#1683ff' },
  NR: { edge: '#c052ff', hi: '#ecb0ff', tab: ['#8a2be8', '#4c1391'], bg: ['#260a56', '#150734', '#4a0f86'], wave: '#a03bff', title: '#f0dcff', sinr: '#f0a8ff', rsrq: '#f6e9ff', rsrqBg: '#6b2aa8', box: '#6a2bb0', glow: '#a03bff' },
} as const;
const SEG = ['#ff2f5e', '#ff4560', '#ff7a55', '#ffb020', '#f5dc1e', '#b9ee2f', '#86f060', '#55e58c', '#27d98c', '#1fc47c', '#19ab69', '#149a5c'];
const num = (b?: string) => { const m = (b ?? '').match(/\d+/); return m ? parseInt(m[0], 10) : undefined; };
const f1 = (v?: number) => (v === undefined ? '—' : String(Math.round(v * 10) / 10));

export function Check({ size = 14 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16">
      <Circle cx={8} cy={8} r={8} fill="#12b84a" />
      <Path d="M4.4 8.3l2.4 2.4 4.8-5" stroke="#fff" strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
export function MiniBars({ color, size, on = 4 }: { color: string; size: number; on?: number }) {
  return (
    <Svg width={size} height={size * 0.86} viewBox="0 0 28 24">
      {[8, 13, 18, 23].map((h, i) => <Rect key={i} x={1 + i * 7} y={24 - h} width={4.8} height={h} rx={2} fill={color} opacity={i < on ? 1 : 0.38} />)}
    </Svg>
  );
}

/** البرج والجبال والموجات */
function Scene({ w, h }: { w: number; h: number }) {
  // صفين نقاط مضيئة يمين ويسار مثل خطوط بيانات
  const dots: [number, number, number][] = [];
  for (let i = 0; i < 30; i++) {
    const x = i * 11, top = 100 + i * 1.5 + Math.sin(i / 3) * 5;
    for (let k = 0; k < 6; k++) if (top + k * 11 < 172) dots.push([x, top + k * 11, k ? 0.5 - k * 0.07 : 0.95]);
  }
  return (
    <Svg width={w} height={h} viewBox="0 0 852 220" preserveAspectRatio="xMidYMid slice">
      <Defs>
        <RadialGradient id="nSun" cx="0" cy="0" r="100" fx="0" fy="0" gradientUnits="userSpaceOnUse"><Stop offset="0" stopColor="#ff9fae" stopOpacity={0.95} /><Stop offset="0.35" stopColor="#8a63d6" stopOpacity={0.6} /><Stop offset="1" stopColor="#1b3f9c" stopOpacity={0} /></RadialGradient>
        <RadialGradient id="nBeam" cx="0" cy="0" r="100" fx="0" fy="0" gradientUnits="userSpaceOnUse"><Stop offset="0" stopColor="#7fdcff" stopOpacity={0.85} /><Stop offset="0.3" stopColor="#1c8dff" stopOpacity={0.45} /><Stop offset="1" stopColor="#1c8dff" stopOpacity={0} /></RadialGradient>
        <SvgGrad id="nGround" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#0a1a44" /><Stop offset="1" stopColor="#040f30" /></SvgGrad>
      </Defs>
      <G transform="translate(428 160) scale(4.2 1.25)"><Circle cx={0} cy={0} r={100} fill="url(#nSun)" /></G>
      <Path d="M0 82L38 74 82 98 122 86 158 106 200 88 236 80 282 100 330 124 380 146 428 156 480 142 530 128 578 116 620 96 660 72 690 62 722 74 760 84 800 72 852 86V190H0Z" fill="#13265a" />
      <Path d="M0 112L60 100 120 122 190 108 250 130 320 150 420 164 520 152 600 132 670 104 720 112 790 100 852 116V200H0Z" fill="#0a1a44" />
      <Path d="M0 168H852V220H0Z" fill="url(#nGround)" />
      {dots.map(([x, y, o], i) => <G key={i}><Circle cx={x} cy={y} r={1.9} fill="#39d3ff" opacity={o} /><Circle cx={852 - x} cy={y} r={1.9} fill="#39d3ff" opacity={o} /></G>)}
      <G transform="translate(428 62) scale(1.3 0.75)"><Circle cx={0} cy={0} r={100} fill="url(#nBeam)" /></G>
      {[[116, 62, 0.28], [82, 44, 0.55], [55, 29, 0.8], [30, 16, 1]].map(([rx, ry, o]) => <Ellipse key={rx} cx={428} cy={62} rx={rx} ry={ry} stroke="#2fa8ff" strokeWidth={2.4} opacity={o} fill="none" />)}
      {/* البرج */}
      <Path d="M424 72L402 172M432 72L454 172M428 72V172M420 90H436M416 108H440M412 126H444M408 144H448M404 160H452M420 90L440 108L412 126L448 144L404 160M436 90L416 108L444 126L408 144L452 160" stroke="#050d26" strokeWidth={3.4} fill="none" strokeLinecap="round" />
      <Path d="M396 173H460" stroke="#050d26" strokeWidth={6} strokeLinecap="round" />
      <Circle cx={428} cy={62} r={9} fill="#9fe6ff" /><Circle cx={428} cy={62} r={5} fill="#ffffff" />
    </Svg>
  );
}

function Gauge({ d, pos }: { d: number; pos: number }) {
  const R = 122, cx = 137, cy = 137, sw = 25;
  const A0 = 207, SW = 234; // من تحت يسار لتحت يمين
  const w = SEG.map((_, i) => (i === 0 || i === SEG.length - 1 ? 0.55 : 1)), tot = w.reduce((a, b) => a + b, 0);
  const pt = (a: number) => { const r = (a * Math.PI) / 180; return `${(cx + R * Math.cos(r)).toFixed(2)} ${(cy - R * Math.sin(r)).toFixed(2)}`; };
  let acc = 0;
  return (
    <Svg width={d} height={d * 0.76} viewBox="0 0 274 208">
      {SEG.map((c, i) => {
        const a = A0 - (acc / tot) * SW + -1.1, mid = (acc + w[i] / 2) / tot;
        acc += w[i];
        const b = A0 - (acc / tot) * SW + 1.1;
        const on = pos > 0 && mid <= Math.max(pos, 0.05);
        return <Path key={i} d={`M ${pt(a)} A ${R} ${R} 0 0 1 ${pt(b)}`} stroke={c} strokeWidth={sw} opacity={on ? 1 : 0.2} fill="none" />;
      })}
    </Svg>
  );
}

type Row = ReturnType<typeof techRows>[number];

function Shell({ w, h, u, nr }: { w: number; h: number; u: number; nr: boolean }) {
  const p = nr ? PAL.NR : PAL.LTE, id = nr ? 'nr' : 'lt', i = 2;
  // الشكل يثبت على ٣٩٨ وحدة؛ لو البطاقة لحالها أعرض ← اللسان بالنص والباقي يتمدد
  const x0 = (w - 398 * u) / 2, X = (v: number) => (x0 + v * u).toFixed(1), Y = (v: number) => (v * u + i).toFixed(1);
  const r = 46 * u, W = w - i, H = h - i;
  const body = `M${i} ${+Y(46) + r}A${r} ${r} 0 0 1 ${i + r} ${Y(46)}L${Math.max(i + r, +X(66)).toFixed(1)} ${Y(46)}C${X(100)} ${Y(46)} ${X(92)} ${Y(0)} ${X(130)} ${Y(0)}L${X(312)} ${Y(0)}C${X(362)} ${Y(0)} ${X(340)} ${Y(42)} ${X(366)} ${Y(46)}${x0 > 2 ? `L${W - r} ${Y(46)}` : ''}A${r} ${r} 0 0 1 ${W} ${+Y(46) + r}L${W} ${H - r}A${r} ${r} 0 0 1 ${W - r} ${H}L${i + r} ${H}A${r} ${r} 0 0 1 ${i} ${H - r}Z`;
  const tab = `M${X(112)} ${Y(3)}C${X(146)} ${Y(4)} ${X(132)} ${Y(70)} ${X(182)} ${Y(70)}L${X(312)} ${Y(70)}A${34 * u} ${34 * u} 0 0 0 ${X(312)} ${Y(2)}Z`;
  const wy = (v: number) => Y(v), w0 = i, w1 = W;
  const q = (f: number) => (w0 + (w1 - w0) * f).toFixed(1);
  return (
    <Svg width={w} height={h} style={{ position: 'absolute', left: 0, top: 0 }}>
      <Defs>
        <SvgGrad id={`b${id}`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={p.bg[0]} /><Stop offset="0.45" stopColor={p.bg[1]} /><Stop offset="1" stopColor={p.bg[2]} /></SvgGrad>
        <SvgGrad id={`t${id}`} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={p.tab[1]} /><Stop offset="0.45" stopColor={p.tab[0]} /><Stop offset="1" stopColor={p.tab[1]} /></SvgGrad>
        <SvgGrad id={`e${id}`} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={p.hi} /><Stop offset="0.4" stopColor={p.edge} /><Stop offset="1" stopColor={p.hi} /></SvgGrad>
        <SvgGrad id={`w${id}`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={p.wave} stopOpacity={0.75} /><Stop offset="1" stopColor={p.wave} stopOpacity={0.03} /></SvgGrad>
      </Defs>
      <Path d={body} fill={`url(#b${id})`} />
      <Path d={`M${w0} ${wy(150)}C${q(0.14)} ${wy(96)} ${q(0.26)} ${wy(80)} ${q(0.42)} ${wy(128)}S${q(0.8)} ${wy(170)} ${w1} ${wy(128)}V${wy(176)}C${q(0.86)} ${wy(172)} ${q(0.72)} ${wy(214)} ${q(0.5)} ${wy(176)}S${q(0.16)} ${wy(128)} ${w0} ${wy(196)}Z`} fill={`url(#w${id})`} />
      <Path d={`M${w0} ${wy(178)}C${q(0.16)} ${wy(116)} ${q(0.3)} ${wy(146)} ${q(0.46)} ${wy(170)}S${q(0.8)} ${wy(168)} ${w1} ${wy(134)}`} stroke={p.wave} strokeWidth={1.4} opacity={0.85} fill="none" />
      <Path d={tab} fill={`url(#t${id})`} stroke={p.edge} strokeWidth={1.2} />
      <Path d={body} stroke={p.glow} strokeWidth={5} opacity={0.22} fill="none" />
      <Path d={body} stroke={`url(#e${id})`} strokeWidth={1.7} fill="none" />
    </Svg>
  );
}

function TechCard({ r, w, onPress }: { r: Row; w: number; onPress: () => void }) {
  const [h, setH] = useState(0);
  const u = Math.min(w / 398, 0.53);
  const nr = r.tech === 'NR', p = nr ? PAL.NR : PAL.LTE;
  const b = num(r.band), lv = rsrpLevel(r.rsrp);
  const mhz = b ? friendlyBand(r.tech, b).match(/\d{3,4}/)?.[0] : undefined;
  const on = lv === 'excellent' ? 4 : lv === 'good' ? 3 : lv === 'fair' ? 2 : 1;
  const cell = (label: string, val: string, icon: ReactNode, unit?: string) => (
    <RNView style={{ flex: 1, alignItems: 'center', gap: 3 * u, minWidth: 0, paddingHorizontal: 1 }}>
      {icon}
      <Text style={{ color: '#e6eeff', fontFamily: FONT.medium, fontSize: 21 * u, lineHeight: 34 * u, textAlign: 'center' }} numberOfLines={1} maxFontSizeMultiplier={1}>{label}</Text>
      <Text style={{ color: '#fff', fontFamily: FONT.numSemi, fontSize: 26 * u, textAlign: 'center' }} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={FS}>{ltr(val)}{!!unit && val !== '—' && <Text style={{ fontSize: 17 * u, fontFamily: FONT.numSemi, color: '#fff' }}> {unit}</Text>}</Text>
    </RNView>
  );
  const stat = (label: string, v: string, color: string, bg: string, icon: ReactNode) => (
    <LinearGradient colors={[bg + 'b8', bg + '40']} style={{ flex: 1, borderRadius: 27 * u, borderWidth: 1, borderColor: color + '88', paddingVertical: 9 * u, alignItems: 'center', gap: 3 * u }}>
      <RNView style={{ flexDirection: 'row', alignItems: 'center', gap: 13 * u, height: 32 * u }}>
        {icon}
        <Text style={{ color: '#fff', fontFamily: FONT.numSemi, fontSize: 22 * u }} maxFontSizeMultiplier={FS}>{label}</Text>
      </RNView>
      <Text style={{ color, fontFamily: FONT.numSemi, fontSize: 37 * u }} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={FS}>{ltr(v)}{v !== '—' && <Text style={{ color: '#fff', fontFamily: FONT.numSemi, fontSize: 23 * u }}> dB</Text>}</Text>
    </LinearGradient>
  );
  const sep = <RNView style={{ width: 1, alignSelf: 'stretch', marginVertical: 14 * u, backgroundColor: p.hi + '44' }} />;
  const L = LV[lv];
  return (
    <RNPressable onPress={onPress} accessibilityRole="button" accessibilityLabel={tr(`${nr ? '5G' : '4G'} · ${STATUS[lv]}`)} onLayout={e => setH(e.nativeEvent.layout.height)}
      style={({ pressed }) => ({ width: w, paddingBottom: 17 * u + 2, opacity: pressed ? 0.88 : 1 })}>
      {h > 0 && <Shell w={w} h={h} u={u} nr={nr} />}
      <RNView style={{ height: 72 * u, marginLeft: (w - 398 * u) / 2 + 150 * u, width: 190 * u, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly' }}>
        <Text style={{ color: '#fff', fontFamily: FONT.num, fontSize: 45 * u }} maxFontSizeMultiplier={1}>{nr ? '5G' : '4G'}</Text>
        <MiniBars color="#fff" size={42 * u} on={on} />
      </RNView>
      <RNView style={{ alignItems: 'center', paddingHorizontal: 15 * u }}>
        <Text style={{ color: p.title, fontFamily: FONT.numHeavy, fontSize: 58 * u, lineHeight: 72 * u }} maxFontSizeMultiplier={1}>{b ? `${nr ? 'n' : 'B'}${b}` : '—'}</Text>
        <Text style={{ color: p.title, fontFamily: FONT.numSemi, fontSize: 26 * u, lineHeight: 32 * u }} maxFontSizeMultiplier={1}>{mhz ? `${mhz} MHz` : ' '}</Text>
        <RNView style={{ marginTop: 16 * u, alignItems: 'center' }}>
          <Gauge d={274 * u} pos={rsrpPos(r.rsrp)} />
          <RNView style={{ position: 'absolute', top: 40 * u, left: 0, right: 0, alignItems: 'center' }}>
            <Text style={{ color: '#fff', fontFamily: FONT.medium, fontSize: (EN_MODE ? 19 : 24) * u, lineHeight: 38 * u }} maxFontSizeMultiplier={1}>قوة الإشارة</Text>
            <Text style={{ color: '#a9c3ee', fontFamily: FONT.numSemi, fontSize: 23 * u, lineHeight: 34 * u }} maxFontSizeMultiplier={1}>dBm</Text>
            <Text style={{ color: '#f2fff8', fontFamily: FONT.numHeavy, fontSize: 68 * u, lineHeight: 80 * u }} maxFontSizeMultiplier={1}>{ltr(r.rsrp === undefined ? '—' : String(Math.round(r.rsrp)))}</Text>
          </RNView>
        </RNView>
        <RNView style={{ flexDirection: 'row', alignItems: 'center', gap: 14 * u, borderRadius: 40, borderWidth: 1.2, borderColor: L.c + 'aa', backgroundColor: L.bg, paddingHorizontal: 22 * u, height: 46 * u, marginTop: -4 * u }}>
          {on >= 3 ? <Check size={27 * u} /> : <RNView style={{ width: 18 * u, height: 18 * u, borderRadius: 9, backgroundColor: L.c }} />}
          <Text style={{ color: '#f1fff5', fontFamily: FONT.semibold, fontSize: 24 * u, lineHeight: 38 * u }} numberOfLines={1} maxFontSizeMultiplier={1}>{STATUS[lv]}</Text>
        </RNView>
        <RNView style={{ flexDirection: 'row', gap: 20 * u, marginTop: 22 * u, alignSelf: 'stretch' }}>
          {stat('SINR', f1(r.sinr), p.sinr, p.box, <MiniBars color={p.sinr} size={33 * u} />)}
          {stat('RSRQ', f1(r.rsrq), p.rsrq, p.rsrqBg, <TowerIcon color={nr ? '#f0a8ff' : p.rsrq} size={32 * u} />)}
        </RNView>
        <LinearGradient colors={[p.box + '99', p.box + '40', p.box + '99']} style={{ flexDirection: 'row', alignSelf: 'stretch', borderRadius: 30 * u, borderWidth: 1, borderColor: p.edge + '88', marginTop: 21 * u, paddingVertical: 14 * u, paddingHorizontal: 4 * u }}>
          {cell('عرض النطاق', num(r.bw) ? String(num(r.bw)) : '—', <Svg width={39 * u} height={31 * u} viewBox="0 0 30 24"><Path d="M1 13h6l3-8 5 15 4-10 2 3h8" stroke={p.sinr} strokeWidth={2.4} fill="none" strokeLinecap="round" strokeLinejoin="round" /></Svg>, 'MHz')}
          {sep}
          {cell('القناة', r.arfcn ? String(r.arfcn) : '—', <TowerIcon color={p.sinr} size={31 * u} />)}
          {sep}
          {cell('الخلية', r.pci ? String(r.pci) : '—', <Icon name="phone" size={31 * u} color={p.sinr} stroke={2.4} />)}
        </LinearGradient>
      </RNView>
    </RNPressable>
  );
}

export interface NeoProps {
  topInset: number; width: number; name: string; ok: boolean; statusText: string; statusColor: string; art: RouterArtKind; badge?: ReactNode;
  onSettings: () => void; onBack: () => void;
  lock?: { text: string; note?: string; busy?: boolean; onAuto: () => void } | null;
  /** تنبيهات (ما فيه إنترنت، 4G فقط…) — تحت شريط التثبيت */
  alerts?: ReactNode;
  signal: Signal | null;
  /** بدون قراءة: عنوان وسطر بدل البطاقات */
  state?: { title: string; sub?: string } | null;
  pending?: { title: string; sub: string } | null;
  level: Level; levelLabel: string;
  ca: { text: string; on: boolean; linked: boolean; sub?: string }; chips: ReactNode; chipsSub?: string;
  share?: ReactNode; extra?: { icon: IconName; label: string; value: string }[];
  onDetails: () => void; onTowers: () => void; onSpeed: () => void; onGames: () => void; onTop: () => void;
}

export interface NeoTab { icon: ReactNode; label: string; on?: boolean; go: () => void }
export type NeoHeadProps = Pick<NeoProps, 'width' | 'name' | 'ok' | 'statusText' | 'statusColor' | 'art' | 'badge' | 'onSettings' | 'onBack'>;

/** ترويسة الراوتر بتوهج — مشتركة مع شاشة الألياف (NeoFiber) */
export function NeoHead(p: NeoHeadProps) {
  const W = p.width;
  const okc = p.ok ? '#3be477' : p.statusColor;
  return (
    <LinearGradient colors={['#0c2f74', '#04133c', '#062a6b']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.head}>
      <Pressable onPress={p.onSettings} hitSlop={6} accessibilityRole="button" accessibilityLabel="تعديل الراوتر" style={({ pressed }) => [s.round, pressed && s.press]}>
        <Icon name="settings" size={19} color="#fff" stroke={2.2} />
      </Pressable>
      <View style={s.headMid}>
        <View style={s.nameRow}>
          {p.ok && <Check size={18} />}
          <Text style={s.name} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={FS}>{p.name}</Text>
        </View>
        <View style={s.stRow}>
          <View style={[s.stat, { borderColor: okc + '99', backgroundColor: okc + '33' }]}>
            <View style={[s.dot, { backgroundColor: okc }]} />
            <Text style={s.statTxt} maxFontSizeMultiplier={FS}>{p.statusText}</Text>
          </View>
          {p.badge}
        </View>
      </View>
      <View style={[s.artBox, W < 372 && s.artSm]}>
        <Svg width={116} height={86} viewBox="0 0 250 186" style={{ position: 'absolute', left: 0, bottom: 0 }}>
          <Defs><RadialGradient id="nDisc" cx="0" cy="0" r="100" fx="0" fy="0" gradientUnits="userSpaceOnUse"><Stop offset="0" stopColor="#36b6ff" stopOpacity={0.9} /><Stop offset="1" stopColor="#0b56d8" stopOpacity={0.12} /></RadialGradient></Defs>
          <G transform="translate(125 160) scale(1.22 0.22)"><Circle cx={0} cy={0} r={100} fill="url(#nDisc)" /></G>
          <Ellipse cx={125} cy={160} rx={121} ry={22} stroke="#2fb4ff" strokeWidth={3} fill="none" />
          <Ellipse cx={125} cy={160} rx={94} ry={14} stroke="#6fdcff" strokeWidth={2} opacity={0.8} fill="none" />
          <Path d="M142 26a62 62 0 0 1 86 0" stroke="#1ea2ff" strokeWidth={8} strokeLinecap="round" fill="none" />
          <Path d="M157 42a41 41 0 0 1 56 0" stroke="#36b6ff" strokeWidth={8} strokeLinecap="round" fill="none" />
          <Path d="M171 57a21 21 0 0 1 28 0" stroke="#7fdcff" strokeWidth={8} strokeLinecap="round" fill="none" />
        </Svg>
        {p.art === 'mifi' ? <Image source={MIFI} style={s.photo} resizeMode="contain" /> : <View style={s.photoSvg}>{p.art === 'cpe' ? <CpeArt width={78} height={59} /> : <BoxArt width={82} height={62} />}</View>}
      </View>
      <Pressable onPress={p.onBack} hitSlop={6} accessibilityRole="button" accessibilityLabel="رجوع" style={({ pressed }) => [s.round, pressed && s.press]}>
        <Icon name="back" size={19} color="#fff" stroke={2.8} />
      </Pressable>
    </LinearGradient>
  );
}
/** الأزرار الأربعة تحت اللوحة */
export function NeoTabs({ tabs }: { tabs: NeoTab[] }) {
  return (
    <View style={s.tabs}>
      {tabs.map(t => (
        <Pressable key={t.label} onPress={t.go} accessibilityRole="button" accessibilityLabel={t.label} accessibilityState={{ selected: !!t.on }} style={({ pressed }) => [s.tabWrap, pressed && s.press]}>
          <LinearGradient colors={t.on ? ['#0a3f9e', '#1390ff'] : ['#17305f', '#0d2047']} style={[s.tab, t.on && s.tabOn]}>
            {t.icon}
            <Text style={s.tabTxt} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1}>{t.label}</Text>
          </LinearGradient>
          {t.on && <View style={s.tabMark} />}
        </Pressable>
      ))}
    </View>
  );
}

export function NeoReading(p: NeoProps) {
  const W = p.width, PAD = 8, GAP = 8;
  const rows = p.state ? [] : techRows(p.signal);
  // 5G يمين و4G يسار (LTR ثابت مثل الصورة)
  const list = rows.slice(0, 2);
  const cw = list.length > 1 ? Math.floor((W - PAD * 2 - GAP) / 2) : W - PAD * 2;
  const tabs: NeoTab[] = [
    { icon: <Icon name="layers" size={25} color="#fff" stroke={2.2} />, label: 'القراءات', on: true, go: p.onTop },
    { icon: <Icon name="speed" size={25} color="#fff" stroke={2.2} />, label: 'اختبار السرعة', go: p.onSpeed },
    { icon: <TowerIcon color="#fff" size={25} />, label: 'الأبراج', go: p.onTowers },
    { icon: <Icon name="game" size={25} color="#c78bff" stroke={2.2} />, label: 'تحسين الألعاب', go: p.onGames },
  ];
  return (
    <LinearGradient colors={['#031033', '#051a4c', '#030f34', '#071b4d']} locations={[0, 0.22, 0.6, 1]} style={[s.panel, { width: W, paddingTop: p.topInset + 6 }]}>
      {/* الترويسة */}
      <View style={s.pad}>
        <NeoHead {...p} />
        {!!p.lock && (
          <LinearGradient colors={['#15396f', '#0c2350']} style={s.lock}>
            <View style={s.lockTxtBox}>
              <TowerIcon color="#e8f1ff" size={23} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.lockTxt} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={FS}>{p.lock.text}</Text>
                {!!p.lock.note && <Text style={s.lockNote} numberOfLines={2} maxFontSizeMultiplier={FS}>{p.lock.note}</Text>}
              </View>
            </View>
            <View style={s.lockSep} />
            <Pressable onPress={p.lock.onAuto} disabled={p.lock.busy} accessibilityRole="button" accessibilityLabel="رجوع للتلقائي" style={({ pressed }) => [(pressed || p.lock?.busy) && s.press]}>
              <LinearGradient colors={['#2456d6', '#4b35c9', '#6a3df0']} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={s.auto}>
                <Text style={s.autoTxt} numberOfLines={1} maxFontSizeMultiplier={FS}>رجوع للتلقائي</Text>
                <Icon name="refresh" size={19} color="#fff" stroke={2.5} />
              </LinearGradient>
            </Pressable>
          </LinearGradient>
        )}
        {p.alerts}
      </View>

      {/* البرج، والبطاقات طالعة فوقه */}
      <RNView style={{ height: 101, marginTop: p.lock ? -2 : 4, overflow: 'hidden' }} pointerEvents="none"><Scene w={W} h={101} /></RNView>
      {p.state ? (
        <View style={[s.pad, { marginTop: -20 }]}>
          <View style={s.state}>
            <Text style={s.stateT}>{p.state.title}</Text>
            {!!p.state.sub && <Text style={s.stateS}>{p.state.sub}</Text>}
          </View>
        </View>
      ) : (
        <RNView style={{ flexDirection: 'row', gap: GAP, paddingHorizontal: PAD, marginTop: -29 }}>
          {list.map(r => <TechCard key={r.tech} r={r} w={cw} onPress={p.onDetails} />)}
        </RNView>
      )}

      <View style={[s.pad, { marginTop: 13, gap: 13 }]}>
        {!!p.pending && (
          <View style={s.pend}><Text style={s.pendT}>{p.pending.title}</Text><Text style={s.stateS}>{p.pending.sub}</Text></View>
        )}
        {!p.state && (
          <Pressable onPress={p.onTowers} accessibilityRole="button" accessibilityLabel="الأبراج" style={({ pressed }) => [pressed && s.press]}>
            <LinearGradient colors={['#4fc3ff', '#5a6bff', '#e08bff']} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={s.sumEdge}>
              <LinearGradient colors={['#0a2a63', '#161a55', '#32135f']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.4 }} style={s.sum}>
                <View style={[s.sumCell, { flex: 0.9 }]}>
                  <View style={s.sumRow}>
                    <MiniBars color={LV[p.level].c} size={26} on={p.level === 'excellent' ? 4 : p.level === 'good' ? 3 : p.level === 'fair' ? 2 : 1} />
                    <View>
                      <Text style={s.sumBig} maxFontSizeMultiplier={FS}>{LL('اتصالك', 'Link')}</Text>
                      <Text style={[s.sumLv, { color: LV[p.level].c }]} maxFontSizeMultiplier={FS}>{p.levelLabel}</Text>
                    </View>
                  </View>
                </View>
                <View style={s.sumSep} />
                <View style={s.sumCell}>
                  <Text style={s.sumLbl} maxFontSizeMultiplier={FS}>الدمج</Text>
                  <View style={[s.caPill, !p.ca.on && s.caOff]}>
                    {p.ca.linked && <LinkIcon color="#3be477" size={16} />}
                    <Text style={s.caTxt} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={FS}>{p.ca.text}</Text>
                  </View>
                  {!!p.ca.sub && <Text style={s.sumSub} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={FS}>{p.ca.sub}</Text>}
                </View>
                <View style={s.sumSep} />
                <View style={s.sumCell}>
                  <Text style={s.sumLbl} maxFontSizeMultiplier={FS}>الترددات</Text>
                  {p.chips}
                  {!!p.chipsSub && <Text style={s.sumSub} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={FS}>{p.chipsSub}</Text>}
                </View>
              </LinearGradient>
            </LinearGradient>
          </Pressable>
        )}
        {!p.state && p.share}
        <NeoTabs tabs={tabs} />
        {!!p.extra?.length && (
          <View style={s.extra}>
            {p.extra.map(x => (
              <View key={x.label} style={[s.exCell, x.icon === 'speed' && { flex: 1.45 }]}>
                <View style={s.sumRow}><Icon name={x.icon} size={12} color="#7fb6ff" stroke={2.4} /><Text style={s.exLbl} maxFontSizeMultiplier={FS}>{x.label}</Text></View>
                <Text style={s.exVal} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={FS}>{x.value}</Text>
              </View>
            ))}
          </View>
        )}
      </View>
    </LinearGradient>
  );
}

export const neoS = sheet({
  panel: { paddingBottom: 18, borderBottomLeftRadius: 30, borderBottomRightRadius: 30, overflow: 'hidden' },
  pad: { paddingHorizontal: 8, gap: 11 },
  press: { opacity: 0.75 },
  head: { flexDirection: 'row-reverse', alignItems: 'flex-start', borderRadius: 26, borderWidth: 1.4, borderColor: '#2a86e8', padding: 7, paddingTop: 12, minHeight: 95, gap: 5 },
  round: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: '#4a6cae', backgroundColor: '#1a3568', alignItems: 'center', justifyContent: 'center' },
  headMid: { flex: 1, minWidth: 0, alignItems: 'center', gap: 9, paddingTop: 3 },
  nameRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5, maxWidth: '100%' },
  name: { color: '#ffffff', fontFamily: FONT.numSemi, fontSize: 20, lineHeight: 26, flexShrink: 1, textAlign: 'right' },
  stRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 7, flexWrap: 'wrap' },
  stat: { flexDirection: 'row-reverse', alignItems: 'center', gap: 7, borderRadius: 20, borderWidth: 1, paddingHorizontal: 12, height: 25 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  statTxt: { color: '#ffffff', fontFamily: FONT.semibold, fontSize: 12, lineHeight: 19 },
  artBox: { width: 116, height: 76, marginTop: -5, alignItems: 'center' },
  /** جوال ضيّق: الرسمة أصغر عشان الاسم يبان كامل */
  artSm: { width: 84, transform: [{ scale: 0.8 }], marginHorizontal: -4 },
  photo: { position: 'absolute', left: 12, top: 8, width: 88, height: 66 },
  photoSvg: { position: 'absolute', left: 17, top: 9 },
  lock: { flexDirection: 'row-reverse', alignItems: 'center', borderRadius: 24, borderWidth: 1.2, borderColor: '#4d7cc4', padding: 1.5, minHeight: 43 },
  lockTxtBox: { flex: 1, minWidth: 0, flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingRight: 13, paddingVertical: 4 },
  lockTxt: { color: '#ffffff', fontFamily: FONT.semibold, fontSize: 14, lineHeight: 22, textAlign: 'right' },
  lockNote: { color: '#a9c3ee', fontFamily: FONT.medium, fontSize: 10.5, lineHeight: 16, textAlign: 'right' },
  lockSep: { width: 1, height: 20, backgroundColor: '#6d8cc4', marginHorizontal: 9 },
  auto: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 21, borderWidth: 1.2, borderColor: '#5b9bff', height: 39, paddingHorizontal: 16 },
  autoTxt: { color: '#ffffff', fontFamily: FONT.semibold, fontSize: 13, lineHeight: 21 },
  state: { borderRadius: 22, borderWidth: 1.2, borderColor: '#4d7cc4', backgroundColor: '#0c2350', padding: 18, gap: 6, alignItems: 'center' },
  stateT: { color: '#ffffff', fontFamily: FONT.bold, fontSize: 17, textAlign: 'center' },
  stateS: { color: '#b9cdf0', fontFamily: FONT.medium, fontSize: 12.5, lineHeight: 20, textAlign: 'center' },
  pend: { borderRadius: 18, borderWidth: 1, borderStyle: 'dashed', borderColor: '#a768ff', backgroundColor: '#23104a', padding: 11, gap: 3 },
  pendT: { color: '#e2c6ff', fontFamily: FONT.bold, fontSize: 13.5, textAlign: 'center' },
  sumEdge: { borderRadius: 24, padding: 1.4 },
  sum: { flexDirection: 'row-reverse', alignItems: 'center', borderRadius: 22.6, paddingVertical: 9, paddingHorizontal: 7, minHeight: 64 },
  sumCell: { flex: 1.1, alignItems: 'center', gap: 4, minWidth: 0, paddingHorizontal: 3 },
  sumSep: { width: 1, height: 40, backgroundColor: '#ffffff44' },
  sumRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  sumBig: { color: '#ffffff', fontFamily: FONT.semibold, fontSize: 16, lineHeight: 24, textAlign: 'right' },
  sumLv: { fontFamily: FONT.bold, fontSize: 12, lineHeight: 18, textAlign: 'right' },
  sumLbl: { color: '#ffffff', fontFamily: FONT.medium, fontSize: 12, lineHeight: 19 },
  sumSub: { color: '#b9cdf0', fontFamily: FONT.medium, fontSize: 9.5, lineHeight: 14, textAlign: 'center' },
  caPill: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, borderRadius: 12, borderWidth: 1.2, borderColor: '#24b85c', backgroundColor: '#0a4a2a', paddingHorizontal: 11, height: 25, maxWidth: '100%' },
  caOff: { borderColor: '#5c78ac', backgroundColor: '#17305f' },
  caTxt: { color: '#ffffff', fontFamily: FONT.semibold, fontSize: 12.5, lineHeight: 20, flexShrink: 1 },
  tabs: { flexDirection: 'row-reverse', gap: 8 },
  tabWrap: { flex: 1, minWidth: 0 },
  tab: { borderRadius: 18, borderWidth: 1.1, borderColor: '#3a5a96', height: 58, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 3 },
  tabOn: { borderColor: '#5cc0ff', borderWidth: 1.4 },
  tabTxt: { color: '#ffffff', fontFamily: FONT.semibold, fontSize: 10.5, lineHeight: 17, textAlign: 'center' },
  tabMark: { position: 'absolute', bottom: -1.5, alignSelf: 'center', width: 26, height: 3, borderRadius: 2, backgroundColor: '#ffffff' },
  extra: { flexDirection: 'row-reverse', borderRadius: 16, borderWidth: 1, borderColor: '#2b4a86', backgroundColor: '#0a1d47', paddingVertical: 8, paddingHorizontal: 5 },
  exCell: { flex: 1, minWidth: 0, alignItems: 'center', gap: 2, paddingHorizontal: 3 },
  exLbl: { color: '#a9c3ee', fontFamily: FONT.medium, fontSize: 10.5, lineHeight: 16 },
  exVal: { color: '#ffffff', fontFamily: FONT.semibold, fontSize: 11, lineHeight: 18, textAlign: 'center' },
});
const s = neoS;
