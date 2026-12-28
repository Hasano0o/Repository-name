import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, RefreshControl, Alert } from 'react-native';
import { View, Text, Pressable } from '../src/i18n/rn';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SavedRouter, listRouters, getPassword, deleteRouter } from '../src/store/routers';
import { withSession } from '../src/store/sessions';
import { Carrier, Signal } from '../src/drivers/types';
import { bandChips } from '../src/utils/bandChips';
import { brandOf } from '../src/utils/operatorBrand';
import { Icon, IconName } from '../src/ui/Icon';
import { SkeletonRouterCard, EmptyState } from '../src/ui/States';
import { isNoService, scoreLevel, LEVEL_LABEL, connScore, connLevel, connReading } from '../src/utils/signal';
import {
  P, shadow, PrimaryBtn,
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
import { HeaderTone, HOME_BG, HomeHero, HomeNav, NAV_SPACE, RouterRow } from '../src/ui/HomeDeck';
import { D } from '../src/ui/deck';
import { usePro } from '../src/ui/proGate';
import { loadHistory, summarize } from '../src/store/history';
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

const isNoServiceOf = (x: Status) => !x.noCell && isNoService(x.signal, x.online, x.mode);
/** أقل قراءات نقول بعدها «المعتاد» */
const USUAL_MIN = 20;

/** الخطأ جا من الراوتر نفسه (رمز رقمي أو رفض كلمة) — يعني الاتصال شغال */
const routerSaid = (e: string) => /\(\d{3,6}\)|كلمة|المستخدم|محاولات|رفض الكلمة|الحد الأقصى/.test(e) && !/تعذر الاتصال|ما رد/.test(e);

export default function RoutersList() {
  const [items, setItems] = useState<SavedRouter[]>([]);
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const insets = useSafeAreaInsets();
  const alive = useRef(true);
  const listRef = useRef<FlatList<SavedRouter>>(null);
  const heroH = useRef(300);
  const pro = usePro();
  /** متوسط إشارة أفضل راوتر من سجله */
  const [usual, setUsual] = useState<{ id: string; avg: number } | null>(null);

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

  // أفضل راوتر متصل ← متوسط سجله
  const bestId = items.reduce<string | undefined>((b, i) => {
    const x = status[i.id];
    if (!x?.signal || x.error || isNoServiceOf(x)) return b;
    return !b || connScore(x.signal) > connScore(status[b]?.signal) ? i.id : b;
  }, undefined);
  useEffect(() => {
    if (!bestId) return;
    let on = true;
    loadHistory(bestId).then(h => {
      const sum = summarize(h);
      if (on) setUsual(h.filter(x => x.rsrp !== undefined).length >= USUAL_MIN && sum.rsrpAvg !== undefined ? { id: bestId, avg: sum.rsrpAvg } : null);
    }).catch(() => {});
    return () => { on = false; };
  }, [bestId]);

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
  // الراوتر اللي تفتحه أزرار الشريط السفلي: الأقوى المتصل، وإلا أول واحد
  const main = items.find(i => best && status[i.id] === best) ?? items[0];
  const line = live.length ? { text: `${live.length} من ${items.length} متصل`, ok: true } : undefined;
  const header = (() => {
    if (best?.signal) {
      const sig = best.signal;
      const score = connScore(sig);
      const lvl = scoreLevel(score);
      return {
        score, tone: lvl as HeaderTone, loading: false, lead: 'اتصالك', word: LEVEL_LABEL[lvl],
        line: down ? { text: `${down} بلا شبكة`, ok: false } : line,
        bands: bandChips(best.carriers, sig), operator: best.operator, event: best.operator ? brandOf(best.operator).event : '',
        tech: sig.nrRsrp !== undefined || sig.nrBand ? '5G' : '4G',
      };
    }
    if (down) return { score: 0, mark: '!', tone: 'down' as HeaderTone, loading: false, lead: 'الراوتر', word: 'بلا شبكة', line: { text: 'الأبراج منقطعة', ok: false } };
    const wired = statuses.filter(x => x?.noCell && !x.loading && !x.error);
    if (wired.length) {
      return wired.some(x => x!.online !== false)
        ? { score: 1, mark: '✓', tone: 'excellent' as HeaderTone, loading: false, lead: 'الراوتر', word: 'متصل' }
        : { score: 0, mark: '!', tone: 'down' as HeaderTone, loading: false, lead: '', word: 'النت مقطوع', line: { text: 'ادخل وشيك خط الإنترنت', ok: false } };
    }
    if (anyLoading) return { score: 0, tone: 'unknown' as HeaderTone, loading: true, lead: '', word: 'نقرأ الإشارة…' };
    const said = items.map(r => status[r.id]?.error).find(e => e && routerSaid(e));
    if (said) return { score: 0, mark: '!', tone: 'down' as HeaderTone, loading: false, lead: 'الراوتر', word: 'رفض الدخول', line: { text: 'اضغط الراوتر وصحّح الكلمة', ok: false } };
    return { score: 0, mark: '!', tone: 'down' as HeaderTone, loading: false, lead: '', word: 'تعذّر الوصول للراوتر', line: { text: 'تأكد إنك على شبكته', ok: false } };
  })();
  // «أعلى من المعتاد»: القراءة الحين مقابل متوسط سجل نفس الراوتر (٣ dB فرق = تغيّر حقيقي)
  const cmp = usual && usual.id === main.id && best?.signal?.rsrp !== undefined ? best.signal.rsrp - usual.avg : undefined;
  const pill = cmp !== undefined
    ? { text: cmp >= 3 ? 'جودة الإشارة: أعلى من المعتاد' : cmp <= -3 ? 'جودة الإشارة: أقل من المعتاد' : 'جودة الإشارة: مثل المعتاد', onPress: () => router.push(`/history/${main.id}` as Href) }
    : placeCity ? { text: `${placeCity} · أفضل شركة هنا`, onPress: () => router.push('/carriers' as Href) }
    : statsCity !== null && statsCity !== '' ? { text: 'حدد مدينتك', onPress: () => setCityOpen(true) } : undefined;
  const attention = statuses.some(x => x && !x.loading && (!!x.error || isNoServiceOf(x)));

  return (
    <LinearGradient colors={HOME_BG} style={{ flex: 1 }}>
      <WhatsNew />
      <StoreUpdate />
      <FlatList
        ref={listRef}
        data={items}
        keyExtractor={i => i.id}
        contentContainerStyle={[s.list, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + NAV_SPACE }]}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={{ gap: 12, marginBottom: 4 }}>
          <View onLayout={e => { heroH.current = e.nativeEvent.layout.height; }}>
            <HomeHero {...header} pill={pill} pro={pro.pro} alert={attention}
              onPro={() => router.push('/pro' as Href)} onBell={() => router.push('/monitor' as Href)}
              onAdd={add} onExplore={explore} onSettings={() => router.push('/settings' as Href)} />
          </View>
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
          const chipsOf = sig ? bandChips(st?.carriers, sig) : [];
          const hasNr = sig?.nrRsrp !== undefined || !!sig?.nrBand;
          const hasPw = st?.hasPw !== false;
          const loading = !!st?.loading;


          // بطاقة مختصرة: الترويسة فوق فيها الدرجة والترددات، وصفحة الراوتر فيها القراءات كاملة —
          // هنا بس: مين الراوتر + حالته بسطر + الإعدادات. البطاقة كلها تنضغط وتفتح الراوتر.
          const wired = !!st?.noCell && !st.error && !loading;
          const noService = !st?.error && !loading && !wired && isNoService(sig, st?.online, st?.mode);
          const tech = noService ? undefined : hasNr ? '5G' : sig ? (sig.network?.match(/\b[2-5]G\b/)?.[0] ?? '4G') : undefined;
          // الراوتر رد بس رفض (كلمة غلط/قفل/رمز خطأ) — نعرض سببه الحقيقي بدل «تعذّر الوصول» اللي يوهم إنه مو متصل
          const line = st?.error ? (routerSaid(st.error) ? st.error : 'تعذّر الوصول — تأكد إنك على واي فاي الراوتر')
            : noService ? 'بلا شبكة — اضغط ورجّع الإشارة'
            : sig ? 'متصل'
            : loading ? 'نقرأ الإشارة…' : wired ? (st?.online === false ? 'النت مقطوع' : 'متصل') : '—';
          // تصميم حسن ٢٢ نوفمبر: البطاقة كلها تدخل (بدون زر «دخول») · الترس والحذف في ⋯ · «متصل» أخضر دايماً،
          // ولون المستوى على رقم الإشارة بس (كان الأحمر على «متصل» يلخبط)
          const ok = !st?.error && !noService && (!!sig || (wired && st?.online !== false));
          const stateCol = st?.error || noService || (wired && st?.online === false) ? D.red : ok ? (isDark ? '#2fe07a' : '#0f9d4a') : D.muted;
          // نفس قراءة «اتصالك» (5G لو شغال) — عشان الرقم والكلمة يطابقون صفحة الراوتر
          const rsrp = connReading(sig)?.rsrp ?? sig?.rsrp;
          const goIn = () => (hasPw && !/\(1080\d\d\)|كلمة/.test(st?.error ?? '') ? open(item.id) : edit(item.id));
          const more = () => Alert.alert(item.name, undefined, [
            { text: 'تعديل الراوتر', onPress: () => edit(item.id) },
            { text: 'حذف الراوتر', style: 'destructive', onPress: () => onDelete(item) },
            { text: 'إلغاء', style: 'cancel' },
          ]);
          return (
            <RouterRow
              name={item.name} driverId={item.driverId} demo={item.driverId === 'demo'} loading={loading && !sig}
              tint={st?.error || noService || (wired && st?.online === false) ? 'red' : hasNr ? 'blue' : ok ? 'cyan' : 'blue'}
              state={line} stateColor={stateCol} tech={ok ? tech : undefined} operator={ok ? st?.operator : undefined}
              chips={ok ? chipsOf : []} rsrp={ok ? rsrp : undefined}
              level={level === 'excellent' ? 4 : level === 'good' ? 3 : level === 'fair' ? 2 : 1}
              host={hostLabel(item.host)}
              btn={{ text: hasPw ? (loading ? 'يتصل…' : 'دخول للراوتر') : 'إضافة بيانات الدخول', icon: hasPw ? 'login' : 'lock', warn: !hasPw, busy: loading }}
              onPress={goIn} onMore={more}
            />
          );
        }}
      />
      <HomeNav
        bottom={insets.bottom}
        onTools={() => router.push(`/features/${main.id}` as Href)}
        onRouters={() => listRef.current?.scrollToOffset({ offset: heroH.current + 8, animated: true })}
        onHome={() => { listRef.current?.scrollToOffset({ offset: 0, animated: true }); onRefresh(); }}
        onStats={() => router.push(`/history/${main.id}` as Href)}
        onMe={() => router.push('/pro' as Href)}
      />
    </LinearGradient>
  );
}




const s = sheet({
  list: { padding: 16, gap: 14 },
  unsup: {
    flexDirection: 'row-reverse', alignSelf: 'center', alignItems: 'center', gap: 6, marginTop: 12,
    paddingVertical: 10, paddingHorizontal: 16, borderRadius: 999,
    borderWidth: 1.5, borderColor: tBd('#f9731666'), backgroundColor: tBg('#f9731614'),
  },
  unsupTxt: { color: tFg('#c2410c'), fontWeight: '800', fontSize: 13.5 },
  link: { flexDirection: 'row-reverse', alignSelf: 'center', alignItems: 'center', gap: 6, paddingVertical: 14, paddingHorizontal: 14 },
  linkTxt: { color: P.violet, fontWeight: '700', fontSize: 13 },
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
