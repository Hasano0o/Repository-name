/**
 * بطاقة «كل المزايا» في صفحة الراوتر — تصميم حسن ٢٨ ديسمبر (صورة، قبله ٢٥ ديسمبر):
 * إطار مضيء · طبقات مجسّمة · تاج · «افتح» · حبات بإطار وأيقونات. النهاري: نفسه على أبيض بنفسجي.
 * لو العضو اختار لونها من «رتّب صفحتي» ← نفس التصميم بدرجات لونه.
 */
import { useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path, Circle, Defs, LinearGradient as SvgGrad, Stop } from 'react-native-svg';
import { View, Text, Pressable } from '../i18n/rn';
import { sheet, EN_MODE } from '../i18n';
import { shade } from './Cards';
import { FONT, fitW } from './fonts';
import { Icon, IconName } from './Icon';
import { NeonCard } from './HomeArt';
import { isDark } from './theme';

const INK = isDark ? '#ffffff' : '#4a22b8';

export interface AllItem { key: string; title: string; icon: IconName }

/** معيّن (وجه علوي منظور) مركزه cx,cy */
const rhomb = (cx: number, cy: number, w: number, h: number) => `M${cx} ${cy - h}L${cx + w} ${cy}L${cx} ${cy + h}L${cx - w} ${cy}Z`;
/** جانب سماكته t تحت المعيّن */
const side = (cx: number, cy: number, w: number, h: number, t: number) => `M${cx - w} ${cy}L${cx} ${cy + h}L${cx + w} ${cy}V${cy + t}L${cx} ${cy + h + t}L${cx - w} ${cy + t}Z`;

function Layers({ w, base }: { w: number; base: string }) {
  const j = { strokeLinejoin: 'round' as const, strokeWidth: 3 };
  return (
    <Svg width={w} height={w * 0.88} viewBox="0 0 100 88">
      <Defs>
        <SvgGrad id="afBeam" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#ffffff" stopOpacity={0} /><Stop offset="1" stopColor="#b9a5ff" stopOpacity={0.42} /></SvgGrad>
        <SvgGrad id="afBase" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#c9b8ff" /><Stop offset="1" stopColor={base} /></SvgGrad>
        <SvgGrad id="afTop" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#ffffff" /><Stop offset="1" stopColor="#d9d2ff" /></SvgGrad>
      </Defs>
      <Path d="M3 20H97V61L50 83L3 61Z" fill="url(#afBeam)" />
      {/* القاعدة */}
      <Path d={side(50, 60, 46, 21, 5)} fill="#7d5cf0" stroke="#7d5cf0" {...j} />
      <Path d={rhomb(50, 60, 46, 21)} fill="url(#afBase)" stroke="#cdbcff" strokeOpacity={0.8} strokeWidth={1.2} strokeLinejoin="round" />
      {/* ثلاث طبقات من تحت لفوق — بينها فراغ بنفسجي */}
      {[[50, '#8f76ee', '#d3c9ff'], [35, '#a996f6', '#ece7ff'], [19, '#c3b6ff', 'url(#afTop)']].map(([y, sd, tp], i) => [
        i > 0 && <Path key={`g${y}`} d={side(50, Number(y), 27, 13, 9)} fill="#5a35d6" opacity={0.75} />,
        <Path key={`s${y}`} d={side(50, Number(y), 29, 13.5, 4)} fill={String(sd)} stroke={String(sd)} {...j} />,
        <Path key={`t${y}`} d={rhomb(50, Number(y), 29, 13.5)} fill={String(tp)} stroke={i === 2 ? '#ffffff' : String(tp)} {...j} />,
      ])}
      <Path d={rhomb(50, 19, 17, 7.8)} fill="#7f63ea" stroke="#7f63ea" strokeWidth={2} strokeLinejoin="round" />
    </Svg>
  );
}
function Crown() {
  return (
    <Svg width={21} height={19} viewBox="0 0 44 38">
      <Defs><SvgGrad id="afCrown" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#ffe27a" /><Stop offset="1" stopColor="#f59e0b" /></SvgGrad></Defs>
      <Path d="M4 11l9 8 9-15 9 15 9-8-4 19H8z" fill="url(#afCrown)" stroke="#f7b42c" strokeWidth={1.5} strokeLinejoin="round" />
      <Path d="M8 32h28v3.500H8z" fill="#f2a516" stroke="#f2a516" strokeWidth={1.5} strokeLinejoin="round" />
      <Circle cx={4} cy={10} r={3} fill="#ffd35c" /><Circle cx={22} cy={4} r={3.2} fill="#ffe27a" /><Circle cx={40} cy={10} r={3} fill="#ffd35c" />
      <Circle cx={22} cy={24} r={2.8} fill="#f0522b" /><Circle cx={13.5} cy={25} r={1.8} fill="#e05bd0" /><Circle cx={30.5} cy={25} r={1.8} fill="#e05bd0" />
    </Svg>
  );
}
/** أيقونات الحبات مثل الصورة؛ الباقي بأيقونته من «كل المزايا» */
function ChipIcon({ it }: { it: AllItem }) {
  const w = INK;
  if (it.key === 'newip') return (
    <Svg width={14} height={14} viewBox="0 0 24 24">
      <Path d="M12 5v6M12 11l-6 4M12 11l6 4M6 15l-2.5 5M6 15l4 5M18 15l-4 5M18 15l2.5 5" stroke={w} strokeWidth={1.7} />
      <Circle cx={12} cy={4} r={3} fill={w} /><Circle cx={12} cy={11} r={2.4} fill={w} /><Circle cx={6} cy={15} r={2.2} fill={w} /><Circle cx={18} cy={15} r={2.2} fill={w} />
      <Circle cx={3.5} cy={21} r={2} fill={w} /><Circle cx={10} cy={21} r={2} fill={w} /><Circle cx={14.5} cy={21} r={2} fill={w} /><Circle cx={20.8} cy={21} r={2} fill={w} />
    </Svg>
  );
  if (it.key === 'family') return (
    <Svg width={17} height={14} viewBox="0 0 30 24">
      <Circle cx={6} cy={8} r={3.3} fill={w} /><Circle cx={24} cy={8} r={3.3} fill={w} /><Circle cx={15} cy={6.5} r={4.5} fill={w} />
      <Path d="M0.5 20c0-4.5 2.3-7 5.5-7 1 0 2 .3 2.7.8C7 15.5 6.2 17.6 6 20zM29.5 20c0-4.5-2.3-7-5.5-7-1 0-2 .3-2.7.8 1.7 1.7 2.5 3.8 2.7 6.200zM7.5 22c0-6 3-9 7.5-9s7.5 3 7.5 9z" fill={w} />
    </Svg>
  );
  return <Icon name={it.key === 'control' ? 'sliders' : it.icon} size={14} color={w} stroke={2.6} />;
}

export function AllFeaturesCard({ items, sub, tint, onPress }: { items: AllItem[]; sub: string; tint?: string; onPress: () => void }) {
  // الضيّق (أو الإنجليزي — كلماته أطول) ← حبتين بدل ثلاث عشان ما تنقص الكلمات
  const { width } = useWindowDimensions();
  const n = width >= 372 && !EN_MODE ? 3 : 2;
  const chips = items.slice(0, n), rest = Math.max(0, items.length - n);
  const wave = tint ?? (isDark ? '#a02cff' : '#c9a8ff');
  const btn = tint ? shade(tint, 0.45) : '#5a22d8';
  const btnInk = isDark ? (tint ? shade(tint, 0.65) : '#24168f') : '#ffffff';
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="كل المزايا" hitSlop={4}
      style={({ pressed }) => pressed && { opacity: 0.9, transform: [{ scale: 0.98 }] }}>
        <NeonCard glow="#a03cff" tint={tint} style={s.card}
          edge={isDark ? ['#ff6bf0', '#9a5cff', '#e05bff'] : ['#c79bff', '#a9a4ff', '#e3a6ff']}
          panel={isDark ? (tint ? [shade(tint, 0.62), shade(tint, 0.8), shade(tint, 0.7)] : ['#2a0f86', '#120c56', '#34107c']) : ['#ffffff', '#f6f1ff', '#eadfff']}
          bg={
            <Svg width="100%" height="100%" viewBox="0 0 100 40" preserveAspectRatio="none">
              <Defs>
                <SvgGrad id="afWave" x1="0" y1="0" x2="1" y2="0.6"><Stop offset="0" stopColor={wave} stopOpacity={isDark ? 0.75 : 0.5} /><Stop offset="1" stopColor={wave} stopOpacity={0.05} /></SvgGrad>
              </Defs>
              <Path d="M0 0H42C34 3 28 9 20 14C12 18 6 20 0 27Z" fill="url(#afWave)" />
              <Path d="M0 0H50C40 4 32 11 27 20C18 30 8 32 0 40Z" fill="url(#afWave)" opacity={0.4} />
            </Svg>
          }>
          <View style={s.top}>
            <Layers w={EN_MODE ? 50 : 62} base={tint ?? '#7a52f0'} />
            <View style={s.txt}>
              <View style={s.titleRow}>
                <Crown />
                <Text style={s.title} numberOfLines={1} maxFontSizeMultiplier={1.15}>كل المزايا</Text>
              </View>
              <Text style={s.sub} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15}>{sub}</Text>
            </View>
            <View style={[s.open, { backgroundColor: isDark ? '#ffffff' : btn }]}>
              <Text style={[s.openTxt, { color: btnInk, minWidth: fitW('افتح', 15) }]} maxFontSizeMultiplier={1.15}>افتح</Text>
              <View style={{ transform: [{ rotate: EN_MODE ? '0deg' : '180deg' }] }}><Icon name="chevron" size={15} color={btnInk} stroke={3} /></View>
            </View>
          </View>
          <View style={s.chips}>
            {chips.map(it => (
              <View key={it.key} style={s.chip}>
                <ChipIcon it={it} />
                <Text style={[s.chipTxt, { minWidth: 0, width: fitW(it.title, 11) }]} numberOfLines={1} maxFontSizeMultiplier={1.05}>{it.title}</Text>
              </View>
            ))}
            {rest > 0 && (
              <LinearGradient colors={tint ? [tint, shade(tint)] : isDark ? ['#8a3cff', '#1fa8ff'] : ['#7a35f0', '#1f7cff']} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={s.more}>
                <Text style={s.moreTxt} maxFontSizeMultiplier={1.05}>+{rest}</Text>
              </LinearGradient>
            )}
          </View>
        </NeonCard>
    </Pressable>
  );
}

const s = sheet({
  card: { paddingHorizontal: 13, paddingTop: 12, paddingBottom: 13, gap: 11 },
  top: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  txt: { flex: 1, minWidth: 0, gap: 1 },
  titleRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  title: { color: isDark ? '#ffffff' : '#1a1160', fontFamily: FONT.bold, fontSize: EN_MODE ? 16 : 20, lineHeight: 30, textAlign: 'right', flex: 1 }, // flex مو flexShrink: أندرويد يقيسه أقصر ويخفي «المزايا»
  sub: { color: isDark ? '#e6e0ff' : '#463a86', fontFamily: FONT.semibold, fontSize: EN_MODE ? 11 : 12.5, lineHeight: 21, textAlign: 'right' },
  open: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, borderRadius: 18, paddingHorizontal: EN_MODE ? 11 : 15, height: 36, shadowColor: '#000000', shadowOpacity: 0.25, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  openTxt: { fontFamily: FONT.bold, fontSize: 14.5 },
  chips: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  chip: { flex: 1, minWidth: 0, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: isDark ? '#ffffff14' : '#ffffffcc', borderWidth: 1, borderColor: isDark ? '#7a4fd6' : '#cdb8f5', borderRadius: 14, paddingHorizontal: 5, height: 31 },
  chipTxt: { color: isDark ? '#ffffff' : '#2e1a80', textAlign: 'center', fontFamily: FONT.semibold, fontSize: 11, flexShrink: 1 },
  more: { borderRadius: 14, height: 31, minWidth: 44, paddingHorizontal: 9, alignItems: 'center', justifyContent: 'center' },
  moreTxt: { color: '#ffffff', fontFamily: FONT.bold, fontSize: 13 },
});
