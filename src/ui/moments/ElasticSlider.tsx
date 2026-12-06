/**
 * ElasticSlider — شريط سحب مطاطي: يتمدد شوي لو سحبت بعد الطرف، ويهتز مع كل خطوة.
 * مناسب لسرعة مروحة Bandly Pad · حد الاستهلاك · مدى الرادار.
 * بدون react-native-gesture-handler (PanResponder) — يوصل بالتحديث عن بعد.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View as RNView, PanResponder, LayoutChangeEvent } from 'react-native';
import Animated, { useSharedValue, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { Text } from '../../i18n/rn';
import { EN_MODE } from '../../i18n';
import { C, T } from '../theme';
import { haptic } from '../../utils/haptic';

const SPRING = { damping: 16, stiffness: 220 };
const H = 14, KNOB = 28;

export function ElasticSlider({ value, onChange, onDone, min = 0, max = 100, step = 1, unit = '', tint = C.blue, label }: {
  value: number; onChange: (v: number) => void; onDone?: (v: number) => void;
  min?: number; max?: number; step?: number; unit?: string; tint?: string; label?: string;
}) {
  const [w, setW] = useState(0);
  const px = useSharedValue(0);        // موضع القيمة (بكسل من بداية الشريط)
  const over = useSharedValue(0);      // تمدد بعد الطرف
  const grab = useSharedValue(0);
  const last = useRef(value);
  const startX = useRef(0);
  const dragging = useRef(false);
  const live = useRef({ w, value, min, max, step, onChange, onDone });
  live.current = { w, value, min, max, step, onChange, onDone };

  const toPx = (v: number, width: number) => ((v - min) / (max - min || 1)) * width;
  useEffect(() => { if (w && !dragging.current) px.value = withSpring(toPx(value, w), SPRING); }, [value, w]); // eslint-disable-line react-hooks/exhaustive-deps

  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      const L = live.current;
      dragging.current = true;
      grab.value = withSpring(1, SPRING);
      // نقطة اللمس تصير القيمة على طول
      const lx = e.nativeEvent.locationX;
      startX.current = EN_MODE ? lx : L.w - lx;
      move(startX.current);
    },
    onPanResponderMove: (_e, g) => move(startX.current + (EN_MODE ? g.dx : -g.dx)),
    onPanResponderRelease: () => end(),
    onPanResponderTerminate: () => end(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);

  function move(x: number) {
    const L = live.current;
    if (!L.w) return;
    const clamped = Math.max(0, Math.min(L.w, x));
    const extra = x - clamped;
    over.value = Math.sign(extra) * Math.min(18, Math.sqrt(Math.abs(extra)) * 2.2);
    px.value = clamped;
    const raw = L.min + (clamped / L.w) * (L.max - L.min);
    const v = Math.round(raw / L.step) * L.step;
    if (v !== last.current) { last.current = v; haptic.tick(); L.onChange(v); }
  }
  function end() {
    dragging.current = false;
    over.value = withSpring(0, { damping: 9, stiffness: 240 });
    grab.value = withSpring(0, SPRING);
    live.current.onDone?.(last.current);
  }

  const fill = useAnimatedStyle(() => ({ width: Math.max(0, px.value + Math.max(0, over.value)) }));
  const track = useAnimatedStyle(() => ({
    transform: [{ scaleY: 1 - Math.abs(over.value) / 60 }, { translateX: (EN_MODE ? 1 : -1) * (over.value < 0 ? over.value : 0) }],
  }));
  const knob = useAnimatedStyle(() => ({
    transform: [{ translateX: (EN_MODE ? 1 : -1) * (px.value + over.value) }, { scale: 1 + grab.value * 0.18 }],
  }));

  const onLay = (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width);
  const side = EN_MODE ? { left: 0 } : { right: 0 };
  const knobSide = EN_MODE ? { left: -KNOB / 2 } : { right: -KNOB / 2 };
  return (
    <RNView style={{ gap: 8 }}>
      {!!label && (
        <RNView style={[st.head, { flexDirection: EN_MODE ? 'row' : 'row-reverse' }]}>
          <Text style={st.lbl}>{label}</Text>
          <Text style={[st.val, { color: tint }]}>{`${value}${unit}`}</Text>
        </RNView>
      )}
      <RNView style={st.hit} onLayout={onLay} {...pan.panHandlers}>
        <Animated.View style={[st.track, track]}>
          <Animated.View style={[st.fill, side, { backgroundColor: tint }, fill]} />
        </Animated.View>
        <Animated.View pointerEvents="none" style={[st.knob, knobSide, { borderColor: tint }, knob]} />
      </RNView>
    </RNView>
  );
}

const st = StyleSheet.create({
  head: { justifyContent: 'space-between', alignItems: 'baseline' },
  lbl: { color: C.text, fontSize: T.body, fontWeight: '600' },
  val: { fontSize: T.h2, fontWeight: '800', writingDirection: 'ltr' },
  hit: { height: KNOB + 8, justifyContent: 'center' },
  track: { height: H, borderRadius: H / 2, backgroundColor: C.track, overflow: 'hidden' },
  fill: { position: 'absolute', top: 0, bottom: 0, borderRadius: H / 2 },
  knob: {
    position: 'absolute', width: KNOB, height: KNOB, borderRadius: KNOB / 2, backgroundColor: '#fff', borderWidth: 3,
    shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 3,
  },
});
