/**
 * Toast — إشعار صغير ينزل من فوق ويختفي لحاله (بدل Alert للرسائل السريعة: «تم التثبيت ✓»).
 * الاستخدام: <ToastHost /> مرة وحدة في الشاشة (أو الجذر) ثم toast('تم', 'ok') من أي مكان.
 */
import { useEffect, useState } from 'react';
import { StyleSheet, Pressable } from 'react-native';
import Animated, { FadeInUp, FadeOutUp, LinearTransition } from 'react-native-reanimated';
import { Text } from '../../i18n/rn';
import { C, R, S, T } from '../theme';
import { haptic } from '../../utils/haptic';

export type ToastTone = 'ok' | 'warn' | 'err' | 'info';
type Item = { id: number; text: string; tone: ToastTone };

let seq = 0;
const subs = new Set<(i: Item) => void>();

/** يعرض إشعار — يرجّع رقمه */
export function toast(text: string, tone: ToastTone = 'info'): number {
  const it = { id: ++seq, text, tone };
  if (tone === 'ok') haptic.success(); else if (tone === 'err') haptic.warm(true);
  subs.forEach(f => f(it));
  return it.id;
}

const TONE: Record<ToastTone, { dot: string; icon: string }> = {
  ok:   { dot: C.green, icon: '✓' },
  warn: { dot: C.amber, icon: '!' },
  err:  { dot: C.red,   icon: '✕' },
  info: { dot: C.blue,  icon: 'i' },
};

export function ToastHost({ top = 12, ms = 2600 }: { top?: number; ms?: number }) {
  const [items, setItems] = useState<Item[]>([]);
  useEffect(() => {
    const on = (i: Item) => {
      setItems(v => [...v.slice(-2), i]);
      setTimeout(() => setItems(v => v.filter(x => x.id !== i.id)), ms);
    };
    subs.add(on);
    return () => { subs.delete(on); };
  }, [ms]);
  return (
    <Animated.View pointerEvents="box-none" style={[st.wrap, { top }]}>
      {items.map(i => (
        <Animated.View key={i.id} entering={FadeInUp.springify().damping(16)} exiting={FadeOutUp.duration(180)} layout={LinearTransition}>
          <Pressable onPress={() => setItems(v => v.filter(x => x.id !== i.id))} style={st.toast}>
            <Text style={st.txt} numberOfLines={2}>{i.text}</Text>
            <Animated.View style={[st.dot, { backgroundColor: TONE[i.tone].dot }]}>
              <Text style={st.icon}>{TONE[i.tone].icon}</Text>
            </Animated.View>
          </Pressable>
        </Animated.View>
      ))}
    </Animated.View>
  );
}

const st = StyleSheet.create({
  wrap: { position: 'absolute', left: S.lg, right: S.lg, alignItems: 'center', gap: S.sm, zIndex: 999 },
  toast: {
    flexDirection: 'row', alignItems: 'center', gap: S.sm, maxWidth: 420,
    backgroundColor: C.card, borderRadius: R.pill, borderWidth: 1, borderColor: C.cardBorder,
    paddingVertical: S.sm, paddingHorizontal: S.lg,
    shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6,
  },
  txt: { color: C.text, fontSize: T.body, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  dot: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  icon: { color: '#fff', fontSize: 12, fontWeight: '800' },
});
