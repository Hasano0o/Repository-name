/**
 * InstrumentCard — سطح الأداة الكحلي (#07182F) اللي يحتوي البوصلة أو العدّاد.
 * كحلي بالوضعين: الأداة واضحة تحت الشمس والصفحة حولها تتبع وضع التطبيق (DESIGN_SPEC §3.2).
 */
import { ReactNode } from 'react';
import { StyleSheet, View as RNView, StyleProp, ViewStyle, Platform } from 'react-native';
import { HP } from './palette';

export function InstrumentCard({ children, glow = 'primary', compact, style }: {
  children: ReactNode;
  glow?: 'none' | 'primary' | 'found';
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const g = glow === 'found' ? HP.glow.found : HP.glow.primary;
  return (
    <RNView
      style={[
        st.card,
        compact && st.compact,
        glow !== 'none' && Platform.OS === 'ios' && { shadowColor: g, shadowOpacity: 0.28, shadowRadius: 18, shadowOffset: { width: 0, height: 0 } },
        glow === 'found' && { borderColor: HP.found, borderTopColor: HP.found },
        style,
      ]}
    >
      {children}
    </RNView>
  );
}

const st = StyleSheet.create({
  card: {
    backgroundColor: HP.field,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: HP.fieldLine,
    borderTopColor: HP.fieldEdge,
    padding: 16,
    overflow: 'visible',
  },
  compact: { padding: 12, borderRadius: 22 },
});
