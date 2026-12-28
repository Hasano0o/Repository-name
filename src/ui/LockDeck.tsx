/**
 * «تثبيت الترددات» و«النطاقات النشطة» — تصميم حسن ٢٨ ديسمبر ٢٠٢٦ (٤ صور: ليلي ونهاري). عرض بس، المنطق في الشاشات و BandPicker.
 * الترويسة كحلية في الوضعين. الرسمات (lock-* و bands-top-*) مقصوصة من صوره بدون كتابة.
 */
import { ReactElement, ReactNode, useState } from 'react';
import { Image, ScrollView as RNScroll, useWindowDimensions, View as RNView, type RefreshControlProps } from 'react-native';
import { router, Href, useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import { View, Text, Pressable } from '../i18n/rn';
import { sheet } from '../i18n';
import { Icon, IconName } from './Icon';
import { D, G2, ltr } from './deck';
import { TowerIcon } from './ReadingsHero';
import { FONT } from './fonts';
import { isDark } from './theme';

export const L = isDark
  ? {
      page: ['#030a26', '#050d33', '#030a26'] as [string, string, string], top: ['#050d3a', '#050d3a00'] as G2,
      panel: ['#0b1a4c', '#071036'] as G2, line: '#24407f', lineV: '#7a3fe0', on: '#25c9ff', onBg: ['#0c3a78', '#082457'] as G2,
      text: '#ffffff', sub: '#c3cdf0', muted: '#8f9dcb', off: '#46507a', green: '#2fe36f', bar0: '#2c3966',
      strip: ['#0b1a4c', '#0a1540'] as G2, stripLine: '#24407f',
    }
  : {
      page: ['#dbe8fe', '#e8f0ff', '#dfe9fe'] as [string, string, string], top: ['#0a1a6e', '#3f74e600'] as G2,
      panel: ['#ffffff', '#f1f5ff'] as G2, line: '#ffffff', lineV: '#ffffff', on: '#27cf8b', onBg: ['#e6fbf4', '#d3f5ee'] as G2,
      text: '#0b1259', sub: '#3a4380', muted: '#6670a3', off: '#aab4d6', green: '#12a34a', bar0: '#b9c3de',
      strip: ['#6f9cff', '#5f86f5'] as G2, stripLine: '#8db1ff',
    };
/** ألوان نوع التردد: شائع · تغطية · سرعة */
export const KIND_TONE: Record<'mid' | 'far' | 'fast', { chip: string; fg: string; pill: string; line: string }> = isDark
  ? {
      mid: { chip: '#1f7bf5', fg: '#a9d4ff', pill: '#0c3263', line: '#2a6cc0' },
      far: { chip: '#0db488', fg: '#7df0c0', pill: '#0a3f3a', line: '#1f8a6c' },
      fast: { chip: '#8a3df0', fg: '#d9b8ff', pill: '#33186c', line: '#7440c8' },
    }
  : {
      mid: { chip: '#1667ea', fg: '#1a5fd6', pill: '#d6e6ff', line: '#d6e6ff' },
      far: { chip: '#07876f', fg: '#0a7a62', pill: '#cdf3e8', line: '#cdf3e8' },
      fast: { chip: '#7434e0', fg: '#7030d8', pill: '#e8dcff', line: '#e8dcff' },
    };
const ART = isDark
  ? { lock: require('../../assets/images/lock-top-dark.webp'), bands: require('../../assets/images/bands-top-dark.webp'), hero: require('../../assets/images/lock-hero-dark.webp'), target: require('../../assets/images/lock-target-dark.webp') }
  : { lock: require('../../assets/images/lock-top-light.webp'), bands: require('../../assets/images/bands-top-light.webp'), hero: require('../../assets/images/lock-hero-light.webp'), target: require('../../assets/images/lock-target-light.webp') };
const press = { opacity: 0.85, transform: [{ scale: 0.985 }] };

const P = {
  rocket: 'M13.5 4.5c2.6-2 5.2-2.3 7-2-.0 1.900-.2 4.500-2.200 7l-6 6.200-4-4zM8.300 11.700l-3.800.4L7 8.600l3.300-.7M12.300 15.700l-.4 3.800 3.500-2.500.7-3.300M4 20c.3-2 1-3.500 2.800-3.700.7.700.8 1 .9 1.700C7.300 19.600 6 19.800 4 20zM15.500 8.500h.01',
  cycle: 'M5 9a7.500 7.500 0 0 1 13-1.500M19 4v4h-4M19 15a7.500 7.500 0 0 1-13 1.500M5 20v-4h4',
  flask: 'M9 3h6M10 3v6L4.800 18.200A1.900 1.900 0 0 0 6.500 21h11a1.900 1.900 0 0 0 1.700-2.800L14 9V3M7.500 15h9',
  shield: 'M12 2.500l8 3v6c0 5-3.400 8.300-8 10-4.600-1.700-8-5-8-10v-6zM8.500 12l2.500 2.500 4.500-5',
  pulse: 'M2 12h4l2-5 3.500 11 3-14 2.500 8h5',
  arrow: 'M4 12h15M13 6l6 6-6 6',
  list: 'M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01',
};
export type GlyphName = keyof typeof P;
export const Glyph = ({ n, color, size = 22, w = 1.9 }: { n: GlyphName; color: string; size?: number; w?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24"><Path d={P[n]} stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
);
export function SigBars({ on, size = 20, color = L.green }: { on: number; size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 22 22">
      {[6, 10, 14.5, 19].map((v, i) => <Rect key={i} x={1 + i * 5.3} y={21 - v} width={4.1} height={v} rx={1.4} fill={i < on ? color : L.bar0} />)}
    </Svg>
  );
}
export function Switch({ on, small }: { on: boolean; small?: boolean }) {
  return (
    <RNView style={{ width: small ? 32 : 38, height: small ? 20 : 22, borderRadius: 11, padding: 2.5, flexDirection: 'row', justifyContent: on ? 'flex-end' : 'flex-start', backgroundColor: on ? '#1a8cff' : L.off }}>
      <RNView style={{ width: small ? 15 : 17, height: small ? 15 : 17, borderRadius: 9, backgroundColor: '#fff' }} />
    </RNView>
  );
}

/** الصفحة: الترويسة والبرج والخلفية */
export function LockPage({ title, sub, icon, art, children, refreshControl }: {
  title: string; sub: string; icon: IconName; art: 'lock' | 'bands'; children: ReactNode; refreshControl?: ReactElement<RefreshControlProps>;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const focused = useIsFocused();
  const [past, setPast] = useState(false);
  const w = Math.min(130, width * 0.31);
  const h = w * (art === 'lock' ? 142 / 249 : 187 / 314);
  return (
    <LinearGradient colors={L.page} style={{ flex: 1 }}>
      {focused && (isDark || !past) && <StatusBar style="light" />}
      <RNScroll
        contentContainerStyle={{ paddingBottom: insets.bottom + 36 }} showsVerticalScrollIndicator={false} refreshControl={refreshControl}
        scrollEventThrottle={64} onScroll={e => { const p = e.nativeEvent.contentOffset.y > 60; if (p !== past) setPast(p); }}
      >
        <LinearGradient colors={L.top} locations={[0.25, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: insets.top + 175 }} />
        <Image source={ART[art]} resizeMode="stretch" style={{ position: 'absolute', right: 0, top: Math.max(0, insets.top - 14), width: w, height: h }} />
        <RNView style={[F.head, { paddingTop: insets.top + 8 }]}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/' as Href))} hitSlop={8} accessibilityRole="button" accessibilityLabel="رجوع"
            style={({ pressed }) => [s.back, pressed && press]}>
            <Icon name="back" size={19} color="#fff" stroke={3} />
          </Pressable>
          <RNView style={{ flex: 1, minWidth: 0, alignItems: 'center' }}>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}>
              <Text style={s.title} numberOfLines={1} accessibilityRole="header">{title}</Text>
              {art === 'bands' ? <TowerIcon size={25} color="#8fd0ff" /> : <Icon name={icon} size={22} color={isDark ? '#38c8ff' : '#a9d0ff'} stroke={2.2} />}
            </View>
            <Text style={s.titleSub} numberOfLines={2}>{sub}</Text>
          </RNView>
          <RNView style={{ width: w - 34 }} />
        </RNView>
        <View style={s.body}>{children}</View>
      </RNScroll>
    </LinearGradient>
  );
}

export function Panel({ children, style, line, colors }: { children: ReactNode; style?: any; line?: string; colors?: G2 }) {
  return (
    <LinearGradient colors={colors ?? L.panel} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={[s.panel, { borderColor: line ?? L.line }, style]}>{children}</LinearGradient>
  );
}

// ═══ ١) بطاقة الراوتر — كحلية في الوضعين ═══
export interface ComboPart { tech: 'LTE' | 'NR'; band: number; mhz: number; share: number; main?: boolean }
export function LockHero({ verdict, speed, mode, parts, five }: { verdict: string; speed: number | null; mode: string; parts: ComboPart[]; five: boolean }) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  const ih = box.h, iw = Math.min(ih * (isDark ? 258 / 220 : 252 / 221), box.w * 0.34), tight = box.w > 0 && box.w < 335;
  const at = isDark ? [0.5, 0.468, 0.262, 0.2] : [0.512, 0.478, 0.242, 0.184];
  return (
    <LinearGradient colors={isDark ? ['#081a5c', '#060f3a'] : ['#0d2590', '#08135c']} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={s.hero}
      onLayout={e => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {iw > 0 && (
        <RNView pointerEvents="none" style={{ position: 'absolute', left: 0, bottom: 0, width: iw, height: ih }}>
          <Image source={ART.hero} resizeMode="cover" style={{ width: iw, height: ih }} />
          {!five && (
            <RNView style={{ position: 'absolute', left: at[0] * iw, top: at[1] * ih, width: at[2] * iw, height: at[3] * ih, borderRadius: 9, backgroundColor: '#1b2a86', borderWidth: 1, borderColor: '#8fb4ff', alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#fff', fontSize: 11, lineHeight: 14, fontFamily: FONT.num }} maxFontSizeMultiplier={1}>4G</Text>
            </RNView>
          )}
        </RNView>
      )}
      <RNView style={{ marginLeft: iw * 0.86, gap: 8 }}>
      <View style={{ flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 8 }}>
        <LinearGradient colors={['#4a6bff', '#7a2df0']} style={s.num}><Text style={s.numT} maxFontSizeMultiplier={1}>1</Text></LinearGradient>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.heroT}>ترددات الراوتر</Text>
          <Text style={s.heroS}>{verdict}</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row-reverse', gap: 6 }}>
        <LinearGradient colors={['#7a35ea', '#3d1894']} style={[s.heroBox, { flex: 1.4, borderColor: '#a870ff' }]}>
          {!tight && <Glyph n="rocket" color="#e9c8ff" size={21} w={1.8} />}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.heroK} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>سرعة متوقعة</Text>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'baseline', gap: 4 }}>
              <Text style={s.heroN}>{speed ?? '—'}</Text>
              <Text style={s.heroK} numberOfLines={1}>ميغابت/ث</Text>
            </View>
          </View>
        </LinearGradient>
        <LinearGradient colors={['#073a4a', '#062a44']} style={[s.heroBox, { flex: 1, borderColor: '#17726c' }]}>
          {!tight && <Glyph n="cycle" color="#38e08a" size={18} w={2.2} />}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.heroK} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>الوضع الحالي</Text>
            <Text style={s.heroM} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{mode}</Text>
          </View>
        </LinearGradient>
      </View>
      {/* كل جزء = نصيب تردد من السرعة المتوقعة، بنفس لون مربعه تحت */}
      <View style={s.bar} accessibilityLabel="نصيب كل تردد من السرعة المتوقعة">
        {parts.map(x => <RNView key={x.tech + x.band} style={{ flex: Math.max(6, Math.round(x.share * 100)), backgroundColor: x.main ? '#ffc83d' : x.tech === 'NR' ? '#b65cff' : '#4fc3ff' }} />)}
      </View>
      </RNView>
    </LinearGradient>
  );
}
export function TopBands({ parts }: { parts: ComboPart[] }) {
  if (!parts.length) return null;
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.mid}>أبرز الترددات المتاحة</Text>
      <LinearGradient colors={L.strip} style={s.strip}>
        {parts.map(x => (
          <LinearGradient key={x.tech + x.band} colors={x.main ? (isDark ? ['#101b47', '#0a1233'] : ['#1a48c8', '#0b2488']) : x.tech === 'NR' ? ['#5a24b8', '#2f1277'] : ['#1a3fae', '#0d2270']}
            style={[s.top, { borderColor: x.main ? '#ffc83d' : x.tech === 'NR' ? '#9a5bff' : '#3d7bff' }]}>
            {x.main && <Text style={s.topStar} maxFontSizeMultiplier={1}>⭐</Text>}
            <Text style={s.topN} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{ltr(`${x.mhz || x.band} MHz`)}</Text>
            <Text style={s.topS} numberOfLines={1}>{ltr(`${x.tech === 'NR' ? 'n' : 'B'}${x.band} • ${x.tech === 'NR' ? '5G' : '4G'}`)}</Text>
          </LinearGradient>
        ))}
      </LinearGradient>
    </View>
  );
}
export function InfoPills({ text, ask, onAsk }: { text: string; ask: string; onAsk: () => void }) {
  return (
    <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
      <Panel style={[s.pill, { flex: 1.12 }]}>
        <RNView style={s.tick}><Icon name="check" size={12} color="#fff" stroke={3.4} /></RNView>
        <Text style={s.pillT} numberOfLines={2}>{text}</Text>
      </Panel>
      <Pressable onPress={onAsk} accessibilityRole="button" style={({ pressed }) => [{ flex: 1 }, pressed && press]}>
        <Panel style={s.pill}>
          <Svg width={17} height={17} viewBox="0 0 24 24"><Path d="M12 2.500a9.500 9.500 0 1 0 0 19 9.500 9.500 0 0 0 0-19zM12 11v5.500M12 7.400v.1" stroke={D.blue} strokeWidth={2.200} strokeLinecap="round" fill="none" /></Svg>
          <Text style={s.pillT} numberOfLines={2}>{ask}</Text>
        </Panel>
      </Pressable>
    </View>
  );
}
export type LockTab = 'all' | 'LTE' | 'NR';
export function LockTabs({ value, onChange }: { value: LockTab; onChange: (t: LockTab) => void }) {
  const T: { k: LockTab; t: string; i: IconName }[] = [{ k: 'all', t: 'الكل', i: 'grid' }, { k: 'LTE', t: '4G', i: 'tower' }, { k: 'NR', t: '5G', i: 'wifi' }];
  return (
    <Panel style={s.tabs}>
      {T.map(x => {
        const on = x.k === value;
        return (
          <Pressable key={x.k} onPress={() => onChange(x.k)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={({ pressed }) => [s.tab, pressed && press]}>
            {on && <LinearGradient colors={isDark ? ['#18a5ff', '#5a35f0'] : ['#1a78ff', '#0a4be0']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.tabOn} />}
            <RNView><Icon name={x.i} size={18} color={on ? '#fff' : x.k === 'NR' ? D.violet : L.sub} stroke={2.1} /></RNView>
            <Text style={[s.tabT, on && { color: '#fff' }]}>{x.t}</Text>
          </Pressable>
        );
      })}
    </Panel>
  );
}
export function PickBanner({ n }: { n: number }) {
  return (
    <Panel line={isDark ? '#7a35e0' : '#fff'} colors={isDark ? ['#2a1272', '#150f4c'] : ['#e4dcff', '#cfe2ff']} style={s.pick}>
      <Image source={ART.target} style={{ width: 43, height: 40 }} resizeMode="contain" />
      <View style={{ flex: 1, minWidth: 0, alignItems: 'center', gap: 2, paddingLeft: 14 }}>
        <Text style={s.pickT} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>اختر الترددات التي تريد تثبيتها</Text>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 5 }}>
          <Text style={s.pickS}>يمكنك تثبيت حتى</Text>
          <RNView style={s.pickN}><Text style={s.pickNT}>{n}</Text></RNView>
          <Text style={s.pickS} numberOfLines={1}>تردد في نفس الوقت</Text>
        </View>
      </View>
    </Panel>
  );
}
export function GroupHead({ kind }: { kind: 'mid' | 'far' | 'fast' }) {
  const G = {
    mid: { i: 'star' as IconName, c: '#ffb81f', t: 'ترددات شائعة', h: '(موصى بها)' },
    far: { i: 'pin' as IconName, c: isDark ? '#a98bff' : '#6a35e0', t: 'ترددات تغطية', h: '(مناسبة للمناطق البعيدة)' },
    fast: { i: 'spark' as IconName, c: '#ffa51f', t: 'ترددات سرعة عالية', h: '(قد تعطي أفضل أداء)' },
  }[kind];
  return (
    <View style={s.group}>
      {kind === 'fast'
        ? <Svg width={18} height={18} viewBox="0 0 24 24"><Path d="M13.500 2L5 13.500h5.500L9 22l9.500-12.500H12.500z" fill={G.c} /></Svg>
        : <Icon name={G.i} size={18} color={G.c} stroke={2.4} />}
      <Text style={s.groupT}>{G.t}</Text>
      <Text style={s.groupH} numberOfLines={1}>{G.h}</Text>
    </View>
  );
}
export function BandTile({ mhz, code, kind, level, note, faded, role, main, on, narrow, onPress, busy, wide, children }: {
  mhz: number; code: string; kind: 'mid' | 'far' | 'fast'; level: number; /** بدل الأعمدة لما ما فيه قراءة */ note: string; faded?: boolean;
  role?: string; main?: boolean; on: boolean; narrow: boolean; onPress: () => void; busy: boolean; wide?: boolean; children?: ReactNode;
}) {
  const k = KIND_TONE[kind];
  const color = level >= 3 ? L.green : level === 2 ? '#f0a000' : '#ff5470';
  return (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="switch" accessibilityState={{ checked: on, disabled: busy }} accessibilityLabel={[`${mhz || ''} ${code}`, role, note].filter(Boolean).join(' — ')}
      style={({ pressed }) => [s.tile, { borderColor: on ? L.on : L.line }, wide && { flexBasis: '100%' }, pressed && press]}>
      <LinearGradient colors={on ? L.onBg : L.panel} style={s.tileIn}>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: narrow ? 3 : 5 }}>
          <View style={{ alignItems: 'center', gap: 4, width: narrow ? 33 : 38 }}>
            <RNView style={[s.tag, { backgroundColor: k.pill, borderColor: k.line }]}>
              <Text style={[s.tagT, { color: k.fg }]} numberOfLines={1} maxFontSizeMultiplier={1}>{!mhz ? code : mhz >= 1000 ? (mhz / 1000).toFixed(1) + 'G' : mhz}</Text>
            </RNView>
            <RNView style={faded && { opacity: 0.45 }}><SigBars on={level} color={color} size={19} /></RNView>
          </View>
          <View style={{ flex: 1, minWidth: 0, alignItems: 'center', gap: 4 }}>
            <Text style={[s.tileN, narrow && { fontSize: 15 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
              {ltr(String(mhz || code))}{!narrow && !!mhz && <Text style={s.tileU}>{' MHz'}</Text>}
            </Text>
            <View style={{ flexDirection: 'row-reverse', gap: 3 }}>
              {!!role && <RNView style={[s.chip, narrow && { paddingHorizontal: 3.5 }, { backgroundColor: main ? '#1a9bff' : isDark ? '#3a4a86' : '#7f8db8' }]}><Text style={[s.chipT, narrow && { fontSize: 9.5 }]} maxFontSizeMultiplier={1}>{role}</Text></RNView>}
              <RNView style={[s.chip, narrow && { paddingHorizontal: 3.5 }, { backgroundColor: k.chip }]}><Text style={[s.chipT, narrow && { fontSize: 9.5 }]} maxFontSizeMultiplier={1}>{code}</Text></RNView>
            </View>
          </View>
          <Switch on={on} small />
        </View>
        {level === 0 && !role && <Text style={s.tileNote} numberOfLines={1}>{note}</Text>}
        {children}
      </LinearGradient>
    </Pressable>
  );
}
export function Picked({ text, n }: { text: string; n: number }) {
  return (
    <Panel style={s.picked}>
      <Icon name="layers" size={20} color={D.violet} stroke={2.2} />
      <Text style={s.pickedT}>الترددات المختارة</Text>
      <RNView style={s.vline} />
      <Text style={[s.pickedV, { flex: 1 }]} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7}>{text}</Text>
      {n > 0 && <RNView style={s.vline} />}
      {n > 0 && <Icon name="check" size={16} color={L.green} stroke={3} />}
      {n > 0 && <Text style={[s.pickedT, isDark && { color: L.green }]}>{`${n} محدد`}</Text>}
    </Panel>
  );
}
export function LockButton({ text, icon, onPress, off }: { text: string; icon: IconName; onPress: () => void; off: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={off} accessibilityRole="button" accessibilityState={{ disabled: off }} style={({ pressed }) => [s.cta, off && { opacity: 0.45 }, pressed && press]}>
      <LinearGradient colors={isDark ? ['#c05cff', '#5a22e0', '#1687ff'] : ['#9a5bfa', '#5a35e0', '#1b6cf5']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.ctaIn}>
        <Icon name={icon} size={20} color="#fff" stroke={2.3} />
        <Text style={s.ctaT}>{text}</Text>
      </LinearGradient>
    </Pressable>
  );
}
export interface ActItem { key: string; glyph?: GlyphName; icon?: IconName; title: string; sub: string; on: boolean; onPress: () => void }
export function ActCards({ items }: { items: ActItem[] }) {
  return (
    <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
      {items.map((x, i) => {
        const c = i === 1 ? (isDark ? '#35b8ff' : '#1a6ff0') : isDark ? '#b974ff' : '#6d35e0';
        return (
          <Pressable key={x.key} onPress={x.onPress} accessibilityRole="button" accessibilityState={{ expanded: x.on }} style={({ pressed }) => [{ flex: 1, minWidth: 0 }, pressed && press]}>
            <Panel line={x.on ? L.on : isDark ? '#4a35a0' : '#fff'} style={s.act}>
              {x.glyph ? <Glyph n={x.glyph} color={c} size={27} /> : <Icon name={x.icon!} size={27} color={c} stroke={1.9} />}
              <Text style={s.actT} numberOfLines={2}>{x.title}</Text>
              <Text style={s.actS} numberOfLines={4}>{x.sub}</Text>
              <RNView style={{ flex: 1 }} />
              <RNView style={[s.actGo, { backgroundColor: isDark ? c + '55' : 'transparent', transform: [{ rotate: x.on ? '-90deg' : '0deg' }] }]}><Glyph n="arrow" color={isDark ? '#fff' : c} size={15} w={2.8} /></RNView>
            </Panel>
          </Pressable>
        );
      })}
    </View>
  );
}
export function WideCard({ icon, title, sub, right, onPress, children, line }: { icon: ReactNode; title: string; sub: string; right?: ReactNode; onPress?: () => void; children?: ReactNode; line?: string }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [pressed && press]}>
      <Panel line={line} style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10 }}>
          {icon}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.wideT}>{title}</Text>
            <Text style={s.wideS}>{sub}</Text>
          </View>
          {right}
        </View>
        {children}
      </Panel>
    </Pressable>
  );
}
export const RoundIcon = ({ children, bg }: { children: ReactNode; bg: string }) => (
  <RNView style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: bg }}>{children}</RNView>
);

/** ما تنقلب بالإنجليزي (مكان البرج ثابت يمين) */
const F = { head: { flexDirection: 'row' as const, alignItems: 'center' as const, paddingHorizontal: 12, gap: 6, minHeight: 76, paddingBottom: 10 } };
const s = sheet({
  body: { paddingHorizontal: 10, gap: 10, width: '100%', maxWidth: 620, alignSelf: 'center' },
  back: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0b1a55', borderWidth: 1, borderColor: '#3a58b0' },
  title: { color: '#fff', fontSize: 20, lineHeight: 31, fontWeight: '800', flexShrink: 1 },
  titleSub: { color: '#d6e0ff', fontSize: 11.5, lineHeight: 18, fontWeight: '600', textAlign: 'center' },
  panel: { borderRadius: 16, borderWidth: 1.2, padding: 11, shadowColor: isDark ? '#1d4fd0' : '#3b62b8', shadowOpacity: isDark ? 0.25 : 0.12, shadowRadius: 7, shadowOffset: { width: 0, height: isDark ? 0 : 3 }, elevation: isDark ? 0 : 2 },
  hero: { borderRadius: 18, borderWidth: 1.4, borderColor: isDark ? '#2f9cf5' : '#6fa8ff', padding: 10, gap: 8, overflow: 'hidden' },
  num: { width: 21, height: 21, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  numT: { color: '#fff', fontSize: 12, lineHeight: 16, fontFamily: FONT.num },
  heroT: { color: '#fff', fontSize: 14.5, lineHeight: 23, fontWeight: '800', textAlign: 'right' },
  heroS: { color: '#d3dcff', fontSize: 11, lineHeight: 17, fontWeight: '600', textAlign: 'right' },
  heroBox: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5, borderRadius: 11, borderWidth: 1, paddingHorizontal: 6, paddingVertical: 5, minWidth: 0 },
  heroK: { color: '#dfe5ff', fontSize: 9.5, lineHeight: 15, fontWeight: '600', textAlign: 'right', flexShrink: 1 },
  heroN: { color: '#fff', fontSize: 20, lineHeight: 26, fontFamily: FONT.num },
  heroM: { color: '#38e08a', fontSize: 14, lineHeight: 23, fontWeight: '800', textAlign: 'right' },
  bar: { height: 7, borderRadius: 4, overflow: 'hidden', flexDirection: 'row-reverse', gap: 3, backgroundColor: '#ffffff26' },
  mid: { color: L.text, fontSize: 13, lineHeight: 21, fontWeight: '800', textAlign: 'center' },
  strip: { flexDirection: 'row-reverse', gap: 7, borderRadius: 16, borderWidth: 1, borderColor: L.stripLine, padding: 6 },
  top: { flex: 1, minWidth: 0, borderRadius: 12, borderWidth: 1.3, alignItems: 'center', paddingVertical: 5, paddingHorizontal: 2 },
  topStar: { position: 'absolute', left: -4, top: -7, fontSize: 11, lineHeight: 14 },
  topN: { color: '#fff', fontSize: 13, lineHeight: 20, fontFamily: FONT.num },
  topS: { color: '#dbe4ff', fontSize: 10.5, lineHeight: 15, fontFamily: FONT.num },
  pill: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5, borderRadius: 14, paddingVertical: 7, paddingHorizontal: 7, minHeight: 36, flexGrow: 1 },
  pillT: { color: L.text, fontSize: 11, lineHeight: 17, fontWeight: '700', flexShrink: 1 },
  tick: { width: 17, height: 17, borderRadius: 5, backgroundColor: '#12b34f', alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row-reverse', padding: 3, borderRadius: 16 },
  tab: { flex: 1, height: 34, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8 },
  tabOn: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 13 },
  tabT: { color: L.text, fontSize: 14, lineHeight: 21, fontWeight: '800' },
  pick: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingVertical: 7 },
  pickT: { color: L.text, fontSize: 14.5, lineHeight: 23, fontWeight: '800' },
  pickS: { color: L.sub, fontSize: 11.5, lineHeight: 18, fontWeight: '600', flexShrink: 1 },
  pickN: { borderRadius: 6, backgroundColor: '#7a35ea', paddingHorizontal: 6, paddingVertical: 1 },
  pickNT: { color: '#fff', fontSize: 11.5, lineHeight: 16, fontFamily: FONT.num },
  group: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, paddingHorizontal: 4 },
  groupT: { color: L.text, fontSize: 12.5, lineHeight: 20, fontWeight: '800' },
  groupH: { color: L.sub, fontSize: 11.5, lineHeight: 19, fontWeight: '600', flexShrink: 1 },
  tile: { flexBasis: '46%', flexGrow: 1, minWidth: 0, borderRadius: 15, borderWidth: 1.4, shadowColor: '#3b62b8', shadowOpacity: isDark ? 0 : 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: isDark ? 0 : 2, backgroundColor: L.panel[1] },
  tileIn: { borderRadius: 13.5, paddingVertical: 8, paddingHorizontal: 7, gap: 5 },
  tileN: { color: L.text, fontSize: 16, lineHeight: 22, fontFamily: FONT.num },
  tileU: { fontSize: 9.5 },
  tileNote: { color: L.muted, fontSize: 10, lineHeight: 15, fontWeight: '600', textAlign: 'center' },
  tag: { borderRadius: 9, borderWidth: 1, paddingHorizontal: 1, alignSelf: 'stretch', alignItems: 'center' },
  tagT: { fontSize: 10.5, lineHeight: 15, fontFamily: FONT.num },
  chip: { borderRadius: 6, paddingHorizontal: 6 },
  chipT: { color: '#fff', fontSize: 10.5, lineHeight: 17, fontWeight: '800' },
  picked: { flexDirection: 'row-reverse', alignItems: 'center', gap: 7, paddingVertical: 8 },
  pickedT: { color: L.text, fontSize: 12, lineHeight: 19, fontWeight: '800' },
  pickedV: { color: L.text, fontSize: 12.5, lineHeight: 19, fontWeight: '700', textAlign: 'center' },
  vline: { width: 1, height: 16, backgroundColor: isDark ? '#2c4a90' : '#a9bbe6' },
  cta: { borderRadius: 19, shadowColor: '#5a35f0', shadowOpacity: 0.4, shadowRadius: 9, shadowOffset: { width: 0, height: 3 }, elevation: 3, backgroundColor: '#5a35e0' },
  ctaIn: { borderRadius: 19, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 9, minHeight: 46 },
  ctaT: { color: '#fff', fontSize: 16, lineHeight: 25, fontWeight: '800' },
  act: { alignItems: 'center', gap: 3, paddingHorizontal: 5, paddingVertical: 9, flexGrow: 1 },
  actT: { color: L.text, fontSize: 12, lineHeight: 19, fontWeight: '800', textAlign: 'center' },
  actS: { color: L.sub, fontSize: 9.8, lineHeight: 15, fontWeight: '600', textAlign: 'center' },
  actGo: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 3 },
  wideT: { color: L.text, fontSize: 14, lineHeight: 22, fontWeight: '800', textAlign: 'right' },
  wideS: { color: L.sub, fontSize: 11.3, lineHeight: 18, fontWeight: '600', textAlign: 'right' },
});
