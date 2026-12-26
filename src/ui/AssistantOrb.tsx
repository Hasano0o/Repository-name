/**
 * كرة «مساعد Bandly» — تدرّج Bandly (أزرق ← بنفسجي) فيها أعمدة إشارة تتحرك، وموجات تطلع منها زي البرج.
 * busy = الموجات أسرع. تحترم «تقليل الحركة» في الجوال. بدون مكتبات أصلية.
 */
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Stop } from 'react-native-svg';

const native = Platform.OS !== 'web';
const BARS = [0.42, 0.68, 1];

export function AssistantOrb({ size = 150, busy = false, rings = true }: { size?: number; busy?: boolean; rings?: boolean }) {
  const t = useRef(new Animated.Value(0)).current;
  const beat = useRef(new Animated.Value(0)).current;
  const [still, setStill] = useState(false);
  useEffect(() => { AccessibilityInfo.isReduceMotionEnabled?.().then(v => setStill(!!v)).catch(() => {}); }, []);
  useEffect(() => {
    if (still) { t.setValue(0.25); beat.setValue(1); return; }
    t.setValue(0); beat.setValue(0);
    const a = Animated.loop(Animated.timing(t, { toValue: 1, duration: busy ? 1500 : 3600, easing: Easing.linear, useNativeDriver: native }));
    const b = Animated.loop(Animated.sequence([
      Animated.timing(beat, { toValue: 1, duration: busy ? 420 : 1500, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
      Animated.timing(beat, { toValue: 0, duration: busy ? 420 : 1500, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
    ]));
    a.start(); b.start();
    return () => { a.stop(); b.stop(); };
  }, [busy, still, t, beat]);

  const box = rings ? size * 1.7 : size;
  const wave = (from: number) => {
    // موجتين بفرق نص دورة — كل وحدة تكبر وتختفي
    const p = from === 0 ? { i: [0, 1], s: [1, 1.65], o: [0.5, 0] } : { i: [0, 0.5, 0.501, 1], s: [1.32, 1.65, 1, 1.32], o: [0.25, 0, 0.5, 0.25] };
    return { transform: [{ scale: t.interpolate({ inputRange: p.i, outputRange: p.s }) }], opacity: t.interpolate({ inputRange: p.i, outputRange: p.o }) };
  };
  const h = size * 0.36, w = size * 0.095;
  return (
    <View style={{ width: box, height: box, alignItems: 'center', justifyContent: 'center' }} pointerEvents="none">
      {rings && [0, 1].map(i => (
        <Animated.View key={i} style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          <Animated.View style={[{ width: size, height: size, borderRadius: size / 2, borderWidth: Math.max(1, size * 0.014), borderColor: '#5a8bff' }, wave(i)]} />
        </Animated.View>
      ))}
      <Svg width={size} height={size} viewBox="0 0 100 100" style={{ position: 'absolute' }}>
        <Defs>
          <LinearGradient id="orbA" x1="0.1" y1="0" x2="0.9" y2="1">
            <Stop offset="0" stopColor="#4f8cff" /><Stop offset="0.55" stopColor="#2f5bff" /><Stop offset="1" stopColor="#7c3cf0" />
          </LinearGradient>
          <RadialGradient id="orbB" cx="32%" cy="24%" r="55%">
            <Stop offset="0" stopColor="#ffffff" stopOpacity="0.5" /><Stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Circle cx={50} cy={50} r={50} fill="url(#orbA)" />
        <Circle cx={50} cy={50} r={50} fill="url(#orbB)" />
      </Svg>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: size * 0.055, height: h }}>
        {BARS.map((b, i) => (
          <Animated.View key={i} style={{
            width: w, height: h * b, borderRadius: w / 2, backgroundColor: '#fff',
            transform: [{ scaleY: beat.interpolate({ inputRange: [0, 1], outputRange: i === 1 ? [1, 0.72] : [0.74, 1] }) }],
          }} />
        ))}
      </View>
    </View>
  );
}

/** الزر العايم في صفحة الراوتر */
export function AssistantFab({ onPress, bottom, label }: { onPress: () => void; bottom: number; label: string }) {
  const pop = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.spring(pop, { toValue: 1, friction: 6, tension: 60, useNativeDriver: native }).start(); }, [pop]);
  return (
    <Animated.View style={{ position: 'absolute', left: 14, bottom, transform: [{ scale: pop }] }}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
        style={({ pressed }) => ({
          width: 60, height: 60, borderRadius: 30, opacity: pressed ? 0.8 : 1,
          shadowColor: '#2f5bff', shadowOpacity: 0.45, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 8, backgroundColor: '#2f5bff',
        })}>
        <AssistantOrb size={60} rings={false} />
      </Pressable>
    </Animated.View>
  );
}
