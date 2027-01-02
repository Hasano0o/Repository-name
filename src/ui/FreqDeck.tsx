/**
 * قطع صفحة «تغيير الترددات» (app/combo) — من تصميم حسن ٢٧ ديسمبر ٢٠٢٦، بوضعين: ليلي متوهّج ونهاري فاتح.
 * الصور: assets/images/freq-* (رسمة كل قسم شفافة، و‎-w بيضاء للنهاري فوق لوح ملوّن).
 */
import { ReactNode } from 'react';
import { Image, StyleSheet, useWindowDimensions, View as RNView } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, LinearGradient as SvgGrad, Path, Polygon, Stop } from 'react-native-svg';
import { View, Text, Pressable } from '../i18n/rn';
import { EN_MODE, sheet } from '../i18n';
import { isDark } from './theme';
import { FONT } from './fonts';
import { Icon, IconName } from './Icon';

type G2 = [string, string];
/** ألوان الصفحة — كلها هنا عشان الوضعين يتعدلون من مكان واحد */
export const F = isDark
  ? {
      page: ['#060a1a', '#0a1030'] as G2, text: '#ffffff', sub: '#b4bedb', faint: '#8d99bd',
      card: ['#1a2444', '#0e152c'] as G2, tile: ['#263052', '#182039'] as G2, tileLine: '#3b4670',
      on: ['#4b2a9c', '#2a1a60'] as G2, onLine: '#b584ff', onText: '#ffffff', onSub: '#d5c8f7',
      check: '#d6a4ff', checkMark: '#3a1a78', box: '#7f8bb5',
      bar: '#10172f', barLine: '#2b3763', link: '#a9b8ff',
      round: 'rgba(20,26,56,0.82)', roundLine: '#3a4474',
      ghost: ['#18213f', '#10172f'] as G2, ghostLine: '#6a78ab',
      good: '#5dee74', mid: '#ffcf5a', bad: '#ff8b7a', warn: '#ffb45e',
    }
  : {
      page: ['#f1f3fd', '#e5e9f8'] as G2, text: '#1c2450', sub: '#5b6590', faint: '#6c76a0',
      card: ['#ffffff', '#f8f9ff'] as G2, tile: ['#f7f8fe', '#eef1fb'] as G2, tileLine: '#d3daee',
      on: ['#f0e7ff', '#e0d2ff'] as G2, onLine: '#8448f5', onText: '#3b1a86', onSub: '#6541b3',
      check: '#7a3cf0', checkMark: '#ffffff', box: '#a3aeca',
      bar: '#ffffff', barLine: '#d3daee', link: '#4a3bd6',
      round: 'rgba(255,255,255,0.88)', roundLine: '#d0d6ec',
      ghost: ['#ffffff', '#f3f5fd'] as G2, ghostLine: '#b9c2de',
      good: '#0b8a4b', mid: '#a86a00', bad: '#cc2f1f', warn: '#b45309',
    };
const VIOLET: G2 = isDark ? ['#9a5bff', '#5433f0'] : ['#9355f7', '#5b3df0'];
const SOLID_ON: G2 = isDark ? ['#7a3cee', '#4a25b8'] : VIOLET;

export type FreqTone = 'g4' | 'g4p' | 'g5';
const TONE: Record<FreqTone, { line: string; from: string; mid: string; to: string; art: any }> = isDark
  ? {
      g4: { line: '#3f6fb8', from: '#061233', mid: '#0a2552', to: '#1f6fd0', art: require('../../assets/images/freq-art-4g.webp') },
      g4p: { line: '#7b5cc4', from: '#140d38', mid: '#221655', to: '#3568e0', art: require('../../assets/images/freq-art-4gp.webp') },
      g5: { line: '#8656cf', from: '#160b3c', mid: '#2b145e', to: '#8436dd', art: require('../../assets/images/freq-art-5g.webp') },
    }
  : {
      g4: { line: '#bcd0f8', from: '#1d56d8', mid: '#2f74f0', to: '#63a8ff', art: require('../../assets/images/freq-art-4g-w.webp') },
      g4p: { line: '#cfc6fa', from: '#5836d8', mid: '#6a55ee', to: '#6f9cff', art: require('../../assets/images/freq-art-4gp-w.webp') },
      g5: { line: '#dcc6fb', from: '#6a28d6', mid: '#8a44ee', to: '#c07bff', art: require('../../assets/images/freq-art-5g-w.webp') },
    };
const HERO = isDark ? require('../../assets/images/freq-hero-dark.jpg') : require('../../assets/images/freq-hero-light.jpg');

/** قوة الإشارة — نفس حدود باقي التطبيق */
export const freqSigColor = (v: number) => (v >= -85 ? F.good : v >= -100 ? F.mid : F.bad);
export const useNarrow = () => useWindowDimensions().width < 370;

/** الترويسة: الصورة تمتد ورا شريط الجوال، والرجوع يسار والمعلومات يمين (مثل التصميم، بالعربي والإنجليزي) */
export function FreqHero({ top, onBack, onInfo }: { top: number; onBack: () => void; onInfo?: () => void }) {
  const { width } = useWindowDimensions();
  const tight = width < 370;
  // البرج يسار العنوان مثل التصميم — الصورة أعرض من الشاشة ومثبتة من تحت (فوقها سما بس، تغطي شريط الجوال)
  const H = top + 88;
  const iw = Math.max(width * 1.45, (H * 1024) / 300, width + 60);
  return (
    <RNView style={{ height: H, overflow: 'hidden' }}>
      <Image source={HERO} resizeMode="stretch" style={{ position: 'absolute', bottom: 0, left: Math.min(0, Math.max(width - iw, (tight ? 82 : 92) - iw * 0.269)), width: iw, height: (iw * 300) / 1024 }} />
      <LinearGradient colors={[F.page[0] + '00', F.page[0]]} style={h.fade} />
      <RNView style={[h.row, { paddingTop: top + 8 }]}>
        <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="رجوع" hitSlop={8} style={({ pressed }) => [h.round, pressed && h.press]}>
          <Svg width={20} height={20} viewBox="0 0 24 24"><Path d="M20 12H5M11 5l-7 7 7 7" stroke={F.text} strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
        </Pressable>
        <RNView style={{ flex: 1, alignItems: 'center', gap: 1, paddingLeft: tight ? 46 : 62 }}>
          <Text style={h.title} numberOfLines={1} adjustsFontSizeToFit accessibilityRole="header">تغيير الترددات</Text>
          <Text style={h.sub} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.85}>اختر الترددات المناسبة لتحسين الإشارة والسرعة</Text>
        </RNView>
        {onInfo ? (
          <Pressable onPress={onInfo} accessibilityRole="button" accessibilityLabel="معلومات" hitSlop={8} style={({ pressed }) => [h.round, pressed && h.press]}>
            <InfoIcon size={20} color={F.text} />
          </Pressable>
        ) : <RNView style={{ width: 40 }} />}
      </RNView>
    </RNView>
  );
}

function InfoIcon({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19zM12 11v5.5M12 7.4v.1" stroke={color} strokeWidth={2.1} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

export type FreqTab = 'all' | 'lte' | 'nr';
const TABS: { k: FreqTab; t: string; i: IconName }[] = [
  { k: 'all', t: 'كل الترددات', i: 'layers' }, { k: 'lte', t: '4G فقط', i: 'bands' }, { k: 'nr', t: '5G فقط', i: 'tower' },
];
/** فلتر عرض بس — ما يغيّر شي في الراوتر */
export function FreqTabs({ value, onChange }: { value: FreqTab; onChange: (t: FreqTab) => void }) {
  return (
    <View style={s.tabs}>
      {TABS.map(x => {
        const on = value === x.k;
        return (
          <Pressable key={x.k} onPress={() => onChange(x.k)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={s.tab}>
            {on && <LinearGradient colors={VIOLET} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={s.tabOn} />}
            <View><Icon name={x.i} size={16} color={on ? '#fff' : F.sub} stroke={2.2} /></View>
            <Text style={[s.tabTxt, on && { color: '#fff' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{x.t}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** اللوح الملوّن المايل + رسمته */
function Panel({ tone, w }: { tone: FreqTone; w: number }) {
  const t = TONE[tone];
  return (
    <View style={[s.panel, { width: w }]} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none"
        style={[StyleSheet.absoluteFill, EN_MODE && { transform: [{ rotateY: '180deg' }] }]}>
        <Defs>
          <SvgGrad id={'p' + tone} x1="0" y1="0.75" x2="1" y2="0">
            <Stop offset="0" stopColor={t.from} /><Stop offset="0.6" stopColor={t.mid} /><Stop offset="1" stopColor={t.to} />
          </SvgGrad>
        </Defs>
        <Polygon points="0,0 100,0 68,100 0,100" fill={`url(#p${tone})`} />
        <Polygon points="98.6,0 100,0 68,100 66.6,100" fill={t.to} opacity={0.9} />
      </Svg>
      <Image source={t.art} resizeMode="contain" style={{ width: w * 1.08, height: w * 1.36, transform: [{ translateX: EN_MODE ? 7 : 0 }] }} />
    </View>
  );
}

export function FreqSection({ tone, title, icon, sub, children }: {
  tone: FreqTone; title: string; icon: 'star' | 'layers' | 'bolt'; sub: string; children: ReactNode;
}) {
  const w = useNarrow() ? 54 : 82;
  return (
    <LinearGradient colors={F.card} style={[s.card, { borderColor: TONE[tone].line }]}>
      <Panel tone={tone} w={w} />
      <View style={[s.body, { paddingLeft: w + 2 }]}>
        <View style={s.head}>
          {icon === 'layers'
            ? <Icon name="layers" size={18} color={isDark ? '#cdb0ff' : '#7a3cf0'} stroke={2.2} />
            : (
              <Svg width={18} height={18} viewBox="0 0 24 24">
                <Path fill="#fdb528" stroke="#fdb528" strokeWidth={1.5} strokeLinejoin="round"
                  d={icon === 'star' ? 'M12 2.6l2.9 6 6.5.9-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.1 1.1-6.5L2.6 9.5l6.5-.9z' : 'M13.5 2L4.5 13.5h6L9.5 22l10-12.5h-6.5z'} />
              </Svg>
            )}
          {/* بدون adjustsFontSizeToFit: الآيفون صغّر «2. الثانوي (4G)» لين ما ينقرا (صورة حسن ٢ يناير) */}
          <Text style={s.title} numberOfLines={2}>{title}</Text>
        </View>
        <Text style={s.sub}>{sub}</Text>
        {children}
      </View>
    </LinearGradient>
  );
}

/** شبكة ٣ أعمدة — نكمّل الصف الأخير بفراغات عشان المربعات تبقى بنفس العرض */
export function FreqGrid({ n, cols = 3, children }: { n: number; cols?: number; children: ReactNode }) {
  const pad = (cols - (n % cols)) % cols;
  return (
    <View style={s.grid}>
      {children}
      {Array.from({ length: pad }, (_, i) => <View key={'pad' + i} style={{ flexBasis: cols === 3 ? '30%' : '46%', flexGrow: 1 }} />)}
    </View>
  );
}

export function FreqTile({ label, sub, sig, on, onPress, busy, solid, wide, cols = 3, radio }: {
  label: string; sub?: string; sig?: number; on: boolean; onPress: () => void; busy?: boolean;
  /** «أي 5G» / «أي ثانوي»: لون أقوى */ solid?: boolean; /** سطر كامل */ wide?: boolean; cols?: number; radio?: boolean;
}) {
  const tight = useNarrow() && cols === 3 && !wide;
  const strong = on && solid;
  const col = strong ? '#fff' : on ? F.onText : F.text;
  return (
    <Pressable
      onPress={onPress} disabled={busy}
      accessibilityRole={radio ? 'radio' : 'checkbox'} accessibilityState={{ checked: on, disabled: !!busy }}
      style={({ pressed }) => [
        s.tile, { flexBasis: wide ? '100%' : cols === 3 ? '30%' : '46%' }, wide && { minHeight: 40 },
        on && { borderColor: F.onLine, borderWidth: 1.5 }, busy && { opacity: 0.45 }, pressed && { opacity: 0.8 },
      ]}
    >
      <LinearGradient colors={strong ? SOLID_ON : on ? F.on : F.tile} style={s.fill} />
      <View style={[s.box, tight && { width: 13, height: 13 }, on && { backgroundColor: strong && !isDark ? '#fff' : F.check, borderColor: strong && !isDark ? '#fff' : F.check }]}>
        {on && (
          <Svg width={11} height={11} viewBox="0 0 24 24">
            <Path d="M4 12.5l5.5 5.5L20 6.5" stroke={strong && !isDark ? '#7a3cf0' : F.checkMark} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </Svg>
        )}
      </View>
      <View style={wide ? s.wide : s.mid}>
        <Text style={[s.name, { color: col }, tight && { fontSize: 12.5 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{label}</Text>
        {!!sub && <Text style={[s.freq, /[؀-ۿ]/.test(sub) && s.rtl, wide && { fontSize: 11.5 }, tight && { fontSize: 9 }, on && { color: strong ? '#efe6ff' : F.onSub }]} numberOfLines={cols === 2 ? 2 : 1} adjustsFontSizeToFit minimumFontScale={0.75}>{sub}</Text>}
        {sig !== undefined && <Text style={[s.sig, { color: freqSigColor(sig) }, tight && { fontSize: 9 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{sig} dBm</Text>}
      </View>
    </Pressable>
  );
}

/** «معروض ترددات stc فقط | اعرض كل ترددات الراوتر (+10)» */
export function FreqFilterPill({ info, action, onPress }: { info: string; action: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" style={({ pressed }) => [s.pill, pressed && { opacity: 0.8 }]}>
      <InfoIcon size={16} color={F.sub} />
      <Text style={s.pillTxt}>{info}</Text>
      <View style={s.pillSep} />
      <Text style={[s.pillTxt, { color: F.link, fontWeight: '700' }]}>{action}</Text>
    </Pressable>
  );
}

export function FreqApply({ text, ready, busy, onPress }: { text: string; ready: boolean; busy: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button" style={({ pressed }) => [s.cta, (busy || !ready) && { opacity: 0.55 }, pressed && { opacity: 0.85 }]}>
      <LinearGradient colors={VIOLET} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.fill} />
      <View><Icon name="bands" size={20} color="#fff" stroke={2.8} /></View>
      <Text style={s.ctaTxt}>{text}</Text>
      {ready && <View><Icon name="check" size={18} color="#fff" stroke={2.8} /></View>}
    </Pressable>
  );
}

export function FreqReset({ busy, onPress }: { busy: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button"
      style={({ pressed }) => [s.cta, { minHeight: 50, borderWidth: 1.2, borderColor: F.ghostLine }, busy && { opacity: 0.45 }, pressed && { opacity: 0.8 }]}>
      <LinearGradient colors={F.ghost} style={s.fill} />
      <Text style={[s.ctaTxt, { color: F.text, fontSize: 14.5 }]}>رجوع للتلقائي (فك كل الأقفال)</Text>
      <View><Icon name="refresh" size={18} color={F.text} stroke={2.3} /></View>
    </Pressable>
  );
}

// الترويسة ما تنقلب بالإنجليزي (زر الرجوع يسار في اللغتين)
const h = StyleSheet.create({
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 26 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14 },
  round: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: F.round, borderWidth: 1, borderColor: F.roundLine },
  press: { opacity: 0.7 },
  title: { color: F.text, fontSize: 21, lineHeight: 32, fontWeight: '800', textAlign: 'center' },
  sub: { color: isDark ? '#d3d8f0' : '#444e7c', fontSize: 11.5, lineHeight: 18, fontWeight: '500', textAlign: 'center' },
});

const s = sheet({
  tabs: { flexDirection: 'row-reverse', backgroundColor: F.bar, borderWidth: 1, borderColor: F.barLine, borderRadius: 999, padding: 3 },
  tab: { flex: 1, minHeight: 44, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 6 },
  tabOn: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 999, borderWidth: 1, borderColor: isDark ? '#b48bff' : '#8448f5' },
  tabTxt: { color: F.text, fontSize: 13, fontWeight: '700', flexShrink: 1, writingDirection: 'rtl' },

  card: { borderRadius: 20, borderWidth: 1.2, overflow: 'hidden' },
  panel: { position: 'absolute', left: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  body: { paddingTop: 11, paddingBottom: 12, paddingRight: 11, gap: 6 },
  head: { flexDirection: 'row-reverse', alignItems: 'center', gap: 7 },
  title: { color: F.text, fontSize: 15.5, lineHeight: 24, fontWeight: '800', textAlign: 'right', writingDirection: 'rtl', flex: 1 },
  sub: { color: F.sub, fontSize: 11.5, lineHeight: 18, textAlign: 'right', writingDirection: 'rtl', paddingLeft: 6, marginBottom: 2 },

  grid: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6 },
  tile: {
    flexGrow: 1, minHeight: 54, flexDirection: 'row-reverse', alignItems: 'center', gap: 2, overflow: 'hidden',
    paddingVertical: 5, paddingHorizontal: 6, borderRadius: 12, borderWidth: 1, borderColor: F.tileLine,
  },
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  box: { width: 15, height: 15, borderRadius: 4.5, borderWidth: 1.5, borderColor: F.box, alignItems: 'center', justifyContent: 'center' },
  mid: { flex: 1, minWidth: 0, alignItems: 'center' },
  wide: { flex: 1, flexDirection: 'row-reverse', alignItems: 'center', gap: 6, paddingRight: 8 },
  name: { fontSize: 14, lineHeight: 19, fontWeight: '800', textAlign: 'center', writingDirection: 'rtl' },
  rtl: { writingDirection: 'rtl' }, // للعربي بس — «1800 MHz» تنقلب معه
  freq: { color: F.sub, fontSize: 9.5, lineHeight: 14, textAlign: 'center' },
  sig: { fontSize: 10, lineHeight: 14, fontFamily: FONT.numSemi, textAlign: 'center' },

  pill: {
    alignSelf: 'center', flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 8,
    minHeight: 38, paddingVertical: 7, paddingHorizontal: 14, borderRadius: 19, backgroundColor: F.bar, borderWidth: 1, borderColor: F.barLine,
  },
  pillTxt: { color: F.sub, fontSize: 11.5, lineHeight: 18, fontWeight: '500', writingDirection: 'rtl' },
  pillSep: { width: 1, height: 14, backgroundColor: F.barLine },

  cta: { minHeight: 56, borderRadius: 999, overflow: 'hidden', flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 16 },
  ctaTxt: { color: '#fff', fontSize: 16.5, lineHeight: 25, fontWeight: '800', textAlign: 'center' },
});
