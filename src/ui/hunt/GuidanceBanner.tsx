/**
 * GuidanceBanner — وش يسوي العضو الحين، بجملة وحدة تنقرأ من بعيد.
 * سهم «يمين/يسار» فيزيائي: يأشر يمين حتى بالعربي (العضو يلف الأنتنا بيده) — مرسوم svg بدون قلب.
 * مكان الأيقونات يتبع القراءة (يمين بالعربي)، والسهم نفسه ما ينعكس.
 */
import { StyleSheet, View as RNView, Pressable } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { View, Text } from '../../i18n/rn';
import type { HuntStage } from '../../utils/huntCore';
import { roundDeg } from '../../utils/huntCore';
import { Icon, IconName } from '../Icon';
import { HP, NUM, stageColor, ltr } from './palette';

/** سهم لف منحني — right يأشر يمين دايماً */
export function TurnArrow({ dir, size = 30, color }: { dir: 'left' | 'right' | null; size?: number; color: string }) {
  if (!dir) {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path d="M5 12.5l4.5 4.5L19 7.5" stroke={color} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <G transform={dir === 'left' ? 'translate(24,0) scale(-1,1)' : undefined}>
        <Path d="M5 19V13a5 5 0 0 1 5-5h9" stroke={color} strokeWidth={2.8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <Path d="M15 4l4 4-4 4" stroke={color} strokeWidth={2.8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </G>
    </Svg>
  );
}

export interface GuidanceProps {
  /** error = ما وصلتنا قراءة (خاص بالشريط — مو مرحلة قرب) */
  stage: HuntStage | 'error';
  turn?: 'left' | 'right' | null;
  /** |الفرق| — يتقرّب لأقرب ٥ */
  degrees?: number;
  /** «90°» — اتجاه الهدف للجملة الثانية */
  targetDeg?: number;
  onReset?: () => void;
}

function copy(p: GuidanceProps): { title: string; sub: string } {
  const d = p.degrees === undefined ? undefined : roundDeg(p.degrees);
  const turnTxt = p.turn && d ? (p.turn === 'right' ? `لف يمين ${ltr(`${d}°`)}` : `لف يسار ${ltr(`${d}°`)}`) : undefined;
  const toTarget = p.targetDeg === undefined ? 'حرّك الأنتنا ببطء' : `حرّك الأنتنا ببطء لين تصل اتجاه ${ltr(`${Math.round(p.targetDeg)}°`)}`;
  switch (p.stage) {
    case 'waiting': return { title: 'ننتظر قراءة الراوتر…', sub: 'أول ما توصل القراءة نبدأ' };
    case 'cold': return turnTxt ? { title: turnTxt, sub: toTarget } : { title: 'لف الأنتنا ببطء', sub: 'دورة كاملة عشان نعرف أقوى اتجاه' };
    case 'warm': return { title: turnTxt ?? 'كمّل بشويش', sub: turnTxt ? toTarget : 'الإشارة تتحسّن' };
    case 'hot': return { title: turnTxt ?? 'قربت… ثبّت يدك', sub: turnTxt ? 'قربت… بشويش' : 'نتأكد من القراءة' };
    case 'found': return { title: 'الاتجاه مضبوط', sub: 'هنا أفضل اتجاه، ثبّت الأنتنا عليه' };
    case 'lost': return { title: 'تحرّكت عن الاتجاه', sub: 'ارجع شوي لين يخضرّ السهم' };
    case 'error': return { title: 'ما وصلتنا قراءة', sub: 'تأكد إن الجوال على واي فاي الراوتر' };
  }
}

export function GuidanceBanner(p: GuidanceProps) {
  const c = stageColor(p.stage);
  const { title, sub } = copy(p);
  const glow = p.stage === 'found' || p.stage === 'hot';
  const dir = p.stage === 'found' ? null : p.turn ?? null;
  // بدون اتجاه لف: ✓ للقيناه بس — غيرها أيقونة الحالة (قبل كانت ✓ تطلع لـ«ننتظر» و«ما وصلتنا قراءة»)
  const still: IconName = p.stage === 'error' ? 'wifi' : p.stage === 'waiting' ? 'clock' : p.stage === 'lost' ? 'back' : 'refresh';
  return (
    <View style={[st.card, glow && { borderColor: c, borderTopColor: c }]} accessible accessibilityLiveRegion="polite"
      accessibilityLabel={`${title}. ${sub}`}>
      <RNView style={[st.bubble, { borderColor: c, backgroundColor: glow ? 'rgba(32,217,138,0.12)' : HP.fieldRaised }]}>
        {dir || p.stage === 'found' ? <TurnArrow dir={dir} color={c} /> : <Icon name={still} size={26} color={c} />}
      </RNView>
      <View style={st.texts}>
        <Text style={[st.title, NUM, { color: c }]} maxFontSizeMultiplier={1.3} numberOfLines={2}>{title}</Text>
        <Text style={st.sub} numberOfLines={2}>{sub}</Text>
      </View>
      {p.onReset ? (
        <Pressable onPress={p.onReset} hitSlop={10} accessibilityRole="button" accessibilityLabel="أعد الصيد" style={st.reset}>
          <Icon name="refresh" size={22} color={HP.onFieldSub} />
        </Pressable>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  card: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 12,
    backgroundColor: HP.field, borderRadius: 22, borderWidth: 1.5, borderColor: HP.fieldLine, borderTopColor: HP.fieldEdge,
    paddingVertical: 14, paddingHorizontal: 14, minHeight: 84,
  },
  bubble: { width: 52, height: 52, borderRadius: 26, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  texts: { flex: 1, gap: 3 },
  title: { fontSize: 19, fontWeight: '800', textAlign: 'right' },
  sub: { color: HP.onFieldSub, fontSize: 13, fontWeight: '600', textAlign: 'right' },
  reset: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
