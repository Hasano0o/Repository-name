/**
 * useShake — هزّة «لا» لحقل أو بطاقة (كلمة الراوتر غلط · قيمة مرفوضة).
 * const { style, shake } = useShake(); <Animated.View style={style}> … shake();
 */
import { useAnimatedStyle, useSharedValue, withSequence, withTiming, withSpring } from 'react-native-reanimated';
import { haptic } from '../../utils/haptic';

export function useShake(dist = 10) {
  const x = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const shake = () => {
    haptic.warm(true);
    x.value = withSequence(
      withTiming(-dist, { duration: 45 }), withTiming(dist, { duration: 70 }),
      withTiming(-dist * 0.7, { duration: 65 }), withTiming(dist * 0.5, { duration: 60 }),
      withSpring(0, { damping: 10, stiffness: 300 }),
    );
  };
  return { style, shake };
}
