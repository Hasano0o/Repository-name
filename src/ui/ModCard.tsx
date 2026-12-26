/** «اكتشفنا في راوترك» — نتيجة services/modScan (تطلع في «مزايا تجريبية» لو الراوتر معدّل أو فيه برامج) */
import { StyleSheet } from 'react-native';
import { View, Text } from '../i18n/rn';
import type { ModInfo } from '../drivers/mods';
import { C, tBg, tFg } from './theme';

const TITLE: Record<ModInfo['kind'], string> = {
  openwrt: 'اكتشفنا في راوترك: OpenWrt',
  'srt-mod': 'اكتشفنا في راوترك: واجهة معدّلة',
  'hidden-luci': 'اكتشفنا في راوترك: صفحة OpenWrt مخفية',
};

export function ModCard({ info }: { info: ModInfo }) {
  const used = info.tools.filter(t => t.used), rest = info.tools.filter(t => !t.used);
  const row = (t: ModInfo['tools'][number]) => (
    <View key={t.key} style={s.row}>
      <Text style={s.name}>{t.name}</Text>
      <Text style={s.what}>{t.what}</Text>
    </View>
  );
  return (
    <View style={[s.card, { backgroundColor: tBg('#eef4ff') }]}>
      <Text style={s.title}>{TITLE[info.kind]}</Text>
      {!!used.length && <Text style={[s.sub, { color: tFg('#15803d') }]}>Bandly يستفيد منها ✓</Text>}
      {used.map(row)}
      {!!rest.length && <Text style={s.sub}>موجودة عندك — تستخدمها من صفحة الراوتر</Text>}
      {rest.map(row)}
      {info.kind === 'hidden-luci' && <Text style={s.what}>وصلتنا المعلومة، ونشوف وش نقدر نضيف منها.</Text>}
      {info.kind !== 'hidden-luci' && !!info.other.length && <Text style={s.what}>فيه برامج ثانية ما نعرفها — وصلتنا أسماؤها ونشوف وش نقدر نضيف منها.</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: 16, padding: 14, marginBottom: 14 },
  title: { fontSize: 16, fontWeight: '800', color: C.text, textAlign: 'right' },
  sub: { fontSize: 13, fontWeight: '700', color: C.sub, textAlign: 'right', marginTop: 10 },
  row: { marginTop: 6 },
  name: { fontSize: 14, fontWeight: '700', color: C.text, textAlign: 'right' },
  what: { fontSize: 13, color: C.sub, textAlign: 'right', marginTop: 2, lineHeight: 20 },
});
