/**
 * «عدّل الجهاز» — العضو يسمّي أي جهاز متصل ويختار له أيقونة (اقتراح عضو ٥ ديسمبر).
 * ينحفظ على الجوال بالـ MAC (store/devNames.ts) لكل الراوترات. ولو الراوتر يقبل (onRouter) ينكتب الاسم فيه كمان (اقتراح عضو ٢٩ ديسمبر).
 */
import { useEffect, useState } from 'react';
import { Modal, KeyboardAvoidingView, Platform } from 'react-native';
import { View, Text, Pressable, TextInput } from '../i18n/rn';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ConnectedDevice } from '../drivers/types';
import { saveNick, useDevNicks } from '../store/devNames';
import { nameToSave, NICK_ICONS, NICK_MAX, nickOf, startName } from '../utils/devNames';
import { deviceIcon } from './DeviceRow';
import { Icon } from './Icon';
import { C } from './theme';
import { sheet } from '../i18n';

export function DeviceNameSheet({ device, onClose, onRouter }: {
  device: ConnectedDevice | null; onClose: () => void;
  /** الراوتر يقبل تغيير الاسم ← نكتبه فيه بعد الحفظ في الجوال */
  onRouter?: (d: ConnectedDevice, name: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const nicks = useDevNicks();
  const cur = nickOf(nicks, device?.mac);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState<string | undefined>();

  useEffect(() => {
    if (!device) return;
    setName(startName(cur, device.name));
    setIcon(cur?.icon);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [device?.mac]);

  if (!device) return null;
  const autoIcon = deviceIcon(device.name);
  const save = async () => {
    const send = nameToSave(name, device.name);
    await saveNick(device.mac, { name: send, icon });
    onClose();
    if (send && onRouter) onRouter(device, send);
  };
  const orig = device.hostName && device.hostName !== device.name ? device.hostName : undefined;
  const reset = async () => {
    await saveNick(device.mac, null);
    onClose();
    if (orig && onRouter) onRouter(device, orig);
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={s.kav}>
        <Pressable style={s.backdrop} onPress={onClose} />
        <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <View style={s.grip} />
          <Text style={s.title}>عدّل الجهاز</Text>
          <Text style={s.sub}>
            {device.name ? `اسمه في الراوتر: ${device.name}` : 'الراوتر ما يعطي اسم لهالجهاز'}
            {`\n${[device.ip, device.mac].filter(Boolean).join(' · ')}`}
          </Text>

          <Text style={s.label}>الاسم</Text>
          <View style={s.inputRow}>
            <TextInput
              style={s.input}
              value={name}
              onChangeText={setName}
              placeholder={device.name || 'مثال: جوال أبوي'}
              placeholderTextColor={C.sub}
              maxLength={NICK_MAX}
              autoFocus={!cur}
              returnKeyType="done"
              onSubmitEditing={save}
            />
            {!!name && (
              <Pressable onPress={() => setName('')} hitSlop={6} style={s.clear} accessibilityRole="button" accessibilityLabel="امسح الاسم">
                <View style={{ transform: [{ rotate: '45deg' }] }}><Icon name="plus" size={18} color={C.sub} stroke={2.4} /></View>
              </Pressable>
            )}
          </View>

          <Text style={s.label}>الأيقونة</Text>
          <View style={s.icons}>
            {NICK_ICONS.map(ic => {
              const on = (icon ?? autoIcon) === ic;
              return (
                <Pressable key={ic} style={[s.ic, on && s.icOn]} onPress={() => setIcon(ic === autoIcon && !cur?.icon ? undefined : ic)}>
                  <Text style={s.icTxt}>{ic}</Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable style={s.btn} onPress={save}>
            <Text style={s.btnTxt}>حفظ</Text>
          </Pressable>
          {(!!cur || (!!orig && !!onRouter)) && (
            <Pressable style={s.btn2} onPress={reset}>
              <Text style={s.btn2Txt}>رجّع الاسم الأصلي</Text>
            </Pressable>
          )}
          <Text style={s.note}>{onRouter ? 'الاسم ينحفظ في جوالك وينتقل للراوتر نفسه. الأيقونة في جوالك بس.' : 'الاسم محفوظ في جوالك بس — ما يتغيّر شي في الراوتر.'}</Text>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = sheet({
  kav: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { backgroundColor: C.card, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 18, gap: 6, maxHeight: '88%' },
  grip: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.cardBorder, marginBottom: 6 },
  title: { color: C.text, fontSize: 18, fontWeight: '900', textAlign: 'right' },
  sub: { color: C.sub, fontSize: 12.5, lineHeight: 19, textAlign: 'right', marginBottom: 4 },
  label: { color: C.text, fontSize: 13, fontWeight: '800', textAlign: 'right', marginTop: 8 },
  inputRow: { flexDirection: 'row-reverse', alignItems: 'center', backgroundColor: C.rowBg, borderRadius: 14, borderWidth: 1, borderColor: C.cardBorder },
  input: { flex: 1, minWidth: 0, paddingHorizontal: 12, minHeight: 46, color: C.text, fontSize: 15, textAlign: 'right' },
  clear: { width: 42, height: 46, alignItems: 'center', justifyContent: 'center' },
  icons: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 },
  ic: { width: 44, height: 44, borderRadius: 12, backgroundColor: C.rowBg, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'transparent' },
  icOn: { borderColor: C.blue, backgroundColor: C.blueSoft },
  icTxt: { fontSize: 22 },
  btn: { marginTop: 14, backgroundColor: C.blue, borderRadius: 16, paddingVertical: 14, alignItems: 'center' },
  btnTxt: { color: C.onAccent, fontSize: 16, fontWeight: '900' },
  btn2: { borderRadius: 16, paddingVertical: 12, alignItems: 'center', borderWidth: 1, borderColor: C.cardBorder },
  btn2Txt: { color: C.text, fontSize: 14, fontWeight: '800' },
  note: { color: C.sub, fontSize: 11.5, textAlign: 'center', marginTop: 6 },
});
