/**
 * بانر «قسم الفنيين» في صفحة الراوتر — تصميم حسن ٢٨ ديسمبر ٢٠٢٦ (صورتين: ليلي ونهاري) ← يفتح app/techhub.
 * الصورة (الفني والبرج والإطار والسهم) مقصوصة بدون كتابة، والنص حي فوقها عشان الإنجليزي وتذكير التقييم.
 */
import { useCallback, useState } from 'react';
import { Image, useWindowDimensions, View as RNView } from 'react-native';
import { Pressable, Text } from '../i18n/rn';
import { router, Href, useFocusEffect } from 'expo-router';
import { loadOrders } from '../store/techOrders';
import { rateState } from '../utils/techRank';
import { sheet, EN_MODE } from '../i18n';
import { Helmet } from './TechKit';
import { FONT } from './fonts';
import { isDark } from './theme';

/** اسم الفني اللي خدمته تنتظر تقييم (أو فاضي) */
function useRateDue(): string {
  const [due, setDue] = useState('');
  useFocusEffect(useCallback(() => {
    loadOrders().then(l => setDue(l.find(o => rateState(o, Date.now()) === 'open')?.tech?.name ?? '')).catch(() => {});
  }, []));
  return due;
}

/** أماكن النص كنسبة من الصورة (x, y, عرض, ارتفاع) */
const B = isDark
  ? { img: require('../../assets/images/tech-banner-dark.webp'), r: 1200 / 340, title: [0.385, 0.27, 0.46, 0.32], sub: [0.385, 0.57, 0.46, 0.2], fg: '#ffffff', sfg: '#d3d8f5', dot: '#a855f7' }
  : { img: require('../../assets/images/tech-banner-light.webp'), r: 1200 / 380, title: [0.4, 0.24, 0.47, 0.3], sub: [0.415, 0.56, 0.445, 0.17], fg: '#0b1f63', sfg: '#14246b', dot: '#7a22e6' };

/** لو عند العميل خدمة ما قيّمها، البانر يذكّره ويفتح «طلباتي» */
export function TechStrip({ rid }: { rid?: string }) {
  const due = useRateDue();
  const { width } = useWindowDimensions();
  const w = Math.min(width, 620) - 22, h = w / B.r, z = w / 368;
  const box = ([x, y, bw, bh]: number[]) => ({ position: 'absolute' as const, left: x * w, top: y * h, width: bw * w, height: bh * h });
  const row = { flexDirection: EN_MODE ? 'row' as const : 'row-reverse' as const, alignItems: 'center' as const, justifyContent: 'center' as const };
  const sub = [s.sub, { fontSize: 11.5 * z, lineHeight: 18 * z, color: B.sfg }];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={due ? `قسم الفنيين — قيّم خدمة ${due}` : 'قسم الفنيين'}
      onPress={() => router.push((due ? '/techs?tab=orders' : rid ? `/techhub?rid=${rid}` : '/techhub') as Href)}
      style={({ pressed }) => [{ width: w, height: h, alignSelf: 'center' }, pressed && s.pressed]}>
      <Image source={B.img} resizeMode="stretch" style={{ width: w, height: h }} />
      <RNView pointerEvents="none" style={[box(B.title), row, { gap: 7 * z }]}>
        <Helmet size={33 * z} />
        <Text style={[s.title, { fontSize: (EN_MODE ? 20 : 25) * z, lineHeight: 37 * z, color: B.fg }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1}>قسم الفنيين</Text>
      </RNView>
      <RNView pointerEvents="none" style={[box(B.sub), row, { gap: 7 * z }]}>
        {due ? <Text style={sub} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1}>{`⭐ كيف كانت خدمة ${due}؟ قيّمها`}</Text> : (
          <>
            <Text style={sub} maxFontSizeMultiplier={1}>تركيب</Text><RNView style={[s.dot, { backgroundColor: B.dot }]} />
            <Text style={sub} maxFontSizeMultiplier={1}>صيانة</Text><RNView style={[s.dot, { backgroundColor: B.dot }]} />
            <Text style={sub} numberOfLines={1} maxFontSizeMultiplier={1}>تحسين الشبكة</Text>
          </>
        )}
      </RNView>
    </Pressable>
  );
}

const s = sheet({
  pressed: { opacity: 0.88, transform: [{ scale: 0.985 }] },
  title: { fontFamily: FONT.bold, flexShrink: 1, textAlign: 'center' },
  sub: { fontFamily: FONT.semibold, flexShrink: 1, textAlign: 'center' },
  dot: { width: 5, height: 5, borderRadius: 3 },
});
