/** خانات إعداد واحد (LabItem kind=form) — القيم تنرسل JSON. كلمة المرور ما تتعبّى من الراوتر وتنمسح بعد الإرسال. */
import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { ScrollView, View, Text, Pressable, TextInput } from '../i18n/rn';
import { toLatinDigits } from '../i18n/lookup';
import type { LabField, LabItem } from '../drivers/types';
import { C } from './theme';

const start = (f: LabField[]) => Object.fromEntries(f.map(x => [x.key, x.value]));

export function LabForm({ item, disabled, onSubmit }: { item: LabItem; disabled: boolean; onSubmit: (json: string) => void }) {
  const fields = item.fields ?? [];
  const sig = JSON.stringify(start(fields));
  const [v, setV] = useState<Record<string, string>>(() => start(fields));
  const [open, setOpen] = useState<string | null>(null);
  // الراوتر رجّع قيم جديدة بعد الحفظ
  useEffect(() => { setV(JSON.parse(sig)); }, [sig]);
  const set = (k: string, x: string) => setV(o => ({ ...o, [k]: x }));

  const send = () => {
    const out = Object.fromEntries(fields.map(f => [f.key, f.type === 'text' ? toLatinDigits(v[f.key] ?? '').trim() : v[f.key] ?? '']));
    onSubmit(JSON.stringify(out));
  };

  const pick = (f: LabField) => {
    const list = f.options ?? [], many = list.length > 6;
    const chips = list.map(o => {
      const sel = v[f.key] === o.value;
      return (
        <Pressable key={o.value} disabled={disabled} onPress={() => { set(f.key, o.value); setOpen(null); }} accessibilityRole="radio" accessibilityState={{ checked: sel }}
          style={[s.opt, sel && { backgroundColor: C.blue, borderColor: C.blue }]}>
          <Text style={[s.optTxt, sel && { color: '#fff' }]}>{o.label}</Text>
        </Pressable>
      );
    });
    if (!many) return <View style={s.opts}>{chips}</View>;
    return (
      <>
        <Pressable disabled={disabled} onPress={() => setOpen(x => (x === f.key ? null : f.key))} accessibilityRole="button" style={s.input}>
          <Text style={s.val}>{list.find(o => o.value === v[f.key])?.label ?? (v[f.key] || 'اختر')}</Text>
        </Pressable>
        {open === f.key && <ScrollView nestedScrollEnabled style={{ maxHeight: 220, marginTop: 6 }}><View style={s.opts}>{chips}</View></ScrollView>}
      </>
    );
  };

  return (
    <View style={{ marginTop: 8, gap: 10 }}>
      {fields.map(f => (
        <View key={f.key}>
          {f.type === 'switch' ? (
            <Pressable disabled={disabled} onPress={() => set(f.key, v[f.key] === '1' ? '0' : '1')} accessibilityRole="switch" accessibilityState={{ checked: v[f.key] === '1' }} style={s.swRow}>
              <Text style={[s.label, { flex: 1, marginBottom: 0 }]}>{f.label}</Text>
              <View style={[s.sw, { backgroundColor: v[f.key] === '1' ? C.blue : C.track }]}><View style={[s.knob, v[f.key] === '1' ? { left: 22 } : { left: 2 }]} /></View>
            </Pressable>
          ) : <Text style={s.label}>{f.label}</Text>}
          {f.type === 'choice' && pick(f)}
          {(f.type === 'text' || f.type === 'password') && (
            <TextInput value={v[f.key] ?? ''} onChangeText={(x: string) => set(f.key, x)} editable={!disabled} secureTextEntry={f.type === 'password'} accessibilityLabel={f.label}
              autoCapitalize="none" autoCorrect={false} spellCheck={false} style={[s.input, s.val]} placeholderTextColor={C.muted} />
          )}
          {!!f.hint && <Text style={s.hint}>{f.hint}</Text>}
        </View>
      ))}
      <Pressable disabled={disabled} onPress={send} accessibilityRole="button" style={[s.btn, disabled && { opacity: 0.5 }]}>
        <Text style={s.btnTxt}>{item.btn ?? 'احفظ'}</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  label: { fontSize: 12, fontWeight: '700', color: C.sub, textAlign: 'right', marginBottom: 4 },
  hint: { fontSize: 11, color: C.sub, textAlign: 'right', marginTop: 3 },
  input: { borderWidth: 1, borderColor: C.cardBorder, borderRadius: 12, paddingHorizontal: 12, minHeight: 44, justifyContent: 'center', backgroundColor: C.rowBg },
  val: { fontSize: 14, fontWeight: '600', color: C.text, textAlign: 'left' },
  swRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, minHeight: 36 },
  sw: { width: 46, height: 26, borderRadius: 13 },
  knob: { position: 'absolute', top: 2, width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff' },
  opts: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6 },
  opt: { borderWidth: 1, borderColor: C.cardBorder, borderRadius: 999, paddingHorizontal: 12, minHeight: 34, justifyContent: 'center' },
  optTxt: { fontSize: 13, color: C.text, fontWeight: '600' },
  btn: { backgroundColor: C.blue, borderRadius: 999, minHeight: 42, justifyContent: 'center', alignItems: 'center' },
  btnTxt: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
