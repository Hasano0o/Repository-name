/**
 * قسم الفنيين (تصميم حسن ٢١ ديسمبر ٢٠٢٦): الدليل، وزن الإشارة، طلباتي والتقييم، التسجيل كفني، رفع طلب تركيب (وضع الفني من «المزيد» في الدليل).
 * rid = الراوتر المفتوح (من صفحة الراوتر)؛ بدونه أول راوتر فيه إشارة جوال، ولو أكثر من واحد نسأله.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Alert, Dimensions, Image, useWindowDimensions } from 'react-native';
import { router, Href, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScrollView, View, Text, Pressable } from '../src/i18n/rn';
import Svg, { Path } from 'react-native-svg';
import { sheet, EN_MODE } from '../src/i18n';
import { listRouters, SavedRouter } from '../src/store/routers';
import { Icon } from '../src/ui/Icon';
import { TI } from '../src/ui/TechDir';
import { TechHeader, GoldBadge } from '../src/ui/TechKit';
import { FONT } from '../src/ui/fonts';

const SMALL = Dimensions.get('window').width < 375;
type Tone = 'violet' | 'blue';
const TONE: Record<Tone, { bg: [string, string]; bd: string; tile: [string, string] }> = {
  violet: { bg: ['rgba(125,70,235,0.78)', 'rgba(72,32,170,0.78)'], bd: '#c495ff', tile: ['#a77bff', '#6a3ee6'] },
  blue: { bg: ['rgba(50,60,190,0.6)', 'rgba(24,30,120,0.6)'], bd: '#7c8cff', tile: ['#6d7dff', '#3f45dc'] },
};

/** صف عريض: الأيقونة يمين، النص، فاصل، سهم يسار */
function Row({ icon, title, sub, onPress, tone = 'violet', wave }: { icon: ReactNode; title: string; sub: string; onPress: () => void; tone?: Tone; wave?: boolean }) {
  const t = TONE[tone];
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title}
      style={({ pressed }) => [s.row, { borderColor: t.bd, shadowColor: t.bd }, pressed && { opacity: 0.85, transform: [{ scale: 0.985 }] }]}>
      <LinearGradient colors={t.bg} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={[s.rowIn, wave && { minHeight: 85 }]}>
        {wave && (
          <Svg width="100%" height={46} viewBox="0 0 400 46" preserveAspectRatio="none" style={s.wave} pointerEvents="none">
            <Path d="M0 30C60 10 110 44 180 28S300 8 400 26V46H0z" fill="rgba(140,160,255,0.18)" />
            <Path d="M0 36C70 20 120 46 200 34S320 18 400 34" stroke="rgba(170,190,255,0.45)" strokeWidth={1.2} fill="none" />
          </Svg>
        )}
        <LinearGradient colors={t.tile} style={s.tile}>{icon}</LinearGradient>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Text style={s.rowT} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
          <Text style={s.rowS} numberOfLines={2}>{sub}</Text>
        </View>
        <View style={s.div} />
        <View style={s.chevBig}><View style={{ transform: [{ scaleX: EN_MODE ? 1 : -1 }] }}><Icon name="chevron" size={13} color="#4a1fd6" stroke={3} /></View></View>
      </LinearGradient>
    </Pressable>
  );
}

/** بطاقة صغيرة (طلباتي · أنت فني؟) — السهم يسار */
function Small({ icon, title, sub, onPress, tone }: { icon: ReactNode; title: string; sub: string; onPress: () => void; tone: Tone }) {
  const t = TONE[tone];
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title}
      style={({ pressed }) => [s.small, { borderColor: t.bd }, pressed && { opacity: 0.8 }]}>
      <LinearGradient colors={t.bg} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={s.smallIn}>
        <View style={{ flex: 1, minWidth: 0, alignItems: 'center', gap: 2 }}>
          {icon}
          <Text style={s.smallT} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
          <Text style={s.smallS} numberOfLines={3}>{sub}</Text>
        </View>
        <View style={[s.chev, { backgroundColor: tone === 'violet' ? 'rgba(170,120,255,0.55)' : 'rgba(110,130,255,0.5)' }]}>
          <View style={{ transform: [{ scaleX: EN_MODE ? -1 : 1 }] }}><Icon name="chevron" size={11} color="#ffffff" stroke={3} /></View>
        </View>
      </LinearGradient>
    </Pressable>
  );
}

function UsersLine() {
  return (
    <Svg width={30} height={30} viewBox="0 0 24 24">
      <Path d="M9 11a3.6 3.6 0 1 0 0-7.2A3.6 3.6 0 0 0 9 11zM2.5 20c0-3.6 2.900-6 6.500-6s6.500 2.400 6.500 6zM16 4.200a3.300 3.300 0 0 1 0 6.400M18 14.300c2.200.6 3.500 2.800 3.500 5.700" stroke="#ffffff" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

function UserPlus() {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24">
      <Path d="M9.5 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2.5 21c0-4 3.100-6.500 7-6.500 2 0 3.700.6 5 1.800M19 13v7M15.500 16.500h7" stroke="#5fd4ff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

export default function TechHub() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { rid } = useLocalSearchParams<{ rid?: string }>();
  const [list, setList] = useState<SavedRouter[] | null>(null);
  const [pick, setPick] = useState(false);
  useEffect(() => { listRouters().then(l => setList(l.filter(r => r.driverId !== 'device'))).catch(() => setList([])); }, []);

  const weigh = (id: string) => router.push(`/signalpro/${id}` as Href);
  const openWeigh = () => {
    if (rid) return weigh(rid);
    if (!list) return;
    if (!list.length) {
      return Alert.alert('أضف الراوتر أول', 'وزن الإشارة يقرأ من الراوتر نفسه. اتصل بالواي فاي حقه وأضفه.', [
        { text: 'إلغاء', style: 'cancel' }, { text: 'إضافة راوتر', onPress: () => router.push('/add-router' as Href) }]);
    }
    if (list.length === 1) return weigh(list[0].id);
    setPick(p => !p);
  };
  const heroH = Math.min(240, (width - 24) / 2.066);

  return (
    <LinearGradient colors={['#121152', '#1c2386', '#2a30ab', '#1d2680', '#17196a']} locations={[0, 0.2, 0.48, 0.75, 1]} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 28 }} showsVerticalScrollIndicator={false}>
        <TechHeader brand />
        <View style={s.top}>
          <GoldBadge text="قسم الفنيين" mid />
          <Text style={s.lead}>دليلك لخدمات تركيب وصيانة الراوتر وتحسين الإشارة</Text>
        </View>
        <View style={[s.hero, { height: heroH }]}>
          {EN_MODE ? (
            <>
              <Image source={require('../assets/images/tech-hero.jpg')} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
              <LinearGradient colors={['rgba(18,14,80,0.88)', 'rgba(18,14,80,0)']} start={{ x: 0, y: 0.5 }} end={{ x: 0.62, y: 0.5 }} style={s.heroShade} pointerEvents="none" />
              <View style={[s.heroTxt, { top: heroH * 0.18 }]} pointerEvents="none">
                <Image source={require('../assets/images/icon.png')} style={s.heroLogo} />
                <Text style={s.heroBrand}>Bandly</Text>
                <Text style={s.heroSub}>{'شبكة فنيين معتمدين\nفي خدمتك'}</Text>
              </View>
            </>
          ) : <Image source={require('../assets/images/tech-hero-wide.jpg')} resizeMode="cover" style={{ width: '100%', height: '100%' }} accessibilityLabel="Bandly — شبكة فنيين معتمدين في خدمتك" />}
        </View>
        <View style={s.body}>
          <Row icon={<UsersLine />} title="الفنيون والتقييمات" sub={'دليل الفنيين المعتمدين\nمع التقييمات والخدمات'} onPress={() => router.push('/techs' as Href)} />
          <Row tone="blue" wave icon={<TI n="bars" size={28} c="#ffffff" />} title="وزن الإشارة المتقدم" sub={'قراءات 4G و 5G وتحليل شامل\nلجودة الشبكة'} onPress={openWeigh} />
          {pick && list && (
            <View style={s.pick}>
              <Text style={s.remoteT}>أي راوتر؟</Text>
              {list.map(r => (
                <Pressable key={r.id} onPress={() => weigh(r.id)} accessibilityRole="button" style={({ pressed }) => [s.pickRow, pressed && { opacity: 0.7 }]}>
                  <Icon name="router" size={18} color="#ffffff" />
                  <Text style={[s.remoteT, { flex: 1 }]} numberOfLines={1}>{r.name}</Text>
                </Pressable>
              ))}
            </View>
          )}
          <View style={s.two}>
            <Small tone="violet" icon={<Icon name="star" size={24} color="#f08cff" stroke={2} />} title="طلباتي والتقييم" sub="تابع طلباتك وتقييماتك" onPress={() => router.push('/techs?tab=orders' as Href)} />
            <Small tone="blue" icon={<UserPlus />} title="أنت فني ؟" sub={'سجل معنا الآن\nوانضم إلى شبكة Bandly'} onPress={() => router.push('/techs?me=1' as Href)} />
          </View>
          <Pressable onPress={() => router.push('/techs?req=1' as Href)} accessibilityRole="button" accessibilityLabel="رفع طلب تركيب"
            style={({ pressed }) => [s.row, s.reqCard, pressed && { opacity: 0.85 }]}>
            <LinearGradient colors={['rgba(30,50,170,0.75)', 'rgba(70,40,170,0.75)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[s.rowIn, { minHeight: 66, paddingVertical: 9 }]}>
              <LinearGradient colors={['#8b5cff', '#5a2ee0']} style={s.tile}><Icon name="video" size={26} color="#ffffff" stroke={2} /></LinearGradient>
              <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                <Text style={s.rowT} numberOfLines={1} adjustsFontSizeToFit>رفع طلب تركيب</Text>
                <Text style={s.rowS} numberOfLines={2}>اطلب زيارة فني معتمد إلى موقعك</Text>
              </View>
              <View style={[s.chevBig, { backgroundColor: 'rgba(130,150,255,0.45)' }]}><View style={{ transform: [{ scaleX: EN_MODE ? 1 : -1 }] }}><Icon name="chevron" size={13} color="#ffffff" stroke={3} /></View></View>
            </LinearGradient>
          </Pressable>
        </View>
      </ScrollView>
    </LinearGradient>
  );
}

const s = sheet({
  top: { alignItems: 'center', gap: 8, paddingHorizontal: 16, marginTop: -6 },
  lead: { color: '#e6ebff', fontSize: SMALL ? 11.5 : 12.5, textAlign: 'center' },
  body: { paddingHorizontal: 12, gap: 10, marginTop: 10 },
  hero: { marginHorizontal: 12, marginTop: 10, borderRadius: 18, overflow: 'hidden', borderWidth: 1.2, borderColor: 'rgba(150,140,255,0.7)' },
  heroShade: { position: 'absolute', left: 0, top: 0, bottom: 0, width: '62%' },
  heroTxt: { position: 'absolute', left: 18, width: '44%', alignItems: 'flex-start', gap: 6 },
  heroLogo: { width: 46, height: 46, borderRadius: 13 },
  heroBrand: { color: '#ffffff', fontSize: 30, fontWeight: '800', fontFamily: FONT.num, textAlign: 'left' },
  heroSub: { color: '#ffffff', fontWeight: '600', fontSize: SMALL ? 12.5 : 14, lineHeight: 22, textAlign: 'left', writingDirection: 'rtl' },
  heroLine: { width: 70, height: 4, borderRadius: 2, backgroundColor: '#a98bff', marginTop: 4 },
  row: { marginHorizontal: 5, borderRadius: 16, overflow: 'hidden', borderWidth: 1.5, shadowOpacity: 0.6, shadowRadius: 10, shadowOffset: { width: 0, height: 0 }, elevation: 5 },
  rowIn: { flexDirection: 'row-reverse', alignItems: 'center', gap: SMALL ? 10 : 13, paddingVertical: 12, paddingRight: 12, paddingLeft: 16, minHeight: 77 },
  wave: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  tile: { width: SMALL ? 46 : 52, height: SMALL ? 46 : 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)' },
  rowT: { color: '#ffffff', fontSize: SMALL ? 15 : 17, fontWeight: '800', textAlign: 'right' },
  rowS: { color: '#dfe3ff', fontSize: SMALL ? 11 : 12, lineHeight: 18, textAlign: 'right' },
  div: { width: 1, height: 44, backgroundColor: 'rgba(255,255,255,0.28)', marginHorizontal: 6 },
  two: { flexDirection: 'row-reverse', gap: 9 },
  small: { flex: 1, minWidth: 0, borderRadius: 16, overflow: 'hidden', borderWidth: 1.2 },
  smallIn: { flex: 1, flexDirection: 'row-reverse', alignItems: 'center', gap: 4, minHeight: 86, paddingVertical: 7, paddingHorizontal: 10 },
  smallT: { color: '#ffffff', fontSize: SMALL ? 13.5 : 15, fontWeight: '800', textAlign: 'center' },
  smallS: { color: '#d9e0ff', fontSize: SMALL ? 10 : 11, lineHeight: 15, textAlign: 'center' },
  chevBig: { width: 25, height: 25, borderRadius: 13, backgroundColor: 'rgba(230,225,255,0.88)', alignItems: 'center', justifyContent: 'center' },
  chev: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  reqCard: { borderColor: '#6fb8ff', shadowColor: '#6fb8ff', borderWidth: 2, marginHorizontal: 0 },
  pick: { gap: 8, borderRadius: 18, backgroundColor: 'rgba(16,28,98,0.72)', padding: 14 },
  pickRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, minHeight: 44, borderRadius: 12, paddingHorizontal: 12, backgroundColor: 'rgba(255,255,255,0.14)' },
  remoteT: { color: '#ffffff', fontSize: 15, fontWeight: '800', textAlign: 'right' },
});
