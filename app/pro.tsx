/**
 * شاشة Bandly Pro (١٣ ديسمبر ٢٠٢٦) — الاشتراك الشهري/السنوي عن طريق آبل وقوقل (RevenueCat).
 * تنفتح من أي ميزة Pro (proGate.openPaywall) أو من الإعدادات.
 * المجاني دايماً: القراءات · توجيه الأنتنا · الأبراج · الأجهزة المتصلة.
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Platform } from 'react-native';
import { ScrollView, View, Text, Pressable } from '../src/i18n/rn';
import { router, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Icon, IconName } from '../src/ui/Icon';
import { P } from '../src/ui/Pro';
import { FONT } from '../src/ui/fonts';
import { sheet, tr } from '../src/i18n';
import { usePro } from '../src/ui/proGate';
import { ProLinkCard } from '../src/ui/ProLinkCard';
import { getPlans, buy, restore, redeemCode, manageSub, nativeOk, ProPlan } from '../src/services/pro';
import { PRO_FEATURES, yearlySave, perMonth, ProFeature } from '../src/utils/proCore';

const FREE = ['القراءات والإشارة', 'توجيه الأنتنا', 'الأبراج حولك', 'الأجهزة المتصلة'];
const PRIVACY = 'https://has-host.com/bandly-docs/privacy-ar.html';
const TERMS = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';

export default function ProScreen() {
  const { f } = useLocalSearchParams<{ f?: string }>();
  const st = usePro();
  const [plans, setPlans] = useState<ProPlan[] | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getPlans()
      .then(p => {
        setPlans(p);
        const a = p.find(x => x.kind === 'annual') ?? p[0];
        if (a) setPick(a.id);
      })
      .catch(() => setPlans([]));
  }, []);

  const monthly = plans?.find(p => p.kind === 'monthly');
  const annual = plans?.find(p => p.kind === 'annual');
  const save = monthly && annual ? yearlySave(monthly.amount, annual.amount) : 0;
  const chosen = plans?.find(p => p.id === pick) ?? null;
  const why = (f && PRO_FEATURES.find(x => x.id === (f as ProFeature))) || null;

  const doBuy = async () => {
    if (!chosen || busy) return;
    setBusy(true);
    try {
      const ok = await buy(chosen);
      if (ok) {
        Alert.alert(tr('أهلاً بك في Bandly Pro 🎉'), tr('كل المزايا انفتحت لك.'));
        if (router.canGoBack()) router.back();
      }
    } catch (e: any) {
      Alert.alert(tr('ما كمل الاشتراك'), String(e?.message ?? e).slice(0, 200));
    } finally { setBusy(false); }
  };

  const doRestore = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const ok = await restore();
      Alert.alert(ok ? tr('رجع اشتراكك ✅') : tr('ما لقينا اشتراك'), ok ? tr('كل المزايا مفتوحة.') : tr('تأكد إنك داخل بنفس حساب المتجر اللي اشتركت فيه.'));
    } catch (e: any) {
      Alert.alert(tr('ما قدرنا نستعيد'), String(e?.message ?? e).slice(0, 200));
    } finally { setBusy(false); }
  };

  // أندرويد: الكود العام ما ينقبل في صفحة قوقل بلاي — مكانه نافذة الشراء (طرق الدفع ← استخدام رمز)
  const doCode = () => {
    if (Platform.OS !== 'android') { void redeemCode(); return; }
    Alert.alert(tr('عندي كود'), tr('كود من إعلان: اختر باقتك واضغط زر الاشتراك، وفي نافذة قوقل افتح طرق الدفع واختر «استخدام رمز».\n\nكود خاص فيك: افتحه من قوقل بلاي.'), [
      { text: tr('إلغاء'), style: 'cancel' },
      { text: tr('كود خاص فيني'), onPress: () => { void redeemCode(); } },
      ...(chosen && st.why !== 'sub' ? [{ text: tr('كود من إعلان'), onPress: () => { void doBuy(); } }] : []),
    ]);
  };

  const status = st.why === 'sub'
    ? 'اشتراكك فعّال ✅'
    : st.why === 'link'
      ? 'مفتوح من اشتراكك على جهازك الثاني ✅'
    : st.why === 'gift'
      ? `هديتك شغالة — باقي ${st.giftLeft} يوم 🎁`
      : st.why === 'off'
        ? 'كل المزايا مفتوحة لك حالياً'
        : null;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: P.bg }} contentContainerStyle={s.wrap}>
      <LinearGradient colors={['#1d2b64', '#6a45ec']} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={s.hero}>
        <View style={s.ring} />
        <View style={s.badge}><Icon name="star" size={26} color="#fff" stroke={2.2} /></View>
        <Text style={s.kicker}>Bandly Pro</Text>
        <Text style={s.title}>{why ? `«${why.title}» من مزايا Pro` : 'افتح كل مزايا Bandly'}</Text>
        <Text style={s.sub}>سعر واحد لكل الراوترات، والتطبيق يفتح لك كل اللي يدعمه راوترك.</Text>
        {!!status && <View style={s.pill}><Text style={s.pillTxt}>{status}</Text></View>}
      </LinearGradient>

      <View style={s.card}>
        <Text style={s.cardTitle}>وش تاخذ مع Pro</Text>
        {PRO_FEATURES.map(x => (
          <View key={x.id} style={s.row}>
            <View style={[s.ico, x.id === f && { backgroundColor: P.violetSoft }]}>
              <Icon name={x.icon as IconName} size={17} color={P.violet} stroke={2.1} />
            </View>
            <Text style={[s.rowTxt, x.id === f && { fontFamily: FONT.bold }]}>{x.title}</Text>
          </View>
        ))}
        <Text style={s.freeNote}>مجاني دايماً: {FREE.join(' · ')}</Text>
      </View>

      {st.why !== 'sub' && st.why !== 'link' && (
        <View style={s.card}>
          {plans === null ? (
            <ActivityIndicator color={P.violet} style={{ marginVertical: 18 }} />
          ) : !plans.length ? (
            <Text style={s.soon}>
              {nativeOk()
                ? 'الاشتراكات بتفتح قريب — كل المزايا مفتوحة لك لين ذاك الوقت.'
                : 'الاشتراك يحتاج آخر نسخة من المتجر — حدّث Bandly من المتجر.'}
            </Text>
          ) : (
            <>
              {[monthly, annual].filter(Boolean).map(p => {
                const on = p!.id === pick;
                return (
                  <Pressable key={p!.id} onPress={() => setPick(p!.id)} accessibilityRole="radio" accessibilityState={{ selected: on }}
                    style={({ pressed }) => [s.plan, on && s.planOn, pressed && { opacity: 0.85 }]}>
                    <View style={[s.radio, on && s.radioOn]}>{on && <View style={s.dot} />}</View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.planName}>{p!.kind === 'annual' ? 'سنوي' : 'شهري'}</Text>
                      <Text style={s.planSub}>
                        {p!.kind === 'annual'
                          ? `يعادل ${perMonth(p!.amount)} ${p!.currency} بالشهر`
                          : 'تلغيه متى ما بغيت'}
                        {p!.trialDays ? ` · أول ${p!.trialDays} أيام مجاناً` : ''}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-start' }}>
                      <Text style={s.price}>{p!.price}</Text>
                      {p!.kind === 'annual' && save > 0 && <View style={s.save}><Text style={s.saveTxt}>وفّر {save}٪</Text></View>}
                    </View>
                  </Pressable>
                );
              })}
              <Pressable onPress={doBuy} disabled={!chosen || busy} style={({ pressed }) => [s.btn, (!chosen || busy) && { opacity: 0.6 }, pressed && { opacity: 0.85 }]}>
                {busy ? <ActivityIndicator color="#fff" /> : (
                  <Text style={s.btnTxt}>{chosen?.trialDays ? `ابدأ ${chosen.trialDays} أيام مجاناً` : 'اشترك الحين'}</Text>
                )}
              </Pressable>
              <Text style={s.legal}>
                {chosen?.trialDays ? `بعد التجربة ينخصم ${chosen.price} ` : `ينخصم ${chosen?.price ?? ''} `}
                {chosen?.kind === 'annual' ? 'كل سنة' : 'كل شهر'}
                {' من حسابك في '}{Platform.OS === 'ios' ? 'آبل' : 'قوقل بلاي'}
                {'، ويتجدد تلقائياً لين تلغيه قبل نهاية المدة بـ٢٤ ساعة على الأقل من إعدادات المتجر.'}
              </Text>
            </>
          )}
        </View>
      )}

      {st.active && <ProLinkCard why={st.why} />}

      <View style={s.links}>
        <Link label="استعادة المشتريات" onPress={doRestore} />
        <Link label="عندي كود" onPress={doCode} />
        {st.why === 'sub' && <Link label="إدارة الاشتراك" onPress={() => { void manageSub(); }} />}
      </View>
      <View style={s.links}>
        <Link small label="الخصوصية" onPress={() => { Linking.openURL(PRIVACY).catch(() => {}); }} />
        <Link small label="شروط الاستخدام" onPress={() => { Linking.openURL(TERMS).catch(() => {}); }} />
      </View>
    </ScrollView>
  );
}

function Link({ label, onPress, small }: { label: string; onPress: () => void; small?: boolean }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} style={({ pressed }) => [s.link, pressed && { opacity: 0.6 }]}>
      <Text style={[s.linkTxt, small && { fontSize: 12.5, color: P.faint }]}>{label}</Text>
    </Pressable>
  );
}

const s = sheet({
  wrap: { padding: 16, paddingBottom: 40, gap: 14 },
  hero: { borderRadius: 26, padding: 20, gap: 6, overflow: 'hidden', alignItems: 'flex-end' },
  ring: { position: 'absolute', width: 200, height: 200, borderRadius: 100, borderWidth: 24, borderColor: 'rgba(255,255,255,0.07)', left: -60, top: -70 },
  badge: { width: 50, height: 50, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  kicker: { fontFamily: FONT.medium, color: '#c7d2fe', fontSize: 13 },
  title: { fontFamily: FONT.bold, color: '#fff', fontSize: 21, textAlign: 'right' },
  sub: { fontFamily: FONT.regular, color: '#e0e7ff', fontSize: 13.5, lineHeight: 21, textAlign: 'right' },
  pill: { marginTop: 6, backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  pillTxt: { fontFamily: FONT.medium, color: '#fff', fontSize: 12.5 },
  card: { backgroundColor: P.card, borderRadius: 22, borderWidth: 1, borderColor: P.border, padding: 16, gap: 10 },
  cardTitle: { fontFamily: FONT.bold, color: P.text, fontSize: 16, textAlign: 'right' },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  ico: { width: 32, height: 32, borderRadius: 10, backgroundColor: P.soft, alignItems: 'center', justifyContent: 'center' },
  rowTxt: { flex: 1, fontFamily: FONT.medium, color: P.text, fontSize: 14, textAlign: 'right' },
  freeNote: { fontFamily: FONT.regular, color: P.sub, fontSize: 12.5, lineHeight: 20, textAlign: 'right', marginTop: 4 },
  soon: { fontFamily: FONT.medium, color: P.sub, fontSize: 14, lineHeight: 22, textAlign: 'center', paddingVertical: 8 },
  plan: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, borderWidth: 1.5, borderColor: P.border, borderRadius: 18, padding: 14, minHeight: 64 },
  planOn: { borderColor: P.violet, backgroundColor: P.violetSoft },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: P.faint, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: P.violet },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: P.violet },
  planName: { fontFamily: FONT.bold, color: P.text, fontSize: 15.5, textAlign: 'right' },
  planSub: { fontFamily: FONT.regular, color: P.sub, fontSize: 12.5, textAlign: 'right' },
  price: { fontFamily: FONT.bold, color: P.text, fontSize: 16 },
  save: { marginTop: 3, backgroundColor: P.green, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  saveTxt: { fontFamily: FONT.bold, color: '#fff', fontSize: 11 },
  btn: { marginTop: 4, backgroundColor: P.violet, borderRadius: 16, minHeight: 52, alignItems: 'center', justifyContent: 'center' },
  btnTxt: { fontFamily: FONT.bold, color: '#fff', fontSize: 16 },
  legal: { fontFamily: FONT.regular, color: P.faint, fontSize: 11.5, lineHeight: 18, textAlign: 'center' },
  links: { flexDirection: 'row-reverse', justifyContent: 'center', gap: 18, flexWrap: 'wrap' },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  linkTxt: { fontFamily: FONT.medium, color: P.blue, fontSize: 14 },
});
