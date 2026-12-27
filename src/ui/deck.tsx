/** ألوان وإطار البطاقات المشترك — تصميم حسن ٢٧ ديسمبر ٢٠٢٦ (الرئيسية وصفحة الراوتر). بدون استيراد شاشات عشان ما يصير استيراد دائري. */
import { ReactNode } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Rect } from 'react-native-svg';
import { View } from '../i18n/rn';
import { sheet } from '../i18n';
import { isDark } from './theme';

export type G2 = [string, string];
export const D = isDark
  ? {
      page: ['#040817', '#060d26', '#040817'] as [string, string, string],
      text: '#ffffff', sub: '#b3bfdf', muted: '#8493bb',
      card: ['#0f1a3d', '#080f28'] as G2, line: '#33498a', lineV: '#6a49b8', lineO: '#b8661d',
      inner: '#0c1533', innerLine: '#25345f', div: '#2b3a68',
      blue: '#5b9bff', violet: '#b387ff', good: '#4be36b', orange: '#ffa726', red: '#ff5d6c',
      goodBg: ['#0f5a2c', '#0a3a1f'] as G2, goodLine: '#2ec45a',
      btn: ['#1b2a5c', '#111b40'] as G2,
    }
  : {
      page: ['#cfe2fd', '#e6f0ff', '#dbe8fd'] as [string, string, string],
      text: '#0d1440', sub: '#3f4a78', muted: '#66719b',
      card: ['#ffffff', '#f3f8ff'] as G2, line: '#ffffff', lineV: '#ffffff', lineO: '#ffffff',
      inner: '#eaf2ff', innerLine: '#dbe7fb', div: '#bccdea',
      blue: '#1565f0', violet: '#7a35ea', good: '#0a7d2c', orange: '#b45309', red: '#d92d3a',
      goodBg: ['#1fae45', '#0f8f34'] as G2, goodLine: '#0f8f34',
      btn: ['#ffffff', '#eaf2ff'] as G2,
    };
export const TECH_G: Record<'LTE' | 'NR', G2> = isDark
  ? { LTE: ['#1c7bff', '#0a3fc0'], NR: ['#9a45ff', '#5b1fc0'] } : { LTE: ['#2a8cff', '#0a5fea'], NR: ['#a455ff', '#6f2de0'] };
export const ltr = (x: string) => '\u2066' + x + '\u2069';

/** إطار البطاقات كلها */
export function DeckCard({ children, line = D.line, style }: { children: ReactNode; line?: string; style?: any }) {
  return (
    <View style={[s.cardWrap, { borderColor: line, shadowColor: isDark ? line : '#2456b8' }]}>
      <LinearGradient colors={D.card} style={[s.card, style]}>{children}</LinearGradient>
    </View>
  );
}
export function Bars4({ color, size = 20, on = 4 }: { color: string; size?: number; on?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 22 22">
      {[7, 11, 15, 19].map((v, i) => <Rect key={i} x={1 + i * 5.3} y={21 - v} width={4} height={v} rx={1.5} fill={color} opacity={i < on ? 1 : 0.35} />)}
    </Svg>
  );
}

const s = sheet({
  cardWrap: { borderRadius: 20, borderWidth: 1.2, shadowOpacity: isDark ? 0.35 : 0.14, shadowRadius: isDark ? 8 : 10, shadowOffset: { width: 0, height: isDark ? 0 : 4 }, elevation: isDark ? 0 : 3, backgroundColor: D.card[1] },
  card: { borderRadius: 18.5, padding: 10, gap: 8, overflow: 'hidden' },
});
