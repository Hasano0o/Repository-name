/**
 * أرقام متحركة:
 *  • CountUp — الرقم يعدّ للقيمة الجديدة بنعومة (RSRP · السرعة · العدّادات)
 *  • RollingDigit/Stepper — عدّاد +/− والرقم يتدحرج (كمية · حجم الباقة · سرعة المروحة)
 */
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View as RNView, TextStyle, StyleProp } from 'react-native';
import Animated, { FadeInDown, FadeInUp, FadeOutDown, FadeOutUp } from 'react-native-reanimated';
import { Text } from '../../i18n/rn';
import { C, R, T } from '../theme';
import { PressScale } from './PressScale';

const ease = (t: number) => 1 - Math.pow(1 - t, 3);

export function CountUp({ value, ms = 650, decimals = 0, style, prefix = '', suffix = '' }: {
  value: number; ms?: number; decimals?: number; style?: StyleProp<TextStyle>; prefix?: string; suffix?: string;
}) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const raf = useRef<number | null>(null);
  useEffect(() => {
    const a = from.current, b = value, t0 = Date.now();
    if (a === b || !isFinite(a) || !isFinite(b)) { setShown(b); from.current = b; return; }
    const step = () => {
      const k = Math.min(1, (Date.now() - t0) / ms);
      const v = a + (b - a) * ease(k);
      setShown(v); from.current = v;
      if (k < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => { if (raf.current != null) cancelAnimationFrame(raf.current); };
  }, [value, ms]);
  // الأرقام LTR — الإشارة السالبة ما تنقلب
  return <Text style={[{ writingDirection: 'ltr' }, style]}>{prefix}{shown.toFixed(decimals)}{suffix}</Text>;
}

/** رقم يتدحرج لفوق/تحت لما يتغير */
export function Rolling({ value, style }: { value: number | string; style?: StyleProp<TextStyle> }) {
  const prev = useRef(value);
  const up = Number(value) >= Number(prev.current);
  useEffect(() => { prev.current = value; }, [value]);
  return (
    <RNView style={{ overflow: 'hidden', alignItems: 'center' }}>
      <Animated.View key={String(value)} entering={(up ? FadeInDown : FadeInUp).duration(220)} exiting={(up ? FadeOutUp : FadeOutDown).duration(160)}>
        <Text style={[{ writingDirection: 'ltr' }, style]}>{String(value)}</Text>
      </Animated.View>
    </RNView>
  );
}

export function Stepper({ value, onChange, min = 0, max = 99, step = 1, unit, tint = C.blue }: {
  value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; unit?: string; tint?: string;
}) {
  const set = (v: number) => onChange(Math.max(min, Math.min(max, v)));
  return (
    <RNView style={st.box}>
      <PressScale onPress={() => set(value - step)} disabled={value <= min} scale={0.88}>
        <RNView style={st.btn}><Text style={[st.sign, { color: tint }]}>−</Text></RNView>
      </PressScale>
      <RNView style={st.mid}>
        <Rolling value={value} style={st.val} />
        {!!unit && <Text style={st.unit}>{unit}</Text>}
      </RNView>
      <PressScale onPress={() => set(value + step)} disabled={value >= max} scale={0.88}>
        <RNView style={[st.btn, { backgroundColor: tint }]}><Text style={[st.sign, { color: '#fff' }]}>+</Text></RNView>
      </PressScale>
    </RNView>
  );
}

const st = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.rowBg, borderRadius: R.pill, padding: 4, alignSelf: 'center' },
  btn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card },
  sign: { fontSize: 22, fontWeight: '700', lineHeight: 24 },
  mid: { minWidth: 54, alignItems: 'center' },
  val: { color: C.text, fontSize: T.h2, fontWeight: '800' },
  unit: { color: C.sub, fontSize: T.tiny },
});
