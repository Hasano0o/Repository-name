/** قطع «فحص شريحتي» — عرض بس، المنطق في utils/simCheckCore.ts والفحص في app/simcheck.tsx */
import { ActivityIndicator, View as RNView } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { View, Text } from '../i18n/rn';
import { EN_MODE, sheet, tr } from '../i18n';
import type { LatencyResult } from '../utils/latency';
import { fiveLine, GRADE_WORD, GRADE_WORD_F, readyLine, type Grade, type SimSignal, type SimVerdict } from '../utils/simCheckCore';
import { Icon, IconName } from './Icon';
import { ltr } from './deck';
import { Glyph, L, Panel, SigBars } from './LockDeck';
import { NUM, SceneBtn, VIOLET } from './SceneKit';
import { Hue, HUES, MT, RL, StartBtn } from './MergeKit';
import { isDark } from './theme';

const HUE: Record<Grade, Hue> = { good: 'green', mid: 'amber', bad: 'pink', none: 'blue' };
const LINE = isDark ? '#2f56c0' : '#fff';

function GradeCard({ icon, title, grade, word = EN_MODE ? GRADE_WORD : GRADE_WORD_F }: { icon: IconName | 'bars'; title: string; grade: Grade; word?: Record<Grade, string> }) {
  const h = HUES[HUE[grade]];
  return (
    <LinearGradient colors={h.g} style={[s.grade, { borderColor: h.line }]}>
      <RNView style={[s.ic, { backgroundColor: isDark ? h.box : '#ffffffa6' }]}>
        {icon === 'bars' ? <SigBars on={{ good: 4, mid: 2, bad: 1, none: 0 }[grade]} size={23} color={h.fg} /> : <Icon name={icon} size={25} color={h.fg} stroke={2} />}
      </RNView>
      <Text style={s.gradeT} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{title}</Text>
      <Text style={[s.gradeW, { color: h.fg }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{word[grade]}</Text>
    </LinearGradient>
  );
}
export function GradeRow({ v }: { v: SimVerdict }) {
  return (
    <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
      <GradeCard icon="bars" title="الشبكة" grade={v.net} />
      <GradeCard icon="game" title="اللعب" grade={v.game} word={GRADE_WORD} />
      <GradeCard icon="homeplay" title="المقاطع" grade={v.video} />
    </View>
  );
}
export function TipCard({ text }: { text: string }) {
  return <Panel line={LINE} style={s.tip}><Icon name="bulb" size={25} color={isDark ? '#ffd02e' : '#e08600'} stroke={2.1} /><Text style={[MT.strong, { flex: 1 }]}>{RL}{tr(text)}</Text></Panel>;
}
export interface Step { text: string; state: 'wait' | 'run' | 'done' }
export function StartCard({ steps, warn, android, again, onStart, onStop }: { /** شغّال */ steps: Step[] | null; warn?: string; android: boolean; /** فيه نتيجة ← زر الإعادة بس */ again?: boolean; onStart: () => void; onStop: () => void }) {
  return (
    <Panel line={LINE} style={s.card}>
      {!again && <Text style={s.lead}>{steps ? 'نفحص شريحتك...' : 'اقفل الواي فاي وابدأ'}</Text>}
      {steps ? steps.map(x => (
        <View key={x.text} style={s.step}>
          <RNView style={s.dot}>{x.state === 'run' ? <ActivityIndicator size="small" color={VIOLET} /> : <Icon name={x.state === 'done' ? 'check' : 'clock'} size={17} color={x.state === 'done' ? L.green : L.muted} stroke={2.6} />}</RNView>
          <Text style={[MT.strong, x.state === 'wait' && { color: L.muted }]}>{x.text}</Text>
        </View>
      )) : !again && (
        <Text style={MT.body}>{android ? 'عشان نقيس شريحتك مو راوترك. ياخذ حوالي 15 ثانية، ولين 20 ميقا من باقتك.' : 'عشان نقيس شريحتك مو راوترك. ياخذ حوالي 15 ثانية، ولين 20 ميقا من باقتك. آبل ما تعطي قوة الإشارة، فنحكم من السرعة والبنق.'}</Text>
      )}
      {!!warn && <Text style={MT.warn}>{warn}</Text>}
      {steps ? <StartBtn stop text="إيقاف" onPress={onStop} /> : <StartBtn text={again ? 'افحص مرة ثانية' : 'افحص شريحتي'} onPress={onStart} />}
    </Panel>
  );
}
export function ReadyCard({ lat, busy, off, onPress }: { lat?: LatencyResult | null; busy: boolean; off: boolean; onPress: () => void }) {
  const r = readyLine(lat), h = HUES[r.grade === 'none' ? 'violet' : HUE[r.grade]];
  return (
    <Panel line={LINE} style={s.card}>
      <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 11 }}>
        <RNView style={[s.ic, { backgroundColor: h.box }]}><Icon name="game" size={26} color={h.fg} stroke={2} /></RNView>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[s.lead, r.grade !== 'none' && { color: h.fg }]}>{r.title}</Text>
          <Text style={MT.body}>{r.text}</Text>
        </View>
      </View>
      <SceneBtn text="فحص قبل القيم" busy={busy || off} onPress={onPress} height={42} icon={busy ? <ActivityIndicator color="#fff" /> : <Glyph n="pulse" size={20} color="#fff" w={2.2} />} />
    </Panel>
  );
}
function Row({ k, v, num }: { k: string; v: string; num?: boolean }) {
  return <View style={s.row}><Text style={s.rowK}>{k}</Text><Text style={[s.rowV, num && { fontFamily: NUM }]}>{num ? ltr(v) : v}</Text></View>;
}
export function DetailCard({ sig, lat, down, region }: { sig?: SimSignal | null; lat?: LatencyResult | null; down?: number | null; region?: string }) {
  const five = fiveLine(sig);
  return (
    <Panel line={LINE} style={[s.card, { gap: 0 }]}>
      <Text style={s.lead}>التفاصيل</Text>
      {sig?.rsrp !== undefined && <Row k="قوة 4G" v={`${sig.band ? `B${sig.band} · ` : ''}${Math.round(sig.rsrp)} dBm`} num />}
      {!!five && <Row k="5G" v={five} />}
      {sig?.nrRsrp !== undefined && <Row k="قوة 5G" v={`${sig.nrBand ? `n${sig.nrBand} · ` : ''}${Math.round(sig.nrRsrp)} dBm`} num />}
      {!!lat?.samples && <><Row k="البنق" v={`${lat.median} ms`} num /><Row k="التذبذب" v={`${lat.jitter} ms`} num /><Row k="الفقد" v={`${lat.lossPct}%`} num /></>}
      {!!region && !!lat?.samples && <Row k="السيرفر" v={region} />}
      {down != null && <Row k="التحميل" v={`~${Math.round(down)} Mbps`} num />}
    </Panel>
  );
}

const s = sheet({
  card: { gap: 10, borderRadius: 20, padding: 14 },
  lead: { color: L.text, fontSize: 16.5, lineHeight: 27, fontWeight: '800', textAlign: 'right' },
  grade: { flex: 1, minWidth: 0, alignItems: 'center', gap: 4, borderRadius: 18, borderWidth: 1.5, paddingVertical: 12, paddingHorizontal: 5 },
  ic: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  gradeT: { color: L.text, fontSize: 13, lineHeight: 21, fontWeight: '700', textAlign: 'center' },
  gradeW: { fontSize: 16.5, lineHeight: 26, fontWeight: '800', textAlign: 'center' },
  tip: { flexDirection: 'row-reverse', alignItems: 'center', gap: 11, borderRadius: 20, padding: 14 },
  step: { flexDirection: 'row-reverse', alignItems: 'center', gap: 9 },
  dot: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 7, borderTopWidth: 1, borderTopColor: isDark ? '#1f3570' : '#dfe7fa' },
  rowK: { color: L.sub, fontSize: 12.5, lineHeight: 20, fontWeight: '600' },
  rowV: { color: L.text, fontSize: 13, lineHeight: 21, fontWeight: '800', flexShrink: 1, textAlign: 'left' },
});
