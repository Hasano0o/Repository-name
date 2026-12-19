/**
 * قسم الفنيين (١٩ ديسمبر ٢٠٢٦ — تصميم حسن): كل شي للفنيين من أيقونة وحدة: الدليل، وزن الإشارة، طلباتي والتقييم، التسجيل كفني، وضع الفني.
 * rid = الراوتر المفتوح (من صفحة الراوتر)؛ بدونه أول راوتر فيه إشارة جوال، ولو أكثر من واحد نسأله.
 */
import { useEffect, useState } from 'react';
import { Alert, Image, useWindowDimensions } from 'react-native';
import { router, Href, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScrollView, View, Text, Pressable } from '../src/i18n/rn';
import { sheet } from '../src/i18n';
import { listRouters, SavedRouter } from '../src/store/routers';
import { Icon, IconName } from '../src/ui/Icon';
import { TechPage, TechHeader, GoldBadge, Forward } from '../src/ui/TechKit';
import { desktop } from '../src/desktop/bridge';

function Section({ icon, title, sub, onPress }: { icon: IconName; title: string; sub: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title}
      style={({ pressed }) => [s.sec, pressed && { opacity: 0.85, transform: [{ scale: 0.985 }] }]}>
      <LinearGradient colors={['#4338e0', '#2a1a9c']} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={s.secIn}>
        <View style={s.secIcon}><Icon name={icon} size={34} color="#ffffff" stroke={2.1} /></View>
        <Text style={s.secTitle}>{title}</Text>
        <View style={s.secRow}>
          <Text style={s.secSub}>{sub}</Text>
          <Forward />
        </View>
      </LinearGradient>
    </Pressable>
  );
}

function Small({ icon, title, sub, onPress }: { icon: IconName; title: string; sub: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => [s.small, pressed && { opacity: 0.8 }]}>
      <Icon name={icon} size={24} color="#ffffff" stroke={2.2} />
      <Text style={s.smallT} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
      <Text style={s.smallS} numberOfLines={2}>{sub}</Text>
    </Pressable>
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
  const heroH = Math.min(320, (width - 32) * 0.84);

  return (
    <TechPage>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 28 }} showsVerticalScrollIndicator={false}>
        <TechHeader brand />
        <View style={s.top}>
          <GoldBadge text="قسم الفنيين" />
          <Text style={s.lead}>أدوات وموارد احترافية لتركيب وتحسين الشبكة</Text>
        </View>
        <View style={[s.hero, { height: heroH }]}>
          <Image source={require('../assets/images/tech-hero.jpg')} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
        </View>
        <View style={s.body}>
          <Section icon="user" title="الفنيون والتقييمات" sub={'دليل الفنيين المعتمدين\nمع التقييمات والخدمات'} onPress={() => router.push('/techs' as Href)} />
          <Section icon="bands" title="وزن الإشارة المتقدم" sub={'قراءات 4G و5G وتحليل شامل\nلجودة الشبكة'} onPress={openWeigh} />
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
            <Small icon="star" title="طلباتي والتقييم" sub="تابع طلبك وقيّم الخدمة" onPress={() => router.push('/techs?tab=orders' as Href)} />
            <Small icon="user" title="أنت فني؟" sub="سجّل معنا أو عدّل بياناتك" onPress={() => router.push('/techs?me=1' as Href)} />
          </View>
          <Pressable onPress={() => (desktop?.openTech ? desktop.openTech() : router.push('/tech' as Href))} accessibilityRole="button"
            style={({ pressed }) => [s.remote, pressed && { opacity: 0.8 }]}>
            <Icon name="video" size={20} color="#ffffff" stroke={2.2} />
            <View style={{ flex: 1 }}>
              <Text style={s.remoteT}>وضع الفني</Text>
              <Text style={s.remoteS}>تابع إشارة عميلك عن بُعد برمز الجلسة</Text>
            </View>
          </Pressable>
        </View>
      </ScrollView>
    </TechPage>
  );
}

const s = sheet({
  top: { alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingBottom: 6 },
  lead: { color: '#e6ebff', fontSize: 13.5, textAlign: 'center' },
  body: { paddingHorizontal: 16, gap: 14, marginTop: -22 },
  hero: { marginHorizontal: 16, marginTop: 8, borderRadius: 24, overflow: 'hidden', borderWidth: 1.5, borderColor: 'rgba(169,155,255,0.7)' },
  sec: { borderRadius: 24, overflow: 'hidden', borderWidth: 1.5, borderColor: '#a99bff' },
  secIn: { padding: 16, gap: 6, alignItems: 'center' },
  secIcon: { width: 60, height: 60, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.14)' },
  secTitle: { color: '#ffffff', fontSize: 21, fontWeight: '800', textAlign: 'center' },
  secRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', alignSelf: 'stretch', gap: 10, paddingRight: 46 },
  secSub: { color: '#dfe3ff', fontSize: 13, lineHeight: 21, textAlign: 'center', flex: 1 },
  remote: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, borderRadius: 18, borderWidth: 1.2, borderColor: 'rgba(255,255,255,0.45)', backgroundColor: 'rgba(16,28,98,0.72)', paddingVertical: 12, paddingHorizontal: 16 },
  two: { flexDirection: 'row-reverse', gap: 12 },
  small: { flex: 1, minWidth: 0, alignItems: 'center', gap: 5, borderRadius: 18, borderWidth: 1.2, borderColor: 'rgba(255,255,255,0.45)', backgroundColor: 'rgba(16,28,98,0.72)', paddingVertical: 14, paddingHorizontal: 8 },
  smallT: { color: '#ffffff', fontSize: 15, fontWeight: '800', textAlign: 'center' },
  smallS: { color: '#d9e0ff', fontSize: 11.5, textAlign: 'center' },
  pick: { gap: 8, borderRadius: 18, backgroundColor: 'rgba(16,28,98,0.72)', padding: 14 },
  pickRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, minHeight: 44, borderRadius: 12, paddingHorizontal: 12, backgroundColor: 'rgba(255,255,255,0.14)' },
  remoteT: { color: '#ffffff', fontSize: 15, fontWeight: '800', textAlign: 'right' },
  remoteS: { color: '#d9e0ff', fontSize: 12, textAlign: 'right' },
});
