/**
 * الرئيسية — تصميم حسن ٢٧ ديسمبر ٢٠٢٦ (صورتين: نهاري وليلي).
 * الترويسة (الدائرة والبرج) · بطاقة الراوتر · الشريط السفلي. أسفل الصفحة في HomeFooter.tsx.
 * رسمات الراوترات بدون شعارات شركات (قاعدة RouterArt).
 */
import { ActivityIndicator, Image, StyleSheet, useWindowDimensions, View as RNView } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Defs, Ellipse, LinearGradient as SvgGrad, Path, Polygon, Stop } from 'react-native-svg';
import { View, Text, Pressable } from '../i18n/rn';
import { EN_MODE, sheet } from '../i18n';
import type { Level } from '../utils/signal';
import type { BandChip } from '../utils/bandChips';
import { brandColor, brandOf } from '../utils/operatorBrand';
import { routerArtKind } from './RouterArt';
import { Bars4, D, DeckCard, G2, ltr } from './deck';
import { Icon, IconName } from './Icon';
import { isDark } from './theme';
import { FONT } from './fonts';

export type HeaderTone = Level | 'down';
export const HOME_BG: [string, string, string] = isDark ? ['#050c28', '#050b20', '#0a1240'] : ['#cfe2fd', '#eaf2ff', '#dfeafd'];
const TONE: Record<HeaderTone, string> = isDark
  ? { excellent: '#3fe08a', good: '#5fd0ff', fair: '#ffc24d', poor: '#ff7f97', down: '#ff7f97', unknown: '#8ea0d0' }
  : { excellent: '#0f9d58', good: '#1668e8', fair: '#c27a00', poor: '#e0244a', down: '#e0244a', unknown: '#66719b' };
const RING: Record<HeaderTone, string> = { ...TONE, ...(isDark ? {} : { fair: '#f5a524', poor: '#ff5d7a', down: '#ff5d7a', excellent: '#22c06a' }) };
const ICON = require('../../assets/images/icon.png');
const TOWER = isDark ? require('../../assets/images/home-tower-dark.webp') : require('../../assets/images/home-tower-light.webp');

// ═══ شارات ═══
const TAG: Record<'pcc' | 'lte' | 'nr' | 'idle' | 'tech', G2> = {
  pcc: ['#1f7bff', '#0a4fe0'], lte: ['#ff9a2e', '#e8730a'], nr: ['#a04dff', '#7028dc'], idle: ['#8a94a6', '#6b7796'], tech: ['#2a8cff', '#0a5fea'],
};
function Tag({ text, g, color, small }: { text: string; g?: G2; color?: string; small?: boolean }) {
  return (
    <LinearGradient colors={g ?? [color!, color!]} style={[s.tag, small && s.tagS]}>
      <Text style={[s.tagTxt, small && { fontSize: 10.5 }]} numberOfLines={1} maxFontSizeMultiplier={1.15}>{text}</Text>
    </LinearGradient>
  );
}
/** المكان ضيّق ← الأساسي و5G أول، والباقي «+٢» */
const RANK = { pcc: 0, nr: 1, lte: 2, idle: 3 };
function Bands({ chips, max, small }: { chips: BandChip[]; max: number; small?: boolean }) {
  const list = [...chips].sort((a, b) => RANK[a.kind] - RANK[b.kind]);
  return (
    <>
      {list.slice(0, max).map((c, i) => <Tag key={i + c.label} text={c.label} g={TAG[c.kind]} small={small} />)}
      {list.length > max && <Tag text={ltr(`+${list.length - max}`)} g={TAG.idle} small={small} />}
    </>
  );
}
function OpTag({ name }: { name?: string }) {
  if (!name) return null;
  const b = brandOf(name);
  return b.label ? <Tag text={b.label} color={brandColor(name)} /> : null;
}

// ═══ ١) الترويسة ═══
export interface HomeHeroProps {
  /** ٠–١ */ score: number; /** بدل الرقم (✓ / !) */ mark?: string; tone: HeaderTone; loading: boolean;
  lead: string; word: string;
  /** السطر تحت العنوان: «1 من 3 متصل» */ line?: { text: string; ok: boolean };
  bands?: BandChip[]; operator?: string; tech?: string; /** فعالية الشركة (HAJJ EXPO) */ event?: string;
  /** «جودة الإشارة: أعلى من المعتاد» — من سجل الراوتر، أو المدينة لو ما فيه سجل */ pill?: { text: string; onPress: () => void };
  pro: boolean; /** فيه راوتر يحتاج انتباه */ alert: boolean;
  onPro: () => void; onBell: () => void; onAdd: () => void; onExplore: () => void; onSettings: () => void;
}

const RR = 50, CIRC = 2 * Math.PI * RR;
function Ring({ p, size }: { p: HomeHeroProps; size: number }) {
  const v = Math.max(0, Math.min(1, p.score)), num = p.mark ?? (p.loading && !v ? '' : String(Math.round(v * 100)));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} viewBox="0 0 120 120" style={{ position: 'absolute' }}>
        <Circle cx={60} cy={60} r={58} fill={isDark ? '#0c1740' : '#ffffff'} opacity={isDark ? 0.55 : 0.45} />
        <Circle cx={60} cy={60} r={RR} fill="none" stroke={isDark ? '#33508c' : '#a9c4ea'} strokeWidth={12} />
        {v > 0.01 && (
          <Circle cx={60} cy={60} r={RR} fill="none" stroke={RING[p.tone]} strokeWidth={12} strokeLinecap="round"
            strokeDasharray={`${CIRC * Math.min(v, 0.999)} ${CIRC}`} rotation={135} origin="60, 60" />
        )}
        <Circle cx={60} cy={60} r={43} fill={isDark ? '#070f2c' : '#f6faff'} />
      </Svg>
      {num ? (
        <View style={{ alignItems: 'center' }}>
          <Text style={s.num} maxFontSizeMultiplier={1.1}>{'\u2066' + num}{!p.mark && <Text style={s.pct}>%</Text>}{'\u2069'}</Text>
          {!p.mark && <Text style={s.of} maxFontSizeMultiplier={1.1}>من 100</Text>}
        </View>
      ) : p.loading ? <ActivityIndicator color={D.blue} /> : null}
    </View>
  );
}
const Crown = ({ size = 20 }: { size?: number }) => (
  <Svg width={size} height={size * 0.84} viewBox="0 0 24 20"><Path d="M2 4l5.5 5L12 1.5 16.5 9 22 4l-2 14H4z" fill="#f7a81b" stroke="#f7a81b" strokeWidth={1.5} strokeLinejoin="round" /></Svg>
);

export function HomeHero(p: HomeHeroProps) {
  const { width } = useWindowDimensions();
  const tight = width < 370, ring = tight ? 88 : 98;
  // الرسمة ٢٥٢×٢٣٦ وأسفل يسار، ورا الكلام (بالإنجليزي تنقلب مع الصفحة)
  const tw = Math.min(150, width * 0.36);
  return (
    <View style={{ gap: 12 }}>
      <Image source={TOWER} resizeMode="stretch" style={[{ position: 'absolute', top: 24, width: tw, height: tw * 0.937 }, EN_MODE ? { right: -16, transform: [{ scaleX: -1 }] } : { left: -16 }]} />
      <View style={s.top}>
        <Pressable onPress={p.onPro} accessibilityRole="button" accessibilityLabel="Bandly Pro" hitSlop={6} style={({ pressed }) => [s.pro, pressed && s.press]}>
          <LinearGradient colors={isDark ? ['#4a2c0c', '#2a1806'] : ['#fff3cf', '#fbdf98']} style={s.fill} />
          <View><Crown /></View>
          <Text style={s.proTxt}>Pro</Text>
          {p.pro && <View><Icon name="check" size={13} color={isDark ? '#ffd27a' : '#8a5200'} stroke={3} /></View>}
        </Pressable>
        <View style={{ alignItems: 'center' }}>
          <RNView style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
            <Image source={ICON} style={{ width: 28, height: 28, borderRadius: 8 }} />
            <Text style={s.brand} maxFontSizeMultiplier={1.1}>Bandly</Text>
          </RNView>
          <Text style={s.brandSub}>مدير الراوترات</Text>
        </View>
        <Pressable onPress={p.onBell} accessibilityRole="button" accessibilityLabel="المراقبة والتنبيهات" hitSlop={6} style={({ pressed }) => [s.bell, pressed && s.press]}>
          <Icon name="bell" size={20} color={isDark ? '#fff' : D.blue} stroke={2.2} />
          {p.alert && <View style={s.bellDot} />}
        </Pressable>
      </View>

      <View style={s.mid}>
        <Ring p={p} size={ring} />
        <View style={[s.info, { paddingLeft: tight ? 20 : 34 }]}>
          <Text style={s.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
            {p.lead && !EN_MODE ? `${p.lead} ` : ''}<Text style={{ color: TONE[p.tone] }}>{p.word}</Text>
          </Text>
          {!!p.line && (
            <View style={s.line}>
              <View style={[s.lineIc, { backgroundColor: p.line.ok ? '#12b14b' : '#e5484d' }]}>
                {p.line.ok ? <Icon name="check" size={11} color="#fff" stroke={3.6} /> : <Text style={s.bang}>!</Text>}
              </View>
              <Text style={s.lineTxt} numberOfLines={1}>{p.line.text}</Text>
            </View>
          )}
          <View style={s.tags}>
            {!!p.bands && <Bands chips={p.bands} max={2} />}
            <OpTag name={p.operator} />
            {!!p.tech && <Tag text={p.tech} g={TAG.tech} />}
            {!!p.event && <Tag text={`🎉 ${p.event}`} color={brandColor(p.operator ?? '')} />}
          </View>
          {!!p.pill && (
            <Pressable onPress={p.pill.onPress} hitSlop={6} accessibilityRole="button" style={({ pressed }) => [s.pill, pressed && s.press]}>
              <Icon name="pin" size={13} color={isDark ? '#fff' : '#5a35e0'} stroke={2.4} />
              <Text style={s.pillTxt} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{p.pill.text}</Text>
            </Pressable>
          )}
        </View>
      </View>

      <View style={s.btns}>
        <Pressable onPress={p.onAdd} accessibilityRole="button" accessibilityLabel="إضافة راوتر" style={({ pressed }) => [s.btn, pressed && s.press]}>
          <LinearGradient colors={isDark ? ['#e6ebff', '#b9c6ff'] : ['#6a45ea', '#2d55e8']} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={s.fill} />
          <View><Icon name="plus" size={18} color={isDark ? '#2a1f9c' : '#fff'} stroke={3} /></View>
          <Text style={[s.btnTxt, { color: isDark ? '#2a1f9c' : '#fff' }]} numberOfLines={1} adjustsFontSizeToFit>أضف راوتر</Text>
        </Pressable>
        <Alt icon="compass" text="استكشف" onPress={p.onExplore} />
        <Alt icon="settings" text="الإعدادات" onPress={p.onSettings} />
      </View>
    </View>
  );
}
function Alt({ icon, text, onPress }: { icon: IconName; text: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [s.btn, s.btnAlt, pressed && s.press]}>
      <Text style={[s.btnTxt, { color: isDark ? '#dfe5ff' : '#1d3fc4' }]} numberOfLines={1} adjustsFontSizeToFit>{text}</Text>
      <Icon name={icon} size={19} color={isDark ? '#dfe5ff' : '#1d4fdc'} stroke={2.1} />
    </Pressable>
  );
}

// ═══ ٢) بطاقة الراوتر ═══
export const ART = {
  mifi: { src: require('../../assets/images/home-rt-box.webp'), r: 322 / 327, w: 76 },
  box: { src: require('../../assets/images/home-rt-ant.webp'), r: 340 / 354, w: 84 },
  cpe: { src: require('../../assets/images/home-rt-flat.webp'), r: 259 / 380, w: 90 },
};
export type CardTint = 'blue' | 'cyan' | 'red';
const TINT: Record<CardTint, { line: string; a: string; b: string; glow: string }> = isDark
  ? { blue: { line: '#3b5bd6', a: '#071238', b: '#17409c', glow: '#2f7bff' }, cyan: { line: '#1f8fc4', a: '#041a30', b: '#0d5c86', glow: '#19b8ff' }, red: { line: '#a33458', a: '#1f0a20', b: '#7a1f3c', glow: '#ff3f6a' } }
  : { blue: { line: '#ffffff', a: '#e3edff', b: '#bcd3fb', glow: '#3f9dff' }, cyan: { line: '#ffffff', a: '#dff1ff', b: '#abdcfb', glow: '#35b4ff' }, red: { line: '#ffffff', a: '#fdeef3', b: '#f8d2df', glow: '#f08fae' } };

export interface RouterRowProps {
  name: string; driverId: string; demo?: boolean; tint: CardTint; loading: boolean;
  state: string; stateColor: string; tech?: string; operator?: string;
  chips: BandChip[]; rsrp?: number; level: number; host?: string;
  btn: { text: string; icon: IconName; warn?: boolean; busy: boolean };
  onPress: () => void; onMore: () => void;
}
export function RouterRow(p: RouterRowProps) {
  const { width } = useWindowDimensions();
  const pw = width < 370 ? 106 : 132, t = TINT[p.tint], art = ART[routerArtKind(p.driverId)], aw = art.w * (width < 370 ? 0.86 : 1);
  const id = 'hp' + p.tint;
  return (
    <DeckCard line={t.line} style={{ padding: 0, gap: 0 }}>
      <Pressable onPress={p.onPress} accessibilityRole="button" accessibilityLabel={p.name} style={({ pressed }) => pressed && { opacity: 0.88 }}>
        <View style={[s.panel, { width: pw }]} pointerEvents="none">
          <Svg width={pw} height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" style={[StyleSheet.absoluteFill, EN_MODE && { transform: [{ scaleX: -1 }] }]}>
            <Defs><SvgGrad id={id} x1="0.1" y1="1" x2="0.9" y2="0"><Stop offset="0" stopColor={t.a} /><Stop offset="1" stopColor={t.b} /></SvgGrad></Defs>
            <Polygon points="0,0 100,0 74,100 0,100" fill={`url(#${id})`} />
          </Svg>
          <View style={{ marginTop: 18, marginRight: 22, alignItems: 'center' }}>
            <Svg width={aw * 1.35} height={26} viewBox="0 0 100 26" preserveAspectRatio="none" style={{ position: 'absolute', bottom: -9 }}>
              <Ellipse cx={50} cy={13} rx={49} ry={12} fill={t.glow} opacity={isDark ? 0.3 : 0.28} />
              <Ellipse cx={50} cy={13} rx={41} ry={9} fill={t.glow} opacity={isDark ? 0.6 : 0.5} />
            </Svg>
            <Image source={art.src} style={{ width: aw, height: aw * art.r }} resizeMode="contain" />
          </View>
        </View>
        <View style={[s.rBody, { paddingLeft: pw - 18 }]}>
          <View style={s.rTop}>
            <View style={[s.wifi, { backgroundColor: p.stateColor + (isDark ? '26' : '20') }]}>
              {p.loading ? <ActivityIndicator size="small" color={p.stateColor} /> : <Icon name={p.demo ? 'spark' : 'wifi'} size={26} color={p.stateColor} stroke={2.6} />}
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <Text style={s.rName} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{p.name}</Text>
              <View style={[s.rState, !p.tech && { flexWrap: 'nowrap' }]}>
                <View style={[s.dot, { backgroundColor: p.stateColor }]} />
                <Text style={[s.rStateTxt, { color: p.stateColor }]} numberOfLines={2}>{p.state}</Text>
                {!!p.tech && <Tag text={p.tech} g={p.tech === '5G' ? ['#25b866', '#12924a'] : TAG.tech} />}
                <OpTag name={p.operator} />
              </View>
            </View>
          </View>
          {p.rsrp !== undefined || p.chips.length > 0 ? (
            <View style={s.read}>
              <Svg width={14} height={14} viewBox="0 0 24 24"><Path d={EN_MODE ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} stroke={D.text} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
              <View style={s.readChips}><Bands chips={p.chips} max={p.rsrp === undefined ? 4 : 2} small /></View>
              {p.rsrp !== undefined && <Text style={s.dbm} numberOfLines={1} maxFontSizeMultiplier={1.1}>{ltr(`${p.rsrp} dBm`)}</Text>}
              {p.rsrp !== undefined && width >= 370 && <Bars4 color={isDark ? '#dfe7ff' : '#1a2658'} size={17} on={p.level} />}
            </View>
          ) : p.host ? <View style={s.host}><Text style={s.hostTxt} numberOfLines={1}>{ltr(p.host)}</Text></View> : null}
        </View>
      </Pressable>
      <Pressable onPress={p.onPress} disabled={p.btn.busy} accessibilityRole="button" style={({ pressed }) => [s.go, pressed && s.press]}>
        <LinearGradient colors={p.btn.warn ? ['#f5a524', '#f97316'] : isDark ? ['#6b35e8', '#1f3fe6', '#6b35e8'] : ['#2f7dff', '#1f55f0', '#7a45ee']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.fill} />
        <View>{p.btn.busy ? <ActivityIndicator size="small" color="#fff" /> : <Icon name={p.btn.icon} size={18} color="#fff" stroke={2.4} />}</View>
        <Text style={s.goTxt} numberOfLines={1}>{p.btn.text}</Text>
      </Pressable>
      {/* ⋯ برا زر البطاقة (زر داخل زر يخرب في الويب/الويندوز) */}
      <Pressable onPress={p.onMore} hitSlop={10} accessibilityRole="button" accessibilityLabel="خيارات الراوتر" style={({ pressed }) => [s.more, pressed && s.press]}>
        <Svg width={18} height={6} viewBox="0 0 18 6">{[3, 9, 15].map(x => <Circle key={x} cx={x} cy={3} r={2} fill={D.text} />)}</Svg>
      </Pressable>
    </DeckCard>
  );
}

// ═══ ٣) الشريط السفلي ═══
export function HomeNav({ bottom, onTools, onRouters, onHome, onStats, onMe }: { bottom: number; onTools: () => void; onRouters: () => void; onHome: () => void; onStats: () => void; onMe: () => void }) {
  const it = (icon: IconName, text: string, onPress: () => void) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={text} style={({ pressed }) => [s.navIt, pressed && s.press]}>
      <Icon name={icon} size={21} color={isDark ? '#dfe5ff' : '#1d3fa8'} stroke={2.1} />
      <Text style={s.navTxt} numberOfLines={1} maxFontSizeMultiplier={1.1}>{text}</Text>
    </Pressable>
  );
  return (
    <View style={[s.nav, { bottom: Math.max(bottom, 10) }]}>
      <LinearGradient colors={isDark ? ['#16204a', '#0c1434'] : ['#ffffff', '#eef4ff']} style={[s.fill, { borderRadius: 24 }]} />
      {it('grid', 'الأدوات', onTools)}
      {it('layers', 'الراوترات', onRouters)}
      <Pressable onPress={onHome} accessibilityRole="button" accessibilityLabel="الرئيسية" style={({ pressed }) => [s.navHome, pressed && s.press]}>
        <LinearGradient colors={isDark ? ['#7a3cf0', '#3a1a9c'] : ['#7a45ee', '#3d3bdc']} style={[s.fill, { borderRadius: 40 }]} />
        <Svg width={24} height={24} viewBox="0 0 24 24" style={{ position: 'relative' }}><Path d="M12 3l9 8h-2.5v9h-4.5v-6h-4v6H5.5v-9H3z" fill="#fff" stroke="#fff" strokeWidth={1.4} strokeLinejoin="round" /></Svg>
        <Text style={[s.navTxt, { color: '#fff', fontWeight: '800' }]} numberOfLines={1} maxFontSizeMultiplier={1.05}>الرئيسية</Text>
      </Pressable>
      {it('bands', 'الإحصائيات', onStats)}
      {it('user', 'حسابي', onMe)}
    </View>
  );
}
export const NAV_SPACE = 104;

const soft = isDark ? {} : { shadowColor: '#2456b8', shadowOpacity: 0.16, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 3 };
const s = sheet({
  press: { opacity: 0.8 },
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  tag: { borderRadius: 9, paddingHorizontal: 7, minHeight: 20, minWidth: 28, alignItems: 'center', justifyContent: 'center', maxWidth: 130 },
  tagS: { paddingHorizontal: 5, minWidth: 25, borderRadius: 7 },
  tagTxt: { color: '#fff', fontSize: 11.5, lineHeight: 17, fontWeight: '700', fontFamily: FONT.numSemi },

  top: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  pro: { minWidth: 74, height: 36, borderRadius: 13, overflow: 'hidden', flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 10, borderWidth: 1.2, borderColor: isDark ? '#9a6420' : '#fff6dc' },
  proTxt: { color: isDark ? '#ffe3ad' : '#7a4600', fontSize: 14, lineHeight: 20, fontFamily: FONT.num },
  bell: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: isDark ? '#141d45' : '#f7faff', borderWidth: 1.2, borderColor: isDark ? '#3a4c94' : '#ffffff', ...soft },
  bellDot: { position: 'absolute', top: 7, right: 8, width: 9, height: 9, borderRadius: 5, backgroundColor: '#ff3b52', borderWidth: 1, borderColor: isDark ? '#141d45' : '#fff' },
  brand: { color: D.text, fontSize: 24, lineHeight: 30, fontFamily: FONT.numHeavy, fontStyle: 'italic' },
  brandSub: { color: D.sub, fontSize: 11, lineHeight: 16, fontWeight: '600' },

  mid: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  num: { color: D.text, fontSize: 28, lineHeight: 33, fontFamily: FONT.num },
  pct: { fontSize: 14, fontFamily: FONT.numSemi },
  of: { color: D.sub, fontSize: 10.5, lineHeight: 14, fontWeight: '600' },
  info: { flex: 1, minWidth: 0, gap: 5, alignItems: 'flex-end' },
  title: { color: D.text, fontSize: 20, lineHeight: 30, fontWeight: '800', textAlign: 'right' },
  line: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  lineIc: { width: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  bang: { color: '#fff', fontSize: 11, lineHeight: 15, fontWeight: '900' },
  lineTxt: { color: D.text, fontSize: 13, lineHeight: 19, fontWeight: '600', flexShrink: 1 },
  tags: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 5 },
  pill: { maxWidth: '100%', flexDirection: 'row-reverse', alignItems: 'center', gap: 5, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: isDark ? '#2a2f62d9' : '#ffffffd9' },
  pillTxt: { color: D.text, fontSize: 11, lineHeight: 16, fontWeight: '600', flexShrink: 1 },

  btns: { flexDirection: 'row-reverse', gap: 9 },
  btn: { flex: 1, minWidth: 0, height: 46, borderRadius: 16, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 6, overflow: 'hidden' },
  btnAlt: { overflow: 'visible', backgroundColor: isDark ? '#151c44' : '#f8fbff', borderWidth: 1.2, borderColor: isDark ? '#4a3f8f' : '#ffffff', ...soft },
  btnTxt: { fontSize: 13.5, lineHeight: 20, fontWeight: '800', flexShrink: 1 },

  panel: { position: 'absolute', left: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  rBody: { minHeight: 98, paddingTop: 11, paddingRight: 12, paddingBottom: 10, gap: 8, justifyContent: 'center' },
  rTop: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingLeft: 18 },
  wifi: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  rName: { color: D.text, fontSize: 16.5, lineHeight: 24, fontWeight: '800', textAlign: 'right' },
  rState: { flexDirection: 'row-reverse', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  rStateTxt: { fontSize: 12, lineHeight: 18, fontWeight: '700', textAlign: 'right', flexShrink: 1 },
  read: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5, minHeight: 34, borderRadius: 13, paddingHorizontal: 8, backgroundColor: isDark ? '#1b2450' : '#e4ecfb', borderWidth: 1, borderColor: isDark ? '#35427e' : '#d6e2f7' },
  readChips: { flex: 1, minWidth: 0, flexDirection: 'row-reverse', gap: 3 },
  dbm: { color: D.text, fontSize: 13.5, lineHeight: 19, fontFamily: FONT.num },
  host: { alignSelf: 'flex-end', borderRadius: 99, paddingHorizontal: 13, paddingVertical: 4, backgroundColor: isDark ? '#2b2352' : '#e9edf8', maxWidth: '100%' },
  hostTxt: { color: D.sub, fontSize: 12.5, lineHeight: 18, fontFamily: FONT.numSemi },
  go: { marginHorizontal: 11, marginBottom: 11, height: 40, borderRadius: 99, overflow: 'hidden', flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 9, borderWidth: isDark ? 1 : 0, borderColor: '#7f8dff' },
  goTxt: { color: '#fff', fontSize: 14, lineHeight: 21, fontWeight: '800' },
  more: { position: 'absolute', top: 9, left: 10, width: 34, height: 28, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: isDark ? '#ffffff1f' : '#ffffffb8', borderWidth: 1, borderColor: isDark ? '#ffffff33' : '#ffffff' },

  nav: { position: 'absolute', left: 12, right: 12, height: 64, borderRadius: 24, flexDirection: 'row-reverse', alignItems: 'center', borderWidth: 1.2, borderColor: isDark ? '#4a3f9c' : '#ffffff', shadowColor: isDark ? '#6a3cff' : '#2456b8', shadowOpacity: isDark ? 0.45 : 0.22, shadowRadius: 14, shadowOffset: { width: 0, height: 4 }, elevation: 10, backgroundColor: isDark ? '#0c1434' : '#ffffff' },
  navIt: { flex: 1, minWidth: 0, height: 60, alignItems: 'center', justifyContent: 'center', gap: 2 },
  navTxt: { color: D.text, fontSize: 11, lineHeight: 16, fontWeight: '700' },
  navHome: { width: 68, height: 68, borderRadius: 34, marginTop: -18, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: isDark ? '#a777ff' : '#ffffff' },
});
