/**
 * PressScale — زر ينضغط بنعومة (يصغر شوي + اهتزاز خفيف) — بديل Pressable لأي بطاقة/زر.
 * من مكتبة «لحظات Bandly» (src/ui/moments) — Reanimated بدون مكتبات أصلية جديدة (يوصل بالتحديث عن بعد).
 */
import { ReactNode } from 'react';
import { Pressable, ViewStyle, StyleProp } from 'react-native';
import Animated, { useSharedValue, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { haptic } from '../../utils/haptic';

const SPRING = { damping: 14, stiffness: 320, mass: 0.6 };

export function PressScale({ children, onPress, onLongPress, style, scale = 0.96, feedback = true, disabled }: {
  children: ReactNode; onPress?: () => void; onLongPress?: () => void;
  style?: StyleProp<ViewStyle>; scale?: number; feedback?: boolean; disabled?: boolean;
}) {
  const s = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <Pressable
      disabled={disabled}
      onPressIn={() => { s.value = withSpring(scale, SPRING); }}
      onPressOut={() => { s.value = withSpring(1, SPRING); }}
      onPress={() => { if (feedback) haptic.tick(); onPress?.(); }}
      onLongPress={onLongPress}
    >
      <Animated.View style={[style, anim, disabled && { opacity: 0.5 }]}>{children}</Animated.View>
    </Pressable>
  );
}
