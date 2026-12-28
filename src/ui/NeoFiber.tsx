/**
 * راوتر الألياف — تصميم حسن ٢٨ ديسمبر ٢٠٢٦ (صورتين، نهاري وليلي): ترويسة · عدّاد نصف دائرة · مفتاح الدرجات ·
 * الإرسال/المعتاد/الحرارة · التشخيص · «افحص وحسّن الواي فاي» · خط آخر القراءات · الأزرار الأربعة.
 * (العدّاد رجع بطلبه — قبله قرار ١٥ نوفمبر «بدون عدّاد دائري».) حدود الدرجات من fiberLevel، مو أرقام إشارة الجوال اللي بالصورة.
 */
import type { ReactNode } from 'react';
import { Image, View as RNView } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path, Circle, Defs, Ellipse, G, LinearGradient as SvgGrad, Stop, Line, Rect, Text as SvgText } from 'react-native-svg';
import { View, Text, Pressable } from '../i18n/rn';
import { sheet, EN_MODE, tr } from '../i18n';
import { Icon, type IconName } from './Icon';
import { fitW, FONT } from './fonts';
import { NeonCard, TickDot } from './HomeArt';
import { MiniBars, NeoHeadProps } from './NeoReading';
import { K } from './PageKit';
import { BoxArt, CpeArt } from './RouterArt';
import { isDark as D } from './theme';
import type { OpticReading } from '../drivers/types';
import { adviseFiber, ETH_UPLINK, fiberLevel, usualRx, FiberSample } from '../utils/fiberAdvice';
import { fiberAgo, fiberAxis, gaugePos } from '../utils/fiberBar';

type G3 = [string, string, ...string[]];
const MIFI = require('../../assets/images/router-mifi.png');
const FS = 1.08;
const ltr = (x: string) => '\u2066' + x + '\u2069';
/** السالب يبقى قبل رقمه وسط الجملة العربية (الإنجليزي يترجم النص كما هو) */
const signs = (x: string) => (EN_MODE ? x : x.replace(/[-−]\d+(?:\.\d+)?/g, ltr));
/** كلمة لحالها بالإنجليزي تبدأ بحرف كبير */
const word = (x: string) => { const t = tr(x); return t.charAt(0).toUpperCase() + t.slice(1); };

/** لون كل درجة: النص/الرقم · خلفية الحبة · حافتها */
const TONE = D
  ? { good: { c: '#2fe58a', bg: '#0b4a2b', line: '#23b56c' }, lime: { c: '#a6e84a', bg: '#33500f', line: '#7fb52e' }, fair: { c: '#ffd23d', bg: '#5a4306', line: '#d6a514' }, poor: { c: '#ff6f86', bg: '#5e1226', line: '#e04a66' } }
  : { good: { c: '#0a8a3c', bg: '#0a8a3c', line: '#0a8a3c' }, lime: { c: '#4c7d0c', bg: '#4c7d0c', line: '#4c7d0c' }, fair: { c: '#9a5b00', bg: '#a86400', line: '#a86400' }, poor: { c: '#cf1f3c', bg: '#cf1f3c', line: '#cf1f3c' } };
const LEVELS = {
  excellent: { t: 'ممتازة', tone: TONE.good, bars: 4 }, good: { t: 'جيدة', tone: TONE.lime, bars: 3 },
  fair: { t: 'مقبولة', tone: TONE.fair, bars: 2 }, poor: { t: 'ضعيفة', tone: TONE.poor, bars: 1 }, unknown: { t: '—', tone: TONE.fair, bars: 0 },
} as const;
const LEGEND: { t: string; range: string; dot: string }[] = [
  { t: 'ممتازة', range: '−8 إلى −20', dot: D ? '#1fdc6a' : '#0fae3c' }, { t: 'جيدة', range: '−20 إلى −24', dot: D ? '#a6e84a' : '#8bcf35' },
  { t: 'مقبولة', range: '−24 إلى −27', dot: '#ffcf1f' }, { t: 'ضعيفة', range: 'أقل من −27', dot: '#ff3d62' },
];

// ═══ العدّاد ═══
const STOPS = D
  ? [[0, 255, 38, 96], [0.25, 255, 122, 48], [0.45, 250, 205, 30], [0.6, 176, 226, 50], [0.8, 40, 232, 90], [1, 30, 240, 130]]
  : [[0, 255, 34, 74], [0.25, 255, 122, 24], [0.45, 255, 208, 0], [0.6, 160, 212, 56], [0.8, 30, 184, 62], [1, 8, 164, 48]];
const mix = (t: number) => {
  const i = Math.max(1, STOPS.findIndex(s => s[0] >= t)), a = STOPS[i - 1], b = STOPS[i], k = (t - a[0]) / (b[0] - a[0]);
  return `rgb(${[1, 2, 3].map(j => Math.round(a[j] + (b[j] - a[j]) * k)).join(',')})`;
};
const CX = 180, CY = 172, A0 = 186, SPAN = 192, N = 18;
const at = (r: number, t: number) => { const a = ((A0 - SPAN * t) * Math.PI) / 180; return `${(CX + r * Math.cos(a)).toFixed(2)} ${(CY - r * Math.sin(a)).toFixed(2)}`; };
const arc = (r: number, a: number, b: number) => `M${at(r, a)}A${r} ${r} 0 ${(b - a) * SPAN > 180 ? 1 : 0} 1 ${at(r, b)}`;
function Gauge({ w, pos, over }: { w: number; pos: number; /** أقوى من اللازم ← النقطة حمراء */ over?: boolean }) {
  const dot = over ? '#ff3d62' : mix(pos);
  const gap = 0.0065;
  return (
    <Svg width={w} height={w * (202 / 360)} viewBox="0 0 360 202">
      <Defs>
        <SvgGrad id="fgP" x1="16" y1="0" x2="344" y2="0" gradientUnits="userSpaceOnUse"><Stop offset="0" stopColor="#ff4d6d" /><Stop offset="0.5" stopColor="#ffd23d" /><Stop offset="1" stopColor={D ? '#8dff5a' : '#12b04a'} /></SvgGrad>
        <SvgGrad id="fgI" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={D ? '#16357a' : '#dfe9ff'} stopOpacity={D ? 0.55 : 0.9} /><Stop offset="0.7" stopColor={D ? '#050c2c' : '#ffffff'} stopOpacity={0} /></SvgGrad>
      </Defs>
      <Path d={`${arc(110, 0, 1)}Z`} fill="url(#fgI)" />
      <Path d={arc(110, 0, 1)} stroke={D ? '#1d3a78' : '#cfdcf7'} strokeWidth={1.5} fill="none" />
      {Array.from({ length: N }, (_, i) => {
        const a = i / N + gap + 0.006, b = (i + 1) / N - gap - 0.006, c = mix((i + 0.5) / N);
        return <Path key={i} d={`M${at(150, a)}A150 150 0 0 1 ${at(150, b)}L${at(123, b)}A123 123 0 0 0 ${at(123, a)}Z`} fill={c} stroke={c} strokeWidth={5} strokeLinejoin="round" />;
      })}
      {/* المسار الخارجي: يوصل لمكان قراءتك وبآخره نقطة */}
      <Path d={arc(164, 0, 1)} stroke={D ? '#20397a' : '#d3def7'} strokeWidth={4} strokeLinecap="round" fill="none" />
      {pos > 0.01 && <Path d={arc(164, 0, pos)} stroke="url(#fgP)" strokeWidth={4} strokeLinecap="round" fill="none" />}
      <G>{[[10, 0.25], [6.5, 1]].map(([r, o]) => { const [x, y] = at(164, pos).split(' '); return <Circle key={r} cx={x} cy={y} r={r} fill={o === 1 ? '#ffffff' : dot} opacity={o} stroke={o === 1 ? dot : undefined} strokeWidth={o === 1 ? 3 : 0} />; })}</G>
    </Svg>
  );
}

// ═══ الترويسة ═══
function Head(p: NeoHeadProps & { kind: string }) {
  const ink = D ? '#ffffff' : '#0b1259';
  const round = (icon: IconName, label: string, go: () => void) => (
    <Pressable onPress={go} hitSlop={6} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [s.round, pressed && s.press]}><Icon name={icon} size={19} color={ink} stroke={2.4} /></Pressable>
  );
  const pill = (bg: string, line: string, icon: ReactNode, t: string) => (
    <View style={[s.hPill, { backgroundColor: bg, borderColor: line }]}>{icon}<Text style={[s.hPillT, { minWidth: fitW(t, 12) }]} numberOfLines={1} maxFontSizeMultiplier={FS}>{t}</Text></View>
  );
  return (
    <NeonCard glow="#2f6bff" edge={D ? ['#2a8cff', '#3f56d8', '#a24dff'] : ['#a9c8ff', '#c3cffb', '#b9a6ff']} panel={D ? ['#0a2a72', '#050f3a', '#241060'] : ['#e9f2ff', '#f5f9ff', '#ece9ff']} style={s.head}
      bg={
        <Svg width="100%" height="100%" viewBox="0 0 360 92" preserveAspectRatio="none">
          <Defs><SvgGrad id="fhW" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={D ? '#0a5cff' : '#3d8bff'} /><Stop offset="0.5" stopColor={D ? '#1a3fae' : '#a9c6ff'} /><Stop offset="1" stopColor={D ? '#8a3cff' : '#8f6bff'} /></SvgGrad></Defs>
          <Path d="M0 66C50 58 80 84 150 84S280 62 360 74V92H0z" fill="url(#fhW)" opacity={D ? 0.32 : 0.45} /><Path d="M0 78C60 70 100 90 180 88S300 76 360 82V92H0z" fill="url(#fhW)" opacity={D ? 0.45 : 0.75} />
        </Svg>
      }>
      {round('settings', 'تعديل الراوتر', p.onSettings)}
      <View style={s.hMid}>
        <View style={s.hName}>
          {p.ok && <TickDot inv={false} color="#12a84a" />}
          <Text style={[s.name, { color: ink }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={FS}>{p.name}</Text>
        </View>
        <View style={s.hPills}>
          {p.ok
            ? pill(D ? '#0c4a3c' : '#0b7f5e', D ? '#1fae84' : '#0b7f5e', <Icon name="wifi" size={13} color="#fff" stroke={2.6} />, p.statusText)
            : pill(D ? '#5e1226' : '#cf1f3c', D ? '#e04a66' : '#cf1f3c', <View style={s.off} />, p.statusText)}
          {pill(D ? '#33208a' : '#5a28d8', D ? '#7a5cf0' : '#5a28d8', <Icon name="sun" size={13} color="#fff" stroke={2.6} />, p.kind)}
        </View>
      </View>
      <RNView style={[s.art, p.width < 372 && s.artSm]}>
        <Svg width={104} height={26} viewBox="0 0 104 26" style={{ position: 'absolute', bottom: 0 }}>
          <Ellipse cx={52} cy={13} rx={51} ry={12} fill={D ? '#0e4fd0' : '#7fb6ff'} opacity={D ? 0.35 : 0.3} stroke={D ? '#38b6ff' : '#5ea2ff'} strokeWidth={1.4} /><Ellipse cx={52} cy={13} rx={39} ry={8} fill="none" stroke={D ? '#6fdcff' : '#8fc0ff'} strokeWidth={1.1} />
        </Svg>
        <RNView style={{ marginBottom: 8 }}>{p.art === 'mifi' ? <Image source={MIFI} style={{ width: 84, height: 62 }} resizeMode="contain" /> : p.art === 'cpe' ? <CpeArt width={78} height={59} /> : <BoxArt width={82} height={62} />}</RNView>
      </RNView>
      {round('back', 'رجوع', p.onBack)}
    </NeonCard>
  );
}

/** خط آخر القراءات بمحور أرقام · المعتاد منقّط · آخر قراءة مكتوبة فوق نقطتها */
function Chart({ w, rx, usual }: { w: number; rx: number[]; usual?: number }) {
  const ax = fiberAxis(rx, usual);
  if (!ax || rx.length < 2) return null;
  const H = 128, L = 30, R = 12, T = 30, B = 10, C = D ? '#2fe58a' : '#0f9d3c', last = rx[rx.length - 1];
  const X = (i: number) => L + (i / (rx.length - 1)) * (w - L - R), Y = (v: number) => T + ((ax.max - v) / (ax.max - ax.min)) * (H - T - B);
  const d = rx.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('');
  const ex = X(rx.length - 1), ey = Y(last), bw = 78, by = Math.max(1, ey - 31);
  return (
    <Svg width={w} height={H}>
      <Defs><SvgGrad id="fcA" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={D ? '#12c25a' : '#4fdc7c'} stopOpacity={D ? 0.75 : 0.65} /><Stop offset="1" stopColor={D ? '#12c25a' : '#4fdc7c'} stopOpacity={0.06} /></SvgGrad></Defs>
      {ax.ticks.map(t => (
        <G key={t}><Line x1={L} x2={w - R} y1={Y(t)} y2={Y(t)} stroke={D ? '#223a78' : '#dfe6f6'} strokeWidth={1} /><SvgText x={L - 6} y={Y(t) + 3.7} fontSize={10.5} fontFamily={FONT.numSemi} fill={D ? '#c3cff2' : '#3a4380'} textAnchor="end">{String(t)}</SvgText></G>
      ))}
      <Path d={`${d}L${ex} ${H - B}L${L} ${H - B}Z`} fill="url(#fcA)" />
      {usual !== undefined && <Line x1={L} x2={w - R} y1={Y(usual)} y2={Y(usual)} stroke={D ? '#dfe8ff' : '#3a4380'} strokeWidth={1.2} strokeDasharray="4 5" opacity={0.7} />}
      <Path d={d} stroke={C} strokeWidth={2.4} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      {rx.slice(0, -1).map((v, i) => <Circle key={i} cx={X(i)} cy={Y(v)} r={rx.length > 12 ? 2 : 3} fill={D ? '#eafff3' : C} stroke={D ? C : '#ffffff'} strokeWidth={1.3} />)}
      <Circle cx={ex} cy={ey} r={9} fill={C} opacity={0.28} /><Circle cx={ex} cy={ey} r={5} fill="#ffffff" stroke={C} strokeWidth={2.6} />
      <Rect x={w - bw - 1} y={by} width={bw} height={21} rx={10.5} fill={D ? '#0b4a2b' : '#0a7f36'} stroke={D ? '#23b56c' : '#0a7f36'} strokeWidth={1} />
      <SvgText x={w - 1 - bw / 2} y={by + 14.6} fontSize={11.5} fontFamily={FONT.numSemi} fill="#ffffff" textAnchor="middle">{`${last.toFixed(1)} dBm`}</SvgText>
    </Svg>
  );
}

export interface NeoFiberProps extends Omit<NeoHeadProps, 'statusText' | 'statusColor' | 'badge'> {
  topInset: number; optic: OpticReading | null;
  /** الدرايفر يقرا الضوء؟ (ZTE F660 لسا) */
  supported: boolean;
  hist: FiberSample[]; updatedAt?: number;
  /** «سرّع واي فايك»: فحص + تصليح بضغطة */
  onBoost: () => void;
  onStatus: () => void; onSpeed: () => void; onRooms: () => void; onTop: () => void;
}

const PLAIN: { edge: G3; panel: G3 } = { edge: D ? ['#2f5bd8', '#4a3cc8', '#8a4dff'] : ['#cfdcf8', '#dde6fb', '#d3cdf8'], panel: D ? ['#0a1546', '#060d30', '#0d1040'] : ['#ffffff', '#fafcff', '#f4f7ff'] };

type FiberAdv = ReturnType<typeof adviseFiber>;

/** العدّاد ومفتاح الدرجات والقراءات الثلاث — في صفحة الراوتر وفي «حالة الفايبر» */
export function FiberReading({ W, optic, hist, onPress }: { W: number; optic: OpticReading; hist: FiberSample[]; onPress?: () => void }) {
  const rx = optic.rx, tx = optic.tx, temp = optic.tempC, inner = W - 28;
  if (rx === undefined) return null;
  const usual = usualRx(hist);
  const L = LEVELS[fiberLevel(rx)];
  // أقوى من −8 درجته «فيها مشكلة» بس مو ضعف — نسميها باسمها
  const lvT = word(rx > -8 ? 'قوية زيادة' : L.t);
  const pill = (extra?: ReactNode) => (
    <View style={[s.lv, { backgroundColor: L.tone.bg, borderColor: L.tone.line }]}>
      {extra}<Text style={[s.lvT, { minWidth: fitW(lvT, 13.5) }]} numberOfLines={1} maxFontSizeMultiplier={FS}>{lvT}</Text>
    </View>
  );
  const gw = D ? W - 10 : inner;
  const gauge = (
    <RNView style={{ width: gw, height: gw * (202 / 360), alignSelf: 'center' }}>
      <Gauge w={gw} pos={gaugePos(rx)} over={rx > -8} />
      <View style={s.mid} pointerEvents="none">
        <MiniBars color={L.tone.c} size={D || gw < 330 ? 20 : 26} on={L.bars} />
        {D && <Text style={s.midL} numberOfLines={1} maxFontSizeMultiplier={1}>قوة الإشارة</Text>}
        <Text style={[s.big, gw < 330 && { fontSize: 36, lineHeight: 43 }]} numberOfLines={1} maxFontSizeMultiplier={1}>{ltr(rx.toFixed(1))}<Text style={s.unit}> dBm</Text></Text>
        {pill(<TickDot inv color={L.tone.line} bang={L.bars < 2} />)}
      </View>
    </RNView>
  );
  const legend = (
    <View style={s.leg}>
      {LEGEND.map((x, i) => (
        <View key={x.t} style={[s.legC, i > 0 && s.legSep]}>
          <View style={s.legR}><View style={[s.legDot, { backgroundColor: x.dot }]} /><Text style={s.legT} numberOfLines={1} maxFontSizeMultiplier={1}>{word(x.t)}</Text></View>
          <Text style={s.legS} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1}>{signs(x.range)}</Text>
        </View>
      ))}
    </View>
  );
  const tile = (label: string, v: string, unit: string, color: string, icon: ReactNode, edge: G3, panel: G3) => (
    <RNView style={{ flex: 1, minWidth: 0 }}>
      <NeonCard glow={edge[0]} edge={D ? edge : PLAIN.edge} panel={D ? panel : PLAIN.panel} style={s.tile}>
        {icon}
        <Text style={s.tileL} numberOfLines={1} maxFontSizeMultiplier={FS}>{label}</Text>
        <Text style={[s.tileV, { color: v === '—' ? K.muted : color }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={FS}>{ltr(v)}{v !== '—' && <Text style={s.tileU}> {unit}</Text>}</Text>
      </NeonCard>
    </RNView>
  );
  return (
    <>
      <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={onPress ? 'حالة الفايبر' : undefined} style={({ pressed }) => [{ gap: 9 }, pressed && s.press]}>
        {D ? (
          <>
            {gauge}
            <NeonCard glow="#4a5cff" {...PLAIN} style={s.legBox}>{legend}</NeonCard>
          </>
        ) : (
          <NeonCard glow="#2f6bff" {...PLAIN} style={s.card}>
            <View style={s.top}>
              <View style={s.titleR}><Icon name="tower" size={21} color="#3a2fd8" stroke={2.4} /><Text style={s.title} maxFontSizeMultiplier={FS}>قوة الإشارة</Text></View>
              {pill(<MiniBars color="#ffffff" size={16} on={L.bars} />)}
            </View>
            {gauge}
            {legend}
          </NeonCard>
        )}
      </Pressable>
      <View style={s.tiles}>
        {tile('الإرسال', tx !== undefined ? tx.toFixed(1) : '—', 'dBm', D ? '#4fc3ff' : '#0b76e0', <Icon name="swap" size={21} color={D ? '#ffffff' : '#2a3ad0'} stroke={2.5} />, ['#1f7bff', '#2aa6ff'], ['#0a2a78', '#07164a', '#0a2468'])}
        {tile('المعتاد', usual !== undefined ? usual.toFixed(1) : '—', 'dBm', D ? '#2fe58a' : '#0a8a3c', <Icon name="pulse" size={21} color={D ? '#7dffb8' : '#2a3ad0'} stroke={2.5} />, ['#17c98a', '#1fae9a'], ['#07443c', '#06203a', '#083c3a'])}
        {tile('الحرارة', temp !== undefined ? String(Math.round(temp)) : '—', '°C', temp !== undefined && temp >= 70 ? K.red : D ? '#ffc83d' : '#c75a00', <Icon name="thermo" size={21} color={D ? '#ff7a80' : '#2a3ad0'} stroke={2.3} />, ['#8a4dff', '#c85cff'], ['#3a1478', '#160a48', '#3a1650'])}
      </View>
    </>
  );
}

/** التشخيص بلونه — steps: خطوات الحل تحته («حالة الفايبر») */
export function FiberAdviceCard({ adv, steps }: { adv: FiberAdv; steps?: boolean }) {
  const L = LEVELS[adv.level], none = adv.level === 'unknown';
  const alarm = adv.drop !== undefined || adv.level === 'poor';
  const at_ = alarm ? TONE.poor : L.tone;
  const head = (
    <>
      <RNView style={[s.advI, { backgroundColor: at_.line + '2e' }]}><Icon name={alarm || none ? 'alert' : 'medal'} size={23} color={at_.c} stroke={2.2} /></RNView>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[s.advT, { color: at_.c }]}>{adv.title}</Text>
        <Text style={s.advW}>{signs(adv.why)}</Text>
      </View>
      {!none && <MiniBars color={at_.c} size={34} on={L.bars} />}
    </>
  );
  const panel: G3 = alarm ? (D ? ['#4a1024', '#2a0a20'] : ['#fff4f5', '#ffe9ec']) : adv.level === 'fair' || none ? (D ? ['#46350a', '#1f1a1e'] : ['#fffaf0', '#fff3da']) : D ? ['#073a34', '#06203a'] : ['#f4fdf7', '#eaf9f0'];
  return (
    <NeonCard glow={at_.line} edge={[at_.line + (D ? '' : '66'), at_.line + (D ? '99' : '44')]} panel={panel} style={steps ? s.advBox : s.adv}>
      {steps ? <View style={s.advRow}>{head}</View> : head}
      {steps && adv.steps.map((x, i) => (
        <View key={x} style={s.step}>
          <View style={[s.stepN, { backgroundColor: at_.line + '2e' }]}><Text style={[s.stepNT, { color: at_.c }]} maxFontSizeMultiplier={1}>{i + 1}</Text></View>
          <Text style={s.stepT}>{signs(x)}</Text>
        </View>
      ))}
    </NeonCard>
  );
}

/** بطاقة «آخر القراءات» */
export function FiberRecent({ W, hist, updatedAt, n = 12 }: { W: number; hist: FiberSample[]; updatedAt?: number; n?: number }) {
  const recent = hist.slice(-n).map(h => h.rx), usual = usualRx(hist);
  const lo = Math.min(...recent), hi = Math.max(...recent);
  return (
    <NeonCard glow="#4a5cff" {...PLAIN} style={s.card}>
      <View style={s.top}>
        <View style={s.titleR}><MiniBars color={D ? '#a9b6ff' : '#3a4ae0'} size={20} on={4} /><Text style={s.title} maxFontSizeMultiplier={FS}>آخر القراءات</Text></View>
        <View style={s.now}><Icon name="clock" size={13} color={K.sub} stroke={2.3} /><Text style={s.nowT} numberOfLines={1} maxFontSizeMultiplier={FS}>{fiberAgo(updatedAt)}</Text></View>
      </View>
      {recent.length >= 2 ? (
        <>
          <Chart w={W - 28} rx={recent} usual={usual} />
          <Text style={s.foot}>{signs(`من ${lo.toFixed(1)} إلى ${hi.toFixed(1)} dBm · المنقّط = المعتاد عندك`)}</Text>
        </>
      ) : <Text style={s.foot}>يطلع الخط بعد قراءتين — نحفظ قراءة كل ١٠ دقايق وأنت فاتح الصفحة.</Text>}
    </NeonCard>
  );
}

export function NeoFiber(p: NeoFiberProps) {
  const rx = p.optic?.rx, W = p.width - 16;
  const adv = rx !== undefined ? adviseFiber(rx, p.optic?.tx, p.hist) : null;
  const tabs: { icon: IconName; label: string; go: () => void; on?: boolean; c?: string }[] = [
    { icon: 'sun', label: 'القراءة', on: true, go: p.onTop }, { icon: 'speed', label: 'اختبار السرعة', go: p.onSpeed },
    { icon: 'wifi', label: p.width < 372 && !EN_MODE ? 'الواي فاي' : 'الواي فاي بالغرف', go: p.onRooms }, { icon: 'chart', label: 'حالة الفايبر', go: p.onStatus, c: K.green },
  ];
  return (
    <View style={[s.root, { width: p.width, paddingTop: p.topInset + 6 }]}>
      <Head {...p} statusText={p.ok ? 'متصل' : 'مقطوع'} statusColor="#ff6b78" kind="ألياف" />

      {rx === undefined ? (
        <NeonCard glow="#2f6bff" {...PLAIN} style={s.none}>
          <Text style={s.noneT}>{p.optic?.viaEthernet ? ETH_UPLINK.title : p.supported ? 'ما وصلتنا قراءة الضوء' : 'قراءة الضوء لسا ما انضافت لراوترك'}</Text>
          <Text style={s.noneS}>{p.optic?.viaEthernet ? ETH_UPLINK.why : p.supported ? 'يا إما كيبل الفايبر مفصول، أو النت داخل للراوتر من كيبل إيثرنت.' : 'نضيفها أول ما توصلنا ملفات صفحته.'}</Text>
        </NeonCard>
      ) : (
        <FiberReading W={W} optic={p.optic!} hist={p.hist} onPress={p.onStatus} />
      )}

      {!!adv && (
        <Pressable onPress={p.onStatus} accessibilityRole="button" style={({ pressed }) => pressed && s.press}>
          <FiberAdviceCard adv={adv} />
        </Pressable>
      )}

      <Pressable onPress={p.onBoost} accessibilityRole="button" accessibilityLabel="افحص وحسّن الواي فاي" style={({ pressed }) => pressed && s.press}>
        <LinearGradient colors={D ? ['#1f9bff', '#1a48f0', '#8a2cf5'] : ['#0a8cff', '#1a50f0', '#6d5cf5']} start={{ x: 1, y: 0 }} end={{ x: 0, y: 0 }} style={s.boost}>
          <Icon name="spark" size={23} color="#fff" stroke={2.3} />
          <Text style={s.boostT} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={FS}>افحص وحسّن الواي فاي</Text>
          <Icon name="wifi" size={25} color="#fff" stroke={2.5} />
        </LinearGradient>
      </Pressable>

      {rx !== undefined && <FiberRecent W={W} hist={p.hist} updatedAt={p.updatedAt} />}

      <View style={s.tabs}>
        {tabs.map(t => (
          <Pressable key={t.label} onPress={t.go} accessibilityRole="button" accessibilityLabel={t.label} accessibilityState={{ selected: !!t.on }} style={({ pressed }) => [{ flex: 1, minWidth: 0 }, pressed && s.press]}>
            <LinearGradient colors={t.on ? (D ? ['#0a3fb0', '#0a7dff'] : ['#1f8cff', '#0a5cf0']) : D ? ['#0e1f52', '#081237'] : ['#ffffff', '#f6f9ff']} style={[s.tab, t.on && { borderColor: D ? '#5fb8ff' : '#0a5cf0' }]}>
              <Icon name={t.icon} size={24} color={t.on || D ? (t.c && !t.on ? t.c : '#fff') : t.c ?? '#2a2fb8'} stroke={2.2} />
              <Text style={[s.tabT, t.on && { color: '#ffffff' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1}>{t.label}</Text>
            </LinearGradient>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const s = sheet({
  root: { paddingHorizontal: 8, gap: 10 },
  press: { opacity: 0.78 },
  head: { flexDirection: 'row-reverse', alignItems: 'flex-start', padding: 8, minHeight: 92, gap: 5 },
  round: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: D ? '#4a6cae' : '#c9d6f5', backgroundColor: D ? '#1a3568' : '#ffffffd9', alignItems: 'center', justifyContent: 'center' },
  hMid: { flex: 1, minWidth: 0, alignItems: 'center', gap: 8, paddingTop: 6 },
  hName: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5, maxWidth: '100%' },
  name: { fontFamily: FONT.numSemi, fontSize: 20, lineHeight: 26, flexShrink: 1, textAlign: 'right' },
  hPills: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6 },
  hPill: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4, borderRadius: 14, borderWidth: 1, paddingHorizontal: 8, height: 26 },
  hPillT: { color: '#ffffff', fontFamily: FONT.semibold, fontSize: 12, lineHeight: 19, textAlign: 'center' },
  off: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#ffffff' },
  art: { width: 106, height: 76, alignItems: 'center', justifyContent: 'flex-end' },
  artSm: { width: 78, transform: [{ scale: 0.8 }], marginHorizontal: -4 },
  card: { paddingHorizontal: 12.2, paddingTop: 11, paddingBottom: 12, gap: 8 },
  top: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  titleR: { flex: 1, minWidth: 0, flexDirection: 'row-reverse', alignItems: 'center', gap: 7 },
  title: { flex: 1, minWidth: 0, color: K.text, fontFamily: FONT.bold, fontSize: 16, lineHeight: 25, textAlign: 'right' },
  lv: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, borderRadius: 15, borderWidth: 1.2, paddingHorizontal: 12, height: 29 },
  lvT: { color: '#ffffff', fontFamily: FONT.bold, fontSize: 13.5, lineHeight: 21, textAlign: 'center' },
  mid: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', gap: 2 },
  midL: { color: '#dbe4ff', fontFamily: FONT.semibold, fontSize: 12.5, lineHeight: 18, textAlign: 'center' },
  big: { color: K.text, fontFamily: FONT.numHeavy, fontSize: 43, lineHeight: 51, textAlign: 'center' },
  unit: { color: D ? '#c3cff2' : '#0b1259', fontFamily: FONT.numSemi, fontSize: 17 },
  legBox: { paddingVertical: 8, paddingHorizontal: 5 },
  leg: { flexDirection: 'row-reverse', alignItems: 'center' },
  legC: { flex: 1, minWidth: 0, alignItems: 'center', paddingHorizontal: 2 },
  legSep: { borderRightWidth: 1, borderRightColor: D ? '#33479a' : '#ccd6f0' },
  legR: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5 },
  legDot: { width: 10, height: 10, borderRadius: 5 },
  legT: { color: K.text, fontFamily: FONT.bold, fontSize: 12.5, lineHeight: 20 },
  legS: { color: K.sub, fontFamily: FONT.medium, fontSize: 10.5, lineHeight: 17, alignSelf: 'stretch', textAlign: 'center' },
  tiles: { flexDirection: 'row-reverse', gap: 8 },
  tile: { alignItems: 'center', paddingTop: 10, paddingBottom: 9, paddingHorizontal: 5, gap: 1 },
  tileL: { color: K.text, fontFamily: FONT.semibold, fontSize: 13, lineHeight: 21, alignSelf: 'stretch', textAlign: 'center' },
  tileV: { fontFamily: FONT.numHeavy, fontSize: 20, lineHeight: 27, alignSelf: 'stretch', textAlign: 'center' },
  tileU: { color: K.text, fontFamily: FONT.numSemi, fontSize: 12 },
  none: { alignItems: 'center', padding: 18, gap: 6 },
  noneT: { color: K.text, fontFamily: FONT.bold, fontSize: 16, lineHeight: 25, textAlign: 'center' },
  noneS: { color: K.sub, fontFamily: FONT.medium, fontSize: 13, lineHeight: 21, textAlign: 'center' },
  adv: { flexDirection: 'row-reverse', alignItems: 'center', gap: 11, paddingHorizontal: 12, paddingVertical: 11 },
  advBox: { paddingHorizontal: 13, paddingTop: 12, paddingBottom: 13, gap: 11 },
  advRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 11 },
  step: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 9 },
  stepN: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  stepNT: { fontFamily: FONT.numSemi, fontSize: 12.5, lineHeight: 17 },
  stepT: { flex: 1, minWidth: 0, color: K.text, fontFamily: FONT.medium, fontSize: 13.5, lineHeight: 23, textAlign: 'right' },
  advI: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  advT: { fontFamily: FONT.bold, fontSize: 15.5, lineHeight: 25, textAlign: 'right' },
  advW: { color: D ? '#dbe6ff' : '#2b3472', fontFamily: FONT.medium, fontSize: 12.5, lineHeight: 20, textAlign: 'right' },
  boost: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 9, borderRadius: 24, borderWidth: D ? 1.3 : 0, borderColor: '#8fb8ff', height: 50, paddingHorizontal: 24 },
  boostT: { flex: 1, color: '#ffffff', fontFamily: FONT.bold, fontSize: 17, lineHeight: 27, textAlign: 'center' },
  now: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5, borderRadius: 13, borderWidth: 1, borderColor: K.innerLine, backgroundColor: K.inner, height: 26, paddingHorizontal: 10 },
  nowT: { color: K.text, fontFamily: FONT.semibold, fontSize: 12, lineHeight: 19 },
  foot: { color: K.sub, fontFamily: FONT.medium, fontSize: 11.5, lineHeight: 19, textAlign: 'center' },
  tabs: { flexDirection: 'row-reverse', gap: 7, marginBottom: 1 },
  tab: { borderRadius: 18, borderWidth: 1.2, borderColor: D ? '#2b4488' : '#d5dff5', alignItems: 'center', justifyContent: 'center', gap: 3, height: 62, paddingHorizontal: 4 },
  tabT: { color: K.text, fontFamily: FONT.semibold, fontSize: 11.5, lineHeight: 18, alignSelf: 'stretch', textAlign: 'center' },
});
