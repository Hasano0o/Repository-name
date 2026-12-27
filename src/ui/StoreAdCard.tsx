import { useEffect, useState } from 'react';
import { Image, Linking, View as RNView } from 'react-native';
import { Pressable, Text, View } from '../i18n/rn';
import type { StoreAd } from '../services/stores';
import { adVisitors, recordAdVisit } from '../services/adClicks';
import { C, isDark, tBd, tBg, tFg } from './theme';
import { FONT } from './fonts';
import { Icon } from './Icon';

import { sheet } from '../i18n';
/**
 * بطاقة الإعلان المدفوع أسفل الشاشة.
 * المحتوى (الصورة/الرابط/الواتساب/التفعيل) يجي من البوت عبر has-host.com/bandly/stores/active
 */
export function StoreAdCard({ store }: { store: StoreAd }) {
  const [imageFailed, setImageFailed] = useState(false);
  const url = store.location_url || store.whatsapp;
  // زوار الإعلان (٣٠ نوفمبر): كل عضو ضغط ينحسب مرة — العدد تحت الإعلان
  const [visitors, setVisitors] = useState<number | null>(null);
  useEffect(() => {
    let on = true;
    setVisitors(null);
    adVisitors(store.id).then(n => { if (on) setVisitors(n); });
    return () => { on = false; };
  }, [store.id]);

  const openAd = async () => {
    if (!url) return;
    recordAdVisit(store.id).then(n => { if (n !== null) setVisitors(n); });
    try {
      await Linking.openURL(url);
    } catch {}
  };

  if (!store.image_url || imageFailed) {
    return null;
  }

  return (
    <View style={s.section}>
      <View style={s.head}>
        <Text style={s.featured}>✨ إعلان مميز</Text>
        <View style={s.paid}>
          <Text style={s.paidText}>👑 مدفوع</Text>
        </View>
      </View>

      <Pressable
        onPress={openAd}
        disabled={!url}
        accessibilityRole="link"
        accessibilityLabel={`إعلان: ${store.name}`}
        style={({ pressed }) => [s.card, pressed && s.pressed]}
      >
        <Image
          key={store.image_url}
          source={{ uri: store.image_url }}
          style={s.image}
          resizeMode="cover"
          onError={() => setImageFailed(true)}
        />
        {!!url && (
          <View style={s.go}>
            <Text style={s.goText}>›</Text>
          </View>
        )}
      </Pressable>
      {!!url && visitors !== null && visitors > 0 && (
        <VisitorCounter n={visitors} label={store.location_url ? 'زوار الموقع' : 'تواصلوا مع المعلن'} />
      )}
    </View>
  );
}

/**
 * عدّاد رقمي في إطار (٣٠ نوفمبر — طلب حسن): كل رقم في خانة لحاله مثل العدّاد، ٤ خانات على الأقل (الأصفار باهتة).
 * الخانات View من react-native مباشرة — نسخة i18n تقلب «row» بالإنجليزي فتنعكس الأرقام.
 */
function VisitorCounter({ n, label }: { n: number; label: string }) {
  const digits = String(Math.max(0, Math.floor(n))).padStart(4, '0').split('');
  const lead = digits.findIndex(d => d !== '0');
  return (
    <View style={s.counter} accessibilityLabel={`${label}: ${n}`}>
      <View style={s.counterIcon}>
        <Icon name="bands" size={19} color={isDark ? '#7eb0ff' : '#1565f0'} stroke={3.4} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.counterLabel} numberOfLines={1}>عدد الزيارات</Text>
        <Text style={s.counterSub} numberOfLines={1}>{label}</Text>
      </View>
      <RNView style={s.digits}>
        {digits.map((d, i) => (
          <RNView key={i} style={s.digit}>
            <Text style={[s.digitText, (lead < 0 || i < lead) && s.digitDim]}>{d}</Text>
          </RNView>
        ))}
      </RNView>
    </View>
  );
}

const s = sheet({
  section: { marginTop: 18, marginBottom: 12, gap: 8 },
  head: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  featured: { color: C.violet, fontWeight: '800', fontSize: 13.5 },
  paid: {
    backgroundColor: tBg('#efe8ff'),
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  paidText: { color: C.violet, fontWeight: '800', fontSize: 12 },
  card: {
    width: '100%',
    aspectRatio: 1200 / 500,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: tBg('#1b1f5e'),
    shadowColor: C.shadow,
    shadowOpacity: 0.18,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  pressed: { opacity: 0.92, transform: [{ scale: 0.99 }] },
  counter: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 10,
    borderRadius: 16, borderWidth: 1, paddingVertical: 8, paddingHorizontal: 10,
    borderColor: isDark ? '#33498a' : '#ffffff',
    backgroundColor: isDark ? '#0c1533' : '#f7faff',
  },
  counterIcon: {
    width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center',
    backgroundColor: isDark ? '#1a2a5e' : '#e4eeff',
  },
  counterLabel: { color: C.text, fontSize: 13, fontWeight: '800', textAlign: 'right' },
  counterSub: { color: C.muted, fontSize: 11, fontWeight: '600', textAlign: 'right' },
  digits: { flexDirection: 'row', gap: 3 },
  digit: {
    minWidth: 22, height: 30, borderRadius: 7, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3,
    backgroundColor: isDark ? '#0b1026' : '#ffffff',
    borderWidth: 1, borderColor: isDark ? '#3f5596' : '#a9c4ef',
    // لمعة خفيفة بالداكن مثل عدّادات الإشارة
    shadowColor: '#7a5cff', shadowOpacity: isDark ? 0.45 : 0.15, shadowRadius: 5, shadowOffset: { width: 0, height: 1 }, elevation: 2,
  },
  digitText: { color: isDark ? '#ffffff' : '#0d1440', fontSize: 17, fontFamily: FONT.numHeavy, lineHeight: 21 },
  digitDim: { opacity: 0.3 },
  image: { width: '100%', height: '100%' },
  go: {
    position: 'absolute',
    left: 12,
    bottom: 12,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: tBg('rgba(255,255,255,0.22)'),
    borderWidth: 1,
    borderColor: tBd('rgba(255,255,255,0.35)'),
    alignItems: 'center',
    justifyContent: 'center',
  },
  goText: { color: tFg('#fff'), fontSize: 20, fontWeight: '800', lineHeight: 22 },
});
