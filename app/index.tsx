import { useCallback, useRef, useState } from 'react';
import { FlatList, ActivityIndicator, RefreshControl, Alert } from 'react-native';
import { View, Text, Pressable } from '../src/i18n/rn';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SavedRouter, listRouters, getPassword, deleteRouter } from '../src/store/routers';
import { withSession } from '../src/store/sessions';
import { Carrier, Signal } from '../src/drivers/types';
import { bandChips } from '../src/utils/bandChips';
import { BandChips } from '../src/ui/BandChips';
import { OperatorBadge } from '../src/ui/OperatorBadge';
import { brandOf, brandColor } from '../src/utils/operatorBrand';
import { Icon, IconName } from '../src/ui/Icon';
import { SkeletonRouterCard, EmptyState } from '../src/ui/States';
import { isNoService, scoreLevel, LEVEL_LABEL, connScore, connLevel, connReading } from '../src/utils/signal';
import {
  P, shadow, PrimaryBtn,
  lvlColor,
} from '../src/ui/Pro';

import { tBd, tBg, tFg, isDark } from '../src/ui/theme';
import { desktop } from '../src/desktop/bridge';
import { CityAsk, CityPicker } from '../src/ui/CityAsk';
import { getCity, setCity } from '../src/services/stats';
import { myPlace } from '../src/services/community';
import { BlockerAsk } from '../src/ui/BlockerAsk';
import { WhatsNew } from '../src/ui/WhatsNew';
import { StoreUpdate } from '../src/ui/StoreUpdate';
import { LangAsk, LangLink } from '../src/ui/LangPicker';
import { HomeFooter } from '../src/ui/HomeFooter';
import { HomeHeader, HeaderChip, HeaderTone } from '../src/ui/HomeHeader';
import { hostLabel } from '../src/drivers/device';
import { addDemoRouter } from '../src/drivers/demo';
import { sheet } from '../src/i18n';
import { Platform } from 'react-native';
interface Status {
  loading: boolean;
  online?: boolean;
  signal?: Signal | null;
  /** راوتر بدون شريحة (فايبر/كيبل) — ما فيه إشارة جوال أصلاً، فغيابها مو «تعذّر الوصول» (عضو EX3301-T0 ٢٦ ديسمبر) */
  noCell?: boolean;
  operator?: string;
  mode?: string;
  at?: number;
  error?: string;
  hasPw?: boolean;
  /** النواقل (الأساسي والثانوي) — تنقرى بعد الإشارة عشان ما تأخر البطاقة */
  carriers?: Carrier[];
}

/** الخطأ جا من الراوتر نفسه (رمز رقمي أو رفض كلمة) — يعني الاتصال شغال */
const routerSaid = (e: string) => /\(\d{3,6}\)|كلمة|المستخدم|محاولات|رفض الكلمة/.test(e) && !/تعذر الاتصال|ما رد/.test(e);

export default function RoutersList() {
  const [items, setItems] = useState<SavedRouter[]>([]);
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const insets = useSafeAreaInsets();
  const alive = useRef(true);

  const probe = useCallback(async (r: SavedRouter) => {
    setStatus(s => ({ ...s, [r.id]: { ...(s[r.id] ?? {}), loading: true } }));
    let hasPw = false;
    // «هذا الجهاز» و«الراوتر التجريبي» ما لهم كلمة مرور أصلاً
    if (r.driverId === 'device' || r.driverId === 'demo') hasPw = true;
    else try { hasPw = !!(await getPassword(r.id)); } catch {}
    try {
      let noCell = false;
      const [sig, net] = await withSession(r, async d => {
        noCell = !d.getSignal;
        // دخلنا والراوتر رد — زر «دخول» يشتغل على طول، وما ننتظر قراءة خط النت (٤ ث على زيكسل EX)
        if (noCell && alive.current) setStatus(s => ({ ...s, [r.id]: { ...(s[r.id] ?? {}), loading: false, error: undefined, noCell: true, signal: null, hasPw, at: Date.now() } }));
        return Promise.all([
          d.getSignal ? d.getSignal().catch(() => null) : Promise.resolve(null),
          d.getNetworkInfo ? d.getNetworkInfo().catch(() => null) : Promise.resolve(null),
        ]);
      });
      if (!alive.current) return;
      setStatus(s => ({
        ...s,
        [r.id]: {
          loading: false,
          signal: sig,
          noCell,
          online: net?.connected ?? true,
          operator: net?.operator,
          mode: net?.mode,
          at: Date.now(),
          hasPw,
          carriers: s[r.id]?.carriers,
        },
      }));
      // الترددات كاملة مثل «الأساسي والثانوي» (الإشارة لحالها فيها الأساسي و5G بس)
      if (sig) {
        const ca = await withSession(r, async d => (d.getCarriers ? d.getCarriers() : null)).catch(() => null);
        if (alive.current && ca) setStatus(s => (s[r.id] ? { ...s, [r.id]: { ...s[r.id], carriers: ca } } : s));
      }
    } catch (e: any) {
      if (!alive.current) return;
      setStatus(s => ({
        ...s,
        [r.id]: { loading: false, error: e?.message ?? 'تعذر الاتصال', at: Date.now(), hasPw },
      }));
    }
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const rs = await listRouters();
      if (!alive.current) return;
      setItems(rs);
      setLoaded(true);
      await Promise.all(rs.slice(0, 6).map(probe));
    } catch {
      if (alive.current) setLoaded(true);
    }
  }, [probe]);

  // ═══ المدينة: شارة 📍 في الترويسة ← «أفضل شركة في منطقتك» (أو نختارها لو ما حددها) ═══
  const [statsCity, setStatsCity] = useState<string | null>(null);
  const [placeCity, setPlaceCity] = useState('');
  const [cityOpen, setCityOpen] = useState(false);
  const loadCity = useCallback(() => {
    getCity().then(c => alive.current && setStatsCity(c)).catch(() => {});
    myPlace().then(p => alive.current && setPlaceCity(p.city)).catch(() => {});
  }, []);
  const pickCity = useCallback((v: string) => {
    setCityOpen(false);
    setStatsCity(v);
    setCity(v).then(loadCity).catch(() => {});
    if (v && v !== '-') setPlaceCity(p => p || v);
  }, [loadCity]);

  useFocusEffect(useCallback(() => {
    alive.current = true;
    loadAll();
    loadCity();
    return () => { alive.current = false; };
  }, [loadAll, loadCity]));

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadAll();
    if (alive.current) setRefreshing(false);
  }, [loadAll]);

  const add = () => router.push('/add-router' as Href);
  // المستخدم الجديد: نفتح الكاميرا على الملصق ونسجّل الدخول عنه
  const canScanLabel = Platform.OS !== 'web' && !desktop;
  const addByLabel = () => router.push('/add-router?scan=1' as Href);
  const guided = () => router.push('/setup' as Href);
  // «غير مدعوم؟» ← طلب بسيط يوصل للمبرمج (والاستكشاف المتقدم داخله)
  const explore = () => router.push('/newdevice' as Href);
  const demo = async () => {
    const id = await addDemoRouter();
    router.push({ pathname: '/router/[id]', params: { id } });
  };
  const open = (id: string) => router.push(`/router/${id}` as Href);
  const edit = (id: string) => router.push(`/add-router?id=${id}` as Href);
  const onDelete = (r: SavedRouter) => {
    Alert.alert(
      'حذف الراوتر',
      `تبي تحذف "${r.name}" من التطبيق؟\n\nكلمة المرور المُحفوظة راح تنحذف أيضاً.`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'حذف',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteRouter(r.id);
              setItems(prev => prev.filter(x => x.id !== r.id));
              setStatus(prev => {
                const next = { ...prev };
                delete next[r.id];
                return next;
              });
            } catch (e: any) {
              Alert.alert('خطأ', e?.message ?? 'تعذر الحذف');
            }
          },
        },
      ],
    );
  };

  if (!loaded) {
    return (
      <View style={[s.list, { paddingTop: insets.top + 12, flex: 1, backgroundColor: P.bg }]}>
        <SkeletonRouterCard />
        <SkeletonRouterCard />
      </View>
    );
  }

  if (items.length === 0) {
    return (
      <EmptyState
        icon="tower"
        title="أهلاً بك في Bandly 👋"
        text="اتصل بواي فاي الراوتر واضغط «ابدأ» — نلقى راوترك لحالنا، وتقدر تختبر السرعة والبنق على طول."
      >
        <LangAsk />
        {/* أسهل شي للي ما يعرف: المساعد يدوّر على الراوتر ويطلب كلمة المرور بس */}
        <Pressable onPress={guided} accessibilityRole="button"
          style={({ pressed }) => [s.helpBtn, pressed && { opacity: 0.8 }]}>
          <Text style={s.helpTitle}>🚀 ابدأ</Text>
          <Text style={s.helpSub}>اتصل بواي فاي الراوتر وبس — بدون كلمة مرور</Text>
        </Pressable>
        {canScanLabel ? (
          <>
            <Pressable style={s.demoBtn} onPress={addByLabel} accessibilityRole="button">
              <Text style={s.demoTxt}>📷 {Platform.OS === 'ios' ? 'صوّر رمز الملصق' : 'صوّر ملصق الراوتر'}</Text>
              <Text style={s.demoSub}>{Platform.OS === 'ios' ? 'نقرأ الواي فاي من الرمز' : 'نقرأ العنوان وكلمة المرور ويسجّل الدخول'}</Text>
            </Pressable>
            {/* بديل التصوير — بطاقة واضحة بنفس شكل «جرّب بدون راوتر» عشان ما تنفهم غلط */}
            <Pressable style={s.demoBtn} onPress={add} accessibilityRole="button">
              <Text style={s.demoTxt}>✍️ أدخل كلمة المرور بنفسك</Text>
              <Text style={s.demoSub}>ما فيه ملصق أو الكاميرا ما قرأته؟ اكتب عنوان الراوتر وكلمة المرور يدوياً</Text>
            </Pressable>
          </>
        ) : (
          <PrimaryBtn text="إضافة راوتر" icon="plus" onPress={add} style={{ alignSelf: 'stretch' }} />
        )}
        <Pressable style={s.demoBtn} onPress={demo}>
          <Text style={s.demoTxt}>جرّب بدون راوتر · Demo</Text>
          <Text style={s.demoSub}>راوتر تجريبي تشوف فيه كل المزايا · Try without a router</Text>
        </Pressable>
        <Pressable style={s.unsup} onPress={explore} accessibilityRole="button">
          <Icon name="compass" size={16} color={tFg('#c2410c')} />
          <Text style={s.unsupTxt}>راوترك مو مدعوم؟ أرسل لنا ونضيفه</Text>
        </Pressable>
        <BlockerAsk onAdd={add} onExplore={explore} onHelp={guided} />
        {desktop?.openTech && (
          // الويندوز: الفني غالباً ما عنده راوتر مضاف — نعطيه وضع الفني من البداية
          <Pressable style={s.link} onPress={() => desktop?.openTech?.()}>
            <Icon name="aim" size={16} color={P.blue} />
            <Text style={[s.linkTxt, { color: P.blue }]}>أنا فني — وضع الفني</Text>
          </Pressable>
        )}
        <LangLink />
      </EmptyState>
    );
  }

  // ملخص الترويسة: دائرة جودة أفضل راوتر + الحالة
  const statuses = items.map(i => status[i.id]);
  const anyLoading = statuses.some(x => !x || x.loading);
  const down = statuses.filter(x => x && !x.loading && !x.error && !x.noCell && isNoService(x.signal, x.online, x.mode)).length;
  const live = statuses.filter(x => x?.signal && !x.error && !isNoService(x.signal, x.online, x.mode));
  const best = live.reduce<Status | undefined>((b, x) => (!b || connScore(x.signal) > connScore(b.signal) ? x : b), undefined);
  const header = (() => {
    const chips: HeaderChip[] = [];
    if (best?.signal) {
      const sig = best.signal;
      const score = connScore(sig);
      const nr = sig.nrRsrp !== undefined || !!sig.nrBand;
      const bands = bandChips(best.carriers, sig);
      if (best.operator) {
        const b = brandOf(best.operator);
        chips.push({ text: b.label, bg: brandColor(best.operator) });
        // الفعالية (مثل HAJJ EXPO) حبة بيضاء بخط بلون الشركة
        if (b.event) chips.push({ text: `🎉 ${b.event}`, bg: '#ffffff', fg: brandColor(best.operator) });
      }
      chips.push({ text: nr ? '5G' : '4G', tone: 'violet' });
      if (items.length > 1) chips.push({ text: `${live.length} من ${items.length} متصل`, tone: 'green' });
      if (down) chips.push({ text: `${down} بلا شبكة`, tone: 'red' });
      const lvl = scoreLevel(score);
      return { score, tone: lvl as HeaderTone, loading: false, lead: 'اتصالك', word: LEVEL_LABEL[lvl], chips, bands };
    }
    if (down) return { score: 0, tone: 'down' as HeaderTone, loading: false, lead: 'الراوتر', word: 'بلا شبكة', chips: [{ text: 'الأبراج منقطعة', tone: 'red' as const }] };
    const wired = statuses.filter(x => x?.noCell && !x.loading && !x.error);
    if (wired.length) {
      return wired.some(x => x!.online !== false)
        ? { score: 1, mark: '✓', tone: 'excellent' as HeaderTone, loading: false, lead: 'الراوتر', word: 'متصل', chips }
        : { score: 0, mark: '!', tone: 'down' as HeaderTone, loading: false, lead: '', word: 'النت مقطوع', chips: [{ text: 'ادخل وشيك خط الإنترنت' }] };
    }
    if (anyLoading) return { score: 0, tone: 'unknown' as HeaderTone, loading: true, lead: '', word: 'نقرأ الإشارة…', chips };
    const said = items.map(r => status[r.id]?.error).find(e => e && routerSaid(e));
    if (said) return { score: 0, tone: 'unknown' as HeaderTone, loading: false, lead: 'الراوتر', word: 'رفض الدخول', chips: [{ text: 'اضغط الراوتر وصحّح الكلمة' }] };
    return { score: 0, tone: 'unknown' as HeaderTone, loading: false, lead: '', word: 'تعذّر الوصول للراوتر', chips: [{ text: 'تأكد إنك على شبكته' }] };
  })();

  return (
    <View style={{ flex: 1, backgroundColor: P.bg }}>
      <WhatsNew />
      <StoreUpdate />
      <FlatList
        data={items}
        keyExtractor={i => i.id}
        contentContainerStyle={[s.list, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 90 }]}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={{ gap: 12, marginBottom: 4 }}>
          <HomeHeader {...header} onAdd={add} onExplore={explore} onSettings={() => router.push('/settings' as Href)}
            place={placeCity
              ? { text: placeCity, set: true, onPress: () => router.push('/carriers' as Href) }
              : statsCity !== null && statsCity !== '' ? { text: 'حدد مدينتك', set: false, onPress: () => setCityOpen(true) } : undefined} />
          <CityPicker visible={cityOpen} onClose={() => setCityOpen(false)} onPick={pickCity} />
          <LangAsk />
          <CityAsk city={statsCity} onPick={pickCity} />
          {items.every(i => i.driverId === 'demo') && <BlockerAsk onAdd={add} onExplore={explore} />}
          </View>
        }
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={P.blue} colors={[P.blue]} />
        }
        ListFooterComponent={<HomeFooter onExplore={explore} />}
        renderItem={({ item }) => {
          const st = status[item.id];
          const sig = st?.signal;
          const level = connLevel(sig);
          const color = lvlColor(level);
          const chipsOf = sig ? bandChips(st?.carriers, sig) : [];
          const hasNr = sig?.nrRsrp !== undefined || !!sig?.nrBand;
          const hasPw = st?.hasPw !== false;
          const loading = !!st?.loading;


          // بطاقة مختصرة: الترويسة فوق فيها الدرجة والترددات، وصفحة الراوتر فيها القراءات كاملة —
          // هنا بس: مين الراوتر + حالته بسطر + الإعدادات. البطاقة كلها تنضغط وتفتح الراوتر.
          const wired = !!st?.noCell && !st.error && !loading;
          const noService = !st?.error && !loading && !wired && isNoService(sig, st?.online, st?.mode);
          const tone = loading && !sig ? P.sub : st?.error || noService ? P.red : sig ? color : P.sub;
          const tech = noService ? undefined : hasNr ? '5G' : sig ? (sig.network?.match(/\b[2-5]G\b/)?.[0] ?? '4G') : undefined;
          // الراوتر رد بس رفض (كلمة غلط/قفل/رمز خطأ) — نعرض سببه الحقيقي بدل «تعذّر الوصول» اللي يوهم إنه مو متصل
          const line = st?.error ? (routerSaid(st.error) ? st.error : 'تعذّر الوصول — تأكد إنك على واي فاي الراوتر')
            : noService ? 'بلا شبكة — اضغط ورجّع الإشارة'
            : sig ? ['متصل', tech].filter(Boolean).join(' · ')
            : loading ? 'نقرأ الإشارة…' : wired ? (st?.online === false ? 'النت مقطوع' : 'متصل') : '—';
          // تصميم حسن ٢٢ نوفمبر: البطاقة كلها تدخل (بدون زر «دخول») · الترس والحذف في ⋯ · «متصل» أخضر دايماً،
          // ولون المستوى على رقم الإشارة بس (كان الأحمر على «متصل» يلخبط)
          const ok = !st?.error && !noService && (!!sig || (wired && st?.online !== false));
          const stateCol = st?.error || noService || (wired && st?.online === false) ? P.red : ok ? P.green : P.sub;
          // نفس قراءة «اتصالك» (5G لو شغال) — عشان الرقم والكلمة يطابقون صفحة الراوتر
          const rsrp = connReading(sig)?.rsrp ?? sig?.rsrp;
          const goIn = () => (hasPw && !/\(1080\d\d\)|كلمة/.test(st?.error ?? '') ? open(item.id) : edit(item.id));
          const more = () => Alert.alert(item.name, undefined, [
            { text: 'تعديل الراوتر', onPress: () => edit(item.id) },
            { text: 'حذف الراوتر', style: 'destructive', onPress: () => onDelete(item) },
            { text: 'إلغاء', style: 'cancel' },
          ]);
          return (
            <View style={[s.card, s.rCard]}>
            <Pressable onPress={goIn} accessibilityRole="button" accessibilityLabel={item.name}
              style={({ pressed }) => [{ gap: 10 }, pressed && { opacity: 0.85 }]}>
              <View style={s.row}>
                <View style={[s.rAvatar, { backgroundColor: tBg(stateCol + '1c') }]}>
                  {loading && !sig
                    ? <ActivityIndicator size="small" color={stateCol} />
                    : <Icon name={item.driverId === 'demo' ? 'spark' : 'wifi'} size={22} color={stateCol} stroke={2.3} />}
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                  <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}>
                    <Text style={s.name} numberOfLines={1}>{item.name}</Text>
                    {item.driverId === 'demo' && <View style={s.demoTag}><Text style={s.demoTagTxt}>تجريبي</Text></View>}
                  </View>
                  <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
                    <View style={[s.stateDot, { backgroundColor: stateCol }]} />
                    <Text style={[s.slimLine, { color: stateCol }]} numberOfLines={1}>{line}</Text>
                    {!!st?.operator && ok && <OperatorBadge name={st.operator} small />}
                  </View>
                </View>
                <View style={s.moreSpace} />
                <View style={s.flip}><Icon name="chevron" size={18} color={P.faint} stroke={2.4} /></View>
              </View>
              {ok && (chipsOf.length > 0 || rsrp !== undefined) && (
                <View style={s.rFoot}>
                  {chipsOf.length > 0 && <BandChips chips={chipsOf} />}
                  {rsrp !== undefined && (
                    <Text style={[s.rSig, { color: color }]} numberOfLines={1}>{`⁦${rsrp} dBm⁩ · ${LEVEL_LABEL[level]}`}</Text>
                  )}
                </View>
              )}
              {(!ok || wired) && <Text style={s.metaTxt} numberOfLines={1}>{hostLabel(item.host)}</Text>}
            </Pressable>
            {/* زر الدخول رجع (حسن ٢٢ نوفمبر: «لازم زر دخول») — أنحف من القديم */}
            <PrimaryBtn
              small
              text={hasPw ? (loading ? 'يتصل…' : 'دخول للراوتر') : 'إضافة بيانات الدخول'}
              icon={hasPw ? 'login' : 'lock'}
              busy={loading}
              disabled={loading}
              colors={hasPw ? [P.heroA, P.heroB] : [P.amber, tBg('#f97316')]}
              onPress={goIn}
            />
            {/* ⋯ برا زر البطاقة (زر داخل زر يخرب في الويب/الويندوز) */}
            <Pressable onPress={more} hitSlop={10} accessibilityRole="button" accessibilityLabel="خيارات الراوتر" style={s.moreBtn}>
              <Text style={s.moreDots}>⋯</Text>
            </Pressable>
            </View>
          );
        }}
      />
    </View>
  );
}




const s = sheet({
  cardSlim: { paddingVertical: 14, gap: 10 },
  rCard: { paddingVertical: 13, gap: 10 },
  rAvatar: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  moreSpace: { width: 32 },
  moreBtn: { position: 'absolute', top: 21, left: 40, width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: P.soft },
  moreDots: { color: P.sub, fontSize: 20, fontWeight: '900', lineHeight: 22 },
  rFoot: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  rSig: { fontSize: 12, fontWeight: '800' },
  pwAsk: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, alignSelf: 'flex-end', backgroundColor: tBg('#f9731614'), borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5 },
  pwAskTxt: { color: tFg('#c2410c'), fontSize: 12, fontWeight: '800' },
  slimLine: { fontSize: 13, fontWeight: '800', flexShrink: 1, textAlign: 'right' },
  iconBtnSm: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: P.border, backgroundColor: P.soft },
  theme: {
    backgroundColor: P.card, borderColor: P.border, borderWidth: 1.5, borderRadius: 18,
    paddingVertical: 12, paddingHorizontal: 14, flexDirection: 'row-reverse', alignItems: 'center', gap: 12,
  },
  themeTitle: { color: P.text, fontWeight: '800', fontSize: 14 },
  themeSub: { color: P.sub, fontSize: 11.5, marginTop: 2 },
  themeRow: { flexDirection: 'row-reverse', gap: 8 },
  themeOpt: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: P.soft, borderWidth: 1.5, borderColor: P.soft },
  themeOn: { borderColor: P.blue, backgroundColor: P.blueSoft },
  list: { padding: 16, gap: 14 },
  flip: { transform: [{ scaleX: -1 }] },

  heroTop: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  hello: { color: tFg('rgba(255,255,255,0.75)'), fontSize: 12, fontWeight: '700', letterSpacing: 1.5 },
  heroTitle: { color: tFg('#fff'), fontSize: 28, fontWeight: '800', textAlign: 'right', marginTop: -2 },
  addBtn: {
    height: 40, borderRadius: 14, backgroundColor: tBg('#fff'), paddingHorizontal: 14,
    flexDirection: 'row-reverse', alignItems: 'center', gap: 6,
  },
  addTxt: { color: P.blue, fontSize: 14, fontWeight: '800' },

  stats: {
    flexDirection: 'row-reverse', marginTop: 18, backgroundColor: tBg('rgba(255,255,255,0.14)'),
    borderRadius: 18, paddingVertical: 12, borderWidth: 1, borderColor: tBd('rgba(255,255,255,0.18)'),
  },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  statSep: { width: 1, backgroundColor: tBg('rgba(255,255,255,0.22)'), marginVertical: 4 },
  statVal: { color: tFg('#fff'), fontSize: 20, fontWeight: '800', lineHeight: 26 },
  statUnit: { color: tFg('rgba(255,255,255,0.8)'), fontSize: 10.5, fontWeight: '700' },
  statLbl: { color: tFg('rgba(255,255,255,0.8)'), fontSize: 11, fontWeight: '600' },

  card: { backgroundColor: P.card, borderRadius: 24, padding: 14, gap: 12, ...(isDark ? { borderWidth: 1, borderColor: P.border } : { ...shadow, shadowOpacity: 0.09, shadowRadius: 14, elevation: 4 }) },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12 },
  avatar: { width: 52, height: 52, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  name: { color: P.text, fontSize: 17, fontWeight: '800', textAlign: 'right', flexShrink: 1 },
  state: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  stateDot: { width: 7, height: 7, borderRadius: 4 },
  stateTxt: { fontSize: 11, fontWeight: '800' },
  metaRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6 },
  meta: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4, backgroundColor: P.soft, borderRadius: 14, paddingHorizontal: 7, paddingVertical: 3 },
  metaTxt: { color: P.sub, fontSize: 11.5, fontWeight: '700' },

  status: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, borderRadius: 18, padding: 12 },
  statusIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  statusTitle: { fontSize: 16, fontWeight: '800' },
  statusSub: { color: P.sub, fontSize: 11.5, fontWeight: '600' },
  techBadge: { borderWidth: 1.5, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4 },
  techBadgeTxt: { fontSize: 18, fontWeight: '900' },

  tiles: { flexDirection: 'row-reverse', gap: 6 },
  tile: { flex: 1, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 4, alignItems: 'center' },
  tileLbl: { color: P.sub, fontSize: 10.5, fontWeight: '800', letterSpacing: 0.3 },
  tileVal: { fontSize: 18, fontWeight: '800', marginTop: 2 },
  tileUnit: { color: P.sub, fontSize: 9.5, fontWeight: '600' },

  btnRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  iconBtn: {
    width: 46, height: 46, borderRadius: 15, backgroundColor: P.soft,
    borderWidth: 1.5, borderColor: P.border, alignItems: 'center', justifyContent: 'center',
  },
  delBtn: { backgroundColor: P.redSoft, borderColor: tBd('#ffdde2') },
  pwRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 5, marginTop: -4 },
  pwTxt: { color: P.faint, fontSize: 10.5, fontWeight: '600' },

  tech: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 12, marginTop: 4,
    borderRadius: 20, padding: 14, backgroundColor: tBg('#0ea5c6'),
    borderWidth: 1.5, borderColor: tBd('#0b86a1'),
  },
  techIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: tBg('rgba(255,255,255,0.2)'), alignItems: 'center', justifyContent: 'center' },
  techTitle: { color: tFg('#fff'), fontSize: 14.5, fontWeight: '800' },
  techSub: { color: tFg('rgba(255,255,255,0.85)'), fontSize: 11.5, marginTop: 1 },
  explore: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 12,
    borderRadius: 20, padding: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: tBd('#cfc3fb'),
    backgroundColor: tBg('#faf8ff'),
  },
  exploreIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: P.violetSoft, alignItems: 'center', justifyContent: 'center' },
  exploreTitle: { color: P.violet, fontSize: 14, fontWeight: '800' },
  exploreSub: { color: P.sub, fontSize: 11.5, marginTop: 1 },

  unsup: {
    flexDirection: 'row-reverse', alignSelf: 'center', alignItems: 'center', gap: 6, marginTop: 12,
    paddingVertical: 10, paddingHorizontal: 16, borderRadius: 999,
    borderWidth: 1.5, borderColor: tBd('#f9731666'), backgroundColor: tBg('#f9731614'),
  },
  unsupTxt: { color: tFg('#c2410c'), fontWeight: '800', fontSize: 13.5 },
  link: { flexDirection: 'row-reverse', alignSelf: 'center', alignItems: 'center', gap: 6, paddingVertical: 14, paddingHorizontal: 14 },
  linkTxt: { color: P.violet, fontWeight: '700', fontSize: 13 },
  demoTag: { backgroundColor: tBg('#f3edff'), borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  demoTagTxt: { color: tFg('#5b34c9'), fontSize: 11, fontWeight: '800' },
  helpBtn: {
    alignSelf: 'stretch', alignItems: 'center', marginBottom: 10, paddingVertical: 14, paddingHorizontal: 12, borderRadius: 16,
    borderWidth: 1.5, borderColor: tBd('#12b76a66'), backgroundColor: tBg('#12b76a14'),
  },
  helpTitle: { color: tFg('#0f9a5f'), fontWeight: '900', fontSize: 16, textAlign: 'center' },
  helpSub: { color: P.sub, fontSize: 12.5, marginTop: 3, textAlign: 'center' },
  demoBtn: {
    alignSelf: 'stretch', alignItems: 'center', marginTop: 10, paddingVertical: 12, borderRadius: 16,
    borderWidth: 1.5, borderColor: P.border, backgroundColor: P.card,
  },
  demoTxt: { color: P.blue, fontWeight: '800', fontSize: 15 },
  demoSub: { color: P.sub, fontSize: 11.5, marginTop: 2 },
});
