/** مربع أداة (صفحة الأبراج — تصميم حسن ٢٨ ديسمبر): أيقونة متوهجة + اسم + سطر، ٣ بالصف، ورقم اختياري فوق */
import { ReactNode } from 'react';
import { View, Text, Pressable } from '../i18n/rn';
import { K } from './PageKit';
import { isDark } from './theme';
import { FONT } from './fonts';
import { sheet } from '../i18n';

export function QuickTile({ icon, color, title, sub, value, onPress, disabled }: {
  icon: ReactNode; color: string; title: string; sub?: string; value?: string | number; onPress?: () => void; disabled?: boolean;
}) {
  return (
    <Pressable onPress={onPress} disabled={!onPress || disabled} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => [s.tile, disabled && { opacity: 0.5 }, pressed && { opacity: 0.75 }]}>
      {icon}
      <Text style={s.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{title}</Text>
      {!!sub && <Text style={s.sub} numberOfLines={2}>{sub}</Text>}
      {value !== undefined && <View style={[s.val, { borderColor: color + '88' }]}><Text style={[s.valT, { color }]} maxFontSizeMultiplier={1}>{value}</Text></View>}
    </Pressable>
  );
}

export function QuickGrid({ children }: { children: ReactNode }) {
  return <View style={s.grid}>{children}</View>;
}

const s = sheet({
  grid: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 },
  tile: { flexGrow: 1, flexBasis: '30%', minWidth: 0, minHeight: 92, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: 16, borderWidth: 1.2, borderColor: K.innerLine, backgroundColor: K.inner, paddingHorizontal: 5, paddingVertical: 9 },
  title: { color: K.text, fontSize: 12.5, lineHeight: 20, fontWeight: '800', textAlign: 'center', marginTop: 3 },
  sub: { color: K.sub, fontSize: 10.5, lineHeight: 15.5, fontWeight: '500', textAlign: 'center' },
  val: { position: 'absolute', top: 5, right: 5, borderRadius: 999, borderWidth: 1, backgroundColor: isDark ? '#050d2c' : '#ffffff', paddingHorizontal: 6 },
  valT: { fontSize: 11, lineHeight: 16, fontFamily: FONT.num },
});
