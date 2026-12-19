/** «شارك التقرير» في كاشف تقييد السرعة — صورة بألوان ثابتة (كحلي) مثل «شارك قراءتي». النص في utils/fupReport. */
import { useRef, useState } from 'react';
import { ActivityIndicator, Modal, Share, View as RNView } from 'react-native';
import { View, Text, Pressable } from '../i18n/rn';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FupReport, fmtMbps, fupText, fupWhen } from '../utils/fupReport';
import { Icon } from './Icon';
import { C } from './theme';
import { FONT } from './fonts';
import { sheet, tr } from '../i18n';

export function FupShare({ report, rates, color }: { report: FupReport; rates: number[]; color: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const shot = useRef<RNView>(null);
  const insets = useSafeAreaInsets();
  const text = fupText(report, tr);
  const top = Math.max(0.1, ...rates);

  const share = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const uri = await captureRef(shot, { format: 'png', quality: 1 });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: tr('شارك التقرير') });
      else await Share.share({ url: uri, message: text });
    } catch {
      await Share.share({ message: text }).catch(() => {});
    } finally { setBusy(false); }
  };

  return (
    <>
      <Pressable style={({ pressed }) => [s.btn, pressed && { opacity: 0.7 }]} onPress={() => setOpen(true)} accessibilityRole="button">
        <Icon name="share" size={16} color={C.text} />
        <Text style={s.btnTxt}>شارك التقرير</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)} statusBarTranslucent>
        <Pressable style={s.backdrop} onPress={() => setOpen(false)} />
        <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <View ref={shot as any} collapsable={false} style={s.card}>
            <View style={s.line}>
              <Text style={s.head}>فحص تقييد السرعة</Text>
              <Text style={s.when}>{fupWhen(report.at)}</Text>
            </View>
            <Text style={[s.title, { color }]}>{report.title}</Text>
            <View style={s.line}>
              <View style={s.tile}>
                <Text style={s.num}>{fmtMbps(report.avg)}<Text style={s.unit}> Mbps</Text></Text>
                <Text style={s.lbl}>المتوسط</Text>
              </View>
              <View style={s.tile}>
                <Text style={s.num}>{fmtMbps(report.peak)}<Text style={s.unit}> Mbps</Text></Text>
                <Text style={s.lbl}>أعلى سرعة</Text>
              </View>
            </View>
            {rates.length > 0 && (
              <View style={s.bars}>
                {rates.map((b, i) => <View key={i} style={{ flex: 1, height: Math.max(3, (b / top) * 40), borderRadius: 3, backgroundColor: color }} />)}
              </View>
            )}
            {report.facts.map(f => (
              <View key={f.k} style={s.line}>
                <Text style={s.fk}>{f.k}</Text>
                <Text style={s.fv} numberOfLines={1}>{f.v}</Text>
              </View>
            ))}
            <View style={[s.line, s.foot]}>
              <Text style={s.brand}>Bandly</Text>
              <Text style={s.when}>bandly.store</Text>
            </View>
          </View>
          <Text style={s.hint}>الصورة تنرسل كما هي — بدون رقم البرج ولا أي بيانات خاصة.</Text>
          <Pressable style={s.go} onPress={share} disabled={busy} accessibilityRole="button">
            {busy ? <ActivityIndicator color="#ffffff" /> : <Text style={s.goTxt}>شارك الصورة</Text>}
          </Pressable>
          <Pressable style={s.go2} onPress={() => Share.share({ message: text }).catch(() => {})} accessibilityRole="button">
            <Text style={s.go2Txt}>شارك كنص</Text>
          </Pressable>
        </View>
      </Modal>
    </>
  );
}

const s = sheet({
  btn: { minHeight: 46, borderRadius: 14, borderWidth: 1, borderColor: C.cardBorder, backgroundColor: C.card, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8 },
  btnTxt: { color: C.text, fontSize: 14, fontWeight: '800' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { backgroundColor: C.card, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 18, gap: 10 },
  card: { backgroundColor: '#0d1a30', borderRadius: 20, padding: 16, gap: 10, borderWidth: 1, borderColor: '#304868' },
  line: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  head: { color: '#a5b4ce', fontSize: 13, fontWeight: '800' },
  when: { color: '#a5b4ce', fontSize: 11, fontFamily: FONT.num },
  title: { fontSize: 17, lineHeight: 26, fontWeight: '900', textAlign: 'right' },
  tile: { flex: 1, backgroundColor: '#172640', borderRadius: 14, paddingVertical: 10, alignItems: 'center', gap: 2 },
  num: { color: '#ffffff', fontSize: 24, fontFamily: FONT.numHeavy },
  unit: { color: '#a5b4ce', fontSize: 11, fontFamily: FONT.num },
  lbl: { color: '#a5b4ce', fontSize: 12, fontWeight: '700' },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 42 },
  fk: { color: '#a5b4ce', fontSize: 13 },
  fv: { color: '#e5edff', fontSize: 13.5, fontWeight: '800', flexShrink: 1 },
  foot: { borderTopWidth: 1, borderTopColor: '#304868', paddingTop: 10 },
  brand: { color: '#628dfe', fontSize: 19, fontWeight: '900', fontFamily: FONT.num },
  hint: { color: C.sub, fontSize: 12, textAlign: 'center' },
  go: { backgroundColor: C.blue, borderRadius: 16, paddingVertical: 14, alignItems: 'center' },
  goTxt: { color: '#ffffff', fontSize: 16, fontWeight: '900' },
  go2: { borderRadius: 16, paddingVertical: 12, alignItems: 'center', borderWidth: 1, borderColor: C.cardBorder },
  go2Txt: { color: C.text, fontSize: 14, fontWeight: '800' },
});
