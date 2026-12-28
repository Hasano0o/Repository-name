/**
 * حرارة الراوتر — بطاقة في صفحة الراوتر (تطلع بس لو الراوتر يعطي قراءات).
 * تتحدّث كل ٣٠ ثانية وهي ظاهرة. فوق ٧٠° = حار (تنبيه)، فوق ٨٠° = خطر.
 * الحر يخلي الراوتر يخفّض السرعة لحاله أو يطيّح 5G أو يعيد التشغيل — وكثير يحسبونها مشكلة برج.
 */
import { useCallback, useRef, useState } from 'react';
import { View, Text } from '../i18n/rn';
import { useFocusEffect } from 'expo-router';
import { useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SavedRouter } from '../store/routers';
import { withSession } from '../store/sessions';
import type { DeviceTemp, BatteryInfo } from '../drivers/types';
import { isDark } from './theme';
import { FONT, fitW } from './fonts';
import { HeatIcon, NeonCard, Thermo, TickDot } from './HomeArt';
import { EN_MODE, sheet } from '../i18n';
import { noteWidgetTemp } from '../services/widget';

type Lv = 'ok' | 'warm' | 'hot' | 'danger';
const lvOf = (c: number): Lv => (c >= 80 ? 'danger' : c >= 70 ? 'hot' : c >= 58 ? 'warm' : 'ok');
const COL: Record<Lv, string> = { ok: '#12b76a', warm: '#f59e0b', hot: '#f97316', danger: '#e5484d' };
/** لون الرقم — أغمق بالنهاري عشان ينقرأ على الأبيض */
const INK: Record<Lv, string> = isDark ? { ok: '#1fe08f', warm: '#ffc247', hot: '#ff9a4d', danger: '#ff7a80' } : { ok: '#07834a', warm: '#a35c00', hot: '#c24a00', danger: '#c81e2d' };
const SOFT: Record<Lv, string> = isDark
  ? { ok: '#0d6b38', warm: '#7a4c08', hot: '#8a3f0c', danger: '#8a1f2b' }
  : { ok: '#dcf7e8', warm: '#fff0d0', hot: '#ffe6d3', danger: '#ffe3e5' };
const WORD: Record<Lv, string> = { ok: 'طبيعي', warm: 'دافي', hot: 'حار', danger: 'حار جداً' };

/** لون البطارية: أحمر ≤١٥ · برتقالي ≤٣٠ (إلا لو يشحن) · أخضر */
const batCol = (b: BatteryInfo) => (b.charging || b.plugged ? INK.ok : b.percent <= 15 ? INK.danger : b.percent <= 30 ? INK.warm : INK.ok);

export function TempCard({ r, tint }: { r: SavedRouter; tint?: string }) {
  const [list, setList] = useState<DeviceTemp[] | null>(null);
  // البطارية (راوترات البطارية مثل ZTE MU5252) — تنعرض في نفس البطاقة
  const [bat, setBat] = useState<BatteryInfo | null>(null);
  const alive = useRef(true);

  useFocusEffect(useCallback(() => {
    alive.current = true;
    const load = () => withSession(r, async d => (d.getTemps ? d.getTemps() : []))
      .catch(() => [] as DeviceTemp[])
      .then(l => { if (l.length) noteWidgetTemp(r.id, Math.max(...l.map(x => x.c))); if (alive.current) setList(l); });
    const loadBat = () => withSession(r, async d => (d.getBattery ? d.getBattery() : null))
      .catch(() => null)
      .then(b => { if (alive.current) setBat(b); });
    load();
    loadBat();
    const t = setInterval(() => { load(); loadBat(); }, 30_000);
    return () => { alive.current = false; clearInterval(t); };
  }, [r]));

  if ((!list || list.length === 0) && !bat) return null;
  return <TempView temps={list ?? []} bat={bat} tint={tint} />;
}

/** المسمى القصير في الخانة الضيقة — «داخل الجهاز» ما تكفيها */
const short = (l: string) => (l === 'داخل الجهاز' ? 'الداخل' : l);

/** الشكل (تصميم حسن ٢٨ ديسمبر) */
export function TempView({ temps, bat, tint }: { temps: DeviceTemp[]; bat: BatteryInfo | null; tint?: string }) {
  const { width, fontScale } = useWindowDimensions();
  // الضيّق أو الكلام الأطول (إنجليزي · بطارية · خط كبير) ← القراءات سطر لحالها عشان ما تنقص الكلمات
  const shown = temps.slice(0, bat ? 2 : 3);
  const two = width < 372 || EN_MODE || !!bat || fontScale > 1.1 || shown.some(t => short(t.label).length > 6);
  const max = temps.length ? Math.max(...temps.map(x => x.c)) : 0;
  const lv = lvOf(max);
  const tip = lv === 'danger' ? 'الراوتر حار جداً — بعّده عن الشمس والأجهزة الحارة، وخلّ حوله تهوية' : 'حار شوي — ممكن يخفّض السرعة لحاله. بعّده عن الشمس المباشرة';
  const pill = temps.length > 0 && (
    <View style={[s.pill, { backgroundColor: SOFT[lv], borderColor: COL[lv] }]}>
      <TickDot color={isDark ? SOFT[lv] : INK[lv]} bang={lv === 'hot' || lv === 'danger'} />
      <Text style={[s.word, { color: isDark ? '#ffffff' : INK[lv], minWidth: fitW(WORD[lv], 11.5) }]} numberOfLines={1} maxFontSizeMultiplier={1.15}>{WORD[lv]}</Text>
    </View>
  );
  const cells = (
    <View style={[s.vals, !two && { flex: 1 }]}>
      {shown.map(t => (
        <View key={t.key} style={s.cell}>
          <Text style={[s.val, { color: INK[lvOf(t.c)] }]} maxFontSizeMultiplier={1.15}>{t.c}°</Text>
          <View style={s.lblRow}><HeatIcon label={t.label} /><Text style={[s.lbl, two ? { minWidth: fitW(short(t.label), 11) } : { fontSize: 10 }]} numberOfLines={1} maxFontSizeMultiplier={1.1}>{short(t.label)}</Text></View>
        </View>
      ))}
      {bat && (
        <View style={s.cell}>
          <Text style={[s.val, { color: batCol(bat) }]} maxFontSizeMultiplier={1.15}>{'\u2066' + bat.percent + '%\u2069'}</Text>
          <Text style={[s.lbl, { alignSelf: 'stretch', textAlign: 'center' }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1}>{bat.charging ? '⚡ يشحن' : bat.plugged ? '🔌 على الكهرباء' : '🔋 البطارية'}</Text>
        </View>
      )}
    </View>
  );
  return (
    <NeonCard glow="#ff7a2e" tint={tint} style={s.card}
      edge={isDark ? ['#e0603c', '#ff8a3c', '#ffc05a'] : ['#ffb59a', '#ffa45e', '#ffcf85']}
      panel={isDark ? ['#2e1420', '#170d20', '#33190f'] : ['#fffdfb', '#fff6ee', '#ffebdc']}>
      <View style={s.row}>
        <LinearGradient colors={['#ff6a55', '#e11d2e']} start={{ x: 0, y: 0 }} end={{ x: 0.4, y: 1 }} style={s.icon}><Thermo /></LinearGradient>
        <View style={two ? s.headWide : s.headTxt}>
          <Text style={[s.title, two && { flex: 1 }]} numberOfLines={1} maxFontSizeMultiplier={1.15}>{bat ? 'الحرارة والبطارية' : 'حرارة الراوتر'}</Text>
          {pill}
        </View>
        {!two && cells}
      </View>
      {two && cells}
      {(lv === 'hot' || lv === 'danger') && <Text style={[s.tip, { color: isDark ? '#ffd9c2' : INK[lv], backgroundColor: SOFT[lv] }]}>{tip}</Text>}
    </NeonCard>
  );
}

const s = sheet({
  card: { paddingVertical: 11, paddingHorizontal: 11, gap: 9 },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 9 },
  icon: { width: 40, height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#ff9a88' },
  // النص ياخذ عرض مكانه كامل: أندرويد يقيس العربي العريض أقصر من رسمه، فكانت الكلمة الثانية تختفي («حرارة»)
  headTxt: { width: 86, gap: 4 },
  headWide: { flex: 1, minWidth: 0, flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  title: { color: isDark ? '#ffffff' : '#3a1408', fontSize: 14, lineHeight: 23, fontWeight: '800', textAlign: 'right' },
  pill: { alignSelf: 'flex-end', flexDirection: 'row-reverse', alignItems: 'center', gap: 5, borderRadius: 12, borderWidth: 1, height: 25, paddingHorizontal: 8 },
  word: { fontSize: 11.5, lineHeight: 19, fontWeight: '700', textAlign: 'center' },
  vals: { flexDirection: 'row-reverse', gap: 5 },
  cell: { flex: 1, minWidth: 0, alignItems: 'center', backgroundColor: isDark ? '#1b1c3f' : '#ffffff', borderRadius: 13, borderWidth: 1, borderColor: isDark ? '#3c3f70' : '#f3d5c2', paddingVertical: 6, gap: 2 },
  val: { fontSize: 18, lineHeight: 23, fontFamily: FONT.numHeavy, includeFontPadding: false },
  lblRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 3 },
  lbl: { color: isDark ? '#dfe3f7' : '#4a3a4a', fontSize: 11, lineHeight: 18, fontWeight: '600', textAlign: 'center' },
  tip: { fontSize: 11.5, lineHeight: 19, fontWeight: '700', textAlign: 'right', borderRadius: 11, paddingHorizontal: 10, paddingVertical: 6, overflow: 'hidden' },
});
