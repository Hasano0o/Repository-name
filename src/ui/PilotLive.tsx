/**
 * بطاقة «شغّالين الحين» في الضبط الشامل (ملاحظة حسن ٢ يناير: العضو يحسب الشاشة واقفة ويطلع وقت التجربة).
 * النسبة · المرحلة · التجربة كم من كم · مرّ كم وباقي كم — والوقت يعدّ كل ثانية حتى والنت مقطوع.
 */
import { useRef } from 'react';
import { View as RNView } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { View, Text } from '../i18n/rn';
import { sheet } from '../i18n';
import { clock, liveProgress, LiveStep, liveTitle, LiveTry } from '../assistant/pilotProgress';
import { Spin, useNow } from './Progress';
import { GlassCard, PK } from './PilotKit';
import { FONT } from './fonts';
import { isDark } from './theme';

const ACC = isDark ? '#4d9dff' : '#1a62f0', TRACK = isDark ? '#1c2b66' : '#d3dff8';

function Ring({ pct, size = 84 }: { pct: number; size?: number }) {
  const r = 42, c = 2 * Math.PI * r;
  return (
    <RNView style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} viewBox="0 0 100 100" style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={50} cy={50} r={r} stroke={TRACK} strokeWidth={9} fill="none" />
        <Circle cx={50} cy={50} r={r} stroke={ACC} strokeWidth={9} strokeLinecap="round" fill="none" strokeDasharray={`${(c * pct) / 100} ${c}`} />
      </Svg>
      <Text style={s.pct} maxFontSizeMultiplier={1}>{`${pct}%`}</Text>
    </RNView>
  );
}

export function PilotLive({ steps, cur, curAt, startedAt, tryNow, title, status, stopping }: {
  steps: LiveStep[]; cur?: string; curAt: number; startedAt: number; tryNow: LiveTry | null;
  /** اسم المرحلة */ title: string; status: string; stopping?: boolean;
}) {
  const now = useNow(true), top = useRef(0);
  const p = liveProgress(steps, cur, curAt, now, tryNow);
  const pct = (top.current = Math.max(top.current, p.pct)); // ما ترجع لورا
  const t = tryNow && tryNow.key === cur ? tryNow : null;
  const late = p.left <= 5;
  return (
    <GlassCard glow={ACC} style={s.card}>
      <View style={s.row} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: pct }}>
        <Ring pct={pct} />
        <View style={s.mid}>
          <View style={s.stage}>
            <Spin size={15} color={ACC} track={TRACK} />
            <Text style={s.stageT} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{stopping ? 'جاري الإيقاف' : `المرحلة ${p.index + 1} من ${p.total} · ${title}`}</Text>
          </View>
          <Text style={s.title} numberOfLines={2} accessibilityLiveRegion="polite">{stopping ? 'نوقف ونرجّع إعدادك…' : liveTitle(status) || 'نجهّز التجربة…'}</Text>
          {!!t && !stopping && (
            <View style={{ gap: 5 }}>
              <View style={s.segs}>
                {Array.from({ length: t.n }, (_, i) => <RNView key={i} style={[s.seg, { backgroundColor: i + 1 < t.i ? ACC : i + 1 === t.i ? ACC + '99' : TRACK }]} />)}
              </View>
              <Text style={s.tryT} numberOfLines={1}>{`التجربة ${t.i} من ${t.n}`}</Text>
            </View>
          )}
        </View>
      </View>
      <View style={s.times}>
        <View style={s.time}><Text style={s.timeL}>مرّ</Text><Text style={s.timeV}>{clock(Math.max(0, (now - startedAt) / 1000))}</Text></View>
        <RNView style={s.div} />
        <View style={s.time}>
          {stopping ? <Text style={s.timeL}>لحظات ونخلص</Text> : late ? <Text style={s.timeL}>قربنا نخلص…</Text>
            : <><Text style={s.timeL}>باقي تقريباً</Text><Text style={s.timeV}>{clock(p.left)}</Text></>}
        </View>
      </View>
      <Text style={s.note}>النت ممكن ينقطع شوي وهذا طبيعي. خلّك هنا لين نخلص.</Text>
    </GlassCard>
  );
}

const s = sheet({
  card: { padding: 13, gap: 10 },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 13 },
  pct: { color: PK.text, fontSize: 21, fontFamily: FONT.num, fontWeight: '700' },
  mid: { flex: 1, minWidth: 0, gap: 4 },
  stage: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  stageT: { color: PK.link, fontSize: 12, lineHeight: 19, fontWeight: '700', textAlign: 'right', flexShrink: 1 },
  title: { color: PK.text, fontSize: 17, lineHeight: 26, fontWeight: '800', textAlign: 'right' },
  segs: { flexDirection: 'row-reverse', gap: 4 },
  seg: { flex: 1, height: 5, borderRadius: 3 },
  tryT: { color: PK.sub, fontSize: 12, lineHeight: 18, fontWeight: '700', textAlign: 'right' },
  times: { flexDirection: 'row-reverse', alignItems: 'center', borderTopWidth: 1, borderColor: PK.line, paddingTop: 9 },
  time: { flex: 1, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 7 },
  div: { width: 1, height: 18, backgroundColor: PK.line },
  timeL: { color: PK.sub, fontSize: 12.5, fontWeight: '700' },
  timeV: { color: PK.text, fontSize: 16, fontFamily: FONT.num, fontWeight: '700' },
  note: { color: PK.muted, fontSize: 11.5, lineHeight: 18, fontWeight: '600', textAlign: 'center' },
});
