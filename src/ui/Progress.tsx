/**
 * نافذة التقدّم للعمليات اللي تقطع النت (تثبيت برج/تردد، SA، رجّع الإشارة، الإنقاذ):
 * خطوات بعلامات + شريط ووقت تقريبي + تحذير «لا تطلع» + منع الرجوع + الشاشة ما تنطفي.
 * النتيجة نفسها تطلع بعدها (Alert الشاشة) — ما تختفي لين يضغط المستخدم.
 *
 * الاستخدام من أي مكان (حتى خارج React):
 *   const t = progress.start('نثبّت التردد', ['نقيس', 'نطبّق', 'ننتظر الاتصال', 'نقيس النتيجة'], 70);
 *   t.step(1); t.note('...'); t.end();
 * عمليات متداخلة (رجّع الإشارة داخل التجربة) تكمّل على نفس النافذة.
 */
import { ReactNode, useEffect, useRef, useState } from 'react';
import { Modal, Alert, Animated, Easing, Platform, Pressable, ScrollView, useWindowDimensions, View as RNView } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { View, Text } from '../i18n/rn';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { isDark } from './theme';
import { Bars4, D, G2 } from './deck';
import { TowerIcon } from './ReadingsHero';
import { Icon } from './Icon';
import { FONT } from './fonts';
import { rtlLine } from './colorAdapt';

import { EN_MODE, sheet, tr } from '../i18n';
interface State {
  title: string;
  steps: string[];
  step: number;
  note: string;
  startedAt: number;
  estSecs: number;
  hidden: boolean;
  /** عداد القرار: متى ينتهي (ms) */
  until?: number | null;
  action?: { label: string; onPress: () => void; showAt: number } | null;
}

let state: State | null = null;
let depth = 0;
const subs = new Set<(s: State | null) => void>();
const emit = () => subs.forEach(f => f(state ? { ...state } : null));
const KEEP = 'bandly-progress';

export interface Tracker {
  /** ننتقل لخطوة (رقمها) — أو نضيف خطوة جديدة بنصها */
  step: (i: number | string) => void;
  note: (t: string) => void;
  /** نخفي النافذة مؤقتاً (مثلاً لما نسأل المستخدم سؤال) */
  hide: (h: boolean) => void;
  /** الخطوة الجاية بتاخذ secs ثانية تقريباً — نمدّ «باقي تقريباً» لو التقدير صار ناقص */
  extend: (secs: number) => void;
  /** زر تحت النافذة يطلع بعد ACTION_AFTER ثانية (null يشيله) */
  action: (a: { label: string; onPress: () => void; now?: boolean } | null) => void;
  /** عداد كبير واضح: القرار خلال ms (null يشيله) */
  countdown?: (ms: number | null) => void;
  end: () => void;
}

function countTo(ms: number | null) {
  if (state) { state.until = ms === null ? null : Date.now() + ms; emit(); }
}

function extendBy(secs: number) {
  if (!state) return;
  const elapsed = (Date.now() - state.startedAt) / 1000;
  const want = Math.ceil(elapsed + secs);
  if (want > state.estSecs) { state.estSecs = want; emit(); }
}

const noop: Tracker = { step: () => {}, note: () => {}, hide: () => {}, extend: () => {}, action: () => {}, countdown: () => {}, end: () => {} };
/** أغلب التغييرات تخلص قبلها — الزر للي طوّل بس */
const ACTION_AFTER = 10_000;

export const progress = {
  start(title: string, steps: string[], estSecs: number): Tracker {
    depth++;
    if (depth > 1 && state) {
      // عملية داخل عملية: نكمّل على نفس النافذة ونضيف خطواتها
      const base = state.steps.length;
      state.steps = [...state.steps, ...steps];
      state.estSecs += estSecs;
      state.step = base;
      emit();
      return {
        step: i => { if (!state) return; state.step = typeof i === 'number' ? base + i : addStep(i); state.until = null; emit(); },
        note: t => { if (state) { state.note = t; emit(); } },
        hide: () => {},
        extend: extendBy,
        countdown: countTo,
        action: () => {},
        end: () => { depth = Math.max(0, depth - 1); },
      };
    }
    state = { title, steps, step: 0, note: '', startedAt: Date.now(), estSecs, hidden: false };
    activateKeepAwakeAsync(KEEP).catch(() => {});
    emit();
    return {
      step: i => { if (!state) return; state.step = typeof i === 'number' ? i : addStep(i); state.note = ''; state.until = null; emit(); },
      note: t => { if (state) { state.note = t; emit(); } },
      hide: h => { if (state) { state.hidden = h; emit(); } },
      extend: extendBy,
      countdown: countTo,
      action: a => { if (state) { state.action = a ? { label: a.label, onPress: a.onPress, showAt: Date.now() + (a.now ? 0 : ACTION_AFTER) } : null; emit(); } },
      end: () => {
        depth = 0;
        state = null;
        try { deactivateKeepAwake(KEEP); } catch {}
        emit();
      },
    };
  },
  /** للأماكن اللي تبي تتبع بس لو فيه نافذة شغالة */
  active: () => state !== null,
  none: noop,
};

function addStep(t: string): number {
  if (!state) return 0;
  const i = state.steps.indexOf(t);
  if (i >= 0) return i;
  state.steps = [...state.steps, t];
  return state.steps.length - 1;
}

function useProgress() {
  const [s, set] = useState<State | null>(state);
  useEffect(() => { subs.add(set); return () => { subs.delete(set); }; }, []);
  return s;
}

export function useNow(on: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

// ═══ الشكل — تصميم حسن ٢٧ ديسمبر ٢٠٢٦ (نهاري أزرق · ليلي بنفسجي متوهّج) ═══
const T = isDark
  ? {
      back: ['#050a22f2', '#0a0830f2', '#1a0a52f5'] as [string, string, string], wave: '#7a3cff',
      card: ['#0a1132', '#070c26'] as G2, line: '#6a3ce0', headBg: '#111a48', headLine: '#3a2f8a',
      ic: ['#4a24a8', '#2a1470'] as G2, icLine: '#8b52ff', accent: '#c79bff',
      title: ['#1f1258', '#4a24a8'] as G2, titleLine: '#9a5fff', titleTxt: '#ffffff', spin: '#b9a8ff', spinBg: '#5a45b8',
      row: '#0d1538', rowLine: '#232d62', step: '#ffffff', wait: '#7682b0', cur: '#5fb0ff', curBg: '#1f2f8a',
      bar: ['#a428f0', '#4a5cff', '#12c8ff'] as [string, string, string], track: '#1b2350', pct: '#35c8ff',
      past: '#130f42', pastLine: '#4a35a8', left: '#0a3428', leftLine: '#1f9a6a', leftTxt: '#5ff0a8',
      warn: ['#4a2410', '#2a141c'] as G2, warnLine: '#d9822b', warnTxt: '#ffe9d2',
    }
  : {
      back: ['#dbe8fdf5', '#eaf1fff5', '#c9dcfbf7'] as [string, string, string], wave: '#8db4f5',
      card: ['#fbfcff', '#f2f6ff'] as G2, line: '#ffffff', headBg: '#e3ecfd', headLine: '#c9daf8',
      ic: ['#d3e2fd', '#bcd2fa'] as G2, icLine: '#c3d7fa', accent: '#1557e0',
      title: ['#dce7fd', '#d3e1fc'] as G2, titleLine: '#bcd0f6', titleTxt: '#14308f', spin: '#1f6bff', spinBg: '#c0d3f7',
      row: 'transparent', rowLine: '#dbe3f5', step: '#101a4a', wait: '#7f8ab0', cur: '#1f6bff', curBg: '#cfe0ff',
      bar: ['#0a4fe8', '#0a62f5', '#1a8cff'] as [string, string, string], track: '#c6d2ea', pct: '#1550d8',
      past: '#e6eefd', pastLine: '#c3d5f7', left: '#dcf7e4', leftLine: '#b5e8c4', leftTxt: '#0b6b35',
      warn: ['#fdeee2', '#fde9da'] as G2, warnLine: '#f8c79c', warnTxt: '#8a2e08',
    };

/** حلقة تلفّ */
export function Spin({ size, color, track, fill = 'none' }: { size: number; color: string; track: string; fill?: string }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const l = Animated.loop(Animated.timing(a, { toValue: 1, duration: 1100, easing: Easing.linear, useNativeDriver: Platform.OS !== 'web' }));
    l.start();
    return () => l.stop();
  }, [a]);
  return (
    <Animated.View style={{ width: size, height: size, transform: [{ rotate: a.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }}>
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Circle cx={12} cy={12} r={9.5} stroke={track} strokeWidth={3} fill={fill} />
        <Path d="M12 2.5A9.5 9.5 0 0 1 20.2 16.8" stroke={color} strokeWidth={3} strokeLinecap="round" fill="none" />
      </Svg>
    </Animated.View>
  );
}
function StepMark({ done, cur }: { done: boolean; cur: boolean }) {
  if (cur) return <Spin size={24} color={T.cur} track={T.curBg} fill={T.curBg} />;
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24">
      {done
        ? <><Circle cx={12} cy={12} r={11} fill="#12a94a" /><Path d="M7 12.400l3.4 3.400L17 8.9" stroke="#fff" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" fill="none" /></>
        : <Circle cx={12} cy={12} r={10} stroke={isDark ? '#3b4678' : '#a9b4d2'} strokeWidth={2} fill={isDark ? 'none' : '#edf2fc'} />}
    </Svg>
  );
}
/** أيقونة الخطوة من نصها (الخطوات تجي من أماكن كثيرة) */
function stepIcon(t: string, color: string): ReactNode {
  if (/نطب|التغيير|نثب|نفك/.test(t)) return <Icon name="sliders" size={21} color={color} stroke={2.2} />;
  if (/ننتظر|الراوتر|تشغيل|يتصل/.test(t)) return <Icon name="router" size={22} color={color} stroke={2.2} />;
  if (/النتيجة|سرعة|نتأكد/.test(t)) return <Bars4 color={color} size={20} />;
  return <TowerIcon color={color} size={22} />;
}
const Wave = () => (
  <Svg width="100%" height={150} viewBox="0 0 100 40" preserveAspectRatio="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
    {[0, 1, 2, 3, 4, 5].map(i => (
      <Path key={i} d={`M0 ${14 + i * 2} C20 ${4 + i * 2.5} 32 ${34 + i} 54 ${24 + i * 1.5} S86 ${6 + i * 3} 100 ${16 + i * 2}`} stroke={T.wave} strokeWidth={0.35} strokeOpacity={0.55 - i * 0.06} fill="none" />
    ))}
  </Svg>
);

/** عداد «القرار خلال ٢٠ ثانية» — رقم كبير وشريط ينقص (نافذة التقدّم وفحص الأبراج) */
export function DecideCountdown({ until, total = 20 }: { until: number; total?: number }) {
  const now = useNow(true);
  const left = Math.max(0, Math.min(total, Math.ceil((until - now) / 1000)));
  return (
    <View style={st.cd} accessibilityRole="timer">
      <Text style={st.cdNum}>{left}</Text>
      <View style={{ flex: 1, gap: 6 }}>
        <Text style={st.cdTxt}>{left > 0 ? 'ثانية ونقرر' : 'ناخذ القرار الحين...'}</Text>
        <View style={[st.track, { height: 8 }]}><View style={[st.cdFill, { width: `${Math.round((left / total) * 100)}%` }]} /></View>
      </View>
    </View>
  );
}

export function ProgressHost() {
  const s = useProgress();
  const now = useNow(!!s);
  const { height } = useWindowDimensions();
  if (!s) return null;
  const elapsed = Math.max(0, Math.round((now - s.startedAt) / 1000));
  const left = Math.max(0, s.estSecs - elapsed);
  const ratio = Math.min(0.95, Math.max(0.04, (s.step + 0.5) / Math.max(1, s.steps.length) * 0.6 + (elapsed / Math.max(1, s.estSecs)) * 0.4));
  const fmt = (n: number) => (n >= 60 ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')} دقيقة` : `${n} ثانية`);

  // نفس النافذة للأبراج والترددات و«رجّع الإشارة» — العنوان حسب العملية
  const freq = /(^|[^A-Za-z])[BbNn]\d{1,3}\b|تردد/.test(s.title);
  const pct = Math.round(ratio * 100);

  return (
    <Modal visible={!s.hidden} transparent animationType="fade" statusBarTranslucent
      onRequestClose={() => Alert.alert('العملية ما خلصت', 'لو طلعت الحين ممكن يبقى الراوتر في النص وبدون نت. خلّنا نكمّل — ما بتطوّل.', [{ text: 'أكمل' }])}>
      <LinearGradient colors={T.back} style={st.back}>
        <Wave />
        <View style={[st.shadow, { maxHeight: height - 60 }]}>
          <LinearGradient colors={T.card} style={st.card}>
            <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={st.body}>
              <View style={st.top}>
                <View style={st.topIc}>
                  <LinearGradient colors={T.ic} style={st.abs} />
                  <View><Icon name="layers" size={25} color={isDark ? '#dcc6ff' : '#1557e0'} stroke={2.2} /></View>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.h1} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{freq ? 'فحص وتطبيق الترددات' : 'فحص وتطبيق التغيير'}</Text>
                  <Text style={st.h2} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{freq ? 'جارٍ قياس وتطبيق الترددات…' : 'جارٍ القياس والتطبيق على راوترك…'}</Text>
                </View>
                <TowerIcon color={T.accent} size={34} />
              </View>

              <View style={st.head}>
                <LinearGradient colors={T.title} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={st.abs} />
                <View><Spin size={24} color={T.spin} track={T.spinBg} /></View>
                <Text style={st.title} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7}>{rtlLine(tr(s.title))}</Text>
              </View>

              <View style={{ gap: isDark ? 5 : 0 }}>
                {s.steps.map((t, i) => {
                  const done = i < s.step, cur = i === s.step;
                  return (
                    <View key={i} style={st.stepRow}>
                      <StepMark done={done} cur={cur} />
                      <Text style={[st.stepTxt, (done || cur) && { color: T.step }, cur && { fontWeight: '800' }]} numberOfLines={2}>{t}</Text>
                      <View style={{ opacity: done || cur ? 1 : 0.55 }}>{stepIcon(t, cur ? (isDark ? '#8f7bff' : '#1f5cf0') : done ? (isDark ? '#b07bff' : '#3f4f86') : T.wait)}</View>
                    </View>
                  );
                })}
              </View>

              {!!s.note && <Text style={st.note} numberOfLines={3}>{s.note}</Text>}

              {!!s.until && <DecideCountdown until={s.until} />}

              <View style={st.barRow} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: pct }}>
                <Text style={st.pct} maxFontSizeMultiplier={1.15}>{pct}%</Text>
                <RNView style={[st.track, { flex: 1 }]}>
                  <LinearGradient colors={T.bar} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ width: `${pct}%`, height: '100%', borderRadius: 99 }} />
                </RNView>
              </View>

              <View style={st.timeRow}>
                <View style={[st.chip, { backgroundColor: T.past, borderColor: T.pastLine }]}>
                  <Svg width={17} height={19} viewBox="0 0 20 24"><Path d="M3 2h14M3 22h14M5 2v4c0 3 5 4 5 6s-5 3-5 6v4M15 2v4c0 3-5 4-5 6s5 3 5 6v4" stroke={isDark ? '#d6ccff' : '#33478a'} strokeWidth={2} strokeLinecap="round" fill="none" /><Path d="M6.5 21c0-2 3.5-3 3.5-3s3.5 1 3.5 3z" fill={isDark ? '#5f8cff' : '#5f8cf0'} /></Svg>
                  <Text style={[st.chipTxt, { color: isDark ? '#ffffff' : '#1d2f6e' }]} numberOfLines={1} adjustsFontSizeToFit>مرّ {fmt(elapsed)}</Text>
                </View>
                <View style={[st.chip, { flexGrow: 1.5, backgroundColor: T.left, borderColor: T.leftLine }]}>
                  <Text style={[st.chipTxt, { color: isDark ? '#d9ffe9' : T.leftTxt }]} numberOfLines={1} adjustsFontSizeToFit>{left > 0 ? `باقي تقريباً ${fmt(left)}` : 'قربنا نخلص…'}</Text>
                  <Svg width={20} height={21} viewBox="0 0 24 25"><Circle cx={12} cy={14.5} r={8.5} stroke={T.leftTxt} strokeWidth={2.2} fill="none" /><Path d="M12 10v4.5l2.5 1.5M9.5 2.5h5M19 6.5l1.5 1.5" stroke={T.leftTxt} strokeWidth={2.2} strokeLinecap="round" fill="none" /></Svg>
                </View>
              </View>

              {!!s.action && now >= s.action.showAt && (
                <Pressable style={st.action} onPress={s.action.onPress} accessibilityRole="button">
                  <Text style={st.actionTxt}>{s.action.label}</Text>
                </Pressable>
              )}

              <View style={st.warn}>
                <LinearGradient colors={T.warn} style={st.abs} />
                <View><Svg width={28} height={26} viewBox="0 0 28 26"><Path d="M14 3L26 23H2z" fill="#ff9417" stroke="#ff9417" strokeWidth={3.5} strokeLinejoin="round" /><Rect x={12.6} y={9} width={2.8} height={7.5} rx={1.4} fill="#fff" /><Circle cx={14} cy={20} r={1.6} fill="#fff" /></Svg></View>
                <Text style={st.warnTxt}>لا تطلع من الشاشة — الراوتر في النص، وبنقول لك لما نخلص</Text>
              </View>
            </ScrollView>
          </LinearGradient>
        </View>
      </LinearGradient>
    </Modal>
  );
}

const st = sheet({
  abs: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  back: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 30 },
  shadow: { alignSelf: 'stretch', width: '100%', maxWidth: 480, marginHorizontal: 'auto', borderRadius: 26, backgroundColor: T.card[1], shadowColor: isDark ? '#7a3cff' : '#2456b8', shadowOpacity: isDark ? 0.5 : 0.2, shadowRadius: 18, shadowOffset: { width: 0, height: isDark ? 0 : 8 }, elevation: 8 },
  card: { borderRadius: 26, borderWidth: 1.4, borderColor: T.line, overflow: 'hidden', flexShrink: 1 },
  body: { padding: 15, paddingTop: 0, gap: 12 },
  // الجزء العلوي بلون أهدى وحد منحني
  top: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, marginHorizontal: -15, paddingHorizontal: 17, paddingTop: 15, paddingBottom: 13, backgroundColor: T.headBg, borderBottomWidth: 1, borderColor: T.headLine, borderBottomLeftRadius: 24, borderBottomRightRadius: 24 },
  topIc: { width: 46, height: 46, borderRadius: 14, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 1.2, borderColor: T.icLine },
  h1: { color: D.text, fontSize: 18, lineHeight: 27, fontWeight: '800', textAlign: 'center' },
  h2: { color: D.sub, fontSize: 12.5, lineHeight: 19, fontWeight: '500', textAlign: 'center' },
  head: { minHeight: 46, flexDirection: 'row-reverse', alignItems: 'center', gap: 10, borderColor: T.titleLine, borderWidth: 1.3, borderRadius: 16, paddingVertical: 8, paddingHorizontal: 13, overflow: 'hidden' },
  title: { flex: 1, color: T.titleTxt, fontSize: 16, lineHeight: 23, fontWeight: '800', textAlign: 'center' },
  stepRow: { minHeight: 42, flexDirection: 'row-reverse', alignItems: 'center', gap: 11, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: T.row, borderColor: T.rowLine, ...(isDark ? { borderWidth: 1, borderRadius: 14 } : { borderBottomWidth: 1 }) },
  stepTxt: { flex: 1, color: T.wait, fontSize: 14, lineHeight: 21, fontWeight: '700', textAlign: 'right' },
  note: { color: D.sub, fontSize: 12.5, textAlign: 'right', lineHeight: 19 },
  barRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 11 },
  pct: { color: T.pct, fontSize: 18, lineHeight: 24, fontFamily: FONT.num, minWidth: 46, textAlign: 'center' },
  track: { height: 15, borderRadius: 99, backgroundColor: T.track, overflow: 'hidden' },
  cd: { flexDirection: 'row-reverse', alignItems: 'center', gap: 14, borderWidth: 1.3, borderRadius: 16, backgroundColor: isDark ? '#141c4c' : '#e6eefd', borderColor: isDark ? '#4a5fd0' : '#c3d5f7', paddingVertical: 8, paddingHorizontal: 14 },
  cdNum: { color: isDark ? '#7fd0ff' : '#1d3f9e', fontSize: 38, lineHeight: 44, fontFamily: FONT.num, minWidth: 52, textAlign: 'center' },
  cdTxt: { color: D.text, fontSize: 13.5, lineHeight: 20, fontWeight: '800', textAlign: 'right' },
  cdFill: { height: 8, borderRadius: 99, alignSelf: 'flex-end', backgroundColor: T.cur },
  timeRow: { flexDirection: 'row-reverse', gap: 9 },
  chip: { flexGrow: 1, flexShrink: 1, minHeight: 42, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 7, borderWidth: 1.2, borderRadius: 14, paddingHorizontal: 9 },
  chipTxt: { fontSize: 13, lineHeight: 20, fontWeight: '800', flexShrink: 1, writingDirection: EN_MODE ? 'ltr' : 'rtl' },
  action: { backgroundColor: isDark ? '#5a35e8' : '#1f5cf0', borderRadius: 99, minHeight: 48, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  actionTxt: { color: '#fff', fontSize: 15, lineHeight: 22, fontWeight: '800', textAlign: 'center' },
  warn: { flexDirection: 'row-reverse', alignItems: 'center', gap: 11, borderColor: T.warnLine, borderWidth: 1.2, borderRadius: 16, paddingVertical: 11, paddingHorizontal: 13, overflow: 'hidden' },
  warnTxt: { flex: 1, color: T.warnTxt, fontSize: 13, lineHeight: 21, fontWeight: '700', textAlign: 'right' },
});
