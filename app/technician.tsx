/**
 * «ملف الفني» (١٩ ديسمبر ٢٠٢٦) — من دليل الفنيين. ‎?k=الاسم|الجوال
 * كل رقم هنا من تقييمات وبيانات حقيقية؛ اللي ما عندنا بياناته يطلع «—» أو «جديد».
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Modal, Share, View as RNView, useWindowDimensions } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router as nav, Href, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ScrollView, View, Text, Pressable } from '../src/i18n/rn';
import { sheet } from '../src/i18n';
import { Icon } from '../src/ui/Icon';
import { isDark } from '../src/ui/theme';
import { FONT } from '../src/ui/fonts';
import { getCity } from '../src/services/stats';
import { fetchReviews, fetchTechs, kindsOf, Review, Tech, techByKey, techKey, waNumber } from '../src/services/techs';
import { listRouters } from '../src/store/routers';
import { loadFavs, loadOrders, TechOrder, toggleFav } from '../src/store/techOrders';
import { ActBtn, Avatar, BackArrow, D, GoldTag, HeaderBack, RateBtn, RateLine, SHADOW, SMALL, SmallCrown, Stars5, SvcTile, TI, TIcon, Verified } from '../src/ui/TechDir';
import { RateTech, RateTarget } from '../src/ui/RateTech';
import { contactTech, healOrders } from '../src/services/techContact';
import { TechRequest, ReqInit } from '../src/ui/TechRequest';
import { cityKm, cityPos, ksaPath, mapXY, mostRated, orderToRate, rateState, satisfaction, servicesOf, starRows, SVC_LABEL, yearsNum } from '../src/utils/techRank';

const ago = (at: number): string => {
  const d = Math.floor((Date.now() - (at < 1e12 ? at * 1000 : at)) / 86400000);
  return d <= 0 ? 'اليوم' : d === 1 ? 'أمس' : d === 2 ? 'منذ يومين' : d <= 10 ? `منذ ${d} أيام` : d < 30 ? `منذ ${d} يوم` : d < 365 ? `منذ ${Math.floor(d / 30)} شهر` : `منذ ${Math.floor(d / 365)} سنة`;
};

export default function TechnicianScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { k } = useLocalSearchParams<{ k?: string }>();
  const [t, setT] = useState<Tech | null | undefined>(undefined);
  const [err, setErr] = useState(false);
  const [top, setTop] = useState(false);
  const [revs, setRevs] = useState<Review[]>([]);
  const [city, setCity] = useState('');
  const [orders, setOrders] = useState<TechOrder[]>([]);
  const [rate, setRate] = useState<RateTarget | null>(null);
  const [favs, setFavs] = useState<string[]>([]);
  const [req, setReq] = useState<ReqInit | null>(null);
  const [view, setView] = useState<string | null>(null);
  const [allW, setAllW] = useState(false);
  const [rid, setRid] = useState<string | null>(null);
  const [allR, setAllR] = useState(false);

  const load = useCallback(async () => {
    setErr(false); setT(undefined);
    try {
      const x = await techByKey(k ?? '');
      setT(x);
      if (!x) return;
      fetchTechs().then(l => { const b = mostRated(l); setTop(!!b && techKey(b) === k); }).catch(() => {});
      if (x.id) fetchReviews(x.id).then(setRevs).catch(() => {});
    } catch { setErr(true); setT(null); }
  }, [k]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { listRouters().then(rs => setRid((rs.find(r => r.driverId !== 'demo') ?? rs[0])?.id ?? null)).catch(() => {}); }, []);
  useFocusEffect(useCallback(() => { getCity().then(c => setCity(c && c !== '-' ? c : '')); loadFavs().then(setFavs); loadOrders().then(setOrders); healOrders().then(setOrders).catch(() => {}); }, []));
  const rows = useMemo(() => starRows(t?.dist), [t]);

  const back = () => (nav.canGoBack() ? nav.back() : nav.replace('/techs'));
  if (!t) {
    return (
      <View style={{ flex: 1, backgroundColor: D.page }}>
        <HeaderBack height={insets.top + 150} />
        <RNView style={[s.bar, { marginTop: insets.top + 4, flexDirection: 'row' }]}><BackArrow onPress={back} /><Text style={s.hTitle}>ملف الفني</Text><RNView style={{ width: 88 }} /></RNView>
        {t === undefined ? <ActivityIndicator color={D.violet} style={{ marginTop: 160 }} /> : (
          <View style={[s.card, SHADOW, { margin: 16, marginTop: 120, alignItems: 'center' }]}>
            <Text style={s.h}>{err ? 'ما قدرنا نحمّل الملف' : 'الفني هذا ما عاد موجود في الدليل'}</Text>
            <Pressable onPress={err ? load : back} accessibilityRole="button" style={s.more}><Text style={s.moreT}>{err ? 'أعد المحاولة' : 'ارجع للدليل'}</Text></Pressable>
          </View>
        )}
      </View>
    );
  }

  const askRate = () => {
    const o = orderToRate(orders, t.phone, Date.now());
    if (o && rateState(o, Date.now()) === 'open') { setRate({ order: o, names: [t.name] }); return; }
    const rated = orders.some(x => x.tech?.phone === t.phone && x.stars);
    Alert.alert(o ? 'التقييم ينفتح قريب' : rated ? 'قيّمت هالفني' : 'التقييم بعد الخدمة',
      o ? 'تقدر تقيّم بعد ساعتين من تواصلك مع الفني.' : rated ? 'لو طلبت منه خدمة ثانية تقدر تقيّمه من جديد.'
        : 'تواصل مع الفني من الأزرار تحت (طلب خدمة أو واتساب أو اتصال)، وبعد ساعتين ينفتح لك التقييم هنا وفي «طلباتي».');
  };
  const wa = waNumber(t.phone);
  const fav = favs.includes(techKey(t));
  const km = city ? cityKm(city, t.city) : null;
  const sat = satisfaction(t.dist);
  const yrs = yearsNum(t.years);
  const served = Math.max(t.sessions ?? 0, t.rating_n);
  const svcs = servicesOf(t);
  const pos = cityPos(t.city);
  const pin = pos ? mapXY(pos.lon, pos.lat) : null;
  const works = t.works ?? [];
  const cell = Math.floor((width - 24 - 26 - 18) / 4);
  const stat = (icon: TIcon, v: string, label: string) => (
    <View key={icon} style={[s.stat, SHADOW]}>
      <TI n={icon} size={26} />
      <Text style={s.statV} numberOfLines={1}>{v}</Text>
      <Text style={s.statL} numberOfLines={2}>{label}</Text>
    </View>
  );
  const hello = encodeURIComponent(kindsOf(t).includes('antenna') ? 'السلام عليكم، تواصلت معك من تطبيق Bandly بخصوص تركيب/توجيه أنتينا' : 'السلام عليكم، تواصلت معك من تطبيق Bandly بخصوص صيانة الراوتر');

  return (
    <View style={{ flex: 1, backgroundColor: D.page }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 20 }} showsVerticalScrollIndicator={false}>
        <HeaderBack height={insets.top + 300} dim />
        <RNView style={[s.bar, { marginTop: insets.top + 4, flexDirection: 'row' }]}>
          <BackArrow onPress={back} />
          <RNView style={{ width: 44 }} />
          <Text style={s.hTitle}>ملف الفني</Text>
          <Pressable onPress={() => { Share.share({ message: `${t.name} — فني معتمد في تطبيق Bandly\n${t.city}\n${t.phone}` }).catch(() => {}); }} accessibilityRole="button" accessibilityLabel="مشاركة" style={s.hBtn}><TI n="share" size={24} c="#ffffff" /></Pressable>
          <Pressable onPress={() => toggleFav(techKey(t)).then(setFavs)} accessibilityRole="button" accessibilityLabel={fav ? 'احذف من المفضلة' : 'أضف للمفضلة'} accessibilityState={{ selected: fav }} style={s.hBtn}><TI n="heart" size={25} c={fav ? '#ff6b81' : '#ffffff'} fill={fav} /></Pressable>
        </RNView>

        <View style={s.hero}>
          <View style={{ alignItems: 'center' }}>
            <Avatar uri={t.photo} size={SMALL ? 122 : 142} />
            {top && <View style={{ marginTop: -14 }}><GoldTag text="الأكثر تقييماً" icon={<SmallCrown />} /></View>}
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 7, alignItems: 'flex-end' }}>
            <GoldTag text="فني معتمد" icon={<TI n="medal" size={14} c="#2b1c02" />} />
            <View style={s.row}><Text style={s.name} numberOfLines={2}>{t.name}</Text><Verified size={22} /></View>
            <View style={s.row}><TI n="pin" size={17} c="#ffffff" /><Text style={s.loc} numberOfLines={2}>{km === null ? t.city : km ? `${t.city} • يبعد ${km} كم تقريباً` : `${t.city} • في مدينتك`}</Text></View>
            <RateLine rating={t.rating} n={t.rating_n} light big />
          </View>
        </View>

        <View style={s.page}>
          <View style={s.stats}>
            {stat('like', sat === null ? '—' : `${sat}%`, 'معدل رضا العملاء')}
            {stat('medal', yrs === null ? '—' : `+${yrs}`, 'سنوات خبرة في المجال')}
            {stat('users', served ? `+${served}` : 'جديد', 'عميل تم خدمتهم')}
          </View>

          <View style={[s.card, SHADOW]}>
            <Text style={s.h}>الخدمات التي يقدمها</Text>
            <View style={{ flexDirection: 'row-reverse', gap: 8 }}>{svcs.slice(0, 4).map(x => <SvcTile key={x} id={x} label={SVC_LABEL[x]} />)}</View>
            {svcs.length > 4 && <View style={{ flexDirection: 'row-reverse', gap: 8 }}>{svcs.slice(4).map(x => <SvcTile key={x} id={x} label={SVC_LABEL[x]} />)}</View>}
            {!!t.note && <Text style={s.body}>{t.note}</Text>}
          </View>

          <View style={[s.card, SHADOW, s.area]}>
            <View style={{ flex: 1, minWidth: 0, gap: 8 }}>
              <View style={s.row}><TI n="pin" size={22} /><Text style={s.h}>نطاق الخدمة</Text></View>
              <Text style={s.body}>{t.areas?.trim() || t.city}</Text>
            </View>
            <Svg width={SMALL ? 112 : 132} height={SMALL ? 94 : 111} viewBox="0 0 100 84">
              <Path d={ksaPath()} fill={isDark ? '#4a3fb0' : '#b9b2f2'} stroke={isDark ? '#7f74e6' : '#a49bea'} strokeWidth={0.8} strokeLinejoin="round" />
              {pin && <>
                <Circle cx={pin.x} cy={pin.y} r={3.6} fill="#5b2ee0" opacity={0.3} />
                <Path d={`M${pin.x} ${pin.y}c-5-6-7-9-7-12.500a7 7 0 0 1 14 0c0 3.500-2 6.500-7 12.500z`} fill="#5b2ee0" stroke="#ffffff" strokeWidth={1} />
                <Circle cx={pin.x} cy={pin.y - 12.500} r={2.500} fill="#ffffff" />
              </>}
            </Svg>
          </View>

          {!!works.length && (
            <View style={[s.card, SHADOW]}>
              <View style={s.head}>
                <Text style={s.h}>أعمال سابقة</Text>
                {works.length > 4 && <Pressable onPress={() => setAllW(!allW)} hitSlop={10} accessibilityRole="button"><Text style={s.moreT}>{allW ? 'عرض أقل' : 'عرض الكل ‹'}</Text></Pressable>}
              </View>
              <View style={s.works}>
                {(allW ? works : works.slice(0, 4)).map(u => (
                  <Pressable key={u} onPress={() => setView(u)} accessibilityRole="imagebutton" accessibilityLabel="صورة من أعمال الفني">
                    <Image source={{ uri: u }} style={{ width: cell, height: cell, borderRadius: 12, backgroundColor: D.soft }} resizeMode="cover" />
                  </Pressable>
                ))}
              </View>
            </View>
          )}

          <View style={[s.card, SHADOW]}>
            <Text style={s.h}>{t.rating_n ? `تقييمات العملاء (${t.rating_n})` : 'تقييمات العملاء'}</Text>
            {!t.rating_n || t.rating == null ? <Text style={s.body}>ما فيه تقييمات للحين — كن أول من يقيّم بعد الخدمة.</Text> : (
              <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 14 }}>
                <View style={s.avg}>
                  <Text style={s.avgN}>{t.rating.toFixed(1)}</Text>
                  <Stars5 v={t.rating} size={17} />
                  <Text style={s.small}>{`${t.rating_n} تقييم`}</Text>
                </View>
                {!!t.dist && (
                  <View style={{ flex: 1, gap: 5 }}>
                    {rows.map(r => (
                      <View key={r.star} style={[s.row, { gap: 7 }]}>
                        <Text style={s.barN}>{r.star}</Text>
                        <TI n="star" size={13} c="#f5b63a" />
                        <View style={s.track}><LinearGradient colors={['#7c45ee', '#4a1cc4']} style={{ width: `${r.pct}%`, height: '100%', borderRadius: 4 }} /></View>
                        <Text style={s.pct}>{`${r.pct}%`}</Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            )}
          </View>

          {!!t.id && <RateBtn text="قيّم خدمة الفني" onPress={askRate} />}

          {(allR ? revs : revs.slice(0, 3)).map((r, i) => (
            <View key={i} style={[s.card, SHADOW, { gap: 6 }]}>
              <View style={s.head}>
                <View style={s.row}>
                  <View style={s.rAv}><TI n="users" size={20} c={D.sub} /></View>
                  <View style={{ gap: 3, alignItems: 'flex-end' }}><Text style={s.rName}>عميل Bandly</Text><Stars5 v={r.stars} size={14} /></View>
                </View>
                <Text style={s.small}>{ago(r.at)}</Text>
              </View>
              <Text style={s.body}>{r.note}</Text>
            </View>
          ))}
          {revs.length > 3 && !allR && <Pressable onPress={() => setAllR(true)} accessibilityRole="button" style={s.more}><Text style={s.moreT}>عرض كل التعليقات</Text></Pressable>}

          {!!wa && !!rid && kindsOf(t).includes('antenna') && (
            <Pressable onPress={() => nav.push({ pathname: '/aim/[id]', params: { id: rid, share: '1', wa, tname: t.name } } as unknown as Href)} accessibilityRole="button" style={({ pressed }) => [s.card, SHADOW, s.area, pressed && { opacity: 0.8 }]}>
              <Icon name="video" size={24} color={D.violet} stroke={2.2} />
              <View style={{ flex: 1 }}><Text style={s.h}>ساعدني عن بُعد</Text><Text style={s.body}>يشوف إشارتك ويوجّهك</Text></View>
            </Pressable>
          )}
          <Pressable onPress={() => nav.push('/techs?me=1' as Href)} accessibilityRole="button" style={s.more}><Text style={s.moreT}>صاحب الملف؟ عدّل بياناتك وصورك</Text></Pressable>
        </View>
      </ScrollView>

      <View style={[s.foot, SHADOW, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        {!!wa && <ActBtn big kind="req" onPress={() => setReq({ city, to: t })} />}
        {!!wa && <ActBtn big kind="wa" onPress={() => contactTech(t, `https://wa.me/${wa}?text=${hello}`, city, setOrders)} />}
        {!!t.phone && <ActBtn big kind="call" onPress={() => contactTech(t, `tel:${t.phone.replace(/\s/g, '')}`, city, setOrders)} />}
      </View>

      <TechRequest init={req} onClose={() => setReq(null)} onOrder={setOrders} />
      <RateTech target={rate} onClose={() => { setRate(null); loadOrders().then(setOrders); fetchTechs().catch(() => {}).then(load); }} />
      <Modal visible={!!view} transparent animationType="fade" onRequestClose={() => setView(null)}>
        <Pressable onPress={() => setView(null)} accessibilityRole="button" accessibilityLabel="إغلاق" style={s.viewer}>
          {!!view && <Image source={{ uri: view }} style={{ width: '100%', height: '80%' }} resizeMode="contain" />}
        </Pressable>
      </Modal>
    </View>
  );
}

const s = sheet({
  bar: { alignItems: 'center', paddingHorizontal: 8, minHeight: 46 },
  hBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  hTitle: { flex: 1, color: '#ffffff', fontSize: 20, fontWeight: '800', textAlign: 'center' },
  hero: { flexDirection: 'row-reverse', alignItems: 'center', gap: 14, paddingHorizontal: 18, marginTop: 12, minHeight: 170 },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  name: { color: '#ffffff', fontSize: SMALL ? 19 : 23, fontWeight: '800', textAlign: 'right', flexShrink: 1 },
  loc: { color: '#f1efff', fontSize: 13.5, textAlign: 'right', flexShrink: 1 },
  page: { paddingHorizontal: 12, gap: 12, paddingTop: 18 },
  stats: { flexDirection: 'row-reverse', gap: 8 },
  stat: { flex: 1, minWidth: 0, alignItems: 'center', gap: 3, backgroundColor: D.card, borderRadius: 18, borderWidth: 1, borderColor: D.line, paddingVertical: 12, paddingHorizontal: 4 },
  statV: { color: D.text, fontSize: 21, fontFamily: FONT.num },
  statL: { color: D.sub, fontSize: SMALL ? 10.5 : 11.5, textAlign: 'center' },
  card: { backgroundColor: D.card, borderRadius: 20, borderWidth: 1, borderColor: D.line, padding: 12, gap: 10 },
  h: { color: D.text, fontSize: 16.5, fontWeight: '800', textAlign: 'right' },
  body: { color: D.sub, fontSize: 13.5, lineHeight: 21, textAlign: 'right' },
  area: { flexDirection: 'row-reverse', alignItems: 'center' },
  head: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  works: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6 },
  more: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 16 },
  moreT: { color: D.violet, fontSize: 14, fontWeight: '800' },
  avg: { width: SMALL ? 100 : 116, alignItems: 'center', gap: 4, backgroundColor: D.soft, borderRadius: 16, paddingVertical: 12 },
  avgN: { color: D.text, fontSize: 34, fontFamily: FONT.num },
  small: { color: D.sub, fontSize: 12 },
  barN: { color: D.text, fontSize: 13, fontWeight: '800', width: 10, textAlign: 'center' },
  track: { flex: 1, height: 8, borderRadius: 4, backgroundColor: D.soft, overflow: 'hidden', flexDirection: 'row-reverse' },
  pct: { color: D.sub, fontSize: 12, width: 36, textAlign: 'left' },
  rAv: { width: 38, height: 38, borderRadius: 19, backgroundColor: D.soft, alignItems: 'center', justifyContent: 'center' },
  rName: { color: D.text, fontSize: 14, fontWeight: '800' },
  foot: { flexDirection: 'row-reverse', gap: 8, paddingHorizontal: 12, paddingTop: 10, backgroundColor: D.card, borderTopWidth: 1, borderColor: D.line },
  viewer: { flex: 1, backgroundColor: 'rgba(5,8,22,0.94)', alignItems: 'center', justifyContent: 'center' },
});
