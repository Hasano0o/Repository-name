/**
 * StepTrack — خطوات بخط يتعبّى (ربط الراوتر · تجهيز Bandly Pad · «طبّق»).
 * done = عدد الخطوات اللي خلصت (الحالية = done).
 */
import { useEffect } from 'react';
import { StyleSheet, View as RNView } from 'react-native';
import Animated, { useSharedValue, useAnimatedStyle, withSpring, withTiming, withRepeat, withSequence } from 'react-native-reanimated';
import { Text } from '../../i18n/rn';
import { EN_MODE } from '../../i18n';
import { C, T } from '../theme';

const SPRING = { damping: 18, stiffness: 160 };

function Node({ i, done, tint, label }: { i: number; done: number; tint: string; label?: string }) {
  const state = i < done ? 2 : i === done ? 1 : 0;
  const s = useSharedValue(state === 1 ? 1 : 0.85);
  const glow = useSharedValue(0);
  useEffect(() => {
    s.value = withSpring(state === 1 ? 1.12 : state === 2 ? 1 : 0.85, SPRING);
    glow.value = state === 1 ? withRepeat(withSequence(withTiming(1, { duration: 900 }), withTiming(0, { duration: 900 })), -1, false) : withTiming(0);
  }, [state, s, glow]);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  const g = useAnimatedStyle(() => ({ opacity: glow.value * 0.35, transform: [{ scale: 1 + glow.value * 0.5 }] }));
  const bg = state ? tint : C.card;
  return (
    <RNView style={st.nodeBox}>
      <RNView style={st.nodeWrap}>
        <Animated.View style={[st.glow, { backgroundColor: tint }, g]} />
        <Animated.View style={[st.node, { backgroundColor: bg, borderColor: state ? tint : C.cardBorder }, a]}>
          <Text style={[st.num, { color: state ? '#fff' : C.sub }]}>{state === 2 ? '✓' : String(i + 1)}</Text>
        </Animated.View>
      </RNView>
      {!!label && <Text style={[st.lbl, state === 1 && { color: C.text, fontWeight: '700' }]} numberOfLines={2}>{label}</Text>}
    </RNView>
  );
}

export function StepTrack({ steps, done, tint = C.blue }: { steps: string[]; done: number; tint?: string }) {
  const n = steps.length;
  const p = useSharedValue(0);
  useEffect(() => { p.value = withSpring(n > 1 ? Math.min(done, n - 1) / (n - 1) : 0, SPRING); }, [done, n, p]);
  const fill = useAnimatedStyle(() => ({ width: `${p.value * 100}%` }));
  return (
    <RNView>
      <RNView style={[st.line, { left: `${50 / n}%`, right: `${50 / n}%` }]}>
        <Animated.View style={[st.fill, { backgroundColor: tint }, EN_MODE ? { left: 0 } : { right: 0 }, fill]} />
      </RNView>
      <RNView style={{ flexDirection: EN_MODE ? 'row' : 'row-reverse' }}>
        {steps.map((l, i) => <Node key={i} i={i} done={done} tint={tint} label={l} />)}
      </RNView>
    </RNView>
  );
}

const D = 28;
const st = StyleSheet.create({
  line: { position: 'absolute', top: D / 2 - 2, height: 4, borderRadius: 2, backgroundColor: C.track, overflow: 'hidden' },
  fill: { position: 'absolute', top: 0, bottom: 0, borderRadius: 2 },
  nodeBox: { flex: 1, alignItems: 'center', gap: 6 },
  nodeWrap: { width: D, height: D, alignItems: 'center', justifyContent: 'center' },
  glow: { position: 'absolute', width: D, height: D, borderRadius: D / 2 },
  node: { width: D, height: D, borderRadius: D / 2, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  num: { fontSize: 13, fontWeight: '800' },
  lbl: { color: C.sub, fontSize: T.tiny, textAlign: 'center', paddingHorizontal: 2 },
});
