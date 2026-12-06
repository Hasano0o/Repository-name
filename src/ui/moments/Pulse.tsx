/**
 * مؤشرات «قاعد يشتغل»:
 *  • BreathRings — حلقات تتنفس حول نقطة (قراءة الإشارة حيّة / البحث عن الراوتر)
 *  • PulseDots — ثلاث نقاط تنبض (تحميل خفيف بدل ActivityIndicator)
 *  • LiveDot — نقطة «مباشر» صغيرة جنب الأرقام
 */
import { useEffect } from 'react';
import { StyleSheet, View as RNView } from 'react-native';
import Animated, {
  useSharedValue, useAnimatedStyle, withRepeat, withTiming, withDelay, withSequence, Easing, SharedValue,
} from 'react-native-reanimated';
import { C } from '../theme';

function Ring({ t, size, color }: { t: SharedValue<number>; size: number; color: string }) {
  const a = useAnimatedStyle(() => ({ opacity: 0.55 * (1 - t.value), transform: [{ scale: 0.35 + t.value * 0.65 }] }));
  return <Animated.View style={[st.abs, { width: size, height: size, borderRadius: size / 2, borderColor: color }, a]} />;
}

export function BreathRings({ size = 72, color = C.blue, rings = 3, period = 2400, active = true }: {
  size?: number; color?: string; rings?: number; period?: number; active?: boolean;
}) {
  const vals = [useSharedValue(0), useSharedValue(0), useSharedValue(0)].slice(0, Math.min(3, rings));
  useEffect(() => {
    vals.forEach((v, i) => {
      v.value = 0;
      if (active) v.value = withDelay(i * (period / vals.length), withRepeat(withTiming(1, { duration: period, easing: Easing.out(Easing.quad) }), -1, false));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, period]);
  const core = size * 0.26;
  return (
    <RNView style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {vals.map((v, i) => <Ring key={i} t={v} size={size} color={color} />)}
      <RNView style={{ width: core, height: core, borderRadius: core / 2, backgroundColor: color }} />
    </RNView>
  );
}

function Dot({ i, size, color }: { i: number; size: number; color: string }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(i * 160, withRepeat(withSequence(
      withTiming(1, { duration: 360, easing: Easing.out(Easing.quad) }),
      withTiming(0, { duration: 360, easing: Easing.in(Easing.quad) }),
      withTiming(0, { duration: 240 }),
    ), -1, false));
  }, [i, t]);
  const a = useAnimatedStyle(() => ({ opacity: 0.35 + t.value * 0.65, transform: [{ translateY: -t.value * size * 0.6 }, { scale: 0.85 + t.value * 0.25 }] }));
  return <Animated.View style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }, a]} />;
}

export function PulseDots({ size = 8, color = C.blue }: { size?: number; color?: string }) {
  return (
    <RNView style={{ flexDirection: 'row', gap: size * 0.7, alignItems: 'center', paddingTop: size * 0.6 }}>
      {[0, 1, 2].map(i => <Dot key={i} i={i} size={size} color={color} />)}
    </RNView>
  );
}

export function LiveDot({ size = 8, color = C.green }: { size?: number; color?: string }) {
  const t = useSharedValue(0);
  useEffect(() => { t.value = withRepeat(withTiming(1, { duration: 1400, easing: Easing.out(Easing.quad) }), -1, false); }, [t]);
  const halo = useAnimatedStyle(() => ({ opacity: 0.6 * (1 - t.value), transform: [{ scale: 1 + t.value * 1.6 }] }));
  return (
    <RNView style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[st.fill, { width: size, height: size, borderRadius: size / 2, backgroundColor: color }, halo]} />
      <RNView style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />
    </RNView>
  );
}

const st = StyleSheet.create({ abs: { position: 'absolute', borderWidth: 2 }, fill: { position: 'absolute' } });
