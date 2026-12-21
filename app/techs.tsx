/**
 * فنيين قريبين منك — دليل الفنيين المعتمدين: فنيين أنتنا + صيانة أجهزة (فك وإضافة أسلاك وإصلاح).
 * التسجيل من التطبيق مباشرة، والموافقة توصل المالك في البوت. مدينة المستخدم أول، وبعدها باقي المدن.
 * ٦ ديسمبر: الفني يعدّل بياناته أو يخفيها أو يحذفها بنفسه بمفتاح الفني (وفني البوت القديم يدخل بمفتاحه)،
 * ويلغي تسجيله لو لسا عند المراجعة — كل تغيير يوصل المالك خبر (live-server: /live-api/app/tech/*).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, AppState, Linking, RefreshControl, Modal, Alert, Image, KeyboardAvoidingView, Platform, Share, View as RNView } from 'react-native';
import { ScrollView, View, Text, Pressable, TextInput } from '../src/i18n/rn';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  fetchTechs, waNumber, Tech, TechKind, KIND_LABEL, KIND_ICON, kindsOf, techKey, photosUrl,
  TechSignup, loadSignup, signupTech, refreshSignup, clearSignup, techMe, techUpdate, techDelete, cancelSignup, forgotKey,
} from '../src/services/techs';
import { getCity } from '../src/services/stats';
import { loadFavs, loadOrders, markNotice, noticeSeen, removeOrder, toggleFav, TechOrder } from '../src/store/techOrders';
import { router as nav, Href, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { P } from '../src/ui/Pro';
import { Icon, IconName } from '../src/ui/Icon';
import { FONT } from '../src/ui/fonts';
import { RateTech, RateTarget } from '../src/ui/RateTech';
import { contactTech, healOrders } from '../src/services/techContact';
import { TechRequest, ReqInit } from '../src/ui/TechRequest';
import { ActBtn, Avatar, BackArrow, BarTab, BottomBar, D, GreenTag, HeaderBack, RateBtn, RateLine, SHADOW, SMALL, Stars5, SVC_ICON, SvcTile, TI, TIcon, Trophy, Verified } from '../src/ui/TechDir';
import { cityKm, rateState, sameCity, searchTechs, serviceTags, servicesOf, sortTechs, SortBy, SVC_IDS, SVC_LABEL, SvcId } from '../src/utils/techRank';
import { C, isDark, tBd, tBg, tFg } from '../src/ui/theme';
import { desktop } from '../src/desktop/bridge';
import { sheet, LOCALE } from '../src/i18n';
import { copyText, pasteText, techKeyIn } from '../src/utils/clipboard';

type Tab = 'all' | TechKind;
const TABS: { id: Tab; label: string }[] = [
  { id: 'all', label: 'جميع الفنيين' },
  { id: 'antenna', label: 'فني أنتنا' },
  { id: 'repair', label: 'صيانة أجهزة' },
];
const KINDS: TechKind[] = ['antenna', 'repair'];
type SignupForm = { name: string; phone: string; city: string; areas: string; services: string; years: string; kinds: TechKind[]; svc?: SvcId[];
  /** موجود = تعديل بيانات فني مقبول (بمفتاحه) بدل تسجيل جديد */
  editKey?: string; listed?: boolean };

const CITY_FG = isDark ? '#9ff0b6' : '#1d6e33';

function PersonCard({ t, km, fav, onFav, onOpen, onRequest, onContact }: { t: Tech; km: number | null; fav: boolean; onFav: () => void; onOpen: () => void; onRequest: () => void; onContact: (url: string) => void }) {
  const wa = waNumber(t.phone);
  const svc = servicesOf(t);
  const cities = [...new Set((t.city || '').split(/\s*[-–،,/]\s*/).map(x => x.trim()).filter(Boolean))];
  const extra = serviceTags(t.note).filter(x => !svc.some(v => SVC_LABEL[v] === x));
  const msg = encodeURIComponent(kindsOf(t).includes('antenna')
    ? 'السلام عليكم، تواصلت معك من تطبيق Bandly بخصوص تركيب/توجيه أنتينا'
    : 'السلام عليكم، تواصلت معك من تطبيق Bandly بخصوص صيانة الراوتر');
  return (
    <View style={[s.card, SHADOW]}>
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={t.name} style={({ pressed }) => [s.top, pressed && { opacity: 0.75 }]}>
        <Avatar uri={t.photo} size={54} ring />
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <View style={[s.nameRow, { paddingLeft: SMALL ? 50 : 96 }]}>
            <Text style={s.name} numberOfLines={1}>{t.name}</Text>
            <Verified />
          </View>
          {/* المدن كاملة — كل مدينة بإطار أخضر، وتنزل سطر جديد لو كثرت (طلب حسن ٢١ ديسمبر) */}
          <View style={s.cityRow}>
            {cities.map((c, i) => (
              <View key={c} style={s.cityPill}>
                {i === 0 && <TI n="pin" size={11} c={CITY_FG} />}
                <Text style={s.cityT}>{c}</Text>
              </View>
            ))}
            {km !== null && <Text style={s.city}>{km ? `يبعد ${km} كم` : 'في مدينتك'}</Text>}
          </View>
          <RateLine rating={t.rating} n={t.rating_n} small />
        </View>
      </Pressable>
      <RNView style={[s.corner, { flexDirection: 'row' }]}>
        <Pressable onPress={onFav} hitSlop={8} accessibilityRole="button" accessibilityLabel={fav ? 'شيله من المفضلة' : 'أضفه للمفضلة'} accessibilityState={{ selected: fav }} style={s.heart}>
          <TI n="heart" size={17} c={fav ? '#e0245e' : D.sub} fill={fav} />
        </Pressable>
        {SMALL ? <View style={s.okDot} accessibilityLabel="فني معتمد"><Icon name="check" size={10} color="#ffffff" stroke={4} /></View> : <GreenTag light />}
      </RNView>
      {(svc.length > 0 || extra.length > 0) && (
        <View style={s.svcLine}>
          <Text style={s.svcLbl}>الخدمات:</Text>
          {svc.slice(0, 4).map(x => (
            <View key={x} style={s.tag}>
              <TI n={SVC_ICON[x]} size={10} c={D.violet} />
              <Text style={s.tagT} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{SVC_LABEL[x]}</Text>
            </View>
          ))}
          {extra.slice(0, Math.max(0, 4 - svc.length)).map(x => <View key={x} style={s.tag}><Text style={s.tagT} numberOfLines={1}>{x}</Text></View>)}
        </View>
      )}
      <View style={s.actions}>
        {!!t.phone && <ActBtn kind="call" onPress={() => onContact(`tel:${t.phone.replace(/\s/g, '')}`)} />}
        {wa && <ActBtn kind="wa" onPress={() => onContact(`https://wa.me/${wa}?text=${msg}`)} />}
        {wa && <ActBtn kind="req" onPress={onRequest} />}
      </View>
    </View>
  );
}

export default function Techs() {
  const { join: joinParam, me, tab: tabParam, req: reqParam } = useLocalSearchParams<{ join?: string; me?: string; tab?: string; req?: string }>();
  const insets = useSafeAreaInsets();
  const [list, setList] = useState<Tech[] | null>(null);
  const [city, setCityState] = useState('');
  const [filter, setFilter] = useState<string>('');
  const [err, setErr] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [req, setReq] = useState<ReqInit | null>(null);
  const [bar, setBar] = useState<BarTab>(tabParam === 'orders' ? 'orders' : me === '1' ? 'more' : 'techs');
  const [orders, setOrders] = useState<TechOrder[]>([]);
  const [rate, setRate] = useState<RateTarget | null>(null);
  const [favs, setFavs] = useState<string[]>([]);
  const [favOnly, setFavOnly] = useState(false);
  const [svcF, setSvcF] = useState<SvcId | null>(null);
  const [dot, setDot] = useState(false);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<SortBy>('near');
  const [menu, setMenu] = useState<'city' | 'sort' | null>(null);
  const [tab, setTab] = useState<Tab>('all');
  const [signup, setSignup] = useState<TechSignup | null>(null);
  const [join, setJoin] = useState<SignupForm | null>(null);
  const [joining, setJoining] = useState(false);
  const [keyIn, setKeyIn] = useState<string | null>(null);
  const [keyBusy, setKeyBusy] = useState(false);
  const [manageBusy, setManageBusy] = useState(false);

  /** يفتح نموذج التعديل ببياناته الحالية من الرسيفر */
  const openEdit = async (key: string) => {
    setManageBusy(true);
    try {
      const p = await techMe(key);
      setJoin({ name: p.name, phone: p.phone, city: p.city, areas: p.areas, services: p.services, years: p.years, kinds: p.kinds, svc: servicesOf({ svc: p.svc, kinds: p.kinds, note: p.services }), editKey: p.key, listed: p.listed });
    } catch (e: any) {
      Alert.alert('ما قدرنا نجيب بياناتك', e?.message ?? 'جرّب بعد شوي');
    } finally { setManageBusy(false); }
  };
  const loginKey = async () => {
    if (!keyIn?.trim()) return;
    setKeyBusy(true);
    try {
      const p = await techMe(keyIn, true);
      setKeyIn(null);
      setSignup(await loadSignup());
      setJoin({ name: p.name, phone: p.phone, city: p.city, areas: p.areas, services: p.services, years: p.years, kinds: p.kinds, svc: servicesOf({ svc: p.svc, kinds: p.kinds, note: p.services }), editKey: p.key, listed: p.listed });
    } catch (e: any) {
      Alert.alert('ما دخلت', e?.message ?? 'جرّب بعد شوي');
    } finally { setKeyBusy(false); }
  };
  const askDelete = (key: string) => {
    Alert.alert('تحذف بياناتك؟', 'اسمك ورقمك ينشالون من دليل الفنيين، ومفتاح الفني يتوقف (وضع الفني ما يشتغل فيه). ما تقدر ترجعها إلا بتسجيل جديد.', [
      { text: 'لا', style: 'cancel' },
      { text: 'احذف', style: 'destructive', onPress: async () => {
        setManageBusy(true);
        try {
          await techDelete(key);
          setJoin(null); setSignup(null);
          Alert.alert('✓ انحذفت بياناتك', 'اسمك ما عاد يطلع في دليل الفنيين.');
          load();
        } catch (e: any) {
          Alert.alert('ما انحذفت', e?.message ?? 'جرّب بعد شوي');
        } finally { setManageBusy(false); }
      } },
    ]);
  };
  /** بطاقته في الدليل (٦ ديسمبر — فني ما لقى زر التعديل): عنده مفتاح محفوظ بنفس الاسم ← التعديل على طول، غيره ← ادخل بمفتاحك */
  /** نافذة المفتاح: المحفوظ عندنا أو اللي في الحافظة يتعبّى لحاله (طلب حسن ٦ ديسمبر: «لو يجي علامة نسخ او يكون المفتاح مكتوب») */
  const openKey = async () => {
    setKeyIn(signup?.key ?? '');
    // الآيفون يسأل «تسمح باللصق؟» كل مرة نقرأ الحافظة — هناك زر «الصق» بس
    if (!signup?.key && Platform.OS !== 'ios') { const k = techKeyIn(await pasteText()); if (k) setKeyIn(k); }
  };
  const [forgot, setForgot] = useState<string | null>(null);
  const sendForgot = async () => {
    if (!forgot?.trim()) return;
    setKeyBusy(true);
    try {
      await forgotKey(forgot.replace(/[٠-٩]/g, c => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))));
      setForgot(null);
      Alert.alert('✓ وصل طلبك', 'لو رقمك مسجّل وعندك محادثة مع بوت Bandly في تليجرام، المفتاح يوصلك هناك الحين. غير كذا المبرمج بيتواصل معك.');
    } catch (e: any) {
      Alert.alert('ما انرسل', e?.message ?? 'جرّب بعد شوي');
    } finally { setKeyBusy(false); }
  };
  const pasteKey = async () => {
    const t = await pasteText();
    const k = techKeyIn(t);
    if (k) setKeyIn(k);
    else Alert.alert('ما لقينا مفتاح', t ? 'اللي منسوخ ما فيه مفتاح فني (يبدأ بحرف T وبعده ٨ خانات). انسخ المفتاح من رسالة القبول وجرّب.' : 'الحافظة فاضية — انسخ المفتاح من رسالة القبول (التطبيق أو البوت) وارجع.');
  };
  const askCancel = (v: TechSignup) => {
    Alert.alert('تلغي تسجيلك؟', 'طلبك ينشال من المراجعة واسمك ورقمك ما ينحفظون عندنا.', [
      { text: 'لا', style: 'cancel' },
      { text: 'ألغِ التسجيل', style: 'destructive', onPress: async () => {
        setManageBusy(true);
        try { await cancelSignup(v); setSignup(null); }
        catch (e: any) { Alert.alert('ما انلغى', e?.message ?? 'جرّب بعد شوي'); }
        finally { setManageBusy(false); }
      } },
    ]);
  };

  const sendJoin = async () => {
    if (!join) return;
    const phone = join.phone.replace(/[٠-٩]/g, c => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[^\d+]/g, '');
    if (join.name.trim().length < 2) { Alert.alert('الاسم', 'اكتب اسمك اللي يطلع للعملاء.'); return; }
    if (!/^(\+?966|0)?5\d{8}$/.test(phone)) { Alert.alert('رقم الجوال', 'اكتب رقم جوال صحيح — العملاء يتواصلون معك عليه.'); return; }
    if (!join.city.trim()) { Alert.alert('المدينة', 'اكتب مدينتك.'); return; }
    if (!join.kinds.length) { Alert.alert('التخصص', 'اختر تخصصك: فني أنتنا أو صيانة أجهزة أو الاثنين.'); return; }
    setJoining(true);
    if (join.editKey) {
      try {
        await techUpdate(join.editKey, { name: join.name.trim(), phone, city: join.city.trim(), areas: join.areas.trim(), services: join.services.trim(), years: join.years.trim(), kinds: join.kinds, svc: join.svc ?? [], listed: join.listed !== false });
        setJoin(null);
        Alert.alert('✓ انحفظت بياناتك', join.listed === false ? 'اسمك مخفي من دليل الفنيين لين ترجّعه.' : 'التعديل يطلع للعملاء في الدليل الحين.');
        load();
      } catch (e: any) {
        Alert.alert('ما انحفظ', e?.message ?? 'جرّب بعد شوي');
      } finally { setJoining(false); }
      return;
    }
    try {
      const v = await signupTech({ ...join, phone, name: join.name.trim(), city: join.city.trim(), areas: join.areas.trim(), services: join.services.trim(), years: join.years.trim() });
      setSignup(v);
      setJoin(null);
      Alert.alert('✓ وصل تسجيلك', 'بنراجع بياناتك، وأول ما ننقبلك يطلع اسمك للعملاء هنا ويوصلك «مفتاح الفني» في نفس الصفحة.');
    } catch (e: any) {
      Alert.alert('ما انرسل', e?.message ?? 'جرّب بعد شوي');
    } finally {
      setJoining(false);
    }
  };

  const load = useCallback(async () => {
    setErr(false);
    loadSignup().then(v => (v ? refreshSignup(v) : null)).then(async v => {
      setSignup(v);
      // نقطة الجرس: نتيجة تسجيله وصلت وما شافها
      setDot(!!v && v.status !== 'new' && (await noticeSeen()) !== `${v.id}:${v.status}`);
    }).catch(() => {});
    try { setList(await fetchTechs()); } catch { setErr(true); setList([]); }
  }, []);

  useEffect(() => {
    getCity().then(c => {
      const v = c && c !== '-' ? c : ''; setCityState(v);
      // من «رفع طلب تركيب» في قسم الفنيين ← نموذج الطلب لكل فنيين المدينة
      if (reqParam === '1') setReq({ city: v });
    });
    // من زر «أنت فني؟» ← نفتح التسجيل مباشرة (لو ما سجّل قبل)
    if (joinParam === '1') {
      Promise.all([getCity(), loadSignup()]).then(([c, v]) => {
        if (!v || v.status === 'no') setJoin({ name: '', phone: '', city: c && c !== '-' ? c : '', areas: '', services: '', years: '', kinds: [] });
      }).catch(() => {});
    }
    load();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  const cities = useMemo(() => {
    const set: string[] = [];
    for (const t of list ?? []) { const c = (t.city || '').split(/[-–،,]/)[0].trim(); if (c && !set.some(x => sameCity(x, c))) set.push(c); }
    return set;
  }, [list]);

  const here = filter || city;
  const shown = sortTechs(searchTechs((list ?? []).filter(t => (tab === 'all' || kindsOf(t).includes(tab)) && (!svcF || servicesOf(t).includes(svcF))
    && (!filter || sameCity(t.city, filter)) && (!favOnly || favs.includes(techKey(t)))), q), sort, city || filter);
  const total = list?.length ?? 0;
  /** «أكثر من ١٢٠» — مقرّب لتحت لأقرب عشرة (والعدد الحقيقي لو أقل من ٢٠) */
  const totalTxt = total >= 20 ? `أكثر من ${Math.floor((total - 1) / 10) * 10}` : String(total);
  const open = (t: Tech) => nav.push({ pathname: '/technician', params: { k: techKey(t) } } as unknown as Href);
  // يرجع من الواتساب بدون ما تتغيّر الشاشة ← نكمّل الرمز وقتها
  useEffect(() => { const a = AppState.addEventListener('change', v => { if (v === 'active') healOrders().then(setOrders).catch(() => {}); }); return () => a.remove(); }, []);
  useFocusEffect(useCallback(() => { loadFavs().then(setFavs); loadOrders().then(setOrders); healOrders().then(setOrders).catch(() => {}); }, []));
  const any = tab !== 'all' || !!svcF || !!filter || favOnly || !!q;
  const reset = () => { setTab('all'); setSvcF(null); setFilter(''); setFavOnly(false); setQ(''); };
  const onBar = (b: BarTab) => {
    if (b === 'home') nav.dismissTo('/' as Href);
    else if (b === 'services') nav.push('/techhub' as Href);
    else setBar(b);
  };
  const onBell = () => { setBar('more'); setDot(false); if (signup) markNotice(`${signup.id}:${signup.status}`); };
  const openJoin = () => setJoin({ name: '', phone: '', city: city || filter, areas: '', services: '', years: '', kinds: tab === 'repair' ? ['repair'] : tab === 'antenna' ? ['antenna'] : [] });

  const options: { key: string; text: string; on: boolean; pick: () => void }[] = menu === 'city'
    ? [{ key: '', text: 'كل المدن', on: !filter, pick: () => setFilter('') }, ...cities.map(c => ({ key: c, text: c, on: !!filter && sameCity(filter, c), pick: () => setFilter(c) }))]
    : [{ key: 'near', text: 'الأقرب إليّ', on: sort === 'near', pick: () => setSort('near') }, { key: 'rating', text: 'الأعلى تقييماً', on: sort === 'rating', pick: () => setSort('rating') },
      ...TABS.map(x => ({ key: x.id, text: x.label, on: tab === x.id && !favOnly, pick: () => { setTab(x.id); setFavOnly(false); } })),
      { key: 'fav', text: 'المفضلة', on: favOnly, pick: () => setFavOnly(!favOnly) }];
  const chip = (text: string, icon: TIcon | 'near', on: boolean, go: () => void) => (
    <Pressable key={icon} onPress={go} accessibilityRole="button" accessibilityLabel={text} accessibilityState={{ selected: on }} style={({ pressed }) => [s.chip, SHADOW, pressed && { opacity: 0.75 }]}>
      {on && <LinearGradient colors={['#7c45ee', '#4a1cc4']} style={s.fill} />}
      {!SMALL && <View style={{ zIndex: 1 }}><TI n={icon === 'near' ? 'pin' : icon} size={12} c={on ? '#ffffff' : D.sub} /></View>}
      <Text style={[s.chipT, on && { color: '#ffffff' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{text}</Text>
    </Pressable>
  );
  const manage = (
    <>
        {signup?.status === 'new' ? (
          <View style={s.status}>
            <Text style={s.statusTitle}>⏳ تسجيلك عند المراجعة</Text>
            <Text style={s.statusSub}>وصلنا تسجيل {signup.name}. أول ما ينقبل يطلع اسمك للعملاء ويوصلك «مفتاح الفني» هنا — اسحب الصفحة لتحت عشان تحدّث.</Text>
            <Pressable disabled={manageBusy} onPress={() => askCancel(signup)} style={({ pressed }) => [s.linkBtn, (pressed || manageBusy) && { opacity: 0.6 }]}>
              <Text style={s.dangerTxt}>ألغِ التسجيل</Text>
            </Pressable>
          </View>
        ) : signup?.status === 'ok' ? (
          <View style={[s.status, s.statusOk]}>
            <Text style={s.statusTitle}>🎉 انقبلت كفني معتمد</Text>
            <Text style={s.statusSub}>اسمك يطلع للعملاء الحين. مفتاح الفني حقك (لـ«وضع الفني» وصفحة has-host.com/live):</Text>
            {!!signup.key && <Text selectable style={s.keyTxt}>{signup.key}</Text>}
            {!!signup.key && (
              <View style={s.manageRow}>
                <Pressable style={({ pressed }) => [s.keyBtn, { flex: 1, alignItems: 'center' }, pressed && { opacity: 0.85 }]}
                  onPress={async () => { if (await copyText(signup.key!)) Alert.alert('✓ انسخ المفتاح', signup.key!); }}>
                  <Text style={s.keyBtnTxt}>📋 انسخ المفتاح</Text>
                </Pressable>
                <Pressable style={({ pressed }) => [s.keyBtn, s.keyBtn2, { flex: 1, alignItems: 'center' }, pressed && { opacity: 0.85 }]}
                  onPress={() => Share.share({ message: `مفتاح الفني في Bandly: ${signup.key}` }).catch(() => {})}>
                  <Text style={s.keyBtn2Txt}>احفظ المفتاح</Text>
                </Pressable>
              </View>
            )}
            {!!signup.key && (
              <View style={s.manageRow}>
                <Pressable disabled={manageBusy} onPress={() => openEdit(signup.key!)} style={({ pressed }) => [s.manageBtn, (pressed || manageBusy) && { opacity: 0.6 }]}>
                  <Text style={s.manageTxt}>✏️ عدّل بياناتي</Text>
                </Pressable>
                <Pressable onPress={() => Linking.openURL(photosUrl(signup.key!)).catch(() => {})} accessibilityRole="button" style={({ pressed }) => [s.manageBtn, pressed && { opacity: 0.6 }]}>
                  <Text style={s.manageTxt}>🖼️ صوري وأعمالي</Text>
                </Pressable>
                <Pressable disabled={manageBusy} onPress={() => askDelete(signup.key!)} style={({ pressed }) => [s.manageBtn, s.manageDanger, (pressed || manageBusy) && { opacity: 0.6 }]}>
                  <Text style={s.dangerTxt}>احذف</Text>
                </Pressable>
              </View>
            )}
          </View>
        ) : (
          <>
            {signup?.status === 'no' && (
              <View style={s.status}>
                <Text style={s.statusTitle}>ما انقبل تسجيلك المرة هذي</Text>
                <Text style={s.statusSub}>تقدر تتواصل مع المبرمج @hasa_n20 للتفاصيل، أو تسجّل من جديد ببيانات أوضح.</Text>
              </View>
            )}
            <Pressable style={({ pressed }) => [s.join, pressed && { opacity: 0.85 }]}
              onPress={async () => { if (signup?.status === 'no') { await clearSignup(); setSignup(null); } openJoin(); }}>
              <Text style={s.joinEmoji}>🛠️</Text>
              <View style={{ flex: 1 }}>
                <Text style={s.joinTitle}>أنت فني أنتنا أو صيانة؟</Text>
                <Text style={s.joinSub}>سجّل هنا — بعد الموافقة اسمك يطلع لعملاء مدينتك، وتاخذ مفتاح «الفني عن بُعد».</Text>
              </View>
            </Pressable>
            <Pressable onPress={openKey} style={({ pressed }) => [s.linkBtn, pressed && { opacity: 0.6 }]}>
              <Text style={s.linkTxt}>مسجّل كفني من قبل؟ عدّل أو احذف بياناتك بمفتاحك</Text>
            </Pressable>
          </>
        )}
    </>
  );
  const title = bar === 'orders' ? 'طلباتي' : bar === 'more' ? 'المزيد' : 'دليل الفنيين المعتمدين';
  const headH = insets.top + (bar === 'techs' ? 215 : 150);

  return (
    <View style={{ flex: 1, backgroundColor: D.page }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor="#ffffff" onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
        <HeaderBack height={headH} />
        <RNView style={[s.bar, { marginTop: insets.top + 4, flexDirection: 'row' }]}>
          <BackArrow onPress={() => (bar !== 'techs' ? setBar('techs') : nav.canGoBack() ? nav.back() : nav.replace('/'))} />
          <Pressable onPress={onBell} accessibilityRole="button" accessibilityLabel="التنبيهات" style={s.bell}>
            <TI n="bell" size={26} c="#ffffff" />
            {dot && <View style={s.dot} />}
          </Pressable>
          <RNView style={s.brand}>
            <Image source={require('../assets/images/icon.png')} style={{ width: 26, height: 26, borderRadius: 8 }} />
            <Text style={s.brandT}>Bandly</Text>
          </RNView>
          <View style={s.badge}>
            <TI n="medal" size={14} c="#f0c453" />
            <Text style={s.badgeT} numberOfLines={1}>الفنيون المعتمدون</Text>
          </View>
        </RNView>
        <View style={s.titleRow}>
          <Text style={s.title} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
          {bar === 'techs' ? <Verified size={SMALL ? 16 : 18} /> : <TI n={bar === 'orders' ? 'orders' : 'grid'} size={26} c="#ffffff" />}
        </View>
        {bar === 'techs' && <Text style={s.lead} numberOfLines={1} adjustsFontSizeToFit>اعثر على فني معتمد لخدمات الراوتر والإنترنت</Text>}
        {bar === 'techs' && (
          <View style={s.ticks}>
            {['فنيون موثوقون', 'تقييمات حقيقية', 'خدمات متنوعة'].map(x => (
              <View key={x} style={s.tick}>
                <View style={s.tickI}><Icon name="check" size={8} color="#3b2a9e" stroke={4} /></View>
                <Text style={s.tickT} numberOfLines={1}>{x}</Text>
              </View>
            ))}
          </View>
        )}

        {bar === 'more' ? (
          <View style={[s.page, { paddingTop: 16 }]}>
            {manage}
            {([['send', 'أرسل طلبك لكل فنيين مدينتك', () => setReq({ city: here })], ['aim', 'وزن الإشارة وأدوات الفني', () => nav.push('/techhub' as Href)], ['video', 'وضع الفني', () => (desktop?.openTech ? desktop.openTech() : nav.push('/tech' as Href))]] as [IconName, string, () => void][]).map(([ic, t, go]) => (
              <Pressable key={t} onPress={go} accessibilityRole="button" style={({ pressed }) => [s.rowBtn, SHADOW, pressed && { opacity: 0.8 }]}>
                <Icon name={ic} size={21} color={D.violet} stroke={2.2} />
                <Text style={s.rowBtnT}>{t}</Text>
              </Pressable>
            ))}
          </View>
        ) : bar === 'orders' ? (
          <View style={[s.page, { paddingTop: 16 }]}>
            {!orders.length && <View style={s.empty}><Text style={s.emptyTitle}>ما عندك طلبات للحين</Text><Text style={s.emptySub}>اضغط «طلب خدمة» عند أي فني، ويطلع طلبك هنا.</Text></View>}
            {orders.map(o => (
              <View key={o.id} style={[s.card, SHADOW]}>
                <View style={s.nameRow}>
                  <Text style={[s.name, { flex: 1 }]} numberOfLines={1}>{o.tech?.name ?? 'كل فنيين المدينة'}</Text>
                  <Text style={s.city}>{new Date(o.at).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' })}</Text>
                </View>
                <Text style={[s.city, { textAlign: 'right' }]}>{[o.city, o.what].filter(Boolean).join(' · ') || '—'}</Text>
                {(() => {
                  const st = rateState(o, Date.now());
                  return st === 'open' ? <RateBtn text="قيّم الخدمة" onPress={() => setRate({ order: o, names: [o.tech!.name] })} />
                    : st === 'done' ? <View style={s.rated}><Text style={s.city}>تقييمك</Text><Stars5 v={o.stars!} size={18} /></View>
                      : st === 'wait' ? <Text style={[s.city, { textAlign: 'right' }]}>⭐ التقييم ينفتح بعد ساعتين من تواصلك مع الفني.</Text> : null;
                })()}
                <View style={s.actions}>
                  {!!o.tech && <ActBtn kind="wa" onPress={() => { Linking.openURL(`https://wa.me/${waNumber(o.tech!.phone)}`).catch(() => {}); }} />}
                  {!!o.tech && <ActBtn kind="call" onPress={() => { Linking.openURL(`tel:${o.tech!.phone.replace(/\s/g, '')}`).catch(() => {}); }} />}
                  <Pressable onPress={() => removeOrder(o.id).then(setOrders)} hitSlop={8} accessibilityRole="button" accessibilityLabel="احذف الطلب" style={s.trash}><Icon name="trash" size={19} color="#dc2626" /></Pressable>
                </View>
              </View>
            ))}
          </View>
        ) : (
          <View style={s.page}>
            <View style={s.svcs}>
              {(['repair', 'antenna', 'weigh', 'router'] as SvcId[]).map(x => <SvcTile key={x} id={x} glass label={SVC_LABEL[x]} on={svcF === x} onPress={() => setSvcF(svcF === x ? null : x)} />)}
            </View>
            <View style={s.searchRow}>
              <View style={[s.search, SHADOW]}>
                <Icon name="search" size={17} color={D.text} stroke={2.3} />
                <TextInput value={q} onChangeText={setQ} placeholder="ابحث عن فني أو مدينة أو خدمة ..." placeholderTextColor={D.sub} style={s.searchIn} returnKeyType="search" />
                {!!q && <Pressable onPress={() => setQ('')} hitSlop={10} accessibilityRole="button"><Text style={s.clear}>مسح</Text></Pressable>}
              </View>
              <Pressable onPress={() => setMenu('sort')} accessibilityRole="button" accessibilityLabel="الترتيب والتصفية" style={({ pressed }) => [s.sliders, SHADOW, pressed && { opacity: 0.8 }]}><LinearGradient colors={['#6a3cf0', '#3f14c0']} style={s.fill} /><View style={{ zIndex: 1 }}><Icon name="sliders" size={19} color="#ffffff" stroke={2.2} /></View></Pressable>
            </View>
            <View style={s.chips}>
              {chip('الأقرب إليك', 'near', sort === 'near', () => setSort('near'))}
              {chip('الأعلى تقييماً', 'star', sort === 'rating', () => setSort('rating'))}
              {chip(favOnly ? 'المفضلة' : 'جميع الفنيين', 'users', favOnly, reset)}
              {chip(filter || 'حسب المدينة', 'pin', !!filter, () => setMenu('city'))}
            </View>

            <View style={s.bestWrap}>
              <LinearGradient colors={['#1d1660', '#3a1f9e', '#1d1660']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.best}>
                <TI n="users" size={SMALL ? 32 : 38} c="#f8c243" />
                <View style={{ flex: 1, minWidth: 0, gap: 1, alignItems: 'center' }}>
                  <Text style={s.bestT} numberOfLines={1} adjustsFontSizeToFit>{list === null ? 'فنيون معتمدون' : <><Text style={s.bestN}>{totalTxt}</Text>{' فني معتمد'}</>}</Text>
                  <Text style={s.bestS} numberOfLines={1} adjustsFontSizeToFit>في مدن مختلفة لخدمتك</Text>
                </View>
                <View style={s.bestDiv} />
                <Trophy size={SMALL ? 52 : 60} />
              </LinearGradient>
            </View>
            {svcF === 'repair' && <Text style={s.repairHint}>⚠️ فتح الراوتر يلغي الضمان، ولو الراوتر ملك شركة الاتصال تأكد منهم أول.</Text>}

            {list === null ? <ActivityIndicator color={D.violet} style={{ marginTop: 30 }} /> : err ? (
              <View style={s.empty}><Text style={s.emptyTitle}>ما قدرنا نحمّل القائمة</Text><Text style={s.emptySub}>تأكد من النت واسحب الصفحة لتحت.</Text></View>
            ) : !shown.length ? (
              <View style={s.empty}>
                <Text style={s.emptyTitle}>{any ? 'ما لقينا فني بهالاختيار' : 'ما فيه فنيين للحين'}</Text>
                {any && <Pressable onPress={reset} accessibilityRole="button" style={s.linkBtn}><Text style={s.linkTxt}>اعرض كل الفنيين</Text></Pressable>}
              </View>
            ) : shown.map(t => (
              <PersonCard key={techKey(t)} t={t} km={city ? cityKm(city, t.city) : null} fav={favs.includes(techKey(t))} onFav={() => toggleFav(techKey(t)).then(setFavs)} onOpen={() => open(t)} onRequest={() => setReq({ city, to: t })}
                onContact={url => contactTech(t, url, city, setOrders)} />
            ))}
          </View>
        )}
      </ScrollView>
      <BottomBar badge={orders.filter(o => rateState(o, Date.now()) === 'open').length} on={bar} pad={insets.bottom} onTab={onBar} />

      <Modal visible={!!menu} transparent animationType="slide" onRequestClose={() => setMenu(null)}>
        <Pressable style={s.backdrop} onPress={() => setMenu(null)} />
        <ScrollView style={{ maxHeight: '60%', flexGrow: 0 }} contentContainerStyle={[s.sheet, { paddingBottom: insets.bottom + 16, gap: 8 }]}>
          <View style={s.grip} />
          {options.map(o => (
            <Pressable key={o.key} onPress={() => { o.pick(); setMenu(null); }} accessibilityRole="button" accessibilityState={{ selected: o.on }} style={[s.opt, o.on && s.optOn]}>
              <Text style={[s.optTxt, o.on && { color: D.violet }]}>{o.text}</Text>
              {o.on && <Icon name="check" size={18} color={D.violet} stroke={3} />}
            </Pressable>
          ))}
        </ScrollView>
      </Modal>

      <RateTech target={rate} onClose={() => { setRate(null); loadOrders().then(setOrders); load(); }} />
      <TechRequest init={req} onClose={() => setReq(null)} onOrder={setOrders} />

      <Modal visible={!!join} transparent animationType="slide" onRequestClose={() => setJoin(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <Pressable style={s.backdrop} onPress={() => setJoin(null)} />
          {join && (
            <ScrollView style={{ maxHeight: '88%', flexGrow: 0 }} contentContainerStyle={[s.sheet, { paddingBottom: insets.bottom + 16 }]} keyboardShouldPersistTaps="handled">
              <View style={s.grip} />
              <Text style={s.sheetTitle}>{join.editKey ? 'عدّل بياناتك' : 'سجّل كفني'}</Text>
              <Text style={s.sheetSub}>{join.editKey ? 'التعديل يطلع للعملاء على طول.' : 'بياناتك تطلع للعملاء بعد موافقتنا.'}</Text>

              <Text style={s.label}>تخصصك</Text>
              <View style={s.needs}>
                {KINDS.map(k => {
                  const on = join.kinds.includes(k);
                  return (
                    <Pressable key={k} style={[s.need, on && s.needOn]}
                      onPress={() => setJoin({ ...join, kinds: on ? join.kinds.filter(x => x !== k) : [...join.kinds, k] })}>
                      <Text style={[s.needTxt, on && s.needTxtOn]}>{KIND_ICON[k]} {KIND_LABEL[k]}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={s.label}>خدماتك</Text>
              <View style={s.needs}>
                {SVC_IDS.map(k => {
                  const on = !!join.svc?.includes(k);
                  return (
                    <Pressable key={k} style={[s.need, on && s.needOn]} accessibilityState={{ selected: on }}
                      onPress={() => setJoin({ ...join, svc: on ? join.svc!.filter(x => x !== k) : [...(join.svc ?? []), k] })}>
                      <Text style={[s.needTxt, on && s.needTxtOn]}>{SVC_LABEL[k]}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={s.label}>الاسم</Text>
              <TextInput value={join.name} onChangeText={v => setJoin({ ...join, name: v })} placeholder="الاسم اللي يطلع للعملاء" placeholderTextColor={P.faint} style={s.input} />
              <Text style={s.label}>رقم الجوال (واتساب)</Text>
              <TextInput value={join.phone} onChangeText={v => setJoin({ ...join, phone: v })} placeholder="05xxxxxxxx" placeholderTextColor={P.faint}
                keyboardType="phone-pad" style={[s.input, { textAlign: 'left', writingDirection: 'ltr' }]} />
              <Text style={s.label}>المدينة</Text>
              <TextInput value={join.city} onChangeText={v => setJoin({ ...join, city: v })} placeholder="مثال: شرورة" placeholderTextColor={P.faint} style={s.input} />
              <Text style={s.label}>المناطق أو الأحياء اللي تغطيها <Text style={{ color: P.faint, fontWeight: '600' }}>(اختياري)</Text></Text>
              <TextInput value={join.areas} onChangeText={v => setJoin({ ...join, areas: v })} placeholder="مثلاً: كل شرورة والوديعة" placeholderTextColor={P.faint} style={s.input} />
              <Text style={s.label}>خدماتك وخبرتك <Text style={{ color: P.faint, fontWeight: '600' }}>(اختياري)</Text></Text>
              <TextInput value={join.services} onChangeText={v => setJoin({ ...join, services: v })} placeholder="مثلاً: تركيب أنتنا خارجية، إضافة منافذ للراوترات" placeholderTextColor={P.faint}
                style={[s.input, { minHeight: 64, textAlignVertical: 'top', paddingTop: 10 }]} multiline />
              <TextInput value={join.years} onChangeText={v => setJoin({ ...join, years: v })} placeholder="سنوات الخبرة (مثلاً: 5 سنوات)" placeholderTextColor={P.faint} style={[s.input, { marginTop: 8 }]} />

              {!!join.editKey && (
                <>
                  <Text style={s.label}>الظهور في دليل الفنيين</Text>
                  <View style={s.needs}>
                    <Pressable style={[s.need, join.listed !== false && s.needOn]} onPress={() => setJoin({ ...join, listed: true })}>
                      <Text style={[s.needTxt, join.listed !== false && s.needTxtOn]}>👁️ يطلع للعملاء</Text>
                    </Pressable>
                    <Pressable style={[s.need, join.listed === false && s.needOn]} onPress={() => setJoin({ ...join, listed: false })}>
                      <Text style={[s.needTxt, join.listed === false && s.needTxtOn]}>🙈 خفّه مؤقتاً</Text>
                    </Pressable>
                  </View>
                </>
              )}

              <Pressable onPress={sendJoin} disabled={joining} style={({ pressed }) => [s.sendBtn, (pressed || joining) && { opacity: 0.85 }]}>
                {joining ? <ActivityIndicator color="#fff" /> : <Text style={s.sendTxt}>{join.editKey ? 'احفظ التعديل' : 'أرسل التسجيل'}</Text>}
              </Pressable>
              {join.editKey ? (
                <Pressable disabled={manageBusy} onPress={() => askDelete(join.editKey!)} style={({ pressed }) => [s.linkBtn, (pressed || manageBusy) && { opacity: 0.6 }]}>
                  <Text style={s.dangerTxt}>🗑️ احذف بياناتي من الدليل</Text>
                </Pressable>
              ) : (
                <Text style={s.privacy}>🔒 رقمك ما يطلع لأحد إلا بعد ما ننقبلك.</Text>
              )}
            </ScrollView>
          )}
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={keyIn !== null} transparent animationType="slide" onRequestClose={() => setKeyIn(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <Pressable style={s.backdrop} onPress={() => setKeyIn(null)} />
          <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
            <View style={s.grip} />
            <Text style={s.sheetTitle}>ادخل بمفتاح الفني</Text>
            <Text style={s.sheetSub}>المفتاح وصلك لما انقبلت (في التطبيق أو بوت Bandly) — يبدأ بحرف T وبعده ٨ خانات (أرقام وحروف).</Text>
            <View style={s.keyRow}>
              <TextInput value={keyIn ?? ''} onChangeText={v => setKeyIn(techKeyIn(v) ?? v)} placeholder="T••••••••" placeholderTextColor={P.faint} autoCapitalize="characters" autoCorrect={false}
                style={[s.input, { flex: 1, minWidth: 0, textAlign: 'center', letterSpacing: 2, writingDirection: 'ltr' }]} />
              <Pressable onPress={pasteKey} style={({ pressed }) => [s.pasteBtn, pressed && { opacity: 0.7 }]}>
                <Text style={s.pasteTxt}>📋 الصق</Text>
              </Pressable>
            </View>
            <Pressable onPress={loginKey} disabled={keyBusy} style={({ pressed }) => [s.sendBtn, (pressed || keyBusy) && { opacity: 0.85 }]}>
              {keyBusy ? <ActivityIndicator color="#fff" /> : <Text style={s.sendTxt}>ادخل</Text>}
            </Pressable>
            {forgot === null ? (
              <Pressable onPress={() => setForgot('')} style={({ pressed }) => [s.linkBtn, pressed && { opacity: 0.6 }]}>
                <Text style={s.linkTxt}>نسيت المفتاح؟</Text>
              </Pressable>
            ) : (
              <>
                <Text style={s.label}>رقم جوالك المسجّل عندنا</Text>
                <View style={s.keyRow}>
                  <TextInput value={forgot} onChangeText={setForgot} placeholder="05xxxxxxxx" placeholderTextColor={P.faint} keyboardType="phone-pad"
                    style={[s.input, { flex: 1, minWidth: 0, textAlign: 'left', writingDirection: 'ltr' }]} />
                  <Pressable onPress={sendForgot} disabled={keyBusy} style={({ pressed }) => [s.pasteBtn, (pressed || keyBusy) && { opacity: 0.7 }]}>
                    <Text style={s.pasteTxt}>أرسل لي المفتاح</Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const s = sheet({
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  bar: { alignItems: 'center', paddingHorizontal: 8, gap: 2, minHeight: 46 },
  bell: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: 7, right: 5, width: 11, height: 11, borderRadius: 6, backgroundColor: '#ef4444', borderWidth: 1.5, borderColor: '#ffffff' },
  brand: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minWidth: 0 },
  brandT: { color: '#ffffff', fontSize: SMALL ? 17 : 20, fontFamily: FONT.num },
  badge: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4, borderWidth: 1.2, borderColor: '#f0c453', borderRadius: 999, paddingVertical: 5, paddingHorizontal: 8, backgroundColor: 'rgba(20,16,70,0.55)' },
  badgeT: { color: '#ffffff', fontSize: SMALL ? 10 : 11.5, fontWeight: '700' },
  titleRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 7, paddingHorizontal: 20, marginTop: 8, paddingLeft: 40 },
  title: { color: '#ffffff', fontSize: SMALL ? 18 : 20.5, fontWeight: '900', textAlign: 'right', flexShrink: 1 },
  lead: { color: '#ecebff', fontSize: SMALL ? 12 : 13.5, textAlign: 'right', paddingRight: 20, paddingLeft: 40, marginTop: 4 },
  ticks: { flexDirection: 'row-reverse', alignItems: 'center', gap: SMALL ? 7 : 12, paddingRight: 20, paddingLeft: 8, marginTop: 9 },
  tick: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5, flexShrink: 1 },
  tickI: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  tickT: { color: '#e9e6ff', fontSize: SMALL ? 9.5 : 10.5, fontWeight: '600' },
  page: { paddingHorizontal: 15, gap: 11, paddingTop: 12 },
  svcs: { flexDirection: 'row-reverse', gap: 7 },
  searchRow: { flexDirection: 'row-reverse', gap: 7 },
  search: { flex: 1, minWidth: 0, flexDirection: 'row-reverse', alignItems: 'center', gap: 8, height: 32, borderRadius: 13, backgroundColor: D.card, borderWidth: 1, borderColor: D.line, paddingHorizontal: 12 },
  searchIn: { flex: 1, minWidth: 0, color: D.text, fontSize: 12.5, textAlign: 'right', paddingVertical: 0, height: 30 },
  clear: { color: D.violet, fontSize: 13, fontWeight: '800' },
  sliders: { width: 38, height: 32, borderRadius: 11, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row-reverse', gap: 6 },
  chip: { flex: 1, minWidth: 0, height: 26, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: 999, backgroundColor: D.card, paddingHorizontal: 3, overflow: 'hidden' },
  chipT: { color: D.text, fontSize: SMALL ? 9.5 : 10.8, fontWeight: '800', flexShrink: 1, zIndex: 1 },
  bestWrap: { borderRadius: 16, overflow: 'hidden', borderWidth: 1.5, borderColor: '#8b6cff', shadowColor: '#7c5cff', shadowOpacity: 0.45, shadowRadius: 10, shadowOffset: { width: 0, height: 0 }, elevation: 4 },
  best: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, height: 50, paddingHorizontal: 22 },
  bestT: { color: '#ffffff', fontSize: SMALL ? 13.5 : 15, fontWeight: '800', textAlign: 'center' },
  bestN: { color: '#f8c243', fontSize: SMALL ? 16 : 18, fontFamily: FONT.num },
  bestS: { color: '#e9e2f6', fontSize: SMALL ? 10 : 11, textAlign: 'center' },
  bestDiv: { width: 1, height: 30, backgroundColor: 'rgba(255,255,255,0.3)', marginHorizontal: 6 },
  card: { backgroundColor: D.card, borderRadius: 15, borderWidth: 1, borderColor: D.line, paddingTop: 7, paddingBottom: 8, paddingHorizontal: 9, gap: 7, overflow: 'hidden' },
  top: { flexDirection: 'row-reverse', alignItems: 'center', gap: 14 },
  corner: { position: 'absolute', top: 9, left: 9, alignItems: 'center', gap: 9 },
  okDot: { width: 16, height: 16, borderRadius: 8, backgroundColor: '#22a447', alignItems: 'center', justifyContent: 'center' },
  heart: { width: 18, height: 22, alignItems: 'center', justifyContent: 'center' },
  svcLine: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
  svcLbl: { color: D.text, fontSize: SMALL ? 11 : 12, fontWeight: '800', marginLeft: 3 },
  nameRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5 },
  name: { color: D.text, fontSize: SMALL ? 14 : 15.5, fontWeight: '900', textAlign: 'right', flexShrink: 1 },
  cityRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', alignItems: 'center', gap: 4 },
  cityPill: { flexDirection: 'row-reverse', alignItems: 'center', gap: 3, borderWidth: 1.3, borderColor: isDark ? '#3fcf72' : '#2fa955', backgroundColor: isDark ? 'rgba(63,207,114,0.14)' : 'rgba(47,169,85,0.1)', borderRadius: 999, paddingVertical: 1.5, paddingHorizontal: 8 },
  cityT: { color: CITY_FG, fontSize: SMALL ? 11 : 12, fontWeight: '800' },
  city: { color: D.sub, fontSize: 11.5, flexShrink: 1 },
  tags: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 5 },
  tag: { flex: 1, minWidth: 0, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 3, backgroundColor: D.soft, borderRadius: 999, height: 18, paddingHorizontal: 4 },
  tagT: { color: D.text, fontSize: SMALL ? 7.5 : 8.5, fontWeight: '700', flexShrink: 1 },
  actions: { flexDirection: 'row-reverse', gap: 6, alignItems: 'center' },
  rated: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  trash: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: 'auto' },
  repairHint: { color: D.text, backgroundColor: D.card, fontSize: 12.5, lineHeight: 20, textAlign: 'right', borderRadius: 14, overflow: 'hidden', padding: 12 },
  empty: { backgroundColor: D.card, borderRadius: 20, padding: 22, alignItems: 'center', gap: 6 },
  emptyTitle: { color: D.text, fontSize: 15, fontWeight: '800', textAlign: 'center' },
  emptySub: { color: D.sub, fontSize: 13, lineHeight: 20, textAlign: 'center' },
  rowBtn: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, minHeight: 56, borderRadius: 18, backgroundColor: D.card, paddingHorizontal: 16 },
  rowBtnT: { color: D.text, fontSize: 15, fontWeight: '800', textAlign: 'right', flex: 1 },
  opt: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, borderRadius: 14, paddingHorizontal: 16, backgroundColor: C.rowBg, borderWidth: 1.5, borderColor: 'transparent' },
  optOn: { borderColor: D.violet },
  optTxt: { color: C.text, fontSize: 15, fontWeight: '800', textAlign: 'right' },
  join: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, backgroundColor: tBg('#fff7ed'), borderRadius: 20, padding: 16, borderWidth: 1.5, borderColor: tBd('#fed7aa'), marginTop: 6 },
  joinEmoji: { fontSize: 28 },
  joinTitle: { color: tFg('#9a3412'), fontSize: 15.5, fontWeight: '900', textAlign: 'right' },
  joinSub: { color: tFg('#c2410c'), fontSize: 12.5, lineHeight: 19, textAlign: 'right', marginTop: 2 },
  backdrop: { flex: 1, backgroundColor: 'rgba(8,12,30,0.45)' },
  sheet: { backgroundColor: C.card, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 18, gap: 4 },
  grip: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: C.cardBorder, marginBottom: 6 },
  sheetTitle: { color: C.text, fontSize: 19, fontWeight: '900', textAlign: 'right' },
  sheetSub: { color: P.sub, fontSize: 13, textAlign: 'right' },
  label: { color: C.text, fontSize: 13.5, fontWeight: '900', textAlign: 'right', marginTop: 12, marginBottom: 6 },
  needs: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 },
  need: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: C.rowBg, borderWidth: 1.5, borderColor: C.cardBorder },
  needOn: { backgroundColor: tBg('#047857'), borderColor: tBd('#047857') },
  needTxt: { color: C.text, fontSize: 13, fontWeight: '800' },
  needTxtOn: { color: tFg('#ffffff') },
  input: { backgroundColor: C.rowBg, borderRadius: 14, paddingHorizontal: 12, minHeight: 46, color: C.text, fontSize: 15, textAlign: 'right' },
  sendBtn: { marginTop: 16, backgroundColor: tBg('#047857'), borderRadius: 16, paddingVertical: 14, alignItems: 'center' },
  sendTxt: { color: tFg('#ffffff'), fontSize: 16, fontWeight: '900' },
  privacy: { color: P.faint, fontSize: 12, textAlign: 'center', marginTop: 8 },
  status: { backgroundColor: C.card, borderRadius: 20, padding: 16, gap: 6, borderWidth: 1.5, borderColor: C.cardBorder, marginTop: 6 },
  statusOk: { borderColor: tBd('#a7f3d0') },
  statusTitle: { color: C.text, fontSize: 15.5, fontWeight: '900', textAlign: 'right' },
  statusSub: { color: P.sub, fontSize: 12.5, lineHeight: 19, textAlign: 'right' },
  keyTxt: { color: C.text, fontSize: 22, fontWeight: '900', textAlign: 'center', letterSpacing: 2, marginVertical: 4 },
  keyBtn: { alignSelf: 'center', backgroundColor: tBg('#047857'), borderRadius: 12, paddingVertical: 9, paddingHorizontal: 18 },
  keyBtnTxt: { color: tFg('#ffffff'), fontSize: 14, fontWeight: '900' },
  manageRow: { flexDirection: 'row-reverse', gap: 8, marginTop: 8 },
  manageBtn: { flex: 1, alignItems: 'center', paddingVertical: 11, borderRadius: 14, backgroundColor: tBg('#e8efff') },
  manageDanger: { backgroundColor: tBg('#fef2f2') },
  manageTxt: { color: tFg('#1d4ed8'), fontSize: 14, fontWeight: '900' },
  dangerTxt: { color: tFg('#b91c1c'), fontSize: 13.5, fontWeight: '900', textAlign: 'center' },
  linkBtn: { alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 12 },
  linkTxt: { color: tFg('#1d4ed8'), fontSize: 13, fontWeight: '800', textAlign: 'center' },
  keyRow: { flexDirection: 'row-reverse', gap: 8, marginTop: 12, alignItems: 'center', width: '100%' },
  pasteBtn: { flexShrink: 0, minHeight: 46, paddingHorizontal: 14, borderRadius: 14, backgroundColor: tBg('#e8efff'), alignItems: 'center', justifyContent: 'center' },
  pasteTxt: { color: tFg('#1d4ed8'), fontSize: 14, fontWeight: '900' },
  keyBtn2: { backgroundColor: tBg('#e7f8ef') },
  keyBtn2Txt: { color: tFg('#047857'), fontSize: 14, fontWeight: '900' },
});
