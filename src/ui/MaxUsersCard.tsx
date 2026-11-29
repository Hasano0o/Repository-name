/* ═══ أقصى عدد أجهزة لكل شبكة واي فاي ═══
 * عضو (٢٩ نوفمبر، Green Packet D5H): «ما يتصل أكثر من ١٢ جهاز ومكتوب يدعم ٦٤» — حد الـ2.4 بالفيرموير ١٢،
 * والـ5G لين ١٠٠. البطاقة تعرض الحد الحالي لكل شبكة وتغيّره، وتوضح الحل (انقل الأجهزة للـ5G). */
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert } from 'react-native';
import { View, Text, Pressable } from '../i18n/rn';
import { SavedRouter } from '../store/routers';
import { withSession, routerWrite } from '../store/sessions';
import { GlassCard } from './GlassCard';
import { C, tBg, tFg } from './theme';
import { sheet } from '../i18n';

type Row = { band: '2.4' | '5'; value: number; max: number; on: boolean };

export function MaxUsersCard({ r }: { r: SavedRouter }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [edit, setEdit] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState<string>('');

  const load = useCallback(() => {
    withSession(r, async d => (d.getMaxUsers ? d.getMaxUsers() : null), false)
      .then(l => { setRows(l && l.length ? l : null); setEdit({}); })
      .catch(() => setRows(null));
  }, [r]);
  useEffect(() => { load(); }, [load]);

  if (!rows) return null;
  const at24 = rows.find(x => x.band === '2.4');
  const has5 = rows.some(x => x.band === '5');

  const save = async (x: Row, n: number) => {
    setBusy(x.band);
    try {
      await routerWrite(r, d => d.setMaxUsers!(x.band, n), { label: 'أقصى عدد أجهزة' });
      load();
    } catch (e: any) {
      Alert.alert('ما تغيّر', e?.message ?? String(e));
    } finally {
      setBusy('');
    }
  };

  return (
    <GlassCard title="أقصى عدد أجهزة" subtitle="كم جهاز يقدر يتصل على كل شبكة واي فاي" icon="👥" tint={C.blueSoft} defaultOpen={false}>
      <View style={{ gap: 10 }}>
        {rows.map(x => {
          const v = edit[x.band] ?? x.value;
          const step = (d: number) => setEdit({ ...edit, [x.band]: Math.max(1, Math.min(x.max, v + d)) });
          const changed = v !== x.value;
          return (
            <View key={x.band} style={s.row}>
              <View style={{ flex: 1 }}>
                <Text style={s.band}>{x.band === '5' ? 'شبكة 5G' : 'شبكة 2.4G'}{!x.on ? ' (طافية)' : ''}</Text>
                <Text style={s.lim}>{`الحد في راوترك: من ١ إلى ${x.max}`}</Text>
              </View>
              <View style={s.stepper}>
                <Pressable hitSlop={6} style={s.stepBtn} disabled={!!busy || v >= x.max} onPress={() => step(x.max >= 50 ? 4 : 1)}>
                  <Text style={[s.stepTxt, v >= x.max && { opacity: 0.3 }]}>+</Text>
                </Pressable>
                <Text style={s.val}>{v}</Text>
                <Pressable hitSlop={6} style={s.stepBtn} disabled={!!busy || v <= 1} onPress={() => step(x.max >= 50 ? -4 : -1)}>
                  <Text style={[s.stepTxt, v <= 1 && { opacity: 0.3 }]}>−</Text>
                </Pressable>
              </View>
              {changed && (
                <Pressable style={s.save} disabled={!!busy} onPress={() => save(x, v)}>
                  {busy === x.band ? <ActivityIndicator size="small" color="#fff" /> : <Text style={s.saveTxt}>احفظ</Text>}
                </Pressable>
              )}
            </View>
          );
        })}
        {!!at24 && at24.max <= 12 && (
          <Text style={s.note}>
            {has5
              ? '💡 شبكة 2.4G حدها ١٢ جهاز من الراوتر نفسه وما يزيد. رقم «٦٤ جهاز» في المواصفات = الشبكتين مع السلك. الحل: ارفع حد الـ5G وانقل الجوالات واللابتوبات والشاشات عليه، وخلّ الـ2.4 للأجهزة القديمة والكاميرات.'
              : '💡 شبكة 2.4G حدها ١٢ جهاز من الراوتر نفسه وما يزيد — الأجهزة الثابتة وصّلها بسلك LAN.'}
          </Text>
        )}
      </View>
    </GlassCard>
  );
}

const s = sheet({
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, backgroundColor: C.rowBg, borderRadius: 16, padding: 10 },
  band: { color: C.text, fontWeight: '800', fontSize: 14, textAlign: 'right' },
  lim: { color: C.sub, fontSize: 11.5, textAlign: 'right', marginTop: 2 },
  stepper: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  stepBtn: { width: 32, height: 32, borderRadius: 10, backgroundColor: tBg('#ffffff'), borderWidth: 1, borderColor: C.cardBorder, alignItems: 'center', justifyContent: 'center' },
  stepTxt: { color: tFg('#2f6bff'), fontSize: 19, fontWeight: '900', lineHeight: 21 },
  val: { color: C.text, fontSize: 18, fontWeight: '900', minWidth: 30, textAlign: 'center' },
  save: { backgroundColor: tBg('#2f6bff'), borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, minWidth: 52, alignItems: 'center' },
  saveTxt: { color: '#fff', fontWeight: '800', fontSize: 13 },
  note: { color: C.sub, fontSize: 12, lineHeight: 19, textAlign: 'right' },
});
