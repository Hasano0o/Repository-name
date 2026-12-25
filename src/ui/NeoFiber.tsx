/**
 * قراءة الألياف — نفس شكل لوحة النيون (NeoReading، ٢٥ ديسمبر ٢٠٢٦) بفيروزي: الضوء رقم كبير + شريط المناطق
 * (بدون عدّاد دائري — قرار حسن ١٥ نوفمبر للألياف) · الإرسال/المعتاد/الحرارة · خط آخر القراءات · تنبيه النزول المفاجئ.
 * التصميم القديم باقي (FiberHero كامل) — نفس زر «التصميم القديم».
 */
import { View as RNView } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path, Circle, G, Defs, LinearGradient as SvgGrad, RadialGradient, Stop, Line, Rect } from 'react-native-svg';
import { View, Text, Pressable } from '../i18n/rn';
import { sheet, EN_MODE } from '../i18n';
import { Icon } from './Icon';
import { FONT } from './fonts';
import { LV, MiniBars, NeoHead, NeoHeadProps, NeoTab, NeoTabs, neoS } from './NeoReading';
import type { OpticReading } from '../drivers/types';
import { adviseFiber, ETH_UPLINK, usualRx, FiberSample } from '../utils/fiberAdvice';
import { FIBER_MAX, FIBER_MIN, FIBER_ZONES, fiberAgo, fiberLine, fiberPos } from '../utils/fiberBar';

const FS = 1.08;
const TEAL = '#2ff0d0', EDGE = '#17c9b2';
const ZONE = { poor: '#ff4560', fair: '#ffb020', good: '#27d98c' } as const;
const LEVEL_TXT = { excellent: 'ممتازة', good: 'جيدة', fair: 'مقبولة', poor: 'فيها مشكلة', unknown: '—' } as const;
const ltr = (x: string) => '\u2066' + x + '\u2069';
/** السالب يبقى قبل رقمه وسط الجملة العربية (الإنجليزي يترجم النص كما هو) */
const signs = (x: string) => (EN_MODE ? x : x.replace(/[-−]\d+(?:\.\d+)?/g, ltr));

/** حزمة ألياف تطلع من نقطة وحدة وتنتشر، وبآخر كل شعرة نور */
function Scene({ w, h }: { w: number; h: number }) {
  const n = 23;
  const C1 = ['#2ff0d0', '#39b8ff', '#8a7bff'];
  return (
    <Svg width={w} height={h} viewBox="0 0 400 104" preserveAspectRatio="xMidYMid slice">
      <Defs>
        <RadialGradient id="fGlow" cx="0" cy="0" r="100" fx="0" fy="0" gradientUnits="userSpaceOnUse"><Stop offset="0" stopColor="#7ffbe6" stopOpacity={0.9} /><Stop offset="0.35" stopColor="#12a7b8" stopOpacity={0.4} /><Stop offset="1" stopColor="#0b56d8" stopOpacity={0} /></RadialGradient>
      </Defs>
      <G transform="translate(200 96) scale(1.9 0.62)"><Circle cx={0} cy={0} r={100} fill="url(#fGlow)" /></G>
      {Array.from({ length: n }, (_, i) => {
        const t = (i / (n - 1)) * 2 - 1, x = 200 + t * 186, y = 16 + t * t * 44 + (i % 3) * 7;
        const c = C1[i % 3];
        return (
          <G key={i}>
            <Path d={`M200 108C${200 + t * 20} ${78} ${200 + t * 120} ${y + 40} ${x} ${y}`} stroke={c} strokeWidth={1.5} opacity={0.75} fill="none" />
            <Circle cx={x} cy={y} r={5.5} fill={c} opacity={0.22} /><Circle cx={x} cy={y} r={2.3} fill="#eafffb" />
          </G>
        );
      })}
    </Svg>
  );
}

/** خط آخر القراءات + المعتاد منقّط */
function Chart({ w, rx, usual, color }: { w: number; rx: number[]; usual?: number; color: string }) {
  const l = fiberLine(rx, usual);
  if (!l) return null;
  const H = 74, P = 8, X = (x: number) => P + x * (w - P * 2), Y = (y: number) => P + y * (H - P * 2);
  const d = l.pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join('');
  const end = l.pts[l.pts.length - 1];
  return (
    <Svg width={w} height={H}>
      <Defs><SvgGrad id="fArea" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={TEAL} stopOpacity={0.42} /><Stop offset="1" stopColor={TEAL} stopOpacity={0} /></SvgGrad></Defs>
      <Path d={`${d}L${X(1)} ${H}L${X(0)} ${H}Z`} fill="url(#fArea)" />
      {l.usualY !== undefined && <Line x1={P} x2={w - P} y1={Y(l.usualY)} y2={Y(l.usualY)} stroke="#9db8e8" strokeWidth={1.2} strokeDasharray="4 5" />}
      <Path d={d} stroke={TEAL} strokeWidth={2.4} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      <Circle cx={X(end.x)} cy={Y(end.y)} r={7} fill={color} opacity={0.3} /><Circle cx={X(end.x)} cy={Y(end.y)} r={3.8} fill={color} />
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

export function NeoFiber(p: NeoFiberProps) {
  const rx = p.optic?.rx, tx = p.optic?.tx, temp = p.optic?.tempC;
  const usual = usualRx(p.hist);
  const adv = rx !== undefined ? adviseFiber(rx, tx, p.hist) : null;
  const lv = adv?.level ?? 'unknown', L = LV[lv];
  const recent = p.hist.slice(-24).map(h => h.rx);
  const inner = p.width - 16 - 28;
  const alarm = !!adv && (adv.drop !== undefined || lv === 'poor');
  const tabs: NeoTab[] = [
    { icon: <Icon name="sun" size={25} color="#fff" stroke={2.2} />, label: 'القراءة', on: true, go: p.onTop },
    { icon: <Icon name="speed" size={25} color="#fff" stroke={2.2} />, label: 'اختبار السرعة', go: p.onSpeed },
    { icon: <Icon name="wifi" size={25} color="#fff" stroke={2.2} />, label: 'الواي فاي بالغرف', go: p.onRooms },
    { icon: <Icon name="chart" size={25} color={TEAL} stroke={2.2} />, label: 'حالة الفايبر', go: p.onStatus },
  ];
  const tile = (label: string, v: string, unit: string, color: string) => (
    <LinearGradient colors={['#0b5a5ab8', '#0b3a5a40']} style={s.tile}>
      <Text style={s.tileL} numberOfLines={1} maxFontSizeMultiplier={FS}>{label}</Text>
      <Text style={[s.tileV, { color }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={FS}>{ltr(v)}{v !== '—' && <Text style={s.tileU}> {unit}</Text>}</Text>
    </LinearGradient>
  );
  return (
    <LinearGradient colors={['#031033', '#04254c', '#031434', '#05264a']} locations={[0, 0.22, 0.6, 1]} style={[neoS.panel, { width: p.width, paddingTop: p.topInset + 6 }]}>
      <View style={neoS.pad}>
        <NeoHead {...p} statusText={p.ok ? 'متصل' : 'مقطوع'} statusColor="#ff6b78"
          badge={<View style={s.kind}><Text style={s.kindT} numberOfLines={1} maxFontSizeMultiplier={FS}>ألياف</Text></View>} />
      </View>
      <RNView style={{ height: 92, marginTop: 4, overflow: 'hidden' }} pointerEvents="none"><Scene w={p.width} h={92} /></RNView>

      <View style={[neoS.pad, { marginTop: -10, gap: 13 }]}>
        {rx === undefined ? (
          <View style={neoS.state}>
            <Text style={neoS.stateT}>{p.optic?.viaEthernet ? ETH_UPLINK.title : p.supported ? 'ما وصلتنا قراءة الضوء' : 'قراءة الضوء لسا ما انضافت لراوترك'}</Text>
            <Text style={neoS.stateS}>{p.optic?.viaEthernet ? ETH_UPLINK.why : p.supported ? 'يا إما كيبل الفايبر مفصول، أو النت داخل للراوتر من كيبل إيثرنت.' : 'نضيفها أول ما توصلنا ملفات صفحته.'}</Text>
          </View>
        ) : (
          <Pressable onPress={p.onStatus} accessibilityRole="button" accessibilityLabel="حالة الفايبر" style={({ pressed }) => [pressed && neoS.press]}>
            <LinearGradient colors={['#8ffbe8', EDGE, '#39b8ff']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.edge}>
              <LinearGradient colors={['#043a4d', '#041c3a', '#06415a']} style={s.card}>
                <View style={s.top}>
                  <View style={s.titleRow}><Icon name="sun" size={19} color={TEAL} stroke={2.3} /><Text style={s.title} maxFontSizeMultiplier={FS}>الإشارة الضوئية</Text></View>
                  <View style={[s.lv, { borderColor: L.c + 'aa', backgroundColor: L.bg }]}>
                    <MiniBars color={L.c} size={17} on={lv === 'excellent' ? 4 : lv === 'good' ? 3 : lv === 'fair' ? 2 : 1} />
                    <Text style={s.lvT} maxFontSizeMultiplier={FS}>{LEVEL_TXT[lv]}</Text>
                  </View>
                </View>
                <Text style={s.big} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1}>{ltr(rx.toFixed(1))}<Text style={s.unit}> dBm</Text></Text>
                <RNView style={{ direction: 'ltr' }}>
                  <Svg width={inner} height={22}>
                    {FIBER_ZONES.map(z => {
                      const x = ((z.from - FIBER_MIN) / (FIBER_MAX - FIBER_MIN)) * inner, wz = ((z.to - z.from) / (FIBER_MAX - FIBER_MIN)) * inner;
                      return <Rect key={z.from} x={x + 1.5} y={6} width={wz - 3} height={10} rx={5} fill={ZONE[z.tone]} opacity={0.9} />;
                    })}
                    <Rect x={Math.max(1, Math.min(inner - 8, fiberPos(rx) * inner - 3.5))} y={1} width={7} height={20} rx={3.5} fill="#ffffff" stroke="#04213c" strokeWidth={1.6} />
                  </Svg>
                  <RNView style={[s.scale, { flexDirection: 'row' }]}>
                    <Text style={s.scaleT} maxFontSizeMultiplier={1}>ضعيفة</Text>
                    <Text style={s.scaleT} maxFontSizeMultiplier={1}>ممتازة −8 إلى −24</Text>
                    <Text style={s.scaleT} maxFontSizeMultiplier={1}>قوية زيادة</Text>
                  </RNView>
                </RNView>
                <View style={s.tiles}>
                  {tile('الإرسال', tx !== undefined ? tx.toFixed(1) : '—', 'dBm', '#63e2ff')}
                  {tile('المعتاد', usual !== undefined ? usual.toFixed(1) : '—', 'dBm', TEAL)}
                  {tile('الحرارة', temp !== undefined ? String(Math.round(temp)) : '—', '°C', '#ffd27a')}
                </View>
              </LinearGradient>
            </LinearGradient>
          </Pressable>
        )}

        {!!adv && (
          <Pressable onPress={p.onStatus} accessibilityRole="button" style={({ pressed }) => [s.adv, { borderColor: alarm ? '#ff6b78' : '#1f7f86', backgroundColor: alarm ? '#4a1222' : '#07304a' }, pressed && neoS.press]}>
            <Text style={[s.advT, { color: alarm ? '#ffb3bb' : '#d8fff7' }]}>{alarm ? '⚠️ ' : ''}{adv.title}</Text>
            <Text style={s.advW}>{signs(adv.why)}</Text>
          </Pressable>
        )}

        <Pressable onPress={p.onBoost} accessibilityRole="button" accessibilityLabel="افحص وحسّن الواي فاي" style={({ pressed }) => [pressed && neoS.press]}>
          <LinearGradient colors={['#0f8f7a', '#1370d8']} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={s.boost}>
            <Icon name="spark" size={20} color="#fff" stroke={2.3} />
            <Text style={s.boostT} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={FS}>افحص وحسّن الواي فاي</Text>
          </LinearGradient>
        </Pressable>

        {rx !== undefined && (
          <View style={s.chart}>
            <View style={s.top}>
              <Text style={s.chartT} maxFontSizeMultiplier={FS}>آخر القراءات</Text>
              <Text style={s.chartS} maxFontSizeMultiplier={FS}>{fiberAgo(p.updatedAt)}</Text>
            </View>
            {recent.length >= 2
              ? <Chart w={inner} rx={recent} usual={usual} color={L.c} />
              : <Text style={s.chartE}>يطلع الخط بعد قراءتين — نحفظ قراءة كل ١٠ دقايق وأنت فاتح الصفحة.</Text>}
            {recent.length >= 2 && usual !== undefined && <Text style={s.chartS}>الخط المنقّط = المعتاد عندك</Text>}
          </View>
        )}
        <NeoTabs tabs={tabs} />
      </View>
    </LinearGradient>
  );
}

const s = sheet({
  kind: { borderRadius: 20, borderWidth: 1, borderColor: EDGE, backgroundColor: '#07504f', paddingHorizontal: 10, height: 25, justifyContent: 'center' },
  kindT: { color: '#d8fff7', fontFamily: FONT.semibold, fontSize: 11.5, lineHeight: 18 },
  edge: { borderRadius: 26, padding: 1.6 },
  card: { borderRadius: 24.4, paddingHorizontal: 12.4, paddingVertical: 13, gap: 9 },
  top: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  titleRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 7 },
  title: { color: '#ffffff', fontFamily: FONT.semibold, fontSize: 16, lineHeight: 25 },
  lv: { flexDirection: 'row-reverse', alignItems: 'center', gap: 7, borderRadius: 20, borderWidth: 1.2, paddingHorizontal: 12, height: 28 },
  lvT: { color: '#ffffff', fontFamily: FONT.semibold, fontSize: 12.5, lineHeight: 20 },
  big: { color: '#f2fffc', fontFamily: FONT.numHeavy, fontSize: 56, lineHeight: 66, textAlign: 'center' },
  unit: { color: '#a9dcd8', fontFamily: FONT.numSemi, fontSize: 20 },
  scale: { justifyContent: 'space-between', marginTop: 2 },
  scaleT: { color: '#a9c3ee', fontFamily: FONT.medium, fontSize: 10.5, lineHeight: 17 },
  tiles: { flexDirection: 'row-reverse', gap: 9 },
  tile: { flex: 1, minWidth: 0, borderRadius: 17, borderWidth: 1, borderColor: '#17c9b266', paddingVertical: 8, paddingHorizontal: 4, alignItems: 'center', gap: 2 },
  tileL: { color: '#cfe9ff', fontFamily: FONT.medium, fontSize: 11.5, lineHeight: 18 },
  tileV: { fontFamily: FONT.numSemi, fontSize: 19, lineHeight: 26, textAlign: 'center' },
  tileU: { color: '#ffffff', fontFamily: FONT.numSemi, fontSize: 11 },
  adv: { borderRadius: 20, borderWidth: 1.2, paddingHorizontal: 14, paddingVertical: 11, gap: 3 },
  advT: { fontFamily: FONT.bold, fontSize: 14.5, lineHeight: 23, textAlign: 'right' },
  advW: { color: '#c9dcf5', fontFamily: FONT.medium, fontSize: 12.5, lineHeight: 20, textAlign: 'right' },
  boost: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 9, borderRadius: 20, borderWidth: 1.2, borderColor: '#5fd9ff', height: 48, paddingHorizontal: 14 },
  boostT: { color: '#ffffff', fontFamily: FONT.bold, fontSize: 15, lineHeight: 24 },
  chart: { borderRadius: 20, borderWidth: 1, borderColor: '#2b4a86', backgroundColor: '#0a1d47', paddingHorizontal: 13, paddingVertical: 10, gap: 6 },
  chartT: { color: '#ffffff', fontFamily: FONT.semibold, fontSize: 13.5, lineHeight: 21 },
  chartS: { color: '#a9c3ee', fontFamily: FONT.medium, fontSize: 11, lineHeight: 17, textAlign: 'right' },
  chartE: { color: '#b9cdf0', fontFamily: FONT.medium, fontSize: 12, lineHeight: 19, textAlign: 'right' },
});
