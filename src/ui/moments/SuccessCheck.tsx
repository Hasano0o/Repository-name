/**
 * SuccessCheck — دائرة تتعبّى وعلامة ✓ تنرسم (بعد تثبيت ناجح · حفظ · «لقيناها»).
 * play يتغير ← تنعاد الحركة.
 */
import { useEffect } from 'react';
import Animated, { useSharedValue, useAnimatedProps, useAnimatedStyle, withDelay, withSpring, withTiming, Easing } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { C } from '../theme';
import { haptic } from '../../utils/haptic';

const ACircle = Animated.createAnimatedComponent(Circle);
const APath = Animated.createAnimatedComponent(Path);

export function SuccessCheck({ size = 64, color = C.green, play = 0, buzz = true }: {
  size?: number; color?: string; play?: number; buzz?: boolean;
}) {
  const ring = useSharedValue(0);
  const tick = useSharedValue(0);
  const pop = useSharedValue(0.6);
  const r = 26, circ = 2 * Math.PI * r, TICK = 34;
  useEffect(() => {
    ring.value = 0; tick.value = 0; pop.value = 0.6;
    ring.value = withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) });
    tick.value = withDelay(300, withTiming(1, { duration: 320, easing: Easing.out(Easing.cubic) }));
    pop.value = withSpring(1, { damping: 9, stiffness: 180 });
    if (buzz) { const t = setTimeout(() => haptic.success(), 420); return () => clearTimeout(t); }
  }, [play, buzz, ring, tick, pop]);
  const ringP = useAnimatedProps(() => ({ strokeDashoffset: circ * (1 - ring.value) }));
  const tickP = useAnimatedProps(() => ({ strokeDashoffset: TICK * (1 - tick.value) }));
  const wrap = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  return (
    <Animated.View style={wrap}>
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Circle cx={32} cy={32} r={r} fill={color} opacity={0.12} />
        <ACircle cx={32} cy={32} r={r} stroke={color} strokeWidth={4} fill="none" strokeLinecap="round"
          strokeDasharray={`${circ} ${circ}`} animatedProps={ringP} transform="rotate(-90 32 32)" />
        <APath d="M20 33 L28.5 41 L44 24" stroke={color} strokeWidth={5} fill="none" strokeLinecap="round" strokeLinejoin="round"
          strokeDasharray={`${TICK} ${TICK}`} animatedProps={tickP} />
      </Svg>
    </Animated.View>
  );
}
