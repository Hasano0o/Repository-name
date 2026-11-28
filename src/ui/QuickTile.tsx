/** مربع «نظرة سريعة» (شاشة الأبراج — تصميم ٢٨ نوفمبر): أيقونة بخلفية ملوّنة + عنوان + سطر + رقم اختياري */
import { ReactNode } from 'react';
import { View, Text, Pressable } from '../i18n/rn';
import { C, isDark } from './theme';
import { sheet } from '../i18n';

export function QuickTile({ icon, color, title, sub, value, onPress, children }: {
  icon: string; color: string; title: string; sub?: string; value?: string | number;
  onPress?: () => void; children?: ReactNode;
}) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [s.tile, pressed && { opacity: 0.85 }]}>
      <View style={[s.ic, { backgroundColor: color + (isDark ? '2b' : '1c') }]}><Text style={s.icTxt}>{icon}</Text></View>
      <View style={s.bottom}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.title} numberOfLines={1}>{title}</Text>
          {!!sub && <Text style={s.sub} numberOfLines={2}>{sub}</Text>}
        </View>
        {value !== undefined && <Text style={[s.val, { color }]}>{value}</Text>}
      </View>
      {children}
    </Pressable>
  );
}

/** شبكة عمودين */
export function QuickGrid({ children }: { children: ReactNode }) {
  return <View style={s.grid}>{children}</View>;
}

const s = sheet({
  grid: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 10 },
  tile: {
    flexGrow: 1, flexBasis: '45%', minHeight: 112, justifyContent: 'space-between',
    backgroundColor: C.card, borderRadius: 20, borderWidth: 1, borderColor: C.cardBorder, padding: 13,
    shadowColor: C.shadow, shadowOpacity: isDark ? 0 : 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: isDark ? 0 : 1,
  },
  ic: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-end' },
  icTxt: { fontSize: 16 },
  bottom: { flexDirection: 'row-reverse', alignItems: 'flex-end', gap: 6, marginTop: 10 },
  title: { color: C.text, fontSize: 13.5, fontWeight: '800', textAlign: 'right' },
  sub: { color: C.sub, fontSize: 11.5, textAlign: 'right', marginTop: 2 },
  val: { fontSize: 24, fontWeight: '900', lineHeight: 28 },
});
