/**
 * StarRating — نجوم تنط وحدة ورا الثانية (قيّم الفني · قيّم Bandly · رضاك عن التثبيت).
 */
import { useEffect } from 'react';
import { View as RNView, Pressable } from 'react-native';
import Animated, { useSharedValue, useAnimatedStyle, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { Text } from '../../i18n/rn';
import { EN_MODE } from '../../i18n';
import { C } from '../theme';
import { haptic } from '../../utils/haptic';

function Star({ i, on, size, onPress, gold }: { i: number; on: boolean; size: number; onPress: () => void; gold: string }) {
  const s = useSharedValue(1);
  useEffect(() => {
    if (on) s.value = withDelay(i * 55, withSequence(withTiming(1.35, { duration: 110 }), withSpring(1, { damping: 8, stiffness: 260 })));
    else s.value = withTiming(1, { duration: 120 });
  }, [on, i, s]);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: s.value }, { rotate: `${(s.value - 1) * 40}deg` }] }));
  return (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${i + 1}`}>
      <Animated.View style={a}>
        <Text style={{ fontSize: size, color: on ? gold : C.track, lineHeight: size * 1.15 }}>★</Text>
      </Animated.View>
    </Pressable>
  );
}

export function StarRating({ value, onChange, size = 32, count = 5, gold = '#f5b301' }: {
  value: number; onChange?: (v: number) => void; size?: number; count?: number; gold?: string;
}) {
  return (
    <RNView style={{ flexDirection: EN_MODE ? 'row' : 'row-reverse', gap: 6, alignSelf: 'center' }}>
      {Array.from({ length: count }, (_, i) => (
        <Star key={i} i={i} on={i < value} size={size} gold={gold}
          onPress={() => { haptic.tick(); onChange?.(i + 1 === value ? 0 : i + 1); }} />
      ))}
    </RNView>
  );
}
