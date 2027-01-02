/**
 * قطع شاشة «ولّف على كيفك» — تصميم حسن ٢ يناير ٢٠٢٧ (صورتين: ليلي ونهاري). عرض بس، المنطق في app/finder.
 * الرسمات tune-top-* و tune-router-* مقصوصة من صوره بدون كتابة.
 */
import { type ReactNode } from 'react';
import { Image, useWindowDimensions, View as RNView } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Defs, LinearGradient as SvgGrad, Path, Stop } from 'react-native-svg';
import { View, Text, Pressable } from '../i18n/rn';
import { EN_MODE, sheet } from '../i18n';
import { Icon } from './Icon';
import { isDark } from './theme';
import { Hi, Tag } from './MergeKit';

type G = [string, string, ...string[]];
export type TuneHue = 'pink' | 'blue' | 'violet' | 'green' | 'amber' | 'teal';
/** line الحد · g الخلفية (من جهة السهم لجهة الأيقونة) · box مربع الأيقونة · edge حده · hill الموجة · go السهم */
const HUE: Record<TuneHue, { line: string; g: G; box: G; edge: string; hill: string; go: string }> = isDark
  ? {
      pink: { line: '#d23f9c', g: ['#4c1750', '#2a1038', '#33133b'], box: ['#d02888', '#720d4d'], edge: '#ff5cb8', hill: '#c030a8', go: '#ff8ad0' },
      blue: { line: '#2f8fe6', g: ['#04377c', '#04193f', '#07234e'], box: ['#0a86ee', '#013c8a'], edge: '#3fb4ff', hill: '#3a58e8', go: '#d8ecff' },
      violet: { line: '#8a4cf0', g: ['#33226f', '#171040', '#231a57'], box: ['#a353f1', '#3d1b89'], edge: '#b67cff', hill: '#9a3cf0', go: '#dba6ff' },
      green: { line: '#08c792', g: ['#014e4a', '#01292f', '#013d3d'], box: ['#1fd09e', '#027a50'], edge: '#5cf5c4', hill: '#0ab88a', go: '#c8ffec' },
      amber: { line: '#b98a2c', g: ['#4a3a1c', '#1c1a30', '#2c2634'], box: ['#e0a020', '#7a4e08'], edge: '#ffd05c', hill: '#c08a20', go: '#ffe2a0' },
      teal: { line: '#1aa6b8', g: ['#0a4a5c', '#06203c', '#083448'], box: ['#16b6c8', '#065a70'], edge: '#5ce8f5', hill: '#149cb0', go: '#c4f8ff' },
    }
  : {
      pink: { line: '#f08ccb', g: ['#feebf8', '#fbd8f0', '#f8cbec'], box: ['#ea5aa5', '#c5186f'], edge: '#f7a3cf', hill: '#f29ad2', go: '#d01a72' },
      blue: { line: '#5a9ff5', g: ['#ddeafd', '#cfe1fd', '#c4dbfd'], box: ['#3f9afc', '#1257d8'], edge: '#8cc4ff', hill: '#7fb4fa', go: '#1450c8' },
      violet: { line: '#9a78ee', g: ['#eee9fd', '#e4dbfd', '#ddd3fc'], box: ['#9a6ef6', '#5c2acb'], edge: '#c3a8ff', hill: '#b99cf6', go: '#6428c8' },
      green: { line: '#62d4a6', g: ['#e6f9f3', '#dbf6ed', '#d1f3e8'], box: ['#36d098', '#038a5b'], edge: '#8ceac6', hill: '#8fdec0', go: '#0a7a4c' },
      amber: { line: '#eec07a', g: ['#fff6ea', '#ffefd8', '#ffe8c8'], box: ['#f5b040', '#c87808'], edge: '#ffd898', hill: '#f2cc90', go: '#a86000' },
      teal: { line: '#78ccd8', g: ['#e8f9fb', '#daf4f7', '#ccf0f4'], box: ['#34bccc', '#087c92'], edge: '#98e4ee', hill: '#94d8e0', go: '#087084' },
    };
const T = isDark
  ? { text: '#ffffff', sub: '#d5dcf2', group: ['#0e1733', '#070e22'] as G, groupLine: '#232f5c', hero: ['#05102c', '#06163a', '#0d2356'] as [string, string, string], heroLine: '#2c62c0', pill: '#0e1b42', pillLine: '#2a3c78', gear: '#8fb8ff', rule: ['#2a5cf000', '#3a6cff', '#b48cff'] as G, safe: ['#14205c', '#040e28', '#061435'] as G, safeLine: '#4468d8' }
  : { text: '#0b1050', sub: '#343c74', group: ['#ffffff', '#f5f8fe'] as G, groupLine: '#ffffff', hero: ['#5c9cf3', '#c4d9fc', '#d3e1fc'] as [string, string, string], heroLine: '#f4fcff', pill: '#c3d7fc', pillLine: '#c3d7fc', gear: '#1c3a9c', rule: ['#6a90e800', '#6a90e8', '#4a6cd0'] as G, safe: ['#e6effd', '#d8e6fc', '#dbe8fc'] as G, safeLine: '#b4d2fb' };

/** الراوتر دايماً يسار مثل الصورة، حتى بالإنجليزي */
const ROUTER = isDark ? require('../../assets/images/tune-router-dark.webp') : require('../../assets/images/tune-router-light.webp');

export type TuneGlyph = 'pad' | 'gauge' | 'flask' | 'play' | 'sliders' | 'mast' | 'layers';
function TGlyph({ n, size }: { n: TuneGlyph; size: number }) {
  const p = { stroke: '#fff', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {n === 'pad' && <>
        <Path d="M7.200 5.200h1.600c.7 0 .9.800 1.700.8h3c.8 0 1-.8 1.700-.8h1.600c2.200 0 3.300 1.500 3.900 4l1.500 6.300c.5 2.300-.5 3.700-2 3.700-1.300 0-2-.8-2.900-2.100-.7-1-1.300-1.500-2.300-1.500H9c-1 0-1.600.5-2.300 1.500-.9 1.300-1.600 2.100-2.900 2.100-1.500 0-2.500-1.400-2-3.700l1.500-6.300c.6-2.500 1.700-4 3.900-4z" {...p} />
        <Path d="M6.300 10.700h3.200M7.900 9.100v3.200" {...p} strokeWidth={1.5} />
        {[[16, 9.1], [14.4, 10.700], [17.600, 10.700], [16, 12.300]].map(([x, y]) => <Circle key={`${x}-${y}`} cx={x} cy={y} r={0.85} fill="#fff" />)}
      </>}
      {n === 'gauge' && <><Path d="M5.100 19.200a9.800 9.800 0 1 1 13.800 0" {...p} strokeWidth={2} /><Path d="M16.700 8.300l-3.200 5.500a1.900 1.900 0 1 1-2.100-2.100z" fill="#fff" /></>}
      {n === 'flask' && <><Path d="M8.800 3h6.400M10 3v5.800L4.900 18.300A1.900 1.900 0 0 0 6.600 21.200h10.800a1.900 1.900 0 0 0 1.700-2.900L14 8.800V3" {...p} /><Path d="M7.300 15.500h9.400l1.400 2.900c.3.700 0 1.300-.8 1.300H6.700c-.8 0-1.100-.6-.8-1.300z" fill="#fff" opacity={0.4} /><Circle cx={12} cy={13} r={0.8} fill="#fff" /></>}
      {n === 'play' && <Path d="M3 11.500L12 4l9 7.500M5.500 9.700V20h13V9.700M10.300 11.800v5l4-2.500z" {...p} />}
      {n === 'sliders' && <><Path d="M2.500 5.500h11.800M19.200 5.500h2.300M2.500 12h2.800M10.200 12h11.300M2.500 18.500h11.800M19.200 18.500h2.300" {...p} /><Circle cx={16.700} cy={5.500} r={2.300} {...p} /><Circle cx={7.700} cy={12} r={2.300} {...p} /><Circle cx={16.700} cy={18.500} r={2.300} {...p} /></>}
      {n === 'mast' && <><Circle cx={12} cy={9} r={2.400} {...p} /><Path d="M12 11.400V21.500M7.800 21.500h8.400M8 14.200a7 7 0 0 1 0-10.400M16 3.800a7 7 0 0 1 0 10.400" {...p} strokeWidth={2} /></>}
      {n === 'layers' && <><Path d="M12 2.200L2.500 7.300 12 12.400l9.500-5.100z" {...p} fill="#ffffff55" /><Path d="M2.500 12l9.500 5.100 9.500-5.100M2.500 16.700l9.500 5.100 9.500-5.100" {...p} /></>}
    </Svg>
  );
}
/** موجة خفيفة تحت جهة السهم */
function Hill({ color, id, wide }: { color: string; id: string; wide?: boolean }) {
  return (
    <RNView pointerEvents="none" style={{ position: 'absolute', bottom: 0, [EN_MODE ? 'right' : 'left']: 0, transform: [{ scaleX: EN_MODE ? -1 : 1 }] }}>
      <Svg width={wide ? 170 : 150} height={26} viewBox="0 0 150 26" preserveAspectRatio="none">
        <Defs><SvgGrad id={id} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={color} stopOpacity={isDark ? 0.42 : 0.5} /><Stop offset="1" stopColor={color} stopOpacity={0.06} /></SvgGrad></Defs>
        <Path d={wide ? 'M0 3C26-3 46 12 70 17s40-4 80 9H0z' : 'M10 26C34 20 44 5 64 5s38 17 72 21z'} fill={`url(#${id})`} />
        {isDark && <Path d={wide ? 'M0 3C26-3 46 12 70 17s40-4 80 9' : 'M10 26C34 20 44 5 64 5s38 17 72 21'} stroke={color} strokeOpacity={0.5} strokeWidth={0.8} fill="none" />}
        {!isDark && !wide && <Path d="M76 26c16-3 24-10 36-10s20 7 38 10z" fill={`url(#${id})`} />}
      </Svg>
    </RNView>
  );
}
const useSmall = () => useWindowDimensions().width < 370;
/** جهة السهم أول لون: يسار بالعربي ويمين بالإنجليزي */
const DIR = EN_MODE ? { start: { x: 1, y: 0 }, end: { x: 0, y: 0.6 } } : { start: { x: 0, y: 0 }, end: { x: 1, y: 0.6 } };

export function TuneRow({ id, hue, icon, title, sub, isNew, big, open, onPress }: {
  id: string; hue: TuneHue; icon: TuneGlyph; title: string; sub: string; isNew?: boolean; big?: boolean; /** سطر ينطوي: مفتوح؟ */ open?: boolean; onPress: () => void;
}) {
  const h = HUE[hue], fold = open !== undefined, small = useSmall();
  const box = (big ? 50 : 46) - (small ? 6 : 0);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} accessibilityHint={sub} accessibilityState={fold ? { expanded: open } : undefined} style={({ pressed }) => [pressed && { opacity: 0.8 }]}>
      <LinearGradient colors={h.g} {...DIR} style={[s.row, big && s.rowBig, { borderColor: h.line }]}>
        <Hill color={h.hill} id={`hill-${id}`} />
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: small ? 11 : 15 }}>
          <LinearGradient colors={h.box} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={{ width: box, height: box, borderRadius: box * 0.27, borderWidth: 1, borderColor: h.edge, alignItems: 'center', justifyContent: 'center' }}>
            <TGlyph n={icon} size={box * 0.7} />
          </LinearGradient>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 7 }}>
              <Text style={[s.rowT, big && s.rowTBig, small && { fontSize: big ? 16.5 : 15.5 }]}>{title}</Text>
              {isNew && <Tag text="جديد" />}
            </View>
            <Hi text={sub} color={h.go} style={small ? { ...s.rowS, fontSize: 12 } : s.rowS} />
          </View>
          <RNView style={{ transform: [{ rotate: open ? '90deg' : EN_MODE ? '0deg' : '180deg' }] }}><Icon name="chevron" size={19} color={h.go} stroke={2.8} /></RNView>
        </View>
      </LinearGradient>
    </Pressable>
  );
}
/** الإطار اللي يجمع الصفوف */
export const TuneGroup = ({ children }: { children: ReactNode }) => (
  <LinearGradient colors={T.group} style={[s.group, { borderColor: T.groupLine }, !isDark && s.shade]}>{children}</LinearGradient>
);
export function TuneHero({ title, text }: { title: string; text: string }) {
  const small = useSmall(), h = small ? 96 : 107;
  return (
    <LinearGradient colors={T.hero} locations={isDark ? [0, 0.45, 1] : [0, 0.5, 0.7]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.4 }} style={[s.hero, { minHeight: h, borderColor: T.heroLine }, !isDark && s.shade]}>
      <Image source={ROUTER} resizeMode="contain" style={{ position: 'absolute', left: 0, bottom: 0, width: (h - 2) * 1.69, height: h - 2 }} />
      <RNView style={{ marginLeft: h * 1.46, paddingVertical: 10, paddingRight: 13 }}>
        <Text style={[s.heroT, small && { fontSize: 16, lineHeight: 25 }]}>{title}</Text>
        <Text style={[s.heroS, small && { fontSize: 11.8, lineHeight: 18 }]}>{text}</Text>
      </RNView>
    </LinearGradient>
  );
}
/** ——— ⚙ تحكّم بنفسك ——— */
export function TuneDivider({ text }: { text: string }) {
  const rule = (flip: boolean) => <LinearGradient colors={T.rule} start={{ x: flip ? 1 : 0, y: 0 }} end={{ x: flip ? 0 : 1, y: 0 }} style={{ flex: 1, height: 1.6, borderRadius: 1 }} />;
  return (
    <RNView style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18 }}>
      {rule(false)}
      <View style={[s.pill, { backgroundColor: T.pill, borderColor: T.pillLine }]}>
        <Svg width={21} height={21} viewBox="0 0 24 24"><Path fillRule="evenodd" fill={T.gear} d="M10 1.500h4l.6 2.900 1.900.8 2.500-1.600 2.800 2.800-1.600 2.500.8 1.900 2.900.6v4l-2.900.6-.8 1.900 1.600 2.500-2.800 2.800-2.500-1.600-1.900.8-.6 2.900h-4l-.6-2.900-1.900-.8L5 23.200l-2.800-2.800 1.600-2.500L3 16l-2.900-.6v-4L3 10.800l.8-1.900L2.200 6.400 5 3.600l2.500 1.600 1.900-.8zM12 9a4.200 4.200 0 1 0 0 8.400A4.200 4.200 0 0 0 12 9z" /></Svg>
        <Text style={s.pillT} accessibilityRole="header">{text}</Text>
      </View>
      {rule(true)}
    </RNView>
  );
}
export function TuneSafe({ text }: { text: string }) {
  return (
    <LinearGradient colors={T.safe} {...DIR} style={[s.safe, { borderColor: T.safeLine }, !isDark && s.shade]}>
      <Hill color={isDark ? '#6a4cf0' : '#8ab8f8'} id="hill-safe" wide />
      <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 16 }}>
        <Svg width={42} height={46} viewBox="0 0 42 46">
          <Defs><SvgGrad id="tuneShield" x1="0" y1="0" x2="0.5" y2="1"><Stop offset="0" stopColor={isDark ? '#4cb4ff' : '#3a62ee'} /><Stop offset="1" stopColor={isDark ? '#a86cff' : '#3a2cb8'} /></SvgGrad></Defs>
          <Path d="M21 3c5 4 10.500 5.500 17 5.800V23c0 10-7 16.500-17 20.500C11 39.500 4 33 4 23V8.800C10.500 8.500 16 7 21 3z" fill={isDark ? '#3a4cf022' : 'url(#tuneShield)'} stroke="url(#tuneShield)" strokeWidth={3} strokeLinejoin="round" />
          <Path d="M14 23l5 5 9.500-10" stroke={isDark ? '#a8b8ff' : '#fff'} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </Svg>
        <Text style={s.safeT}>{text}</Text>
      </View>
    </LinearGradient>
  );
}

const s = sheet({
  shade: { shadowColor: '#3a62b8', shadowOpacity: 0.13, shadowRadius: 9, shadowOffset: { width: 0, height: 3 } },
  group: { borderRadius: 18, borderWidth: 1, padding: 11, gap: 10 },
  row: { borderRadius: 15, borderWidth: 1.3, paddingVertical: 7, paddingHorizontal: 11, overflow: 'hidden', justifyContent: 'center', minHeight: 61 },
  rowBig: { paddingVertical: 9, minHeight: 70 },
  rowT: { color: T.text, fontSize: 17, lineHeight: 25, fontWeight: '800', textAlign: 'right', flexShrink: 1 },
  rowTBig: { fontSize: 18.5, lineHeight: 28 },
  rowS: { color: T.sub, fontSize: 13.4, lineHeight: 20, fontWeight: '600', textAlign: 'right' },
  hero: { borderRadius: 17, borderWidth: 1.2, overflow: 'hidden', justifyContent: 'center' },
  heroT: { color: T.text, fontSize: 19, lineHeight: 29, fontWeight: '800', textAlign: 'right' },
  heroS: { color: T.sub, fontSize: 13, lineHeight: 20, fontWeight: '600', textAlign: 'right' },
  pill: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderRadius: 999, borderWidth: 1, paddingHorizontal: 15, paddingVertical: 3 },
  pillT: { color: T.text, fontSize: 16, lineHeight: 26, fontWeight: '800' },
  safe: { borderRadius: 16, borderWidth: 1.2, paddingVertical: 11, paddingHorizontal: 15, overflow: 'hidden' },
  safeT: { flex: 1, color: T.text, fontSize: 13, lineHeight: 22, fontWeight: '600', textAlign: 'right' },
});
