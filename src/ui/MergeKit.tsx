/**
 * قطع «ولّف على كيفك» وصفحات الدمج (4G+4G · 4G+5G · 5G المزدوج · 5G الأساسي · 4G المزدوج) — تصميم حسن ٢٨ ديسمبر ٢٠٢٦ (٥ صور).
 * عرض بس، المنطق في الشاشات. الرسمات merge-* و best-* مقصوصة من صوره.
 */
import { Children, type ReactNode } from 'react';
import { ActivityIndicator, Image, useWindowDimensions, View as RNView, type TextStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { View, Text, Pressable } from '../i18n/rn';
import { EN_MODE, sheet, tr } from '../i18n';
import { Icon, IconName } from './Icon';
import { ltr } from './deck';
import { FONT } from './fonts';
import { isDark } from './theme';
import { Glyph, L, Panel, SigBars } from './LockDeck';
import { NUM, SG, VIOLET, VLine } from './SceneKit';
import { bandMhz } from '../utils/bands';

export type Hue = 'violet' | 'blue' | 'teal' | 'green' | 'amber' | 'pink';
export const HUES: Record<Hue, { fg: string; box: string; line: string; g: [string, string] }> = isDark
  ? {
      violet: { fg: '#c79bff', box: '#3a1a90', line: '#8a4cf0', g: ['#3a1590', '#160f4c'] },
      blue: { fg: '#5fc8ff', box: '#0a4290', line: '#1f78e0', g: ['#0a3a90', '#08205c'] },
      teal: { fg: '#4fe8f0', box: '#0a5068', line: '#1a8a98', g: ['#0a4a5c', '#08244c'] },
      green: { fg: '#4af0a8', box: '#0a5444', line: '#1a8a70', g: ['#0a4a48', '#082848'] },
      amber: { fg: '#ffd02e', box: '#5a4614', line: '#94783a', g: ['#4a3c24', '#141c48'] },
      pink: { fg: '#ff82cc', box: '#6a1f5c', line: '#a83a84', g: ['#58184c', '#1a1244'] },
    }
  : {
      violet: { fg: '#6a30e0', box: '#dccbfb', line: '#9a6cf0', g: ['#e4d9fd', '#f0eaff'] },
      blue: { fg: '#0a78f0', box: '#cfe6ff', line: '#8fc0f8', g: ['#d2e7ff', '#e6f1ff'] },
      teal: { fg: '#0a8aa0', box: '#c8eff5', line: '#8fd5de', g: ['#d4f3f6', '#e8f9fb'] },
      green: { fg: '#0a9058', box: '#c6f2dd', line: '#86d8b8', g: ['#d4f5ea', '#e8fbf4'] },
      amber: { fg: '#e08600', box: '#ffe6c0', line: '#f2c98a', g: ['#ffeed6', '#fff6ea'] },
      pink: { fg: '#e01a78', box: '#ffd0e4', line: '#f5a6ca', g: ['#fcdcec', '#fff0f7'] },
    };
const ORDER: Hue[] = ['violet', 'blue', 'teal', 'green', 'amber', 'pink'];
export const hueAt = (i: number) => ORDER[i % ORDER.length];

const ART = isDark
  ? { r4: require('../../assets/images/merge-4g-dark.webp'), g5: require('../../assets/images/merge-5g-dark.webp'), tower: require('../../assets/images/merge-tower-dark.webp') }
  : { r4: require('../../assets/images/merge-4g-light.webp'), g5: require('../../assets/images/merge-5g-light.webp'), tower: require('../../assets/images/merge-tower-light.webp') };

/** بطاقة الشرح: النص يمين والرسمة يسار (دايماً، حتى بالإنجليزي) */
export function MergeHero({ emoji, title, text, art, children }: { emoji: string; title: string; text: string; art: 'r4' | 'g5'; children?: ReactNode }) {
  const small = useWindowDimensions().width < 370;
  const w = small ? 104 : 136;
  return (
    <Panel line={isDark ? '#3a4fd0' : '#fff'} style={{ gap: 9 }}>
      <RNView style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Image source={ART[art]} resizeMode="contain" style={{ width: w, height: w * 0.72, marginLeft: -4 }} />
        <RNView style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
            <Text style={{ fontSize: 17, lineHeight: 25 }} maxFontSizeMultiplier={1}>{emoji}</Text>
            <Text style={[s.heroT, { flex: 1 }]}>{title}</Text>
          </View>
          <Text style={s.body}>{text}</Text>
        </RNView>
      </RNView>
      {children}
    </Panel>
  );
}
/** «الحين: B1 + B20 + B3 — دمج عادي، مو مزدوج» */
export function NowBar({ text, ok }: { text: string; ok?: boolean }) {
  const h = HUES[ok ? 'green' : 'violet'];
  return (
    <View style={[s.now, { borderColor: h.line, backgroundColor: isDark ? h.box + 'aa' : h.g[1] }]}>
      <Icon name={ok ? 'check' : 'layers'} size={20} color={h.fg} stroke={2.2} />
      <Text style={[s.nowT, { flex: 1 }]}>{text}</Text>
    </View>
  );
}
/** ترددات 5G + ترددات 4G في حبتين */
export function BandPills({ lte, nr }: { lte: number[]; nr: number[] }) {
  const pill = (t: string, c: string, bg: string) => (
    <View style={[s.pill, { borderColor: c, backgroundColor: bg }]}>
      <SigBars on={3} size={16} color={c} />
      <Text style={s.pillT} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65}>{ltr(t)}</Text>
    </View>
  );
  return (
    <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
      {nr.length > 0 && pill(`5G: ${nr.map(b => 'n' + b).join(' · ')}`, isDark ? '#a05cff' : '#7a3cf0', isDark ? '#2a1470' : '#efe6ff')}
      {nr.length > 0 && lte.length > 0 && <Text style={[s.pillT, { fontSize: 17, lineHeight: 22 }]}>+</Text>}
      {lte.length > 0 && pill(`4G: ${lte.map(b => 'B' + b).join(' · ')}`, isDark ? '#1fa8ff' : '#0a80f0', isDark ? '#083070' : '#e2f1ff')}
    </View>
  );
}
export interface Fact { icon: 'pulse' | 'layers' | 'bars' | 'time' | 'data'; a: string; b: string }
export function Facts({ items }: { items: Fact[] }) {
  const ic = (n: Fact['icon']) => n === 'pulse' ? <Glyph n="pulse" size={21} color={VIOLET} w={2.2} /> : n === 'layers' ? <Icon name="layers" size={21} color={VIOLET} stroke={2} />
    : n === 'bars' ? <SigBars on={4} size={20} color={VIOLET} /> : n === 'time' ? <SG n="stopwatch" size={22} color={VIOLET} w={2} /> : <SG n="updown" size={20} color={VIOLET} w={2} />;
  return (
    <View style={s.facts}>
      {items.map((x, i) => (
        <RNView key={x.a} style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
            {i > 0 && <RNView style={{ marginHorizontal: 1 }}><VLine h={26} /></RNView>}
            {ic(x.icon)}
            <View style={{ flexShrink: 1, minWidth: 0 }}>
              <Text style={s.factA} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{x.a}</Text>
              <Text style={s.factB} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{x.b}</Text>
            </View>
          </View>
        </RNView>
      ))}
    </View>
  );
}
/** «ابدأ التجربة» — وقت الفحص يصير أحمر ويوقف */
export function StartBtn({ text, onPress, stop, off, busy, icon }: { text: string; onPress: () => void; stop?: boolean; off?: boolean; busy?: boolean; icon?: IconName }) {
  return (
    <Pressable onPress={onPress} disabled={off || busy} accessibilityRole="button" accessibilityLabel={text} style={({ pressed }) => [s.start, off && { opacity: 0.5 }, pressed && { opacity: 0.85 }]}>
      <LinearGradient colors={stop ? ['#ff5a6a', '#c81e3a'] : isDark ? ['#b43cff', '#4a2bf0', '#1a9cff'] : ['#8a2be8', '#3f3cf5', '#0a98f8']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.2 }} style={s.startIn}>
        {busy ? <ActivityIndicator color="#fff" /> : icon ? <Icon name={icon} size={20} color="#fff" stroke={2.4} /> : stop ? <Icon name="power" size={20} color="#fff" stroke={2.4} /> : <SG n="play" size={20} color="#fff" fill="#fff" w={1.5} />}
        <Text style={s.startT} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65}>{text}</Text>
        {!stop && !icon && !busy && <Glyph n="rocket" size={24} color="#fff" w={1.9} />}
      </LinearGradient>
    </Pressable>
  );
}
/** عنوان قسم بإيموجي، ومعه رسمة البرج لو تبي */
export function MergeHead({ emoji, icon, title, sub, tower, right }: { emoji?: string; icon?: ReactNode; title: string; sub?: string; tower?: boolean; right?: ReactNode }) {
  return (
    <RNView style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      {tower && <Image source={ART.tower} resizeMode="contain" style={{ width: 78, height: 66, marginVertical: -4, marginLeft: -2 }} />}
      {right}
      <RNView style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 7 }}>
          {icon ?? <Text style={{ fontSize: 19, lineHeight: 27 }} maxFontSizeMultiplier={1}>{emoji}</Text>}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.headT}>{title}</Text>
            {!!sub && <Text style={s.body}>{sub}</Text>}
          </View>
        </View>
      </RNView>
    </RNView>
  );
}
/** مربع تردد بعلامة اختيار */
export function BandPick({ code, sub, on, onPress, disabled, nr }: { code: string; sub: string; on: boolean; onPress: () => void; disabled?: boolean; nr?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled: !!disabled }} accessibilityLabel={`${code} ${sub}`}
      style={({ pressed }) => [s.pick, { borderColor: on ? (isDark ? '#d45cff' : '#8a35e8') : isDark ? (nr ? '#5a3cb0' : '#1f62b8') : '#cfe0f8', backgroundColor: on ? (isDark ? '#38148a' : '#ecdffd') : isDark ? (nr ? '#1c1258' : '#082258') : '#fafcff' }, (disabled || pressed) && { opacity: 0.6 }]}>
      <Text style={s.pickT} maxFontSizeMultiplier={1.15}>{code}</Text>
      <Text style={s.pickS} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{sub || ' '}</Text>
      <RNView style={[s.box, on && { backgroundColor: isDark ? '#a04cff' : '#6a30e0', borderColor: isDark ? '#a04cff' : '#6a30e0' }]}>{on && <Icon name="check" size={11} color="#fff" stroke={3.6} />}</RNView>
    </Pressable>
  );
}
/** أربع بالصف — الصف الناقص يتعبّى بفراغ عشان آخر مربع ما يتمدد */
export function PickGrid({ children }: { children: ReactNode }) {
  const n = Children.count(children), gap = n > 4 ? (4 - (n % 4)) % 4 : 0;
  return (
    <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 7 }}>
      {children}
      {Array.from({ length: gap }, (_, i) => <RNView key={'g' + i} style={{ flexGrow: 1, flexBasis: '22%' }} />)}
    </View>
  );
}

/** يلوّن التركيبات (B1+B3) داخل السطر بلون الصف */
export function Hi({ text, color, style }: { text: string; color: string; style?: TextStyle }) {
  return <Text style={[s.rowS, style]}>{RL}{tr(text).split(/([Bn]\d+(?:\+[Bn]\d+)+)/).map((p, i) => (i % 2 ? <Text key={i} style={{ color, fontWeight: '800' }}>{ltr(p)}</Text> : p))}</Text>;
}
export function Tag({ text, tone = 'green', star }: { text: string; tone?: 'green' | 'violet' | 'grey' | 'red' | 'amber'; star?: boolean }) {
  const bg = { green: '#0a9a34', violet: '#7a35f0', grey: isDark ? '#33407a' : '#8390b8', red: '#d92d4a', amber: '#c27400' }[tone];
  return (
    <View style={[s.tag, { backgroundColor: bg }]}>
      {star && <Icon name="star" size={11} color="#fff" stroke={2.4} />}
      <Text style={s.tagT} numberOfLines={1} maxFontSizeMultiplier={1.1}>{text}</Text>
    </View>
  );
}
/**
 * صف: أيقونة ملوّنة · عنوان · سطر · سهم.
 * tint = خلفيته بلونه · hot = الموصى به / الأفضل
 */
export function MergeRow({ hue, icon = 'layers', title, combo, sub, tag, badge, hot, tint, onPress, disabled, right, children }: {
  hue: Hue; icon?: IconName; title: string; /** العنوان تركيبة ترددات ← يسار لليمين */ combo?: boolean; sub?: string; /** جنب السهم */ tag?: ReactNode; /** جنب العنوان */ badge?: string;
  hot?: boolean; tint?: boolean; onPress?: () => void; disabled?: boolean; right?: ReactNode; children?: ReactNode;
}) {
  const h = HUES[hue];
  const line = hot ? (isDark ? '#d45cff' : '#8a35e8') : tint ? h.line : isDark ? '#24508f' : '#d5e4fa';
  const g: [string, string] = hot && !tint ? HUES.violet.g : tint ? h.g : isDark ? ['#0a2560', '#08194a'] : ['#fdfeff', '#f3f8ff'];
  return (
    <Pressable onPress={onPress} disabled={disabled || !onPress} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => [pressed && { opacity: 0.8, transform: [{ scale: 0.99 }] }]}>
      <LinearGradient colors={g} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={[s.row, { borderColor: line, borderWidth: hot ? 1.7 : 1.2 }]}>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 9 }}>
          <RNView style={[s.rowI, { backgroundColor: h.box }]}><Icon name={icon} size={24} color={h.fg} stroke={2.1} /></RNView>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
              {!!badge && <Tag text={badge} />}
              <Text style={[s.rowT, combo && { fontFamily: NUM, fontSize: 14 }]} numberOfLines={combo ? 1 : 2} adjustsFontSizeToFit={combo} minimumFontScale={0.65}>{combo ? ltr(title) : title}</Text>
            </View>
            {!!sub && <Hi text={sub} color={h.fg} />}
          </View>
          {tag}
          {right ?? (onPress && <Icon name="chevron" size={17} color={tint ? h.fg : L.text} stroke={3} />)}
        </View>
        {children}
      </LinearGradient>
    </Pressable>
  );
}
/** وصف مختصر من الترددات نفسها: كم تردد 4G، وهل فيها تردد منخفض يوصل أبعد */
export function comboNote(lte: number[], nr: number[] = []): string {
  const low = lte.some(b => { const m = bandMhz('LTE', b); return !!m && m < 1000; });
  const a = lte.length > 1 ? '⚡ سرعة أعلى' : nr.length ? '🎯 أبسط تركيبة' : '📶 تردد واحد';
  return `${tr(a)}  |  ${tr(low ? 'تغطية أوسع' : 'أقوى لو البرج قريب')}`;
}
/** أرقام القياس في حبات صغيرة */
export function Stats({ items }: { items: { v: string; k: string; c?: string }[] }) {
  return (
    <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6 }}>
      {items.map(x => <View key={x.k} style={s.stat}><Text style={[s.statV, !!x.c && { color: x.c }]}>{ltr(x.v)}</Text><Text style={s.statK}>{x.k}</Text></View>)}
    </View>
  );
}
export function InfoCard({ icon, text }: { icon: ReactNode; text: string }) {
  return <Panel style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 11 }}>{icon}<Text style={[s.body, { flex: 1, color: L.text }]}>{text}</Text></Panel>;
}

/** أول سطر أرقام فيه كلام عربي — وإلا الجوال يحسبه إنجليزي ويخبط ترتيبه */
export const RL = EN_MODE ? '' : '\u200F';

/** نصوص مشتركة لصفحات الدمج */
export const MT = sheet({
  body: { color: L.sub, fontSize: 11.8, lineHeight: 19, fontWeight: '600', textAlign: 'right' },
  strong: { color: L.text, fontSize: 13.5, lineHeight: 22, fontWeight: '800', textAlign: 'right' },
  warn: { color: isDark ? '#ffcf70' : '#8a5200', fontSize: 11.8, lineHeight: 19, fontWeight: '700', textAlign: 'right' },
  status: { color: isDark ? '#c79bff' : '#6a30e0', fontSize: 12.5, lineHeight: 20, fontWeight: '800', textAlign: 'center' },
  err: { color: isDark ? '#ff9aa5' : '#c62a3a', fontSize: 12.5, lineHeight: 20, fontWeight: '700', textAlign: 'right' },
  link: { color: isDark ? '#7fc0ff' : '#0a50d8', fontSize: 12.5, lineHeight: 20, fontWeight: '800', textAlign: 'center' },
  nums: { color: L.sub, fontSize: 11.3, lineHeight: 18, fontFamily: FONT.numSemi, textAlign: 'right' },
  ghost: { alignSelf: 'center', borderWidth: 1.4, borderColor: isDark ? '#8a4cf0' : '#9a6cf0', borderRadius: 999, paddingHorizontal: 18, paddingVertical: 7 },
  ghostT: { color: isDark ? '#d9bcff' : '#6a30e0', fontSize: 12.5, lineHeight: 20, fontWeight: '800' },
});

const s = sheet({
  heroT: { color: L.text, fontSize: 15.5, lineHeight: 25, fontWeight: '800', textAlign: 'right' },
  headT: { color: L.text, fontSize: 15, lineHeight: 24, fontWeight: '800', textAlign: 'right' },
  body: { color: L.sub, fontSize: 11.4, lineHeight: 18.5, fontWeight: '600', textAlign: 'right' },
  now: { flexDirection: 'row-reverse', alignItems: 'center', gap: 9, borderRadius: 15, borderWidth: 1.4, paddingVertical: 6, paddingHorizontal: 12 },
  nowT: { color: L.text, fontSize: 12.3, lineHeight: 20, fontWeight: '800', textAlign: 'right' },
  pill: { flex: 1, minWidth: 0, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1.4, borderRadius: 999, paddingVertical: 4, paddingHorizontal: 9 },
  pillT: { color: L.text, fontSize: 12, lineHeight: 18, fontFamily: NUM, flexShrink: 1 },
  facts: { flexDirection: 'row-reverse', alignItems: 'center', borderRadius: 15, paddingVertical: 7, paddingHorizontal: 5, backgroundColor: isDark ? '#12215a' : '#eef4ff', borderWidth: 1, borderColor: isDark ? '#263a80' : '#ffffff' },
  factA: { color: L.text, fontSize: 10.8, lineHeight: 17, fontWeight: '800', textAlign: 'right' },
  factB: { color: L.sub, fontSize: 10.3, lineHeight: 16, fontWeight: '600', textAlign: 'right' },
  start: { borderRadius: 999, marginHorizontal: 8, shadowColor: '#6a35f0', shadowOpacity: isDark ? 0.6 : 0.25, shadowRadius: 11, shadowOffset: { width: 0, height: 3 }, elevation: 3, backgroundColor: '#4a35e0' },
  startIn: { minHeight: 46, borderRadius: 999, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 11, paddingHorizontal: 16, borderWidth: isDark ? 1.2 : 0, borderColor: '#d9b8ffaa' },
  startT: { color: '#fff', fontSize: 16, lineHeight: 25, fontWeight: '800', flexShrink: 1 },
  pick: { flexGrow: 1, flexBasis: '22%', minWidth: 0, alignItems: 'center', gap: 2, borderRadius: 13, borderWidth: 1.5, paddingVertical: 6, paddingHorizontal: 3 },
  pickT: { color: L.text, fontSize: 14.5, lineHeight: 20, fontFamily: NUM },
  pickS: { color: L.sub, fontSize: 10.8, lineHeight: 16, fontWeight: '700' },
  box: { width: 17, height: 17, borderRadius: 5, borderWidth: 1.8, borderColor: isDark ? '#b8c2e8' : '#5a6490', alignItems: 'center', justifyContent: 'center' },
  row: { borderRadius: 16, paddingVertical: 6, paddingHorizontal: 8, gap: 7 },
  rowI: { width: 42, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  rowT: { color: L.text, fontSize: 13.8, lineHeight: 22, fontWeight: '800', textAlign: 'right', flexShrink: 1 },
  rowS: { color: L.sub, fontSize: 11, lineHeight: 17.5, fontWeight: '600', textAlign: 'right' },
  tag: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 1 },
  tagT: { color: '#fff', fontSize: 10.3, lineHeight: 17, fontWeight: '800' },
  stat: { alignItems: 'center', borderRadius: 10, paddingHorizontal: 9, paddingVertical: 2, minWidth: 50, backgroundColor: isDark ? '#ffffff12' : '#ffffffb0' },
  statV: { color: L.text, fontSize: 12.5, lineHeight: 18, fontFamily: NUM },
  statK: { color: L.muted, fontSize: 9.5, lineHeight: 14, fontWeight: '600' },
});
