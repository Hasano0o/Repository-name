/**
 * «اربط جهاز ثاني» في شاشة Bandly Pro (٢٨ ديسمبر ٢٠٢٦ — طلب عضو معه آيفون وأندرويد).
 * المشترك: يطلع كود + يشوف أجهزته ويفكها · غير المشترك: يدخل الكود · المربوط: يفك نفسه.
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert } from 'react-native';
import { View, Text, TextInput, Pressable } from '../i18n/rn';
import { P } from './Pro';
import { FONT } from './fonts';
import { sheet, tr } from '../i18n';
import { newLinkCode, linkedDevices, unlinkDevice, enterLinkCode, unlinkMe, LinkedDevice } from '../services/pro';
import { cleanCode, ProWhy } from '../utils/proCore';

export function ProLinkCard({ why }: { why: ProWhy }) {
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [devs, setDevs] = useState<LinkedDevice[]>([]);
  const owner = why === 'sub';

  useEffect(() => {
    if (owner) linkedDevices().then(setDevs).catch(() => {});
  }, [owner]);

  // الكود يختفي لما ينتهي وقته، ونحدّث الأجهزة وهو ظاهر عشان المشترك يشوف جهازه انربط
  useEffect(() => {
    if (!code) return;
    const end = setTimeout(() => setCode(null), 10 * 60_000);
    const poll = setInterval(() => { linkedDevices().then(setDevs).catch(() => {}); }, 15_000);
    return () => { clearTimeout(end); clearInterval(poll); };
  }, [code]);

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (e: any) { Alert.alert(tr('ما كمل الربط'), tr(String(e?.message ?? e).slice(0, 200))); } finally { setBusy(false); }
  };

  const askUnlink = (fn: () => Promise<void>) => Alert.alert(tr('نفك الربط؟'), tr('مزايا Pro تقفل على الجهاز المربوط، وتقدر تربطه مرة ثانية بكود جديد.'), [
    { text: tr('إلغاء'), style: 'cancel' },
    { text: tr('فك الربط'), style: 'destructive', onPress: () => { void run(fn); } },
  ]);

  return (
    <View style={s.card}>
      <Text style={s.title}>{owner ? 'اربط جهاز ثاني' : why === 'link' ? 'هالجهاز مربوط' : 'مشترك من جهاز ثاني؟'}</Text>
      <Text style={s.sub}>
        {owner
          ? 'اشتراكك يفتح على جهازين زيادة، آيفون أو أندرويد، بدون ما تدفع مرة ثانية.'
          : why === 'link'
            ? 'مزايا Pro مفتوحة هنا طول ما اشتراكك شغال على جهازك الأول.'
            : 'افتح Bandly Pro في جهازك المشترك، واضغط «اربط جهاز ثاني»، واكتب الكود هنا.'}
      </Text>

      {owner && (code ? (
        <View style={s.codeBox}>
          <Text style={s.code} selectable>{code}</Text>
          <Text style={s.hint}>اكتبه في جهازك الثاني: الإعدادات ← Bandly Pro. صالح ١٠ دقايق ومرة وحدة.</Text>
        </View>
      ) : (
        <Btn label="طلّع لي كود" busy={busy} onPress={() => run(async () => { const r = await newLinkCode(); setCode(r.code); setDevs(r.devices); })} />
      ))}

      {owner && devs.map(d => (
        <View key={d.id} style={s.dev}>
          <Text style={s.devName} numberOfLines={1}>{d.name}</Text>
          <Pressable hitSlop={8} disabled={busy} accessibilityRole="button" style={({ pressed }) => [s.unlink, pressed && { opacity: 0.6 }]}
            onPress={() => askUnlink(async () => { setDevs(await unlinkDevice(d.id)); })}>
            <Text style={s.unlinkTxt}>فك الربط</Text>
          </Pressable>
        </View>
      ))}

      {why === 'link' && <Btn quiet label="فك الربط" busy={busy} onPress={() => askUnlink(unlinkMe)} />}

      {!owner && why !== 'link' && (
        <>
          <TextInput style={s.input} value={typed} onChangeText={v => setTyped(cleanCode(v))} keyboardType="number-pad"
            placeholder="000000" placeholderTextColor={P.faint} accessibilityLabel={tr('كود الربط')} />
          <Btn label="اربط" busy={busy} disabled={typed.length !== 6} onPress={() => run(async () => {
            await enterLinkCode(typed);
            setTyped('');
            Alert.alert(tr('انربط جهازك ✅'), tr('كل المزايا مفتوحة.'));
          })} />
        </>
      )}
    </View>
  );
}

function Btn({ label, onPress, busy, disabled, quiet }: { label: string; onPress: () => void; busy: boolean; disabled?: boolean; quiet?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={busy || disabled} accessibilityRole="button"
      style={({ pressed }) => [s.btn, quiet && s.btnQuiet, (busy || disabled) && { opacity: 0.5 }, pressed && { opacity: 0.8 }]}>
      {busy ? <ActivityIndicator color={quiet ? P.violet : '#fff'} /> : <Text style={[s.btnTxt, quiet && { color: P.violet }]}>{label}</Text>}
    </Pressable>
  );
}

const s = sheet({
  card: { backgroundColor: P.card, borderRadius: 22, borderWidth: 1, borderColor: P.border, padding: 16, gap: 10 },
  title: { fontFamily: FONT.bold, color: P.text, fontSize: 16, textAlign: 'right' },
  sub: { fontFamily: FONT.regular, color: P.sub, fontSize: 13, lineHeight: 21, textAlign: 'right' },
  codeBox: { backgroundColor: P.violetSoft, borderRadius: 18, padding: 14, gap: 6, alignItems: 'center' },
  code: { fontFamily: FONT.bold, color: P.violet, fontSize: 34, letterSpacing: 6, writingDirection: 'ltr' },
  hint: { fontFamily: FONT.regular, color: P.sub, fontSize: 12.5, lineHeight: 20, textAlign: 'center' },
  dev: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: P.border, paddingTop: 8 },
  devName: { flex: 1, fontFamily: FONT.medium, color: P.text, fontSize: 14, textAlign: 'right' },
  unlink: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 },
  unlinkTxt: { fontFamily: FONT.medium, color: '#e5484d', fontSize: 13.5 },
  input: { borderWidth: 1.5, borderColor: P.border, borderRadius: 16, minHeight: 54, textAlign: 'center', fontFamily: FONT.bold, fontSize: 24, letterSpacing: 6, color: P.text },
  btn: { backgroundColor: P.violet, borderRadius: 16, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  btnQuiet: { backgroundColor: P.violetSoft },
  btnTxt: { fontFamily: FONT.bold, color: '#fff', fontSize: 15 },
});
