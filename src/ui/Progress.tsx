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
import { useEffect, useState } from 'react';
import { Modal, Alert, ActivityIndicator, Pressable } from 'react-native';
import { View, Text } from '../i18n/rn';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { P } from './Pro';
import { tBd, tBg, tFg } from './theme';
import { rtlLine } from './colorAdapt';

import { sheet, tr } from '../i18n';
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

function useNow(on: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

/** عداد «القرار خلال ٢٠ ثانية» — رقم كبير وشريط ينقص (نافذة التقدّم وفحص الأبراج) */
export function DecideCountdown({ until, total = 20 }: { until: number; total?: number }) {
  const now = useNow(true);
  const left = Math.max(0, Math.min(total, Math.ceil((until - now) / 1000)));
  return (
    <View style={st.cd} accessibilityRole="timer">
      <Text style={st.cdNum}>{left}</Text>
      <View style={{ flex: 1, gap: 6 }}>
        <Text style={st.cdTxt}>{left > 0 ? 'ثانية ونقرر' : 'ناخذ القرار الحين...'}</Text>
        <View style={st.track}><View style={[st.fill, { width: `${Math.round((left / total) * 100)}%`, alignSelf: 'flex-end' }]} /></View>
      </View>
    </View>
  );
}

export function ProgressHost() {
  const s = useProgress();
  const now = useNow(!!s);
  if (!s) return null;
  const elapsed = Math.max(0, Math.round((now - s.startedAt) / 1000));
  const left = Math.max(0, s.estSecs - elapsed);
  const ratio = Math.min(0.95, Math.max(0.04, (s.step + 0.5) / Math.max(1, s.steps.length) * 0.6 + (elapsed / Math.max(1, s.estSecs)) * 0.4));
  const fmt = (n: number) => (n >= 60 ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')} دقيقة` : `${n} ثانية`);

  return (
    <Modal visible={!s.hidden} transparent animationType="fade" statusBarTranslucent
      onRequestClose={() => Alert.alert('العملية ما خلصت', 'لو طلعت الحين ممكن يبقى الراوتر في النص وبدون نت. خلّنا نكمّل — ما بتطوّل.', [{ text: 'أكمل' }])}>
      <View style={st.back}>
        <View style={st.card}>
          <View style={st.head}>
            <ActivityIndicator color={tFg('#2f6bff')} />
            <Text style={st.title} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.75}>{rtlLine(tr(s.title))}</Text>
          </View>

          <View style={st.steps}>
            {s.steps.map((t, i) => {
              const done = i < s.step;
              const cur = i === s.step;
              return (
                <View key={i} style={st.stepRow}>
                  <View style={[st.dot, done && st.dotDone, cur && st.dotCur]}>
                    <Text style={[st.dotTxt, (done || cur) && { color: tFg('#fff') }]}>{done ? '✓' : cur ? '•' : ''}</Text>
                  </View>
                  <Text style={[st.stepTxt, done && st.stepDone, cur && st.stepCur]} numberOfLines={2}>{t}</Text>
                </View>
              );
            })}
          </View>

          {!!s.note && <Text style={st.note} numberOfLines={3}>{s.note}</Text>}

          {!!s.until && <DecideCountdown until={s.until} />}

          <View style={st.track}><View style={[st.fill, { width: `${Math.round(ratio * 100)}%` }]} /></View>
          <View style={st.timeRow}>
            <View style={[st.chip, st.chipPast]}>
              <Text style={[st.chipKey, { color: tFg('#5b6b8f') }]}>مرّ</Text>
              <Text style={[st.chipVal, { color: tFg('#2f4a7a') }]}>{fmt(elapsed)}</Text>
            </View>
            <View style={[st.chip, st.chipLeft]}>
              {left > 0 ? (
                <>
                  <Text style={[st.chipKey, { color: tFg('#2f7a68') }]}>باقي تقريباً</Text>
                  <Text style={[st.chipVal, { color: tFg('#0f6b55') }]}>{fmt(left)}</Text>
                </>
              ) : (
                <Text style={[st.chipVal, { color: tFg('#0f6b55') }]}>قربنا نخلص…</Text>
              )}
            </View>
          </View>

          {!!s.action && now >= s.action.showAt && (
            <Pressable style={st.action} onPress={s.action.onPress} accessibilityRole="button">
              <Text style={st.actionTxt}>{s.action.label}</Text>
            </Pressable>
          )}

          <View style={st.warn}>
            <Text style={st.warnTxt}>⚠️ لا تطلع من الشاشة — الراوتر في النص، وبنقول لك لما نخلص</Text>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const st = sheet({
  back: { flex: 1, backgroundColor: 'rgba(8,12,28,0.55)', alignItems: 'center', justifyContent: 'center', padding: 22 },
  card: {
    alignSelf: 'stretch', backgroundColor: P.card, borderRadius: 24, padding: 18, gap: 14,
    borderWidth: 1.5, borderColor: P.border,
  },
  // عنوان التركيبة في مربع خفيف بلون بارد
  head: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 10,
    backgroundColor: tBg('#eef3ff'), borderColor: tBd('#cddbff'), borderWidth: 1.5,
    borderRadius: 16, paddingVertical: 10, paddingHorizontal: 12,
  },
  title: { flex: 1, color: tFg('#1d3f9e'), fontSize: 17, fontWeight: '800', textAlign: 'right' },
  steps: { gap: 10 },
  stepRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  dot: {
    width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1.5, borderColor: P.border, backgroundColor: P.soft,
  },
  dotDone: { backgroundColor: P.green, borderColor: P.green },
  dotCur: { backgroundColor: P.blue, borderColor: P.blue },
  dotTxt: { fontSize: 13, fontWeight: '900', color: P.sub, lineHeight: 16 },
  stepTxt: { flex: 1, color: P.faint, fontSize: 14, fontWeight: '600', textAlign: 'right' },
  stepDone: { color: P.sub },
  stepCur: { color: P.text, fontWeight: '800' },
  note: { color: P.sub, fontSize: 12.5, textAlign: 'right', lineHeight: 19 },
  track: { height: 8, borderRadius: 4, backgroundColor: P.soft, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: P.blue },
  cd: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 14, borderWidth: 1.5, borderRadius: 16,
    backgroundColor: tBg('#eef3ff'), borderColor: tBd('#cddbff'), paddingVertical: 10, paddingHorizontal: 14,
  },
  cdNum: { color: tFg('#1d3f9e'), fontSize: 38, lineHeight: 44, fontWeight: '900', minWidth: 52, textAlign: 'center' },
  cdTxt: { color: tFg('#1d3f9e'), fontSize: 13.5, fontWeight: '800', textAlign: 'right' },
  timeRow: { flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 8, marginTop: -4 },
  chip: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 5,
    borderWidth: 1.5, borderRadius: 12, paddingVertical: 6, paddingHorizontal: 10,
  },
  chipPast: { backgroundColor: tBg('#f1f4fb'), borderColor: tBd('#d8e0f0') },
  chipLeft: { backgroundColor: tBg('#e8f7f2'), borderColor: tBd('#b9e6d6') },
  chipKey: { fontSize: 11.5, fontWeight: '600' },
  chipVal: { fontSize: 12.5, fontWeight: '800' },
  action: { backgroundColor: P.blue, borderRadius: 14, minHeight: 48, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  actionTxt: { color: tFg('#fff'), fontSize: 15, fontWeight: '800', textAlign: 'center' },
  warn: { backgroundColor: tBg('#fff7ed'), borderColor: tBd('#fed7aa'), borderWidth: 1, borderRadius: 12, padding: 10 },
  warnTxt: { color: tFg('#9a3412'), fontSize: 12.5, fontWeight: '700', textAlign: 'right', lineHeight: 19 },
});
