/**
 * فنيين قريبين منك — دليل الفنيين المعتمدين: فنيين أنتنا + صيانة أجهزة (فك وإضافة أسلاك وإصلاح).
 * التسجيل من التطبيق مباشرة، والموافقة توصل المالك في البوت. مدينة المستخدم أول، وبعدها باقي المدن.
 * ٦ ديسمبر: الفني يعدّل بياناته أو يخفيها أو يحذفها بنفسه بمفتاح الفني (وفني البوت القديم يدخل بمفتاحه)،
 * ويلغي تسجيله لو لسا عند المراجعة — كل تغيير يوصل المالك خبر (live-server: /live-api/app/tech/*).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, RefreshControl, Modal, Alert, KeyboardAvoidingView, Platform, Share } from 'react-native';
import { ScrollView, View, Text, Pressable, TextInput } from '../src/i18n/rn';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  fetchTechs, sameCity, waNumber, Tech, requestTech, TechKind, KIND_LABEL, KIND_ICON, kindsOf,
  TechSignup, loadSignup, signupTech, refreshSignup, clearSignup, techMe, techUpdate, techDelete, cancelSignup, forgotKey,
} from '../src/services/techs';
import { getCity } from '../src/services/stats';
import { listRouters } from '../src/store/routers';
import { router as nav, Href, useLocalSearchParams } from 'expo-router';
import { P } from '../src/ui/Pro';
import { Icon } from '../src/ui/Icon';
import { TechPage, TechHeader, TechCard, TechBtn, Forward, K } from '../src/ui/TechKit';
import { bestInRegion, cityKm, mostRated, searchTechs, serviceTags, sortTechs, SortBy } from '../src/utils/techRank';
import Svg, { Path } from 'react-native-svg';
import { C, tBd, tBg, tFg } from '../src/ui/theme';

import { sheet } from '../src/i18n';
import { copyText, pasteText, techKeyIn } from '../src/utils/clipboard';
const NEEDS = ['تركيب أنتينا', 'توجيه الأنتينا', 'تمديد كيبل', 'فحص الإشارة', 'إضافة أسلاك أنتنا للراوتر', 'صيانة راوتر'];
type Tab = 'all' | TechKind;
const TABS: { id: Tab; label: string }[] = [
  { id: 'all', label: 'جميع الفنيين' },
  { id: 'antenna', label: 'فني أنتنا' },
  { id: 'repair', label: 'صيانة أجهزة' },
];
const KINDS: TechKind[] = ['antenna', 'repair'];
type SignupForm = { name: string; phone: string; city: string; areas: string; services: string; years: string; kinds: TechKind[];
  /** موجود = تعديل بيانات فني مقبول (بمفتاحه) بدل تسجيل جديد */
  editKey?: string; listed?: boolean };

const AV = [['#38bdf8', '#2563eb'], ['#a78bfa', '#6d28d9'], ['#34d399', '#047857'], ['#fb923c', '#c2410c'], ['#f472b6', '#be185d']] as const;

function Rating({ t }: { t: Tech }) {
  if (!t.rating_n || t.rating == null) return <Text style={s.newTag}>جديد — بدون تقييمات</Text>;
  return (
    <View style={s.rate}>
      <Text style={s.star}>★</Text>
      <Text style={s.rateN}>{t.rating.toFixed(1)}</Text>
      <Text style={s.rateC}>{`(${t.rating_n} تقييم)`}</Text>
    </View>
  );
}

/** علامة التوثيق الزرقاء — كل فني في الدليل مقبول من المالك */
function Verified() {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" accessibilityLabel="فني معتمد">
      <Path d="M12 1.5l2.6 2 3.3-.2 1 3.1 2.7 1.9-1 3.2 1 3.2-2.7 1.9-1 3.1-3.3-.2-2.6 2-2.6-2-3.3.2-1-3.1-2.7-1.9 1-3.2-1-3.2 2.7-1.9 1-3.1 3.3.2z" fill="#2F6BFF" />
      <Path d="M7.8 11.7l2.9 2.9 5.4-5.6" stroke="#fff" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

function PersonCard({ t, i, rid, km, top, mine, onOwner, onRequest }: {
  t: Tech; i: number; rid: string | null; km: number | null; top?: boolean; mine?: boolean; onOwner?: () => void; onRequest: () => void;
}) {
  const wa = waNumber(t.phone);
  const kinds = kindsOf(t);
  const tags = serviceTags(t.note);
  const msg = encodeURIComponent(kinds.includes('antenna')
    ? 'السلام عليكم، تواصلت معك من تطبيق Bandly بخصوص تركيب/توجيه أنتينا'
    : 'السلام عليكم، تواصلت معك من تطبيق Bandly بخصوص صيانة الراوتر');
  return (
    <TechCard>
      <View style={s.top}>
        <View style={s.avWrap}>
          <LinearGradient colors={AV[i % AV.length] as unknown as [string, string]} style={s.av}>
            <Text style={s.avTxt}>{(t.name || '؟').trim()[0]}</Text>
          </LinearGradient>
          <View style={s.okTag}><Text style={s.okTxt} numberOfLines={1}>فني معتمد</Text></View>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
          <View style={s.nameRow}>
            <Text style={s.name} numberOfLines={1}>{t.name}</Text>
            <Verified />
          </View>
          <View style={s.cityRow}>
            <Icon name="pin" size={13} color={K.violet} stroke={2.4} />
            <Text style={s.city} numberOfLines={2}>{`${t.city}${t.areas ? ` · ${t.areas}` : ''}`}</Text>
          </View>
          {!!km && <Text style={s.km}>{`${km} كم بين المدينتين`}</Text>}
          <Rating t={t} />
          {top && <Text style={s.topTag}>الأكثر تقييماً</Text>}
        </View>
      </View>
      <View style={s.kindRow}>
        {[...kinds.map(k => KIND_LABEL[k]), ...tags].map(x => <Text key={x} style={s.kindTag}>{x}</Text>)}
        {!!t.years && <Text style={s.kindTag}>{`خبرة ${t.years}`}</Text>}
      </View>
      {!!t.note && !tags.length && <Text style={s.note} numberOfLines={3}>{t.note}</Text>}
      <View style={s.actions}>
        {wa && <TechBtn text="طلب خدمة" icon="report" kind="line" onPress={onRequest} />}
        {wa && <TechBtn text="واتساب" icon="sms" kind="green" onPress={() => { Linking.openURL(`https://wa.me/${wa}?text=${msg}`).catch(() => {}); }} />}
        {!!t.phone && <TechBtn text="اتصال" icon="call" onPress={() => { Linking.openURL(`tel:${t.phone.replace(/\s/g, '')}`).catch(() => {}); }} />}
      </View>
      {wa && rid && kinds.includes('antenna') && (
        <Pressable style={({ pressed }) => [s.remoteBtn, pressed && { opacity: 0.85 }]}
          onPress={() => nav.push({ pathname: '/aim/[id]', params: { id: rid, share: '1', wa, tname: t.name } } as unknown as Href)}>
          <Icon name="video" size={18} color={K.violet} stroke={2.2} />
          <Text style={s.remoteTxt}>ساعدني عن بُعد</Text>
          <Text style={s.remoteSub} numberOfLines={1}>يشوف إشارتك ويوجّهك</Text>
        </Pressable>
      )}
      {!!onOwner && (
        <Pressable onPress={onOwner} hitSlop={6} style={({ pressed }) => [s.ownerBtn, mine && s.ownerBtnMine, pressed && { opacity: 0.7 }]}>
          <Text style={[s.ownerTxt, mine && s.ownerMine]}>{mine ? 'عدّل أو احذف بياناتي' : 'صاحب البطاقة؟ عدّل أو احذف'}</Text>
        </Pressable>
      )}
    </TechCard>
  );
}

export default function Techs() {
  const insets = useSafeAreaInsets();
  const [list, setList] = useState<Tech[] | null>(null);
  const [city, setCityState] = useState('');
  const [filter, setFilter] = useState<string>('');
  const [err, setErr] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [rid, setRid] = useState<string | null>(null);
  const [form, setForm] = useState<{ city: string; phone: string; name: string; needs: string[]; note: string; to?: Tech } | null>(null);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<SortBy>('near');
  const [menu, setMenu] = useState<'kind' | 'city' | 'sort' | null>(null);
  const [sending, setSending] = useState(false);
  const [tab, setTab] = useState<Tab>('all');
  const [signup, setSignup] = useState<TechSignup | null>(null);
  const [join, setJoin] = useState<SignupForm | null>(null);
  const [joining, setJoining] = useState(false);
  const { join: joinParam } = useLocalSearchParams<{ join?: string }>();
  const [keyIn, setKeyIn] = useState<string | null>(null);
  const [keyBusy, setKeyBusy] = useState(false);
  const [manageBusy, setManageBusy] = useState(false);

  /** يفتح نموذج التعديل ببياناته الحالية من الرسيفر */
  const openEdit = async (key: string) => {
    setManageBusy(true);
    try {
      const p = await techMe(key);
      setJoin({ name: p.name, phone: p.phone, city: p.city, areas: p.areas, services: p.services, years: p.years, kinds: p.kinds, editKey: p.key, listed: p.listed });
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
      setJoin({ name: p.name, phone: p.phone, city: p.city, areas: p.areas, services: p.services, years: p.years, kinds: p.kinds, editKey: p.key, listed: p.listed });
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
  const isMine = (t: Tech) => signup?.status === 'ok' && !!signup.key && signup.name.trim() === (t.name || '').trim();
  const owner = (t: Tech) => (isMine(t) ? openEdit(signup!.key!) : openKey());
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
        await techUpdate(join.editKey, { name: join.name.trim(), phone, city: join.city.trim(), areas: join.areas.trim(), services: join.services.trim(), years: join.years.trim(), kinds: join.kinds, listed: join.listed !== false });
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

  const send = async () => {
    if (!form) return;
    // طلب لفني معيّن ← رسالة واتساب جاهزة له مباشرة (ما يمر على السيرفر ولا يوصل لغيره)
    if (form.to) {
      const lines = ['السلام عليكم، أبي خدمة من تطبيق Bandly', form.needs.length ? `الخدمة: ${form.needs.join('، ')}` : '', form.city.trim() ? `المدينة: ${form.city.trim()}` : '',
        form.name.trim() ? `الاسم: ${form.name.trim()}` : '', form.note.trim() ? `ملاحظة: ${form.note.trim()}` : ''].filter(Boolean).join('\n');
      try { await Linking.openURL(`https://wa.me/${waNumber(form.to.phone)}?text=${encodeURIComponent(lines)}`); setForm(null); }
      catch { Alert.alert('ما انفتح الواتساب', `تقدر تتصل عليه: ${form.to.phone}`); }
      return;
    }
    const phone = form.phone.replace(/[٠-٩]/g, c => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[^\d+]/g, '');
    if (!form.city.trim()) { Alert.alert('المدينة', 'اكتب مدينتك عشان يوصل الطلب لفنيينها.'); return; }
    if (!/^(\+?966|0)?5\d{8}$/.test(phone)) { Alert.alert('رقم الجوال', 'اكتب رقم جوال صحيح عشان الفني يتواصل معك.'); return; }
    setSending(true);
    try {
      const n = await requestTech({ city: form.city.trim(), phone, name: form.name.trim(), note: [...form.needs, form.note.trim()].filter(Boolean).join(' · ') });
      setForm(null);
      Alert.alert('✓ وصل طلبك', n
        ? `انرسل لـ ${n} ${n === 1 ? 'فني' : 'فنيين'} في ${form.city.trim()} — بيتواصلون معك على جوالك.`
        : `ما فيه فنيين مسجلين في ${form.city.trim()} للحين، بس وصل طلبك لفريق Bandly وبنحاول نوفّر لك فني.`);
    } catch (e: any) {
      Alert.alert('ما انرسل', e?.message ?? 'جرّب بعد شوي');
    } finally {
      setSending(false);
    }
  };

  const load = useCallback(async () => {
    setErr(false);
    loadSignup().then(v => (v ? refreshSignup(v) : null)).then(setSignup).catch(() => {});
    try { setList(await fetchTechs()); } catch { setErr(true); setList([]); }
  }, []);

  useEffect(() => {
    getCity().then(c => { const v = c && c !== '-' ? c : ''; setCityState(v); setFilter(v); });
    // من زر «أنت فني؟» ← نفتح التسجيل مباشرة (لو ما سجّل قبل)
    if (joinParam === '1') {
      Promise.all([getCity(), loadSignup()]).then(([c, v]) => {
        if (!v || v.status === 'no') setJoin({ name: '', phone: '', city: c && c !== '-' ? c : '', areas: '', services: '', years: '', kinds: [] });
      }).catch(() => {});
    }
    listRouters().then(rs => setRid((rs.find(r => r.driverId !== 'demo') ?? rs[0])?.id ?? null)).catch(() => {});
    load();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  const cities = useMemo(() => {
    const set: string[] = [];
    for (const t of list ?? []) { const c = (t.city || '').split(/[-–،,]/)[0].trim(); if (c && !set.some(x => sameCity(x, c))) set.push(c); }
    return set;
  }, [list]);

  const here = filter || city;
  const ofTab = searchTechs((list ?? []).filter(t => tab === 'all' || kindsOf(t).includes(tab)), q);
  const shown = sortTechs(ofTab.filter(t => !filter || sameCity(t.city, filter)), sort, here);
  const others = filter ? sortTechs(ofTab.filter(t => !sameCity(t.city, filter)), sort, here) : [];
  const best = useMemo(() => bestInRegion(list ?? [], here), [list, here]);
  const topOne = useMemo(() => mostRated(list ?? []), [list]);
  const card = (t: Tech, i: number) => (
    <PersonCard key={t.name + t.phone} t={t} i={i} rid={rid} km={cityKm(city, t.city)} top={topOne === t} mine={isMine(t)} onOwner={() => owner(t)}
      onRequest={() => setForm({ city, phone: '', name: '', needs: [], note: '', to: t })} />
  );
  const openJoin = () => setJoin({ name: '', phone: '', city: city || filter, areas: '', services: '', years: '', kinds: tab === 'repair' ? ['repair'] : tab === 'antenna' ? ['antenna'] : [] });

  const pill = (key: 'kind' | 'city' | 'sort', text: string, on: boolean) => (
    <Pressable key={key} onPress={() => setMenu(key)} accessibilityRole="button" accessibilityLabel={text} style={({ pressed }) => [s.pill, on && s.pillOn, pressed && { opacity: 0.8 }]}>
      <Text style={[s.pillTxt, on && { color: '#ffffff' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{text}</Text>
      <View style={{ transform: [{ rotate: '90deg' }] }}><Icon name="chevron" size={12} color={on ? '#ffffff' : K.violet} stroke={3} /></View>
    </Pressable>
  );
  const options: { key: string; text: string; on: boolean; pick: () => void }[] = menu === 'kind'
    ? TABS.map(x => ({ key: x.id, text: x.label, on: tab === x.id, pick: () => setTab(x.id) }))
    : menu === 'city'
      ? [{ key: '', text: 'كل المدن', on: !filter, pick: () => setFilter('') }, ...cities.map(c => ({ key: c, text: c, on: !!filter && sameCity(filter, c), pick: () => setFilter(c) }))]
      : [{ key: 'near', text: 'الأقرب إليّ', on: sort === 'near', pick: () => setSort('near') }, { key: 'rating', text: 'الأعلى تقييماً', on: sort === 'rating', pick: () => setSort('rating') }];

  return (
    <TechPage>
      <TechHeader title="الفنيون والتقييمات" icon="user" sub="دليل الفنيين المعتمدين وخدماتهم" />
      <ScrollView contentContainerStyle={[s.page, { paddingBottom: insets.bottom + 40 }]} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} tintColor="#ffffff" onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
        <View style={s.pills}>
          {pill('kind', TABS.find(x => x.id === tab)!.label, tab !== 'all')}
          {pill('city', filter || 'حسب المدينة', !!filter)}
          {pill('sort', sort === 'near' ? 'الأقرب إليّ' : 'الأعلى تقييماً', true)}
        </View>
        <View style={s.search}>
          <Icon name="search" size={20} color={K.violet} stroke={2.4} />
          <TextInput value={q} onChangeText={setQ} placeholder="ابحث عن فني أو مدينة ..." placeholderTextColor={K.sub} style={s.searchIn} returnKeyType="search" />
          {!!q && <Pressable onPress={() => setQ('')} hitSlop={10} accessibilityRole="button"><Text style={s.clear}>مسح</Text></Pressable>}
        </View>

        {!!list?.length && (
          <Pressable disabled={!best} onPress={() => { setQ(best!.name); setTab('all'); setFilter(''); }} accessibilityRole="button" style={s.bestWrap}>
            <LinearGradient colors={['#141b3d', '#0b1226']} style={s.best}>
              <Text style={{ fontSize: 30 }}>🏆</Text>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={s.bestT} numberOfLines={1}>أفضل فني في منطقتك</Text>
                <Text style={s.bestS}>{best ? `${best.name} · ★ ${best.rating!.toFixed(1)} (${best.rating_n} تقييم)` : here ? 'يطلع هنا أول ما ياخذ فني في منطقتك ٣ تقييمات' : 'اختر مدينتك عشان نعرضه لك'}</Text>
              </View>
              {!!best && <Forward bg="#ffc53d" color="#3b2600" />}
            </LinearGradient>
          </Pressable>
        )}
        {tab === 'repair' && (
          <Text style={s.repairHint}>للراوترات اللي تحتاج فك وإضافة منافذ وأسلاك أنتنا، أو إصلاح عطل. ⚠️ فتح الراوتر يلغي الضمان، ولو الراوتر ملك شركة الاتصال تأكد منهم أول.</Text>
        )}

        {list === null ? (
          <ActivityIndicator color={P.blue} style={{ marginTop: 30 }} />
        ) : err ? (
          <View style={s.empty}><Text style={s.emptyTitle}>ما قدرنا نحمّل القائمة</Text><Text style={s.emptySub}>تأكد من النت واسحب الصفحة لتحت.</Text></View>
        ) : (
          <>
            {!!filter && <Text style={s.group}>{`في ${filter} (${shown.length})`}</Text>}
            {shown.length ? shown.map(card) : (
              <View style={s.empty}>
                <Text style={s.emptyTitle}>{q.trim() ? 'ما لقينا فني بهالاسم أو المدينة' : filter ? `ما فيه فنيين في ${filter} للحين` : 'ما فيه فنيين للحين'}</Text>
                <Text style={s.emptySub}>تعرف فني شاطر؟ خلّه يسجّل من الزر تحت.</Text>
              </View>
            )}
            {others.length > 0 && (
              <>
                <Text style={s.group}>مدن ثانية</Text>
                {others.map((t, i) => card(t, i + shown.length))}
              </>
            )}
          </>
        )}

        <Pressable onPress={() => setForm({ city: here, phone: '', name: '', needs: [], note: '' })} accessibilityRole="button"
          style={({ pressed }) => [s.reqCard, pressed && { opacity: 0.9 }]}>
          <LinearGradient colors={K.green} style={s.reqIcon}><Icon name="send" size={20} color="#ffffff" stroke={2.2} /></LinearGradient>
          <View style={{ flex: 1 }}>
            <Text style={s.reqTitle}>أرسل طلبك لكل فنيين مدينتك</Text>
            <Text style={s.reqSub}>{`يوصل لفنيين ${here || 'مدينتك'} ويتواصلون معك`}</Text>
          </View>
        </Pressable>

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
                <Pressable disabled={manageBusy} onPress={() => askDelete(signup.key!)} style={({ pressed }) => [s.manageBtn, s.manageDanger, (pressed || manageBusy) && { opacity: 0.6 }]}>
                  <Text style={s.dangerTxt}>🗑️ احذف بياناتي</Text>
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
        {!city && <Text style={s.hint}>اختر مدينتك من الإعدادات عشان نرتّب لك الفنيين الأقرب.</Text>}
      </ScrollView>

      <Modal visible={!!menu} transparent animationType="slide" onRequestClose={() => setMenu(null)}>
        <Pressable style={s.backdrop} onPress={() => setMenu(null)} />
        <ScrollView style={{ maxHeight: '60%', flexGrow: 0 }} contentContainerStyle={[s.sheet, { paddingBottom: insets.bottom + 16, gap: 8 }]}>
          <View style={s.grip} />
          {options.map(o => (
            <Pressable key={o.key} onPress={() => { o.pick(); setMenu(null); }} accessibilityRole="button" accessibilityState={{ selected: o.on }} style={[s.opt, o.on && s.optOn]}>
              <Text style={[s.optTxt, o.on && { color: K.violet }]}>{o.text}</Text>
              {o.on && <Icon name="check" size={18} color={K.violet} stroke={3} />}
            </Pressable>
          ))}
        </ScrollView>
      </Modal>

      <Modal visible={!!form} transparent animationType="slide" onRequestClose={() => setForm(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <Pressable style={s.backdrop} onPress={() => setForm(null)} />
          {form && (
            <ScrollView style={{ maxHeight: '88%', flexGrow: 0 }} contentContainerStyle={[s.sheet, { paddingBottom: insets.bottom + 16 }]} keyboardShouldPersistTaps="handled">
              <View style={s.grip} />
              <Text style={s.sheetTitle}>{form.to ? `طلب خدمة من ${form.to.name}` : 'طلب فني'}</Text>
              <Text style={s.sheetSub}>{form.to ? 'نجهّز لك الرسالة وترسلها له من الواتساب.' : 'يوصل للفنيين المعتمدين في مدينتك ويتواصلون معك مباشرة.'}</Text>

              <Text style={s.label}>وش تحتاج؟</Text>
              <View style={s.needs}>
                {NEEDS.map(n => {
                  const on = form.needs.includes(n);
                  return (
                    <Pressable key={n} style={[s.need, on && s.needOn]}
                      onPress={() => setForm({ ...form, needs: on ? form.needs.filter(x => x !== n) : [...form.needs, n] })}>
                      <Text style={[s.needTxt, on && s.needTxtOn]}>{n}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={s.label}>المدينة</Text>
              <TextInput value={form.city} onChangeText={v => setForm({ ...form, city: v })} placeholder="مثال: شرورة" placeholderTextColor={P.faint} style={s.input} />
              {!form.to && (<>
              <Text style={s.label}>رقم جوالك (واتساب)</Text>
              <TextInput value={form.phone} onChangeText={v => setForm({ ...form, phone: v })} placeholder="05xxxxxxxx" placeholderTextColor={P.faint}
                keyboardType="phone-pad" style={[s.input, { textAlign: 'left', writingDirection: 'ltr' }]} />
              </>)}
              <Text style={s.label}>اسمك وملاحظة <Text style={{ color: P.faint, fontWeight: '600' }}>(اختياري)</Text></Text>
              <TextInput value={form.name} onChangeText={v => setForm({ ...form, name: v })} placeholder="الاسم" placeholderTextColor={P.faint} style={s.input} />
              <TextInput value={form.note} onChangeText={v => setForm({ ...form, note: v })} placeholder="مثلاً: الحي، نوع الراوتر، أفضل وقت للتواصل" placeholderTextColor={P.faint}
                style={[s.input, { marginTop: 8, minHeight: 64, textAlignVertical: 'top', paddingTop: 10 }]} multiline />

              <Pressable onPress={send} disabled={sending} style={({ pressed }) => [s.sendBtn, (pressed || sending) && { opacity: 0.85 }]}>
                {sending ? <ActivityIndicator color="#fff" /> : <Text style={s.sendTxt}>{form.to ? 'افتح الواتساب' : 'أرسل الطلب'}</Text>}
              </Pressable>
              {!form.to && <Text style={s.privacy}>🔒 رقمك يوصل لفنيين مدينتك بس، عشان يتواصلون معك.</Text>}
            </ScrollView>
          )}
        </KeyboardAvoidingView>
      </Modal>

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
    </TechPage>
  );
}

const s = sheet({
  page: { paddingHorizontal: 12, gap: 12 },
  pills: { flexDirection: 'row-reverse', gap: 8 },
  pill: { flex: 1, minHeight: 44, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 5, borderRadius: 14, backgroundColor: K.card, borderWidth: 1.5, borderColor: K.border, paddingHorizontal: 8 },
  pillOn: { backgroundColor: '#5b36e6', borderColor: '#c9bcff' },
  pillTxt: { color: K.text, fontSize: 12.5, fontWeight: '800', flexShrink: 1 },
  search: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, minHeight: 48, borderRadius: 16, backgroundColor: K.card, borderWidth: 1.5, borderColor: K.border, paddingHorizontal: 14 },
  searchIn: { flex: 1, minWidth: 0, color: K.text, fontSize: 14.5, textAlign: 'right', paddingVertical: 8 },
  clear: { color: K.violet, fontSize: 13, fontWeight: '800' },
  bestWrap: { borderRadius: 20, overflow: 'hidden', borderWidth: 1.5, borderColor: '#e2b04a' },
  best: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  bestT: { color: '#ffffff', fontSize: 16, fontWeight: '800', textAlign: 'right' },
  bestS: { color: '#f1dcae', fontSize: 12, textAlign: 'right' },
  avWrap: { alignItems: 'center', width: 82 },
  av: { width: 70, height: 70, borderRadius: 35, borderWidth: 3, borderColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  avTxt: { color: '#ffffff', fontSize: 28, fontWeight: '800' },
  okTag: { backgroundColor: '#15803d', borderRadius: 999, paddingVertical: 2, paddingHorizontal: 9, marginTop: -12 },
  okTxt: { color: '#ffffff', fontSize: 10.5, fontWeight: '800' },
  nameRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  name: { color: K.text, fontSize: 17, fontWeight: '800', textAlign: 'right', flexShrink: 1 },
  cityRow: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 5 },
  city: { color: K.sub, fontSize: 12.5, lineHeight: 18, textAlign: 'right', flexShrink: 1 },
  km: { color: K.sub, fontSize: 11.5, textAlign: 'right' },
  rate: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5 },
  star: { color: '#F59E0B', fontSize: 17 },
  rateN: { color: K.text, fontSize: 16, fontWeight: '800' },
  rateC: { color: K.sub, fontSize: 12 },
  newTag: { alignSelf: 'flex-end', color: K.sub, fontSize: 12, fontWeight: '700' },
  topTag: { alignSelf: 'flex-end', color: '#3b2600', backgroundColor: '#ffd35c', fontSize: 11.5, fontWeight: '800', borderRadius: 10, overflow: 'hidden', paddingVertical: 3, paddingHorizontal: 10 },
  kindTag: { color: K.text, backgroundColor: K.soft, fontSize: 11.5, fontWeight: '700', paddingHorizontal: 11, paddingVertical: 4, borderRadius: 999, overflow: 'hidden' },
  note: { color: K.text, fontSize: 13, lineHeight: 20, textAlign: 'right' },
  remoteBtn: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 14, borderRadius: 14, backgroundColor: K.soft },
  remoteTxt: { color: K.violet, fontSize: 13.5, fontWeight: '800' },
  remoteSub: { color: K.sub, fontSize: 11.5, flex: 1, textAlign: 'left' },
  group: { alignSelf: 'flex-end', color: '#ffffff', backgroundColor: 'rgba(16,28,98,0.72)', fontSize: 13, fontWeight: '800', borderRadius: 999, overflow: 'hidden', paddingVertical: 5, paddingHorizontal: 14 },
  hint: { color: K.text, backgroundColor: K.card, borderRadius: 12, overflow: 'hidden', padding: 10, fontSize: 12, textAlign: 'center' },
  repairHint: { color: K.text, backgroundColor: K.card, fontSize: 12.5, lineHeight: 20, textAlign: 'right', borderRadius: 14, overflow: 'hidden', padding: 12 },
  reqCard: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, backgroundColor: K.card, borderRadius: 20, padding: 14, borderWidth: 1.5, borderColor: K.border },
  reqTitle: { color: K.text, fontSize: 15, fontWeight: '800', textAlign: 'right' },
  reqSub: { color: K.sub, fontSize: 12.5, textAlign: 'right', marginTop: 2 },
  opt: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, borderRadius: 14, paddingHorizontal: 16, backgroundColor: C.rowBg, borderWidth: 1.5, borderColor: 'transparent' },
  optOn: { borderColor: K.violet },
  optTxt: { color: C.text, fontSize: 15, fontWeight: '800', textAlign: 'right' },
  top: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12 },
  actions: { flexDirection: 'row-reverse', gap: 8, marginTop: 2 },
  empty: { backgroundColor: C.card, borderRadius: 20, padding: 20, alignItems: 'center', gap: 6, borderWidth: 1, borderColor: C.cardBorder },
  emptyTitle: { color: C.text, fontSize: 15, fontWeight: '900', textAlign: 'center' },
  emptySub: { color: P.sub, fontSize: 13, textAlign: 'center' },
  join: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, backgroundColor: tBg('#fff7ed'), borderRadius: 20, padding: 16, borderWidth: 1.5, borderColor: tBd('#fed7aa'), marginTop: 6 },
  joinEmoji: { fontSize: 28 },
  joinTitle: { color: tFg('#9a3412'), fontSize: 15.5, fontWeight: '900', textAlign: 'right' },
  joinSub: { color: tFg('#c2410c'), fontSize: 12.5, lineHeight: 19, textAlign: 'right', marginTop: 2 },
  reqIcon: { width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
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
  kindRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6 },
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
  ownerTxt: { color: tFg('#475569'), fontSize: 12.5, fontWeight: '800', textAlign: 'center' },
  ownerBtn: { alignItems: 'center', paddingVertical: 9, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: C.cardBorder },
  ownerBtnMine: { borderStyle: 'solid', borderColor: tBd('#93c5fd'), backgroundColor: tBg('#e8efff') },
  ownerMine: { color: tFg('#1d4ed8'), fontSize: 13, fontWeight: '900' },
});
