/**
 * مشكلة الشريحة (٦ ديسمبر — عضو ZTE MC801A نسخة SmarTone هونغ كونغ: الصفحة «No SIM Card or SIM Card invalid»
 * والتطبيق كان يقول «الأبراج طايحة — رجّع الإشارة» وفيه زر يعيد التشغيل — غلط، المشكلة مو بالأبراج).
 * تطلع بدل أزرار الإنقاذ لما NetworkInfo.sim موجود. للقفل (nck): خانة كود الفك من صفحة الراوتر نفسها
 * (driver.unlockNetwork) مع المحاولات الباقية وتأكيد قبل كل محاولة.
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert } from 'react-native';
import { View, Text, TextInput, Pressable } from '../i18n/rn';
import { SavedRouter } from '../store/routers';
import { withSession } from '../store/sessions';
import { NetworkInfo } from '../drivers/types';
import { GlassCard } from './GlassCard';
import { C, tBg, tFg } from './theme';
import { FONT } from './fonts';
import { sheet } from '../i18n';

const toDigits = (s: string) => s.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\D/g, '');

const TEXT: Record<NonNullable<NetworkInfo['sim']>, { title: string; body: string }> = {
  absent: {
    title: '📵 الراوتر ما قرا الشريحة',
    body: 'المشكلة مو في الأبراج — الراوتر ما يشوف شريحة. طفّه، طلّع الشريحة ورجّعها على الاتجاه الصح (نانو بدون محوّل)، وشغّله. لو ما زبطت جرّبها في جوالك، وجرّب شريحة ثانية في الراوتر — لو ولا شريحة اشتغلت غالباً الجهاز مقفول على شركة ثانية أو مدخل الشريحة فيه عطل.',
  },
  pin: {
    title: '🔒 الشريحة تطلب رمز PIN',
    body: 'الشريحة عليها رمز PIN. افتح صفحة الراوتر واكتب الرمز، أو حطها في جوالك وطفّ طلب الرمز من الإعدادات وارجعها.',
  },
  puk: {
    title: '⛔ الشريحة مقفولة (PUK)',
    body: 'انكتب رمز PIN غلط كذا مرة وانقفلت الشريحة. رمز PUK تلقاه عند الشركة (تطبيقها أو خدمة العملاء) — لا تجرّب أرقام عشوائية، الشريحة تنعطب نهائياً.',
  },
  nck: {
    title: '🔐 الجهاز مقفول على شركة ثانية',
    body: 'الراوتر قرا الشريحة بس جهازه مقفول على شبكة شركة معيّنة ويطلب كود فك (NCK). الكود يجي من البائع أو الشركة اللي قفلته — Bandly ما يقدر يطلّعه. لو عندك الكود اكتبه هنا.',
  },
};

export function SimCard({ r, sim, canUnlock, onDone }: { r: SavedRouter; sim: NonNullable<NetworkInfo['sim']>; canUnlock: boolean; onDone: () => void }) {
  const t = TEXT[sim];
  const [left, setLeft] = useState<number | undefined>();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const showUnlock = sim === 'nck' && canUnlock;

  useEffect(() => {
    if (!showUnlock) return;
    let alive = true;
    withSession(r, d => (d.getNckLeft ? d.getNckLeft() : Promise.resolve(undefined)), false)
      .then(n => { if (alive) setLeft(n); }).catch(() => {});
    return () => { alive = false; };
  }, [r, showUnlock]);

  const send = () => {
    const c = toDigits(code);
    if (c.length < 8) { setMsg({ ok: false, text: 'كود الفك أرقام (غالباً ٨ أو ١٦ رقم)' }); return; }
    if (left !== undefined && left <= 0) { setMsg({ ok: false, text: 'ما بقى محاولات — الجهاز ما يقبل كود الحين.' }); return; }
    Alert.alert(
      'إرسال كود الفك',
      `${left !== undefined ? `باقي لك ${left} محاولات. ` : ''}كل كود غلط ينقص محاولة، ولو خلصت ممكن الجهاز ينقفل نهائياً. متأكد إن الكود صحيح؟`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'أرسل', style: 'destructive', onPress: async () => {
            setBusy(true); setMsg(null);
            try {
              const res = await withSession(r, async d => {
                if (!d.unlockNetwork) throw new Error('راوترك ما يدعم إدخال الكود من التطبيق');
                return d.unlockNetwork(c);
              }, false);
              if (res.left !== undefined) setLeft(res.left);
              if (res.ok) { setMsg({ ok: true, text: '✓ انفك القفل — الراوتر يدوّر على الشبكة الحين' }); setTimeout(onDone, 3000); }
              else setMsg({ ok: false, text: `الكود ما انقبل${res.left !== undefined ? ` — باقي ${res.left} محاولات` : ''}` });
            } catch (e: any) {
              setMsg({ ok: false, text: String(e?.message ?? e).slice(0, 200) });
            } finally { setBusy(false); }
          },
        },
      ],
    );
  };

  return (
    <GlassCard title={t.title} collapsible={false}>
      <View style={s.card}>
        <Text style={s.body}>{t.body}</Text>
        {showUnlock && (
          <>
            {left !== undefined && <Text style={[s.left, left <= 2 && { color: tFg('#b3261e') }]}>المحاولات الباقية: {left}</Text>}
            <View style={s.row}>
              <TextInput
                value={code}
                onChangeText={x => { setCode(toDigits(x).slice(0, 16)); setMsg(null); }}
                placeholder="كود الفك"
                placeholderTextColor={C.sub}
                keyboardType="number-pad"
                maxLength={16}
                style={s.input}
                editable={!busy}
              />
              <Pressable onPress={send} disabled={busy} style={[s.btn, busy && { opacity: 0.6 }]}>
                {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.btnTxt}>أرسل</Text>}
              </Pressable>
            </View>
          </>
        )}
        {!!msg && <Text style={[s.msg, { color: msg.ok ? tFg('#138a36') : tFg('#b3261e') }]}>{msg.text}</Text>}
      </View>
    </GlassCard>
  );
}

const s = sheet({
  card: { gap: 8 },
  body: { color: C.text, fontSize: 13, lineHeight: 20, textAlign: 'right' },
  left: { color: C.sub, fontSize: 12.5, fontWeight: '700', textAlign: 'right' },
  row: { flexDirection: 'row-reverse', gap: 8, alignItems: 'center' },
  input: {
    flex: 1, backgroundColor: tBg('#f3f6fb'), borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10,
    fontSize: 18, letterSpacing: 2, textAlign: 'center', color: C.text, fontFamily: FONT.numSemi,
  },
  btn: { backgroundColor: '#5b3df5', borderRadius: 12, paddingHorizontal: 18, paddingVertical: 12, minWidth: 80, alignItems: 'center' },
  btnTxt: { color: '#fff', fontSize: 15, fontWeight: '800' },
  msg: { fontSize: 12.5, textAlign: 'right' },
});
