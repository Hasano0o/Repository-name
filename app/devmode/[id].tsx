/**
 * «خيارات المطوّر» (هواوي — ١٩ ديسمبر، طلب حسن): تثبيت ترددات 5G في فيرموير هواوي الجديد داخل صفحة مخفية (Developer options).
 * الشاشة تدخلها وتقول هل هي مفتوحة، وتاخذ كلمتها لو الشركة حاطة كلمة ثانية. ما نخمّن كلمات — الغلط يقفل الراوتر.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { ScrollView, View, Text, TextInput, Pressable } from '../../src/i18n/rn';
import { useLocalSearchParams, router, Href } from 'expo-router';
import { SavedRouter, getRouter, getDevPassword, setDevPassword } from '../../src/store/routers';
import { withSession } from '../../src/store/sessions';
import { reportError } from '../../src/services/errors';
import type { DevModeState } from '../../src/drivers/types';
import { Icon } from '../../src/ui/Icon';
import { C, R, S, tBd, tBg, tFg } from '../../src/ui/theme';
import { sheet } from '../../src/i18n';

const INFO: Record<DevModeState, { color: string; title: string; why: string }> = {
  open: { color: '#12b76a', title: 'تثبيت الترددات مفتوح', why: 'دخلنا صفحة المطوّر وقرينا القفل. تقدر تثبّت ترددات 4G و5G.' },
  password: { color: '#e5484d', title: 'صفحة المطوّر لها كلمة ثانية', why: 'الراوتر رفض الكلمة. اكتب كلمة Developer options تحت لو تعرفها، أو اطلبها من شركتك.' },
  locked: { color: '#f79009', title: 'الدخول مقفول مؤقتاً', why: 'الراوتر قفل الدخول بعد محاولات غلط. انتظر ٥ دقايق واضغط «افحص».' },
  off: { color: '#70799b', title: 'تحديد النطاق مو موجود', why: 'الراوتر يقول إن تحديد النطاق مطفي في نسخته. تقدر تستخدم «وضع الشبكة»، و5G يبقى تلقائي.' },
  blocked: { color: '#f79009', title: 'دخلنا والراوتر يمنع القفل', why: 'الكلمة صحيحة، والراوتر يمنع قراءة القفل. أعد تشغيل الراوتر وافحص مرة ثانية، ولو تكررت أرسل تشخيص.' },
  lteonly: { color: '#3b82f6', title: 'قفل 5G غير متاح بفرمويرك', why: 'راوترك يقفل باند 4G والخلية بس — قفل ترددات 5G مو موجود في فيرموير راوترك، والقيد من المودم نفسه. ثبّت باند 4G أو ثبّت على خلية.' },
};

export default function DevMode() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [info, setInfo] = useState<SavedRouter | null>(null);
  const [state, setState] = useState<DevModeState | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [pw, setPw] = useState('');
  const [show, setShow] = useState(false);
  const alive = useRef(true);

  const check = useCallback(async (r: SavedRouter, newPw?: string) => {
    setBusy(true); setErr('');
    try {
      if (newPw !== undefined) await setDevPassword(r.id, newPw);
      const st = await withSession(r, async d => {
        if (!d.developerMode) throw new Error('خيارات المطوّر لراوترات هواوي بس');
        if (newPw !== undefined) d.setDevPassword?.(newPw);
        return (await d.developerMode()).state;
      }, false);
      if (alive.current) setState(st);
    } catch (e: any) {
      if (alive.current) { setState(null); setErr(e?.message ?? 'فشل الفحص'); }
      reportError('devmode', e, r);
    } finally {
      if (alive.current) setBusy(false);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    (async () => {
      const r = await getRouter(id);
      if (!alive.current) return;
      if (!r) { setErr('الراوتر غير موجود'); return; }
      setInfo(r);
      const saved = await getDevPassword(r.id);
      if (alive.current) setPw(saved);
      await check(r);
    })();
    return () => { alive.current = false; };
  }, [id, check]);

  const v = state ? INFO[state] : null;
  const off = busy || !info;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: S.lg, paddingBottom: 40, gap: 12 }} keyboardShouldPersistTaps="handled">
      <View style={[s.card, !!v && { borderColor: tBd(v.color + '66'), backgroundColor: tBg(v.color + '14') }]}>
        <Text style={[s.title, !!v && { color: tFg(v.color) }]}>{busy ? 'جاري فحص صفحة المطوّر…' : v ? v.title : 'صفحة المطوّر في راوترك'}</Text>
        <Text style={s.txt}>{v && !busy ? v.why : 'تثبيت ترددات 5G في راوترات هواوي الجديدة داخل صفحة مخفية اسمها Developer options.'}</Text>
        {!!err && !busy && <Text style={[s.txt, { color: tFg('#e5484d') }]}>{err}</Text>}
        {(state === 'open' || state === 'lteonly') && !busy ? (
          <>
            <Pressable onPress={() => router.push(`/bands/${id}` as Href)} accessibilityRole="button" style={s.btn}>
              <Text style={s.btnTxt}>{state === 'lteonly' ? 'ثبّت باند 4G' : 'ثبّت الترددات'}</Text>
            </Pressable>
            <Pressable onPress={() => router.push(`/towers/${id}` as Href)} accessibilityRole="button" style={s.ghost}>
              <Text style={s.ghostTxt}>ثبّت على خلية</Text>
            </Pressable>
          </>
        ) : (
          <Pressable onPress={() => info && check(info)} disabled={off} accessibilityRole="button" style={[s.btn, off && { opacity: 0.7 }]}>
            {busy ? <ActivityIndicator color="#ffffff" /> : <Icon name="refresh" size={18} color="#ffffff" />}
            <Text style={s.btnTxt}>{busy ? 'انتظر ثواني' : 'افحص'}</Text>
          </Pressable>
        )}
      </View>

      {state === 'password' && (
        <View style={s.card}>
          <Text style={s.title}>كلمة صفحة المطوّر</Text>
          <View style={s.inputRow}>
            <TextInput value={pw} onChangeText={setPw} placeholder="من شركتك" placeholderTextColor={C.muted} style={s.input}
              autoCapitalize="none" autoCorrect={false} spellCheck={false} autoComplete="off" secureTextEntry={!show} />
            <Pressable onPress={() => setShow(x => !x)} hitSlop={10} accessibilityRole="button" accessibilityLabel={show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}>
              <Icon name={show ? 'eye-off' : 'eye'} size={20} color={C.sub} />
            </Pressable>
          </View>
          <Pressable onPress={() => info && check(info, pw.trim())} disabled={off || !pw.trim()} accessibilityRole="button" style={[s.btn, (off || !pw.trim()) && { opacity: 0.6 }]}>
            <Text style={s.btnTxt}>احفظ وادخل</Text>
          </Pressable>
          <Text style={s.sub}>لا تخمّن، المحاولات الغلط تقفل الراوتر. الكلمة تنحفظ مشفّرة في جوالك بس.</Text>
        </View>
      )}
    </ScrollView>
  );
}

const s = sheet({
  card: { backgroundColor: C.card, borderRadius: R.lg, padding: 14, gap: 10, borderWidth: 1, borderColor: C.cardBorder },
  title: { color: C.text, fontSize: 16, fontWeight: '900', textAlign: 'right' },
  txt: { color: C.text, fontSize: 13.5, lineHeight: 21, textAlign: 'right' },
  sub: { color: C.sub, fontSize: 12.5, lineHeight: 19, textAlign: 'right' },
  btn: { minHeight: 50, borderRadius: 16, backgroundColor: C.blue, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8 },
  btnTxt: { color: '#ffffff', fontSize: 15, fontWeight: '900' },
  ghost: { minHeight: 46, borderRadius: 16, borderWidth: 1.5, borderColor: C.cardBorder, alignItems: 'center', justifyContent: 'center' },
  ghostTxt: { color: C.text, fontSize: 14, fontWeight: '800' },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, backgroundColor: C.rowBg, paddingHorizontal: 12 },
  input: { flex: 1, minWidth: 0, minHeight: 48, color: C.text, fontSize: 16, textAlign: 'left' },
});
