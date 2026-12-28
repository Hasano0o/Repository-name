/**
 * شاشة Bandly Pro (١٣ ديسمبر ٢٠٢٦) — الاشتراك الشهري/السنوي عن طريق آبل وقوقل (RevenueCat).
 * تنفتح من أي ميزة Pro (proGate.openPaywall) أو من الإعدادات.
 * المجاني دايماً: القراءات · توجيه الأنتنا · الأبراج · الأجهزة المتصلة.
 * الشكل (٢٨ ديسمبر): إطار PageKit + ProArt. السعر اللي ينخصم لازم يبقى أكبر من «يعادل بالشهر» (شرط آبل 3.1.2).
 */
import { ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Platform, Text as RNText } from 'react-native';
import { View, Text, Pressable } from '../src/i18n/rn';
import { router, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Icon, IconName } from '../src/ui/Icon';
import { Glow, K, MainBtn, PG, WavePage } from '../src/ui/PageKit';
import { CrownArt, GemArt, ProArt } from '../src/ui/ProArt';
import { isDark } from '../src/ui/theme';
import { fitW, FONT } from '../src/ui/fonts';
import { EN_MODE, sheet, tr } from '../src/i18n';
import { usePro } from '../src/ui/proGate';
import { ProLinkCard } from '../src/ui/ProLinkCard';
import { getPlans, buy, restore, redeemCode, manageSub, nativeOk, ProPlan } from '../src/services/pro';
import { PRO_FEATURES, yearlySave, perMonth, priceText, ProFeature } from '../src/utils/proCore';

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

  /** العملة بلغة التطبيق، والرقم كما هو من المتجر */
  const money = (p: string) => (EN_MODE ? priceText(p).replace(/ر\.س\.?/, 'SAR') : priceText(p));
  const cost = `${money(chosen?.price ?? '')} ${tr(chosen?.kind === 'annual' ? 'كل سنة' : 'كل شهر')}`;
  const shop = tr(Platform.OS === 'ios' ? 'آبل' : 'قوقل بلاي');
  const legal = chosen?.trialDays
    ? `بعد التجربة ينخصم ${cost} من حسابك في ${shop}، ويتجدد تلقائياً لين تلغيه قبل نهاية المدة بـ٢٤ ساعة على الأقل من إعدادات المتجر.`
    : `ينخصم ${cost} من حسابك في ${shop}، ويتجدد تلقائياً لين تلغيه قبل نهاية المدة بـ٢٤ ساعة على الأقل من إعدادات المتجر.`;
  const buyLabel = chosen?.trialDays ? `ابدأ ${chosen.trialDays} أيام مجاناً` : 'اشترك الحين';
  const store = Platform.OS === 'ios' ? 'App Store' : 'Google Play';
  return (
    <WavePage title="Bandly Pro" icon={<CrownArt w={36} />}>
      <Glow colors={isDark ? ['#2a1270', '#0a0a38'] : ['#ffffff', '#e4eeff']} edge={isDark ? ['#d05cff', '#5a3cd0', '#8a5cff'] : ['#ffffff', '#cfe0ff', '#ffffff']}>
        <View style={s.hero}>
          <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
            <LinearGradient colors={['#8a3cf0', '#4a35e8']} start={{ x: 1, y: 0 }} end={{ x: 0, y: 0 }} style={s.tag}>
              <CrownArt w={17} /><RNText style={s.tagT} maxFontSizeMultiplier={1.1}>Bandly Pro</RNText>
            </LinearGradient>
            <Text style={s.title}>{why ? `«${why.title}» من مزايا Pro` : 'افتح كل مزايا Bandly'}</Text>
            <Text style={s.sub}>سعر واحد لكل الراوترات، والتطبيق يفتح لك كل اللي يدعمه راوترك.</Text>
          </View>
          <ProArt w={128} />
        </View>
        {!!status && <View style={s.pill}><Text style={s.pillTxt}>{status}</Text></View>}
      </Glow>

      <Glow style={{ gap: 4 }}>
        <View style={s.gemRow}><GemArt w={30} /><Text style={s.head}>وش تاخذ مع Pro</Text></View>
        {PRO_FEATURES.map((x, i) => (
          <View key={x.id} style={[s.feat, x.id === f && s.featOn]}>
            <View style={s.fIco}><Icon name={x.icon as IconName} size={20} color={x.id === 'best' ? '#ffb01f' : K.violet} stroke={2.3} /></View>
            <View style={[s.fLine, i === PRO_FEATURES.length - 1 && { borderBottomWidth: 0 }]}>
              <Text style={s.featT}>{x.title}</Text>
              <View style={s.ok}><Icon name="check" size={13} color="#fff" stroke={3.8} /></View>
            </View>
          </View>
        ))}
      </Glow>

      <LinearGradient colors={isDark ? ['#35220f', '#1d1420'] : ['#fff1da', '#fff8ec']} style={s.free}>
        <CrownArt w={36} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.freeT}>مجاني دايماً</Text>
          <Text style={s.freeX}>{FREE.map(x => tr(x)).join(' · ')}</Text>
        </View>
      </LinearGradient>

      {st.why !== 'sub' && st.why !== 'link' && (plans === null ? (
        <ActivityIndicator color={K.violet} style={{ marginVertical: 18 }} />
      ) : !plans.length ? (
        <Glow>
          <Text style={s.soon}>
            {nativeOk()
              ? 'الاشتراكات بتفتح قريب — كل المزايا مفتوحة لك لين ذاك الوقت.'
              : 'الاشتراك يحتاج آخر نسخة من المتجر — حدّث Bandly من المتجر.'}
          </Text>
        </Glow>
      ) : (
        <>
          {[monthly, annual].filter(Boolean).map(p => {
            const on = p!.id === pick, year = p!.kind === 'annual';
            return (
              <Pressable key={p!.id} onPress={() => setPick(p!.id)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${year ? tr('سنوي') : tr('شهري')} ${p!.price}`}
                style={({ pressed }) => pressed && { opacity: 0.85 }}>
                <LinearGradient colors={on ? (isDark ? ['#4a1fb8', '#1f0f68'] : ['#cfe3ff', '#e6f1ff']) : K.panel} style={[s.plan, on && s.planOn]}>
                  <View style={[s.radio, on && s.radioOn]}>{on && <Icon name="check" size={15} color="#fff" stroke={3.8} />}</View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.planName}>{year ? 'سنوي' : 'شهري'}</Text>
                    <Text style={s.planSub}>
                      {year ? `يعادل ${perMonth(p!.amount)} ${p!.currency === 'SAR' ? tr('ر.س') : p!.currency} بالشهر` : 'تلغيه متى ما بغيت'}
                    </Text>
                    {!!p!.trialDays && <Text style={s.trial}>{`أول ${p!.trialDays} أيام مجاناً`}</Text>}
                  </View>
                  <View style={{ alignItems: 'center', gap: 3 }}>
                    <RNText style={s.price} numberOfLines={1}>{money(p!.price)}</RNText>
                    {year && save > 0 && <View style={s.save}><Text style={s.saveTxt} maxFontSizeMultiplier={1.1}>وفّر {save}٪</Text></View>}
                  </View>
                </LinearGradient>
              </Pressable>
            );
          })}
          <Pressable onPress={doBuy} disabled={!chosen || busy} accessibilityRole="button" accessibilityState={{ disabled: !chosen || busy }}
            style={({ pressed }) => [(!chosen || busy) && { opacity: 0.6 }, pressed && { opacity: 0.88, transform: [{ scale: 0.99 }] }]}>
            <LinearGradient colors={isDark ? ['#5a2cf0', '#a45cff'] : ['#0a6cff', '#1f7cff']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.buy}>
              {busy ? <ActivityIndicator color="#fff" /> : <PG n="crown" size={27} color="#fff" fill="#fff" />}
              <Text style={[s.buyT, { width: fitW(buyLabel, 19), flexShrink: 1 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{buyLabel}</Text>
            </LinearGradient>
          </Pressable>
          <View style={s.legalRow}>
            <View style={s.shield}><PG n="shieldOk" size={24} color={isDark ? '#a99bff' : '#3a55e0'} /></View>
            <Text style={s.legal}>
              {legal}
            </Text>
          </View>
        </>
      ))}

      {st.active && <ProLinkCard why={st.why} />}

      {st.why === 'sub' && <MainBtn text="إدارة الاشتراك" icon={<Icon name="settings" size={20} color="#fff" />} onPress={() => { void manageSub(); }} />}
      <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
        <View style={s.act}>
          <Link label="الخصوصية" onPress={() => { Linking.openURL(PRIVACY).catch(() => {}); }} />
          <View style={{ height: 1, alignSelf: 'stretch', backgroundColor: K.div }} />
          <Link label="شروط الاستخدام" onPress={() => { Linking.openURL(TERMS).catch(() => {}); }} />
        </View>
        <Act label="عندي كود" icon={<PG n="ticket" size={29} color={K.violet} />} onPress={doCode} />
        <Act label="استعادة المشتريات" icon={<PG n="restore" size={29} color={isDark ? '#8fa0ff' : '#3a55e0'} />} onPress={doRestore} off={busy} />
      </View>

      <Glow colors={isDark ? ['#2a1270', '#0c0c40'] : undefined}>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10 }}>
          <PG n="info" size={31} color={isDark ? '#c9b4ff' : '#2f45d8'} />
          <Text style={s.note}>{`تقدر تلغي أي وقت من ${store}، وتبقى المزايا شغالة لين نهاية المدة المدفوعة.`}</Text>
        </View>
      </Glow>
    </WavePage>
  );
}

function Link({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" accessibilityLabel={label} style={({ pressed }) => [s.link, pressed && { opacity: 0.6 }]}>
      <Text style={s.actT} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{label}</Text>
    </Pressable>
  );
}
function Act({ label, icon, onPress, off }: { label: string; icon: ReactNode; onPress: () => void; off?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={off} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [s.act, { gap: 5, paddingVertical: 10 }, pressed && { opacity: 0.7 }]}>
      {icon}
      <Text style={s.actT} numberOfLines={2}>{label}</Text>
    </Pressable>
  );
}

const s = sheet({
  hero: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  tag: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5, alignSelf: 'flex-end', borderRadius: 999, paddingHorizontal: 11, paddingVertical: 3 },
  tagT: { color: '#fff', fontSize: 12, lineHeight: 18, fontFamily: FONT.numSemi },
  title: { color: K.text, fontSize: 19, lineHeight: 30, fontWeight: '800', textAlign: 'right' },
  sub: { color: K.sub, fontSize: 12.5, lineHeight: 20, fontWeight: '500', textAlign: 'right' },
  pill: { alignSelf: 'center', backgroundColor: isDark ? '#0a5a3a' : '#c9f5d9', borderRadius: 999, paddingHorizontal: 16, paddingVertical: 5 },
  pillTxt: { color: isDark ? '#a8ffcf' : '#0a6a30', fontSize: 13, lineHeight: 20, fontWeight: '800', textAlign: 'center' },
  gemRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, marginBottom: 2 },
  head: { flex: 1, color: K.text, fontSize: 18, lineHeight: 28, fontWeight: '800', textAlign: 'right' },
  feat: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, borderRadius: 13, borderWidth: 1.4, borderColor: 'transparent', paddingHorizontal: 3 },
  featOn: { borderColor: '#ffc53d', backgroundColor: isDark ? '#35220f' : '#fff6e4' },
  fIco: { width: 40, height: 34, borderRadius: 11, backgroundColor: isDark ? '#1b1a5c' : '#e4eafc', alignItems: 'center', justifyContent: 'center' },
  fLine: { flex: 1, minWidth: 0, minHeight: 43, flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderBottomWidth: 1, borderBottomColor: K.div },
  featT: { flex: 1, minWidth: 0, color: K.text, fontSize: 14, lineHeight: 22, fontWeight: '700', textAlign: 'right' },
  ok: { width: 23, height: 23, borderRadius: 12, backgroundColor: '#12a04a', alignItems: 'center', justifyContent: 'center' },
  free: { flexDirection: 'row-reverse', alignItems: 'center', gap: 11, borderRadius: 20, borderWidth: 1.4, borderColor: isDark ? '#c98a2a' : '#ffd08a', paddingHorizontal: 13, paddingVertical: 9 },
  freeT: { color: isDark ? '#ffc53d' : '#5a2c00', fontSize: 15.5, lineHeight: 24, fontWeight: '800', textAlign: 'right' },
  freeX: { color: isDark ? '#ffecc9' : '#6a4210', fontSize: 12.5, lineHeight: 20, fontWeight: '600', textAlign: 'right' },
  soon: { color: K.sub, fontSize: 14, lineHeight: 23, fontWeight: '600', textAlign: 'center', paddingVertical: 8 },
  plan: { flexDirection: 'row-reverse', alignItems: 'center', gap: 11, minHeight: 74, borderRadius: 20, borderWidth: 1.4, borderColor: K.innerLine, paddingHorizontal: 14, paddingVertical: 9 },
  planOn: { borderWidth: 2, borderColor: isDark ? '#d05cff' : '#1f6cf5' },
  radio: { width: 27, height: 27, borderRadius: 14, borderWidth: 2, borderColor: K.muted, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: isDark ? '#dba6ff' : '#1565f0', backgroundColor: isDark ? '#8a4bf0' : '#1565f0' },
  planName: { color: K.text, fontSize: 18, lineHeight: 28, fontWeight: '800', textAlign: 'right' },
  planSub: { color: K.sub, fontSize: 12.5, lineHeight: 20, fontWeight: '500', textAlign: 'right' },
  trial: { color: K.green, fontSize: 12.5, lineHeight: 20, fontWeight: '800', textAlign: 'right' },
  price: { color: K.text, fontSize: 21, lineHeight: 30, fontFamily: FONT.numHeavy },
  save: { borderRadius: 999, backgroundColor: '#12a04a', paddingHorizontal: 12, paddingVertical: 1 },
  saveTxt: { color: '#fff', fontSize: 12.5, lineHeight: 20, fontWeight: '800' },
  buy: { minHeight: 58, borderRadius: 30, borderWidth: 1.2, borderColor: isDark ? '#dba6ff99' : '#6fb0ff', flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 3 },
  buyT: { color: '#fff', fontSize: 19, lineHeight: 30, fontWeight: '800', textAlign: 'center' },
  legalRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingHorizontal: 4 },
  shield: { width: 40, height: 40, borderRadius: 13, backgroundColor: isDark ? '#12194c' : '#dfe8fc', alignItems: 'center', justifyContent: 'center' },
  legal: { flex: 1, minWidth: 0, color: K.sub, fontSize: 12.5, lineHeight: 20, fontWeight: '500', textAlign: 'right' },
  act: { flex: 1, minWidth: 0, minHeight: 88, borderRadius: 18, borderWidth: 1.2, borderColor: K.innerLine, backgroundColor: isDark ? '#0a1640' : '#ffffff', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  actT: { color: K.text, fontSize: 12.5, lineHeight: 19, fontWeight: '800', textAlign: 'center' },
  link: { flex: 1, alignSelf: 'stretch', minHeight: 43, alignItems: 'center', justifyContent: 'center' },
  note: { flex: 1, minWidth: 0, color: K.text, fontSize: 13, lineHeight: 22, fontWeight: '600', textAlign: 'right' },
});
