/**
 * «تحديد السرعة» لجهاز — بالميجا، لراوتر صفحته تدعمها (TP-Link الواجهة الجديدة، ٢٥ ديسمبر).
 * الحد ينحفظ في الراوتر نفسه. غير «أولوية السرعة» (ZTE) اللي ما فيها أرقام.
 */
import { useState } from 'react';
import { Modal } from 'react-native';
import { View, Text, Pressable } from '../i18n/rn';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SpeedLimit } from '../drivers/types';
import { C } from './theme';
import { sheet } from '../i18n';

const DOWN = [0, 1, 2, 5, 10, 20, 50], UP = [0, 1, 2, 5, 10];

export function SpeedLimitSheet({ name, cur, busy, onSave, onClose }: {
  name: string; cur: SpeedLimit; busy: boolean; onSave: (l: SpeedLimit) => void; onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [down, setDown] = useState(cur.downKbps);
  const [up, setUp] = useState(cur.upKbps);
  const chips = (list: number[], v: number, set: (n: number) => void) => (
    <View style={s.chips}>
      {list.map(m => {
        const on = v === m * 1024;
        return (
          <Pressable key={m} style={[s.chip, on && s.chipOn]} onPress={() => set(m * 1024)} accessibilityRole="button">
            <Text style={[s.chipTxt, on && { color: C.onAccent }]}>{m ? `${m} Mbps` : 'بدون حد'}</Text>
          </Pressable>
        );
      })}
    </View>
  );
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={s.backdrop} onPress={onClose} />
      <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <Text style={s.title}>تحديد السرعة</Text>
        <Text style={s.sub}>{name}</Text>
        <Text style={s.label}>أعلى سرعة تنزيل</Text>
        {chips(DOWN, down, setDown)}
        <Text style={s.label}>أعلى سرعة رفع</Text>
        {chips(UP, up, setUp)}
        <Pressable style={[s.btn, busy && { opacity: 0.5 }]} disabled={busy} onPress={() => onSave({ downKbps: down, upKbps: up })} accessibilityRole="button">
          <Text style={s.btnTxt}>{busy ? 'جاري الحفظ…' : 'حفظ'}</Text>
        </Pressable>
        <Text style={s.note}>الراوتر يلغي أولوية هالجهاز ويطفي تسريع NAT لما تحط حد، وممكن تنزل سرعة البيت لو باقتك عالية.</Text>
      </View>
    </Modal>
  );
}

const s = sheet({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { backgroundColor: C.card, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 18, gap: 8 },
  title: { color: C.text, fontSize: 18, fontWeight: '900', textAlign: 'right' },
  sub: { color: C.sub, fontSize: 13, textAlign: 'right' },
  label: { color: C.text, fontSize: 13, fontWeight: '800', textAlign: 'right', marginTop: 8 },
  chips: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: C.rowBg, borderRadius: 14, borderWidth: 1.5, borderColor: C.cardBorder, paddingHorizontal: 12, paddingVertical: 9 },
  chipOn: { backgroundColor: C.blue, borderColor: C.blue },
  chipTxt: { color: C.text, fontSize: 13, fontWeight: '800' },
  btn: { marginTop: 12, backgroundColor: C.blue, borderRadius: 16, paddingVertical: 14, alignItems: 'center' },
  btnTxt: { color: C.onAccent, fontSize: 16, fontWeight: '900' },
  note: { color: C.sub, fontSize: 11.5, lineHeight: 18, textAlign: 'center', marginTop: 4 },
});
