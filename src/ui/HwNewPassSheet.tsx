/** «حط كلمة دخول جديدة» لراوتر H155 لسا على كلمة المصنع (drivers/huawei/newPass.ts). الكلمة ظاهرة عمداً: لو ضاعت يحتاج ضبط مصنع. */
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable, Text, TextInput, View } from '../i18n/rn';
import { sheet } from '../i18n';
import { cleanPassword } from '../utils/password';
import { newPassProblem } from '../drivers/huawei/newPass';
import { C } from './theme';

export function HwNewPassSheet({ current, onClose, onSubmit }: { current: string | null; onClose: () => void; onSubmit: (next: string) => void }) {
  const insets = useSafeAreaInsets();
  const [pw, setPw] = useState('');
  useEffect(() => { if (current !== null) setPw(''); }, [current]);
  if (current === null) return null;
  const next = cleanPassword(pw);
  const bad = newPassProblem(next, current);
  const go = () => Alert.alert('احفظ الكلمة قبل',
    `الكلمة الجديدة:\n${next}\n\nاكتبها أو صوّر الشاشة. لو ضاعت، الراوتر يحتاج ضبط مصنع.`,
    [{ text: 'أراجعها', style: 'cancel' }, { text: 'حفظتها، غيّرها', onPress: () => onSubmit(next) }]);
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={s.kav}>
        <Pressable style={s.backdrop} onPress={onClose} />
        <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <View style={s.grip} />
          <Text style={s.title}>كلمة دخول جديدة للراوتر</Text>
          <Text style={s.sub}>هذي كلمة صفحة الراوتر بس. الواي فاي وكلمته ما يتغيّرون.</Text>
          <TextInput style={s.input} value={pw} onChangeText={setPw} placeholder="الكلمة الجديدة" placeholderTextColor={C.sub}
            autoCapitalize="none" autoCorrect={false} spellCheck={false} autoComplete="off" maxLength={32} autoFocus />
          <Text style={s.hint}>{pw ? bad ?? 'ممتازة ✓' : '٨ خانات أو أكثر: حرف كبير وحرف صغير ورقم'}</Text>
          <Pressable style={[s.btn, !!bad && s.off]} disabled={!!bad} onPress={go}>
            <Text style={s.btnTxt}>غيّر الكلمة</Text>
          </Pressable>
          <Text style={s.note}>خلّك قريب من الراوتر، ولا تقفل التطبيق لين يخلص.</Text>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = sheet({
  kav: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { backgroundColor: C.card, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 18, gap: 8 },
  grip: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.cardBorder, marginBottom: 6 },
  title: { color: C.text, fontSize: 18, fontWeight: '900', textAlign: 'right' },
  sub: { color: C.sub, fontSize: 13, lineHeight: 20, textAlign: 'right' },
  input: { backgroundColor: C.rowBg, borderRadius: 14, paddingHorizontal: 12, minHeight: 50, color: C.text, fontSize: 18, fontWeight: '700', textAlign: 'left', borderWidth: 1, borderColor: C.cardBorder },
  hint: { color: C.sub, fontSize: 13, textAlign: 'right' },
  btn: { marginTop: 8, backgroundColor: C.blue, borderRadius: 16, paddingVertical: 14, alignItems: 'center' },
  off: { opacity: 0.45 },
  btnTxt: { color: C.onAccent, fontSize: 16, fontWeight: '900' },
  note: { color: C.sub, fontSize: 12, textAlign: 'center' },
});
