/**
 * كرت تحت البنر: «قسم الفنيين» (app/techhub) — كل شي للفنيين والعملاء من مكان واحد (طلب حسن ١٩ ديسمبر)
 */
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from '../i18n/rn';
import { router, Href, useFocusEffect } from 'expo-router';
import { loadOrders } from '../store/techOrders';
import { rateState } from '../utils/techRank';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path } from 'react-native-svg';
import { FONT } from './fonts';
import { C, tBd, tBg, tFg } from './theme';

import { sheet, EN_MODE } from '../i18n';
/** دبوس موقع وفوقه موجات إشارة */
function NearIcon() {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
      <Path d="M12 22s-6.5-5.6-6.5-10.6a6.5 6.5 0 0 1 13 0C18.5 16.4 12 22 12 22z" fill="#ffffff" />
      <Circle cx={12} cy={11.3} r={2.4} fill="#ea580c" />
      <Path d="M16.6 3.2a8 8 0 0 1 3.3 3.6" stroke="#ffffff" strokeWidth={1.8} strokeLinecap="round" />
      <Path d="M18.8 1.2a11 11 0 0 1 4 5" stroke="#ffffff" strokeWidth={1.6} strokeLinecap="round" opacity={0.6} />
    </Svg>
  );
}

function Chevron({ color }: { color: string }) {
  return (
    <Svg width={13} height={13} viewBox="0 0 24 24" fill="none">
      <Path d={EN_MODE ? 'M9 18l6-6-6-6' : 'M15 18l-6-6 6-6'} stroke={color} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** اسم الفني اللي خدمته تنتظر تقييم (أو فاضي) */
export function useRateDue(): string {
  const [due, setDue] = useState('');
  useFocusEffect(useCallback(() => {
    loadOrders().then(l => setDue(l.find(o => rateState(o, Date.now()) === 'open')?.tech?.name ?? '')).catch(() => {});
  }, []));
  return due;
}
export const techHref = (due: string, rid?: string) => (due ? '/techs?tab=orders' : rid ? `/techhub?rid=${rid}` : '/techhub') as Href;

/** كرت واحد يفتح كل القسم. لو عند العميل خدمة ما قيّمها، الكرت يذكّره ويفتح «طلباتي» */
export function TechStrip({ rid }: { rid?: string }) {
  const due = useRateDue();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="قسم الفنيين"
      onPress={() => router.push(techHref(due, rid))}
      style={({ pressed }) => [s.tile, { borderColor: tBd('#fdba74') }, pressed && s.pressed]}>
      <LinearGradient colors={['#fbbf24', '#f97316', '#db2777']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.icon}><NearIcon /></LinearGradient>
      <View style={s.txt}>
        <Text style={s.title} numberOfLines={1}>قسم الفنيين</Text>
        <Text style={s.sub} numberOfLines={2}>{due ? `⭐ كيف كانت خدمة ${due}؟ قيّمها` : 'اطلب فني · قيّم الخدمة · وزن الإشارة · سجّل كفني'}</Text>
      </View>
      <View style={[s.chev, { backgroundColor: tBg('#ffedd5') }]}><Chevron color={tFg('#c2410c')} /></View>
    </Pressable>
  );
}

const s = sheet({
  tile: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 12, marginTop: 6, paddingVertical: 13, paddingHorizontal: 13,
    borderRadius: 18, backgroundColor: C.card, borderWidth: 1.5,
  },
  pressed: { opacity: 0.85, transform: [{ scale: 0.985 }] },
  icon: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  txt: { flex: 1, gap: 1 },
  title: { fontFamily: FONT.bold, color: C.text, fontSize: 16.5, textAlign: 'right' },
  sub: { fontFamily: FONT.medium, color: C.sub, fontSize: 12.5, lineHeight: 19, textAlign: 'right' },
  chev: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
