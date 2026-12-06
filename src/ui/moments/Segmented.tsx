/**
 * Segmented — اختيار من ٢–٥ خيارات بمؤشر ينزلق (4G · 5G · الكل).
 * بالعربي أول خيار يمين، وبالإنجليزي يسار (نفس قلب الاتجاه في باقي التطبيق).
 */
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View as RNView, Pressable, LayoutChangeEvent } from 'react-native';
import Animated, { useSharedValue, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { Text } from '../../i18n/rn';
import { EN_MODE } from '../../i18n';
import { C, R, T } from '../theme';
import { haptic } from '../../utils/haptic';

const SPRING = { damping: 18, stiffness: 260, mass: 0.7 };

export function Segmented<K extends string>({ items, value, onChange, tint = C.blue }: {
  items: { key: K; label: string }[]; value: K; onChange: (k: K) => void; tint?: string;
}) {
  const [boxes, setBoxes] = useState<Record<string, { x: number; w: number }>>({});
  const x = useSharedValue(0);
  const w = useSharedValue(0);
  const cur = boxes[value];
  const first = useRef(true);
  useEffect(() => {
    if (!cur) return;
    x.value = first.current ? cur.x : withSpring(cur.x, SPRING);
    w.value = first.current ? cur.w : withSpring(cur.w, SPRING);
    first.current = false;
  }, [cur?.x, cur?.w, x, w]); // eslint-disable-line react-hooks/exhaustive-deps
  const ind = useAnimatedStyle(() => ({ width: w.value, transform: [{ translateX: x.value }], opacity: w.value ? 1 : 0 }));
  const onLay = (k: string) => (e: LayoutChangeEvent) => {
    const { x: lx, width } = e.nativeEvent.layout;
    setBoxes(b => (b[k]?.x === lx && b[k]?.w === width ? b : { ...b, [k]: { x: lx, w: width } }));
  };
  return (
    <RNView style={[st.wrap, { flexDirection: EN_MODE ? 'row' : 'row-reverse' }]}>
      <Animated.View style={[st.ind, { backgroundColor: tint }, ind]} />
      {items.map(it => {
        const on = it.key === value;
        return (
          <Pressable key={it.key} onLayout={onLay(it.key)} style={st.item}
            onPress={() => { if (!on) { haptic.tick(); onChange(it.key); } }}
            accessibilityRole="button" accessibilityState={{ selected: on }}>
            <Text style={[st.lbl, on && st.lblOn]} numberOfLines={1}>{it.label}</Text>
          </Pressable>
        );
      })}
    </RNView>
  );
}

const st = StyleSheet.create({
  wrap: { backgroundColor: C.rowBg, borderRadius: R.pill, padding: 4, borderWidth: 1, borderColor: C.lineSoft },
  ind: { position: 'absolute', left: 0, top: 4, bottom: 4, borderRadius: R.pill },
  item: { flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  lbl: { color: C.sub, fontSize: T.body, fontWeight: '600' },
  lblOn: { color: '#fff', fontWeight: '700' },
});
