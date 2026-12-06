/**
 * Toggle — مفتاح تشغيل/إطفاء بمقبض يتمدد وقت الضغط (إحساس مطاطي) + لون يتدرّج.
 */
import { useEffect } from 'react';
import { StyleSheet, Pressable } from 'react-native';
import Animated, { useSharedValue, useAnimatedStyle, withSpring, withTiming, interpolateColor } from 'react-native-reanimated';
import { C } from '../theme';
import { EN_MODE } from '../../i18n';
import { haptic } from '../../utils/haptic';

const W = 52, H = 32, K = 26, PAD = 3;
const SPRING = { damping: 15, stiffness: 300, mass: 0.6 };

export function Toggle({ value, onChange, tint = C.green, disabled }: {
  value: boolean; onChange: (v: boolean) => void; tint?: string; disabled?: boolean;
}) {
  const p = useSharedValue(value ? 1 : 0);
  const press = useSharedValue(0);
  useEffect(() => { p.value = withSpring(value ? 1 : 0, SPRING); }, [value, p]);
  // بالعربي «شغّال» = المقبض يسار (مثل مفاتيح iOS بالعربي)، بالإنجليزي يمين
  const dir = EN_MODE ? 1 : -1;
  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(p.value, [0, 1], [C.track, tint]) }));
  const knob = useAnimatedStyle(() => {
    const stretch = press.value * 6;
    const travel = W - K - PAD * 2;
    const base = dir === 1 ? p.value * travel : (1 - p.value) * travel;
    // يتمدد باتجاه الحركة
    const shift = (dir === 1) === (p.value > 0.5) ? -stretch : 0;
    return { width: K + stretch, transform: [{ translateX: base + shift }] };
  });
  return (
    <Pressable disabled={disabled} accessibilityRole="switch" accessibilityState={{ checked: value }}
      onPressIn={() => { press.value = withTiming(1, { duration: 120 }); }}
      onPressOut={() => { press.value = withSpring(0, SPRING); }}
      onPress={() => { haptic.tick(); onChange(!value); }} hitSlop={8}>
      <Animated.View style={[st.track, track, disabled && { opacity: 0.45 }]}>
        <Animated.View style={[st.knob, knob]} />
      </Animated.View>
    </Pressable>
  );
}

const st = StyleSheet.create({
  track: { width: W, height: H, borderRadius: H / 2, padding: PAD, justifyContent: 'center' },
  knob: {
    position: 'absolute', left: PAD, height: K, borderRadius: K / 2, backgroundColor: '#fff',
    shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 2,
  },
});
