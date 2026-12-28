/**
 * الشريحة الإلكترونية — بطاقة في صفحة الراوتر، تطلع بس لو فحص الراوتر (esimProbe) قال فيه eSIM.
 * ٢٨ ديسمبر (قرار حسن «نشيل»): زر «أبغاها» انشال — ٦٨٥ طلبوها و ٢٢٩٧ فحص هواوي ولا راوتر فيه eSIM. الفحص باقي بصمت.
 */
import { tintEdge, tintGrad } from './cardTint';
import { useCallback, useState } from 'react';
import { View, Text, Pressable } from '../i18n/rn';
import { useFocusEffect, router, type Href } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Rect, Path, Circle } from 'react-native-svg';
import type { SavedRouter } from '../store/routers';
import { esimProbeResult } from '../services/esimProbe';
import { C, R, isDark } from './theme';
import { sheet } from '../i18n';

function SimIcon() {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Path d="M7 2h7l5 5v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z" stroke="#fff" strokeWidth={1.8} strokeLinejoin="round" />
      <Rect x={8.5} y={11} width={7} height={7} rx={1.2} stroke="#fff" strokeWidth={1.6} />
      <Circle cx={12} cy={7.2} r={1.1} fill="#fff" />
    </Svg>
  );
}

export function EsimCard({ r, tint }: { r: SavedRouter; tint?: string }) {
  const [supported, setSupported] = useState(false);
  useFocusEffect(useCallback(() => {
    let on = true;
    esimProbeResult(r.id).then(p => { if (on) setSupported(p === 'yes'); });
    return () => { on = false; };
  }, [r.id]));
  if (!supported) return null;

  return (
    <LinearGradient colors={isDark ? ['#1f2c3f', '#262742'] : ['#eef4ff', '#efeaff']} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={[s.card, tintEdge(tint)]}>
      <View style={s.row}>
        <LinearGradient colors={tintGrad(tint, ['#4f46e5', '#0ea5e9'])} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.icon}>
          <SimIcon />
        </LinearGradient>
        <View style={s.txt}>
          <Text style={s.title} numberOfLines={1} maxFontSizeMultiplier={1.25}>الشريحة الإلكترونية (eSIM)</Text>
          <Text style={s.sub} maxFontSizeMultiplier={1.25}>راوترك يدعمها ✓ — شوف شرائحك وصوّر باركود شريحة جديدة (تجريبي)</Text>
        </View>
        <Pressable style={s.btn} onPress={() => router.push(`/esim/${r.id}` as Href)} accessibilityRole="button">
          <Text style={s.btnTxt} maxFontSizeMultiplier={1.2}>افتح</Text>
        </Pressable>
      </View>
    </LinearGradient>
  );
}

const s = sheet({
  card: {
    borderRadius: R.lg, paddingVertical: 10, paddingHorizontal: 12,
    borderWidth: 1, borderColor: isDark ? '#36406a' : '#d6dcff',
  },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  icon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  txt: { flex: 1, alignItems: 'flex-end' },
  title: { color: C.text, fontSize: 13, fontWeight: '900' },
  sub: { color: C.sub, fontSize: 11, fontWeight: '700', textAlign: 'right', marginTop: 1 },
  btn: { backgroundColor: '#4f46e5', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7, minWidth: 64, alignItems: 'center' },
  btnTxt: { color: '#fff', fontSize: 12.5, fontWeight: '900' },
});
