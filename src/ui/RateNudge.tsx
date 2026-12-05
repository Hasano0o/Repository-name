/** بطاقة «قيّم Bandly» بعد نجاح (utils/rateAsk.ts) — تطلع في صفحة الراوتر بس لما يستاهل، وتنقفل بـ ✕. */
import { useCallback, useState } from 'react';
import { Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { View, Text, Pressable } from '../i18n/rn';
import { rateDue, rateSeen } from '../store/rateAsk';
import { openWay, REVIEW_URL } from './HomeFooter';
import { C } from './theme';
import { sheet } from '../i18n';

export function RateNudge() {
  const [show, setShow] = useState(false);
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== 'ios' && Platform.OS !== 'android') return;
    let on = true;
    rateDue().then(v => { if (on) setShow(v); }).catch(() => {});
    return () => { on = false; };
  }, []));
  if (!show) return null;
  const close = (rated: boolean) => { setShow(false); rateSeen(rated).catch(() => {}); if (rated) openWay(REVIEW_URL); };
  return (
    <View style={s.card}>
      <Pressable style={s.x} onPress={() => close(false)} hitSlop={10} accessibilityLabel="إغلاق">
        <Text style={s.xTxt}>✕</Text>
      </Pressable>
      <Text style={s.title}>⭐ Bandly ضبط إشارتك؟</Text>
      <Text style={s.sub}>تقييمك في المتجر يخلي غيرك يلقى التطبيق لما يدوّر على حل للنت.</Text>
      <Pressable style={s.btn} onPress={() => close(true)}>
        <Text style={s.btnTxt}>{Platform.OS === 'ios' ? 'قيّم في App Store' : 'قيّم في Google Play'}</Text>
      </Pressable>
    </View>
  );
}

const s = sheet({
  card: { backgroundColor: C.goldSoft, borderRadius: 18, borderWidth: 1, borderColor: C.amber, padding: 14, gap: 6, marginTop: 10 },
  x: { position: 'absolute', left: 10, top: 8, zIndex: 2 },
  xTxt: { color: C.sub, fontSize: 15 },
  title: { color: C.text, fontSize: 15, fontWeight: '900', textAlign: 'right' },
  sub: { color: C.sub, fontSize: 12.5, lineHeight: 19, textAlign: 'right' },
  btn: { alignSelf: 'flex-end', backgroundColor: '#f5a524', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 9, marginTop: 4 },
  btnTxt: { color: '#ffffff', fontSize: 13.5, fontWeight: '900' },
});
