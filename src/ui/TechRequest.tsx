/**
 * نافذة «طلب خدمة» — من الدليل ومن ملف الفني.
 * to = فني معيّن: رسالة واتساب جاهزة له مباشرة (ما تمر على السيرفر). بدونه: الطلب يوصل لكل فنيين المدينة.
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Linking, Modal, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScrollView, View, Text, Pressable, TextInput } from '../i18n/rn';
import { sheet } from '../i18n';
import { requestTech, Tech, waNumber } from '../services/techs';
import { noteContact } from '../services/techContact';
import { addOrder, TechOrder } from '../store/techOrders';
import { D } from './TechDir';

const NEEDS = ['تركيب أنتينا', 'توجيه الأنتينا', 'تمديد كيبل', 'فحص الإشارة', 'إضافة أسلاك أنتنا للراوتر', 'صيانة راوتر', 'ضبط الراوتر', 'تحسين الأداء'];
const digits = (v: string) => v.replace(/[٠-٩]/g, c => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[^\d+]/g, '');

export interface ReqInit { city: string; to?: Tech }
export function TechRequest({ init, onClose, onOrder }: { init: ReqInit | null; onClose: () => void; onOrder?: (l: TechOrder[]) => void }) {
  const insets = useSafeAreaInsets();
  const [city, setCity] = useState('');
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [needs, setNeeds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (init) { setCity(init.city); setNeeds([]); setNote(''); } }, [init]);
  const to = init?.to;

  const send = async () => {
    const what = [...needs, note.trim()].filter(Boolean).join(' · ');
    if (to) {
      const lines = ['السلام عليكم، أبي خدمة من تطبيق Bandly', needs.length ? `الخدمة: ${needs.join('، ')}` : '', city.trim() ? `المدينة: ${city.trim()}` : '',
        name.trim() ? `الاسم: ${name.trim()}` : '', note.trim() ? `ملاحظة: ${note.trim()}` : ''].filter(Boolean).join('\n');
      try { await Linking.openURL(`https://wa.me/${waNumber(to.phone)}?text=${encodeURIComponent(lines)}`); }
      catch { Alert.alert('ما انفتح الواتساب', `تقدر تتصل عليه: ${to.phone}`); return; }
      onClose();
      noteContact(to, city.trim(), what).then(l => onOrder?.(l)).catch(() => {});
      return;
    }
    const p = digits(phone);
    if (!city.trim()) { Alert.alert('المدينة', 'اكتب مدينتك عشان يوصل الطلب لفنيينها.'); return; }
    if (!/^(\+?966|0)?5\d{8}$/.test(p)) { Alert.alert('رقم الجوال', 'اكتب رقم جوال صحيح عشان الفني يتواصل معك.'); return; }
    setBusy(true);
    try {
      const n = await requestTech({ city: city.trim(), phone: p, name: name.trim(), note: what });
      onOrder?.(await addOrder({ city: city.trim(), what }));
      onClose();
      Alert.alert('✓ وصل طلبك', n
        ? `انرسل لـ ${n} ${n === 1 ? 'فني' : 'فنيين'} في ${city.trim()} — بيتواصلون معك على جوالك.`
        : `ما فيه فنيين مسجلين في ${city.trim()} للحين، بس وصل طلبك لفريق Bandly وبنحاول نوفّر لك فني.`);
    } catch (e: any) {
      Alert.alert('ما انرسل', e?.message ?? 'جرّب بعد شوي');
    } finally { setBusy(false); }
  };

  return (
    <Modal visible={!!init} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <Pressable style={s.back} onPress={onClose} />
        <ScrollView style={{ maxHeight: '88%', flexGrow: 0 }} contentContainerStyle={[s.sheet, { paddingBottom: insets.bottom + 16 }]} keyboardShouldPersistTaps="handled">
          <View style={s.grip} />
          <Text style={s.title}>{to ? `طلب خدمة من ${to.name}` : 'طلب فني'}</Text>
          <Text style={s.sub}>{to ? 'نجهّز لك الرسالة وترسلها له من الواتساب.' : 'يوصل للفنيين المعتمدين في مدينتك ويتواصلون معك مباشرة.'}</Text>
          <Text style={s.lbl}>وش تحتاج؟</Text>
          <View style={s.needs}>
            {NEEDS.map(n => {
              const on = needs.includes(n);
              return (
                <Pressable key={n} style={[s.need, on && s.needOn]} accessibilityState={{ selected: on }} onPress={() => setNeeds(on ? needs.filter(x => x !== n) : [...needs, n])}>
                  <Text style={[s.needT, on && { color: '#ffffff' }]}>{n}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={s.lbl}>المدينة</Text>
          <TextInput value={city} onChangeText={setCity} placeholder="مثال: شرورة" placeholderTextColor={D.sub} style={s.input} />
          {!to && (<>
            <Text style={s.lbl}>رقم جوالك (واتساب)</Text>
            <TextInput value={phone} onChangeText={setPhone} placeholder="05xxxxxxxx" placeholderTextColor={D.sub} keyboardType="phone-pad" style={[s.input, { textAlign: 'left', writingDirection: 'ltr' }]} />
          </>)}
          <Text style={s.lbl}>اسمك وملاحظة <Text style={{ color: D.sub, fontWeight: '600' }}>(اختياري)</Text></Text>
          <TextInput value={name} onChangeText={setName} placeholder="الاسم" placeholderTextColor={D.sub} style={s.input} />
          <TextInput value={note} onChangeText={setNote} placeholder="مثلاً: الحي، نوع الراوتر، أفضل وقت للتواصل" placeholderTextColor={D.sub}
            style={[s.input, { marginTop: 8, minHeight: 64, textAlignVertical: 'top', paddingTop: 10 }]} multiline maxLength={200} />
          <Pressable onPress={send} disabled={busy} accessibilityRole="button" style={({ pressed }) => [s.send, (pressed || busy) && { opacity: 0.8 }]}>
            {busy ? <ActivityIndicator color="#ffffff" /> : <Text style={s.sendT}>{to ? 'افتح الواتساب' : 'أرسل الطلب'}</Text>}
          </Pressable>
          {!to && <Text style={s.priv}>🔒 رقمك يوصل لفنيين مدينتك بس، عشان يتواصلون معك.</Text>}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = sheet({
  back: { flex: 1, backgroundColor: 'rgba(8,12,30,0.5)' },
  sheet: { backgroundColor: D.card, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 18, gap: 4 },
  grip: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: D.line, marginBottom: 6 },
  title: { color: D.text, fontSize: 19, fontWeight: '800', textAlign: 'right' },
  sub: { color: D.sub, fontSize: 13, textAlign: 'right' },
  lbl: { color: D.text, fontSize: 13.5, fontWeight: '800', textAlign: 'right', marginTop: 12, marginBottom: 6 },
  needs: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 },
  need: { paddingHorizontal: 12, minHeight: 38, justifyContent: 'center', borderRadius: 999, backgroundColor: D.soft },
  needOn: { backgroundColor: '#5b2ee0' },
  needT: { color: D.text, fontSize: 13, fontWeight: '700' },
  input: { backgroundColor: D.soft, borderRadius: 14, paddingHorizontal: 12, minHeight: 46, color: D.text, fontSize: 15, textAlign: 'right' },
  send: { marginTop: 16, backgroundColor: '#2a7f26', borderRadius: 16, minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  sendT: { color: '#ffffff', fontSize: 16, fontWeight: '800' },
  priv: { color: D.sub, fontSize: 12, textAlign: 'center', marginTop: 8 },
});
