/**
 * «فيه تحديث في المتجر» — نافذة أول ما يفتح التطبيق (٦ ديسمبر، طلب حسن) ← زر يوديه للمتجر مباشرة.
 * تطلع بس لو bandly-store.json في الرسيفر يقول فيه بناء أحدث من اللي على الجوال (live-server/store-update.sh).
 * عادي: مرة باليوم و«بعدين» يقفلها · إجباري (min): بدون «بعدين».
 */
import { useEffect, useState } from 'react';
import { Modal } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, Text, View } from '../i18n/rn';
import { checkStoreUpdate, markStoreSeen, openStore } from '../services/storeUpdate';
import type { StoreAsk } from '../utils/storeUpdateCore';
import { SAUDI_INTRO_ON } from './SaudiIntro';
import { Icon } from './Icon';
import { FONT } from './fonts';
import { C } from './theme';
import { sheet } from '../i18n';

export function StoreUpdate() {
  const [ask, setAsk] = useState<StoreAsk | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const a = await checkStoreUpdate();
      if (!a || !alive) return;
      if (SAUDI_INTRO_ON) await new Promise(r => setTimeout(r, 3500));
      if (alive) setAsk(a);
    })();
    return () => { alive = false; };
  }, []);

  if (!ask) return null;
  const later = () => { markStoreSeen(ask.latest); setAsk(null); };
  const go = () => { markStoreSeen(ask.latest); void openStore(); if (!ask.force) setAsk(null); };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={ask.force ? () => {} : later}>
      <View style={s.backdrop}>
        <View style={s.card}>
          <LinearGradient colors={['#1d2b64', '#2563eb']} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={s.head}>
            <View style={s.ring} />
            <View style={s.badge}><Icon name="spark" size={24} color="#fff" stroke={2.2} /></View>
            <Text style={s.kicker}>{ask.force ? 'تحديث مهم' : 'تحديث جديد في المتجر'}</Text>
            <Text style={s.title}>{ask.title}</Text>
          </LinearGradient>
          <View style={s.body}>
            <Text style={s.text}>{ask.body}</Text>
            {ask.notes.map(n => (
              <View key={n} style={s.row}>
                <Text style={s.dot}>✓</Text>
                <Text style={s.rowTxt}>{n}</Text>
              </View>
            ))}
          </View>
          <Pressable onPress={go} style={({ pressed }) => [s.btn, pressed && { opacity: 0.85 }]}>
            <Text style={s.btnTxt}>حدّث الحين</Text>
          </Pressable>
          {!ask.force && (
            <Pressable onPress={later} hitSlop={8} style={({ pressed }) => [s.later, pressed && { opacity: 0.6 }]}>
              <Text style={s.laterTxt}>بعدين</Text>
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
}

const s = sheet({
  backdrop: { flex: 1, backgroundColor: 'rgba(8,12,30,0.6)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 420, backgroundColor: C.card, borderRadius: 28, overflow: 'hidden', paddingBottom: 12 },
  head: { padding: 20, paddingBottom: 18, gap: 6, overflow: 'hidden', alignItems: 'flex-end' },
  ring: { position: 'absolute', width: 180, height: 180, borderRadius: 90, borderWidth: 22, borderColor: 'rgba(255,255,255,0.07)', left: -50, top: -60 },
  badge: { width: 48, height: 48, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  kicker: { fontFamily: FONT.medium, color: '#c7d2fe', fontSize: 13, textAlign: 'right' },
  title: { fontFamily: FONT.bold, color: '#ffffff', fontSize: 21, textAlign: 'right' },
  body: { padding: 18, paddingBottom: 8, gap: 8 },
  text: { fontFamily: FONT.regular, color: C.text, fontSize: 14.5, lineHeight: 23, textAlign: 'right' },
  row: { flexDirection: 'row-reverse', gap: 8, alignItems: 'flex-start' },
  dot: { fontFamily: FONT.bold, color: '#16a34a', fontSize: 14 },
  rowTxt: { flex: 1, fontFamily: FONT.regular, color: C.sub, fontSize: 13.5, lineHeight: 21, textAlign: 'right' },
  btn: { marginHorizontal: 16, marginTop: 8, minHeight: 50, borderRadius: 16, backgroundColor: '#2563eb', alignItems: 'center', justifyContent: 'center' },
  btnTxt: { fontFamily: FONT.bold, color: '#ffffff', fontSize: 16 },
  later: { alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 24, marginTop: 2 },
  laterTxt: { fontFamily: FONT.medium, color: C.sub, fontSize: 14 },
});
