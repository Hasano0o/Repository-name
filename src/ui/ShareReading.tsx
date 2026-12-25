/**
 * «شارك قراءتي» — زر تحت بطاقات الإشارة في صفحة الراوتر: يعرض صورة القراءة (عليها Bandly ورابط الموقع)
 * والعضو يشاركها بالقروبات/الواتساب. الصورة بألوان ثابتة (كحلي) عشان تطلع نفسها بالفاتح والداكن.
 * المنطق والنص في src/utils/shareReading.ts.
 */
import { useRef, useState } from 'react';
import { Modal, Share, View as RNView, ActivityIndicator } from 'react-native';
import { View, Text, Pressable } from '../i18n/rn';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Signal } from '../drivers/types';
import { shareRows, shareText } from '../utils/shareReading';
import { C } from './theme';
import { FONT } from './fonts';
import { sheet } from '../i18n';

const LVL = ['#f87171', '#fbbf24', '#34d399', '#22d3ee'];
const SITE = 'bandly.store';

export function ShareReadingButton({ signal, carrier, neo }: { signal?: Signal | null; carrier?: string | null; /** زر التصميم الجديد (NeoReading) */ neo?: boolean }) {
  const rows = shareRows(signal);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const shot = useRef<RNView>(null);
  const insets = useSafeAreaInsets();
  if (!rows.length) return null;
  const text = shareText(rows, carrier || undefined);

  const share = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const uri = await captureRef(shot, { format: 'png', quality: 1 });
      if (await Sharing.isAvailableAsync()) {
        // الصورة وحدها ما تحمل نص في أغلب التطبيقات ← ننسخ الروابط برسالة بعدها
        await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'شارك قراءتي' });
      } else {
        await Share.share({ url: uri, message: text });
      }
    } catch {
      await Share.share({ message: text }).catch(() => {});
    } finally { setBusy(false); }
  };

  return (
    <>
      {neo ? (
        <Pressable style={({ pressed }) => [s.neo, pressed && { opacity: 0.8 }]} onPress={() => setOpen(true)} accessibilityRole="button">
          <Svg width={20} height={21} viewBox="0 0 24 25" fill="none">
            <Path d="M8 9.5H5.5a2 2 0 0 0-2 2V21a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-9.5a2 2 0 0 0-2-2H16M12 15.5V2.5M7.5 6.5L12 2l4.5 4.5" stroke="#2a1fb8" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
          <Text style={s.neoTxt} maxFontSizeMultiplier={1.15}>شارك قراءتي</Text>
        </Pressable>
      ) : (
        <Pressable style={({ pressed }) => [s.btn, pressed && { opacity: 0.7 }]} onPress={() => setOpen(true)} accessibilityRole="button">
          <Text style={s.btnTxt}>📤 شارك قراءتي</Text>
        </Pressable>
      )}
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)} statusBarTranslucent>
        <Pressable style={s.backdrop} onPress={() => setOpen(false)} />
        <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <RNView ref={shot} collapsable={false} style={s.card}>
            <Text style={s.cTitle}>📶 قراءة راوتري{carrier ? ` — ${carrier}` : ''}</Text>
            {rows.map(r => (
              <RNView key={r.tech} style={s.cRow}>
                <RNView style={s.cLine}>
                  <RNView style={[s.cDot, { backgroundColor: LVL[r.level] }]} />
                  <Text style={s.cTech} numberOfLines={1}>{r.tech}{r.band ? ` · ${r.band}` : ''}</Text>
                  <RNView style={{ flex: 1 }} />
                  <Text style={s.cNum} numberOfLines={1}>{r.rsrp}<Text style={s.cUnit}> dBm</Text></Text>
                </RNView>
                <RNView style={s.cLine}>
                  <Text style={[s.cVerdict, { color: LVL[r.level] }]}>{`إشارة ${r.verdict}`}</Text>
                  <RNView style={{ flex: 1 }} />
                  {typeof r.sinr === 'number' && <Text style={s.cNum2}>SINR {r.sinr} dB</Text>}
                </RNView>
              </RNView>
            ))}
            <RNView style={s.cFoot}>
              <Text style={s.cBrand}>Bandly</Text>
              <Text style={s.cSite} numberOfLines={1}>{SITE}</Text>
            </RNView>
          </RNView>
          <Text style={s.hint}>الصورة تنرسل كما هي — بدون رقم البرج ولا أي بيانات خاصة.</Text>
          <Pressable style={s.go} onPress={share} disabled={busy}>
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.goTxt}>شارك الصورة</Text>}
          </Pressable>
          <Pressable style={s.go2} onPress={() => Share.share({ message: text }).catch(() => {})}>
            <Text style={s.go2Txt}>شارك نص مع رابط التحميل</Text>
          </Pressable>
        </View>
      </Modal>
    </>
  );
}

const s = sheet({
  neo: { flexDirection: 'row-reverse', alignSelf: 'center', alignItems: 'center', justifyContent: 'center', gap: 11, backgroundColor: '#e2e2ff', borderRadius: 22, height: 40, minWidth: 192, paddingHorizontal: 24, borderWidth: 1, borderColor: '#ffffff' },
  neoTxt: { color: '#111a4d', fontFamily: FONT.semibold, fontSize: 15.5, lineHeight: 25 },
  btn: { alignSelf: 'center', marginTop: 8, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.55)', borderWidth: 1, borderColor: C.cardBorder },
  btnTxt: { color: C.text, fontSize: 13, fontWeight: '800' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { backgroundColor: C.card, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 18, gap: 10 },
  card: { backgroundColor: '#0d1a30', borderRadius: 20, padding: 18, gap: 12, borderWidth: 1, borderColor: '#304868' },
  cTitle: { color: '#e5edff', fontSize: 17, fontWeight: '900', textAlign: 'right' },
  cRow: { backgroundColor: '#172640', borderRadius: 14, paddingVertical: 10, paddingHorizontal: 12, gap: 4 },
  cLine: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  cDot: { width: 10, height: 10, borderRadius: 5 },
  cTech: { color: '#e5edff', fontSize: 15, fontWeight: '800', fontFamily: FONT.num },
  cNum: { color: '#ffffff', fontSize: 18, fontWeight: '800', fontFamily: FONT.num },
  cUnit: { color: '#a5b4ce', fontSize: 11 },
  cNum2: { color: '#a5b4ce', fontSize: 12, fontFamily: FONT.num },
  cVerdict: { fontSize: 13, fontWeight: '900' },
  cFoot: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderTopWidth: 1, borderTopColor: '#304868', paddingTop: 10 },
  cBrand: { color: '#628dfe', fontSize: 20, fontWeight: '900', fontFamily: FONT.num },
  cSite: { color: '#a5b4ce', fontSize: 11, flexShrink: 1, textAlign: 'left' },
  hint: { color: C.sub, fontSize: 12, textAlign: 'center' },
  go: { backgroundColor: C.blue, borderRadius: 16, paddingVertical: 14, alignItems: 'center' },
  goTxt: { color: C.onAccent, fontSize: 16, fontWeight: '900' },
  go2: { borderRadius: 16, paddingVertical: 12, alignItems: 'center', borderWidth: 1, borderColor: C.cardBorder },
  go2Txt: { color: C.text, fontSize: 14, fontWeight: '800' },
});
