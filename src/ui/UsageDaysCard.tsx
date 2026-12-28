/**
 * «استهلاكك اليومي» — اليوم · آخر ٧ أيام · أعمدة لكل يوم · متوسط اليوم.
 * الأرقام محسوبة من عدّاد الشهر حق الراوتر (src/utils/usageDays.ts) — كل ما قرينا العدّاد أكثر صارت أدق،
 * والمراقبة بالخلفية تخليها دقيقة حتى لو التطبيق مقفول.
 */
import { useCallback, useState } from 'react';
import { View, Text } from '../i18n/rn';
import { useFocusEffect } from 'expo-router';
import { ReactNode } from 'react';
import { View as RNView } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Icon } from './Icon';
import { Glow, Head, Hint, K, PG } from './PageKit';
import { SG } from './SceneKit';
import { ltr } from './deck';
import { isDark } from './theme';
import { FONT } from './fonts';
import { fmtBytes } from '../utils/format';
import { summarize, UsageSummary } from '../utils/usageDays';
import { getUsageLog } from '../store/usageLog';
import { sheet } from '../i18n';

const DAY_AR = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];

const BOX = isDark
  ? { green: ['#0a4a3c', '#06281f', '#1a8a68'], blue: ['#0a3a80', '#071d4c', '#1f6fd0'], violet: ['#3a1a86', '#1a0d4c', '#7a45d8'] }
  : { green: ['#d4f7e2', '#e8fbf0', '#a6e6c3'], blue: ['#d3e8ff', '#e6f2ff', '#a9cffa'], violet: ['#e6d9ff', '#f1eaff', '#cdb4f8'] };
function Box({ tone, icon, value, label }: { tone: keyof typeof BOX; icon: ReactNode; value: string; label: string }) {
  const b = BOX[tone];
  return (
    <LinearGradient colors={[b[0], b[1]]} style={[s.box, { borderColor: b[2] }]}>
      {icon}
      <Text style={s.val} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65}>{value}</Text>
      <Text style={s.lbl} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{label}</Text>
    </LinearGradient>
  );
}
/** سقف المحور: رقم مرتب فوق أعلى يوم (بالجيجا أو الميجا) */
function axis(max: number): { top: number; unit: string; div: number } {
  const div = max >= 1e9 ? 1e9 : 1e6, v = max / div, p = Math.pow(10, Math.floor(Math.log10(Math.max(1, v))));
  const n = [1.2, 1.5, 3, 6, 9, 12].find(x => x * p >= v) ?? 12;
  return { top: Math.max(3, n * p), unit: div === 1e9 ? 'GB' : 'MB', div };
}

/** month = إجمالي عدّاد الشهر من الراوتر (لو قريناه) */
export function UsageDaysCard({ routerId, refresh, month }: { routerId: string; refresh?: unknown; month?: number }) {
  const [sum, setSum] = useState<UsageSummary | null>(null);

  useFocusEffect(useCallback(() => {
    let alive = true;
    getUsageLog(routerId).then(l => { if (alive) setSum(summarize(l, Date.now())); }).catch(() => {});
    return () => { alive = false; };
  }, [routerId, refresh]));

  if (!sum) return null;
  const title = <Head icon={<Icon name="chart" size={19} color="#fff" stroke={2.3} />} title="الاستهلاك اليومي" />;

  if (sum.daysKnown === 0) {
    return <Glow>{title}<Hint center>بدأنا نحسب استهلاكك من الحين — افتح التطبيق بعد شوي وتطلع لك أرقام اليوم والأسبوع.</Hint></Glow>;
  }

  const max = Math.max(1, ...sum.last7.map(d => d.bytes)), ax = axis(max), H = 92;
  return (
    <Glow>
      {title}
      <View style={{ flexDirection: 'row-reverse', gap: 7 }}>
        <Box tone="green" icon={<SG n="calendar" size={22} color={K.green} />} value={fmtBytes(sum.today)} label="اليوم" />
        <Box tone="blue" icon={<PG n="db" size={22} color={K.blue} />} value={fmtBytes(month || sum.week)} label={month ? 'إجمالي الشهر' : 'آخر ٧ أيام'} />
        {sum.avg > 0 && <Box tone="violet" icon={<Icon name="speed" size={22} color={K.violet} />} value={fmtBytes(sum.avg)} label="متوسط اليوم" />}
      </View>

      <RNView style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
        <RNView style={{ height: H + 14, width: 46, justifyContent: 'space-between', marginVertical: -7 }}>
          {[3, 2, 1, 0].map(i => <Text key={i} style={s.ax} numberOfLines={1} maxFontSizeMultiplier={1}>{`${+((ax.top * i) / 3).toFixed(1)} ${ax.unit}`}</Text>)}
        </RNView>
        <RNView style={{ flex: 1 }}>
          <RNView style={{ height: H }}>
            {[0, 1, 2, 3].map(i => <RNView key={i} style={{ position: 'absolute', left: 0, right: 0, top: (H * i) / 3, height: 1, backgroundColor: K.div }} />)}
            <View style={{ flexDirection: 'row-reverse', alignItems: 'flex-end', height: H }}>
              {sum.last7.map(d => (
                <RNView key={d.key} style={{ flex: 1, alignItems: 'center' }} accessibilityLabel={d.known ? fmtBytes(d.bytes) : undefined}>
                  {d.bytes === max && <Text style={s.peak} numberOfLines={1} maxFontSizeMultiplier={1}>{fmtBytes(d.bytes).replace(/\.\d+/, '')}</Text>}
                  <LinearGradient colors={!d.known ? [K.track, K.track] : d.bytes === max ? ['#4fd0ff', '#1565f0'] : isDark ? ['#2f9cff', '#1a4fd8'] : ['#8fbcff', '#6aa2fb']}
                    style={{ width: 22, height: d.known ? Math.max(3, Math.round((d.bytes / ax.div / ax.top) * H)) : 3, borderTopLeftRadius: 6, borderTopRightRadius: 6, opacity: d.est ? 0.55 : 1 }} />
                </RNView>
              ))}
            </View>
          </RNView>
          <View style={{ flexDirection: 'row-reverse', marginTop: 4 }}>
            {sum.last7.map((d, i) => <Text key={d.key} style={[s.day, i === 6 && { color: K.blue }]} numberOfLines={1} maxFontSizeMultiplier={1}>{i === 6 ? 'اليوم' : DAY_AR[new Date(d.key + 'T12:00:00').getDay()]}</Text>)}
          </View>
        </RNView>
      </RNView>

      {!!month && <Hint center>{`آخر ٧ أيام: ${ltr(fmtBytes(sum.week))}`}</Hint>}
      {sum.partial && (
        <Hint center>
          الأرقام تقريبية للأيام الباهتة أو الفاضية (التطبيق ما انفتح وقتها). شغّل «المراقبة بالخلفية» عشان تصير دقيقة.
        </Hint>
      )}
    </Glow>
  );
}

const s = sheet({
  box: { flex: 1, minWidth: 0, alignItems: 'center', paddingVertical: 8, paddingHorizontal: 4, borderRadius: 14, borderWidth: 1.2, gap: 1 },
  val: { color: K.text, fontSize: 17, lineHeight: 24, fontFamily: FONT.numHeavy, includeFontPadding: false },
  lbl: { color: K.sub, fontSize: 11.5, lineHeight: 17, fontWeight: '600' },
  ax: { color: K.sub, fontSize: 9.5, lineHeight: 14, fontFamily: FONT.numSemi, textAlign: 'right' },
  peak: { position: 'absolute', top: -15, width: 60, textAlign: 'center', color: K.text, fontSize: 10, lineHeight: 14, fontFamily: FONT.num },
  day: { flex: 1, textAlign: 'center', color: K.sub, fontSize: 10.5, lineHeight: 16, fontWeight: '600' },
});
