/**
 * اختبار السرعة — تصميم حسن ٢٨ ديسمبر ٢٠٢٦ (ليلي ونهاري): عدّاد بإبرة يتحرك مباشرة + كل القياسات:
 * التنزيل، الرفع، البنق، التذبذب، البنق وقت التحميل، الخادم والشركة، ووش يكفي له اتصالك، وسجل آخر النتايج.
 */
import { useCallback, useEffect, useRef, useState, ReactNode } from 'react';
import { Animated, Easing, Image, Linking, useWindowDimensions, View as RNView } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { View, Text, Pressable } from '../../src/i18n/rn';
import { router, Href, useLocalSearchParams } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Path, Circle, Line, Defs, LinearGradient as SvgGrad, Stop, Text as SvgText } from 'react-native-svg';
import { noteSpeed, speedLog, SpeedPast } from '../../src/store/speedPast';
import { runSpeedTest, SpeedResult, SpeedProgress, SpeedPhase, ratingsFor } from '../../src/utils/speedtest';
import { getRouter } from '../../src/store/routers';
import { withSession, isRouterBusy } from '../../src/store/sessions';
import { noteCarriers } from '../../src/services/caWake';
import { realScc } from '../../src/utils/caView';
import { bandLabel } from '../../src/utils/bands';
import type { Carrier } from '../../src/drivers/types';
import { reportSpeed } from '../../src/services/community';
import { selfLanIp } from '../../src/services/selfIp';
import { sameLan } from '../../src/utils/gameNet';
import { Icon, IconName } from '../../src/ui/Icon';
import { isDark } from '../../src/ui/theme';
import { FONT } from '../../src/ui/fonts';
import { OperatorBadge } from '../../src/ui/OperatorBadge';
import { InfoDot } from '../../src/ui/PilotKit';
import { L, Panel, SigBars } from '../../src/ui/LockDeck';
import { NUM, OrangeCloud, SceneBtn, ScenePage, SG, SGlyph, VIOLET, VLine, Warn } from '../../src/ui/SceneKit';
import { LOCALE, sheet, tr } from '../../src/i18n';

const DOWN = '#2f6bff';
const DOWN2 = '#22c3e6';
const UP = '#7c5cff';
const UP2 = '#c084fc';
const RED = isDark ? '#ff7a8a' : '#c62a3a';
const PAD = isDark ? require('../../assets/images/speed-pad-dark.webp') : require('../../assets/images/speed-pad-light.webp');

// ═══ العدّاد: ٢٤٠ درجة، تدريج غير خطي (السرعات الصغيرة تاخذ مساحة أكبر) ═══
const TICKS = [0, 5, 10, 50, 100, 250, 500, 750, 1000];
const SIZE = 236;
const CX = SIZE / 2;
const CY = SIZE / 2 + 8;
const RAD = 101;
const START = 150; // درجة (من اليمين باتجاه عقارب الساعة)
const SWEEP = 240;
/** طول الإبرة — أقصر من الأرقام عشان ما تغطيها */
const NEEDLE = RAD - 50;

/** السرعة ← ٠..١ على طول القوس */
function frac(v: number): number {
  if (v <= 0) return 0;
  const last = TICKS.length - 1;
  if (v >= TICKS[last]) return 1;
  for (let i = 1; i <= last; i++) {
    if (v <= TICKS[i]) {
      const a = TICKS[i - 1], b = TICKS[i];
      return (i - 1 + (v - a) / (b - a)) / last;
    }
  }
  return 1;
}
const rad = (deg: number) => (deg * Math.PI) / 180;
const pt = (deg: number, r: number) => ({ x: CX + r * Math.cos(rad(deg)), y: CY + r * Math.sin(rad(deg)) });
function arc(f0: number, f1: number, r = RAD): string {
  const a0 = START + SWEEP * f0;
  const a1 = START + SWEEP * Math.max(f0 + 0.0001, f1);
  const p0 = pt(a0, r), p1 = pt(a1, r);
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M ${p0.x} ${p0.y} A ${r} ${r} 0 ${large} 1 ${p1.x} ${p1.y}`;
}
const fmtMbps = (v?: number) => (v === undefined ? '—' : v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2));
const tickLabel = (t: number) => (t >= 1000 ? '1k' : String(t));

const PHASE_TXT: Record<SpeedPhase, string> = {
  meta: 'نجهّز…', ping: 'نقيس البنق…', download: 'التنزيل', upload: 'الرفع', done: 'خلص ✓',
};

function Gauge({ value, phase }: { value: number; phase: SpeedPhase | 'idle' }) {
  const isUp = phase === 'upload';
  const needle = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(needle, { toValue: frac(value), duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [value, needle]);
  const rotate = needle.interpolate({ inputRange: [0, 1], outputRange: [`${START + 90}deg`, `${START + SWEEP + 90}deg`] });
  const f = frac(value);
  const c1 = isUp ? UP : DOWN;
  const c2 = isUp ? UP2 : DOWN2;

  return (
    <RNView style={{ width: SIZE, height: SIZE - 30, alignItems: 'center' }}>
      <Svg width={SIZE} height={SIZE - 30}>
        <Defs>
          <SvgGrad id="g" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={isDark ? '#16b8ff' : '#0a6cf0'} /><Stop offset="0.45" stopColor={isDark ? '#2f6bff' : '#3a3fe0'} />
            <Stop offset="0.75" stopColor={isDark ? '#c05cff' : '#b04cff'} /><Stop offset="1" stopColor={isDark ? '#8a35f0' : '#4a2be8'} />
          </SvgGrad>
          <SvgGrad id="f" x1="0" y1="1" x2="1" y2="0"><Stop offset="0" stopColor="#3fe0ff" /><Stop offset="1" stopColor={isUp ? '#f0b0ff' : '#8ff0ff'} /></SvgGrad>
        </Defs>
        <Circle cx={CX} cy={CY} r={RAD - 4} fill={isDark ? '#040b2f' : '#e4edff'} />
        <Path d={arc(0, 1)} stroke={isDark ? '#7fc8ff' : '#ffffff'} strokeWidth={20} fill="none" strokeLinecap="round" opacity={isDark ? 0.55 : 1} />
        <Path d={arc(0, 1)} stroke="url(#g)" strokeWidth={17} fill="none" strokeLinecap="round" />
        {f > 0.002 && <Path d={arc(0, f)} stroke="url(#f)" strokeWidth={9} fill="none" strokeLinecap="round" opacity={0.8} />}
        {TICKS.map((t, i) => {
          const deg = START + (SWEEP * i) / (TICKS.length - 1);
          const p = pt(deg, RAD - 32);
          const a = pt(deg, RAD - 14), b = pt(deg, RAD - 19);
          return (
            <G2 key={t}>
              <Line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={isDark ? '#cfe0ff' : '#5a4fc0'} strokeWidth={1.8} />
              <SvgText x={p.x} y={p.y + 4} fontSize={11} fontFamily={FONT.num} fill={L.text} textAnchor="middle">{tickLabel(t)}</SvgText>
            </G2>
          );
        })}
      </Svg>
      {/* الإبرة: طبقة تدور حول مركز القوس */}
      <Animated.View pointerEvents="none" style={{ position: 'absolute', left: CX - 6, top: CY - NEEDLE, width: 12, height: NEEDLE * 2, transform: [{ rotate }] }}>
        <Svg width={12} height={NEEDLE} viewBox={`0 0 12 ${NEEDLE}`}><Path d={`M6 0L9.500 ${NEEDLE}H2.500z`} fill={isDark ? '#ff8af0' : '#4a2bd0'} /></Svg>
      </Animated.View>
      <RNView pointerEvents="none" style={{ position: 'absolute', left: CX - 10, top: CY - 10, width: 20, height: 20, borderRadius: 10, borderWidth: isDark ? 2.5 : 5, borderColor: isDark ? '#5fb8ff' : '#141a78', backgroundColor: isDark ? '#101a6a' : '#4aa8ff' }} />
    </RNView>
  );
}
/** الموجتين يمين ويسار العدّاد */
function Waves({ w }: { w: number }) {
  const y = 84;
  return (
    <Svg width={w} height={SIZE - 30} style={{ position: 'absolute', top: 0 }}>
      <Path d={`M0 ${y}C${w * 0.1} ${y - 50} ${w * 0.2} ${y + 40} ${w / 2} ${y + 40}V${y + 70}C${w * 0.2} ${y + 80} ${w * 0.1} ${y + 20} 0 ${y + 60}z`} fill="#1f8fff" opacity={isDark ? 0.28 : 0.16} />
      <Path d={`M${w} ${y - 6}C${w * 0.9} ${y - 40} ${w * 0.82} ${y + 50} ${w / 2} ${y + 44}V${y + 74}C${w * 0.82} ${y + 84} ${w * 0.9} ${y + 20} ${w} ${y + 52}z`} fill="#a04cff" opacity={isDark ? 0.3 : 0.14} />
      {isDark && <Path d={`M0 ${y}C${w * 0.1} ${y - 50} ${w * 0.2} ${y + 40} ${w / 2} ${y + 40}`} stroke="#3fb0ff" strokeWidth={1.4} fill="none" opacity={0.8} />}
      {isDark && <Path d={`M${w} ${y - 6}C${w * 0.9} ${y - 40} ${w * 0.82} ${y + 50} ${w / 2} ${y + 44}`} stroke="#c87aff" strokeWidth={1.4} fill="none" opacity={0.8} />}
    </Svg>
  );
}
// react-native-svg G بدون استيراد إضافي للأنواع
const G2 = ({ children }: { children: ReactNode }) => <>{children}</>;

function Box({ up, label, value, active }: { up?: boolean; label: string; value?: number; active: boolean }) {
  const g: [string, string, string] = up
    ? isDark ? ['#8a35e0', '#3a1280', '#5a20b8'] : ['#8a4bf5', '#4a22b8', '#6a35d8']
    : isDark ? ['#0a5ae0', '#04247a', '#0a46b8'] : ['#1a86ff', '#0438b0', '#0a56d8'];
  return (
    <LinearGradient colors={g} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[s.box, { borderColor: active ? '#ffffff' : up ? (isDark ? '#d07aff' : '#e4d8ff') : isDark ? '#35c0ff' : '#cfe6ff' }]}>
      <View style={{ flex: 1.5, minWidth: 0, alignItems: 'center' }}>
        <View style={s.boxHead}>
          <Icon name={up ? 'up' : 'down'} size={15} color="#fff" stroke={2.8} />
          <Text style={s.boxLabel}>{label}</Text>
        </View>
        <Text style={s.boxValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{fmtMbps(value)}</Text>
        <Text style={s.boxUnit}>Mbps</Text>
      </View>
      <SG n={up ? 'cloudUp' : 'cloudDown'} size={40} w={1.5} color={up ? '#f0d8ff' : '#c8ecff'} />
    </LinearGradient>
  );
}

function Mini({ icon, label, value, color }: { icon: ReactNode; label: string; value?: number; color: string }) {
  return (
    <View style={s.mini}>
      <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 5 }}>
        {icon}
        <Text style={s.miniLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{label}</Text>
      </View>
      <Text style={[s.miniValue, { color: value === undefined ? L.muted : color }]}>
        {value === undefined ? '—' : Math.round(value)}<Text style={s.miniUnit}> ms</Text>
      </Text>
    </View>
  );
}
function SideBtn({ n, icon, text, on, onPress }: { n?: SGlyph; icon?: IconName; text: string; on?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ expanded: !!on }} style={({ pressed }) => [pressed && { opacity: 0.8 }]}>
      <Panel line={on ? L.on : undefined} style={s.side}>
        {n ? <SG n={n} size={21} color={VIOLET} w={2} /> : <Icon name={icon!} size={21} color={VIOLET} stroke={2} />}
        <Text style={s.sideT} numberOfLines={1}>{text}</Text>
      </Panel>
    </Pressable>
  );
}

const RATING_ICON: Record<string, IconName> = { browse: 'globe', video: 'tv', game: 'game', call: 'call' };
const dotColor = (score: number) => (score >= 3 ? (isDark ? '#35e06a' : '#0a9a3c') : score >= 2 ? '#f79009' : '#f0386a');

export default function SpeedScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [running, setRunning] = useState(false);
  const [prog, setProg] = useState<SpeedProgress | null>(null);
  const [res, setRes] = useState<SpeedResult | null>(null);
  const [err, setErr] = useState('');
  const [op, setOp] = useState<string | undefined>();
  /** الترددات اللي شغّلها البرج وقت القياس */
  const [ca, setCa] = useState<Carrier[] | null>(null);
  /** سجل آخر النتايج (يفتح من زر «السجل») */
  const [log, setLog] = useState<SpeedPast[] | null>(null);
  const { width } = useWindowDimensions();
  const alive = useRef(true);
  const cancel = useRef(false);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; cancel.current = true; };
  }, []);

  // الشركة من الراوتر نفسه (أدق من عنوان الآي بي) — قراءة فقط، ولو فشلت عادي
  useEffect(() => {
    if (!id) return;
    getRouter(id).then(r => r && withSession(r, async d => (d.getNetworkInfo ? d.getNetworkInfo() : null), false))
      .then(n => { if (alive.current && n?.operator) setOp(n.operator); })
      .catch(() => {});
  }, [id]);

  /** «أفضل شركة في منطقتك»: النتيجة تنضاف لمقارنة الشركات — بموافقة المشاركة، وبس لو الجوال على شبكة الراوتر */
  const contribute = async (r: SpeedResult) => {
    try {
      const rt = id ? await getRouter(id) : null;
      if (!rt || rt.host === 'demo' || rt.host === 'device') return;
      if (sameLan(await selfLanIp(rt.host), rt.host) === false) return; // الاختبار مشى على شريحة الجوال
      const [net, sig] = await withSession(rt, d => Promise.all([
        d.getNetworkInfo ? d.getNetworkInfo().catch(() => null) : Promise.resolve(null),
        d.getSignal ? d.getSignal().catch(() => null) : Promise.resolve(null),
      ]), false);
      const nr = !!sig && (sig.nrRsrp !== undefined || !!sig.nrActiveFromStatus);
      await reportSpeed({ operator: net?.operator ?? '', down: r.downloadMbps, up: r.uploadMbps, ping: r.pingMs, loaded: r.loadedPingMs, nr });
    } catch {}
  };

  /** وقت التنزيل البرج يصحّي الثانوي ← أنسب وقت نقرا فيه أرقامه. قراءة بس، مرتين، وبس لو الجوال على واي فاي الراوتر */
  const readCa = async () => {
    try {
      const rt = id ? await getRouter(id) : null;
      if (!rt || rt.host === 'demo' || rt.host === 'device' || sameLan(await selfLanIp(rt.host), rt.host) === false) return;
      let best: Carrier[] = [];
      for (const w of [1500, 2000]) {
        await new Promise(r => setTimeout(r, w));
        if (cancel.current || !alive.current || isRouterBusy(rt)) return;
        const l = await withSession(rt, async d => (d.getCarriers ? d.getCarriers() : []), false).catch(() => [] as Carrier[]);
        if (l.length && (!best.length || realScc(l).length > realScc(best).length)) best = l;
      }
      if (!best.length) return;
      noteCarriers(rt.id, best);
      if (alive.current) setCa(best);
    } catch {}
  };

  const run = useCallback(async () => {
    if (running) return;
    cancel.current = false;
    let asked = false;
    setCa(null);
    setRunning(true); setErr(''); setRes(null); setProg({ phase: 'meta' });
    try {
      const r = await runSpeedTest(p => { if (p.phase === 'download' && !asked) { asked = true; readCa(); } if (alive.current) setProg(p); }, () => cancel.current || !alive.current);
      if (alive.current) setRes(r);
      // آخر نتيجة لكل راوتر (صفحة الفايبر تعرضها — الراوتر ما يعطي السرعة لحظياً)
      if (id) noteSpeed(id, r.downloadMbps, { up: r.uploadMbps, ping: Math.round(r.pingMs) }).then(async () => { const l = await speedLog(id); if (alive.current) setLog(p => (p ? l : p)); }).catch(() => {});
      if (id) AsyncStorage.setItem(`bandly.lastSpeed.${id}`, JSON.stringify({ down: r.downloadMbps, up: r.uploadMbps, ping: Math.round(r.pingMs), at: Date.now() })).catch(() => {});
      contribute(r);
    } catch (e: any) {
      if (alive.current) setErr(e?.message ?? 'فشل الاختبار');
    } finally {
      if (alive.current) setRunning(false);
    }
  }, [running, id]);

  // يبدأ لحاله أول ما تنفتح الشاشة (سواء من الأدوات أو من المساعد ?auto=1)
  const first = useRef(false);
  useEffect(() => { if (!first.current) { first.current = true; run(); } }, [run]);

  const phase: SpeedPhase | 'idle' = prog?.phase ?? 'idle';
  const live = phase === 'download' || phase === 'upload' ? prog?.mbps ?? 0 : res ? res.downloadMbps : 0;
  const down = res?.downloadMbps ?? (phase === 'upload' || phase === 'done' ? prog?.downloadMbps : phase === 'download' ? prog?.mbps : undefined);
  const up = res?.uploadMbps ?? (phase === 'upload' ? prog?.mbps : undefined);
  const ping = res?.pingMs ?? prog?.pingMs;
  const jitter = res?.jitterMs ?? prog?.jitterMs;
  const loaded = res?.loadedPingMs ?? prog?.loadedPingMs;
  const server = res?.server ?? prog?.server;
  const isp = op ?? res?.isp ?? prog?.isp;
  const ratings = res ? ratingsFor(res) : null;
  const bloat = res?.loadedPingMs !== undefined && res.loadedPingMs - res.pingMs > 60;

  const scan = phase === 'idle' || phase === 'meta' || phase === 'ping';
  const toggleLog = async () => { if (log) setLog(null); else if (id) { const l = await speedLog(id); if (alive.current) setLog(l); } };
  /** جوال ضيّق: البطاقتين فوق بعض */
  const stack = width < 370 && !!ca && !!res;
  const guest = id === 'guest';

  return (
    <ScenePage art="speed" title="اختبار السرعة" sub="قياس سرعة الإنترنت وجودة الاتصال" icon={<Icon name="speed" size={25} color="#5fd8ff" stroke={2.2} />}>
      {/* ═══ التنزيل والرفع ═══ */}
      <View style={{ flexDirection: 'row-reverse', gap: 9 }}>
        <Box label="تنزيل" value={down} active={phase === 'download'} />
        <Box up label="رفع" value={up} active={phase === 'upload'} />
      </View>

      {/* ═══ البنق والتذبذب والبنق تحت الضغط ═══ */}
      <Panel style={s.minis}>
        <Mini icon={<Icon name="wifi" size={18} color={VIOLET} stroke={2.3} />} label="البنق" value={ping} color={isDark ? '#35e06a' : '#0a9a3c'} />
        <VLine />
        <Mini icon={<SG n="swap" size={17} color={VIOLET} w={2.1} />} label="التذبذب" value={jitter} color={isDark ? '#ffb02e' : '#e07800'} />
        <VLine />
        <Mini icon={<SG n="hourglass" size={17} color={VIOLET} w={2} />} label="البنق وقت التحميل" value={loaded} color={isDark ? '#ff5a92' : '#d81560'} />
      </Panel>

      {/* ═══ العدّاد ═══ */}
      <RNView style={{ alignItems: 'center', marginHorizontal: -11 }}>
        <Waves w={Math.min(width, 640)} />
        <RNView>
          <Gauge value={live} phase={phase} />
          <RNView style={s.center} pointerEvents="none">
            <Text style={[s.big, scan && { color: L.muted }]} maxFontSizeMultiplier={1}>{scan ? '—' : fmtMbps(live)}</Text>
            <View style={s.unitPill}>
              {(phase === 'download' || phase === 'upload') && <Icon name={phase === 'upload' ? 'up' : 'down'} size={12} color={s.unitT.color as string} stroke={2.8} />}
              <Text style={s.unitT} maxFontSizeMultiplier={1}>{running ? PHASE_TXT[phase as SpeedPhase] ?? '' : res ? 'Mbps · تنزيل' : 'Mbps'}</Text>
            </View>
          </RNView>
        </RNView>
      </RNView>

      {/* ═══ وش يكفي له اتصالك ═══ */}
      {ratings && (
        <Panel style={[s.minis, { paddingVertical: 9 }]}>
          {ratings.map((r, i) => (
            <G2 key={r.key}>
              {i > 0 && <VLine h={40} />}
              <View style={s.rating}>
                <Icon name={RATING_ICON[r.key]} size={22} color={dotColor(r.score)} stroke={2.2} />
                <Text style={s.ratingLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{r.label}</Text>
                <View style={{ flexDirection: 'row-reverse', gap: 3 }}>
                  {[0, 1, 2, 3, 4].map(k => <RNView key={k} style={[s.dot, { backgroundColor: k < r.score ? dotColor(r.score) : isDark ? '#5a6488' : '#a9b4d3' }]} />)}
                </View>
              </View>
            </G2>
          ))}
        </Panel>
      )}

      {bloat && (
        <Pressable disabled={guest} onPress={() => router.push(`/ping/${id}` as Href)} accessibilityRole="button" style={({ pressed }) => [pressed && { opacity: 0.85 }]}>
          <Panel line={isDark ? '#d45ce8' : '#fff'} colors={isDark ? ['#2a1050', '#3a1478'] : ['#ffe2d6', '#ffe9e0']} style={s.bloat}>
            <RNView style={{ alignSelf: 'flex-start' }}><Warn size={25} /></RNView>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.bloatT}>{`البنق يرتفع وقت التحميل من ${res!.pingMs} إلى ${res!.loadedPingMs}ms`}</Text>
              <Text style={s.body}>هذا سبب اللاق لما أحد بالبيت يحمّل. جرّب «مُحسّن الألعاب» أو «كاشف اللاق».</Text>
            </View>
            <Image source={PAD} style={{ width: 70, height: 45 }} resizeMode="contain" />
          </Panel>
        </Pressable>
      )}

      {!!err && (
        <Panel line={RED} style={{ gap: 3 }}>
          <Text style={[s.cardT, { color: RED }]}>تعذّر إكمال الاختبار</Text>
          <Text style={s.body}>{err}</Text>
        </Panel>
      )}

      {(!!res || !!ca) && (
        <View style={{ flexDirection: stack ? 'column' : 'row-reverse', gap: 9 }}>
          {/* ليش يختلف عن Speedtest؟ — أكثر شكوى من الأعضاء (١٩ نوفمبر) */}
          {!!res && (
            <Panel line={isDark ? '#1f86e8' : '#fff'} colors={isDark ? ['#0a2f8a', '#071a5a'] : ['#c4d9ff', '#dbe7ff']} style={[s.half, !stack && { flex: 1 }]}>
              <View style={s.halfHead}><InfoDot /><Text style={s.halfT} numberOfLines={2}>ليش يختلف عن Speedtest؟</Text></View>
              <Text style={s.body}>القياس هنا على Cloudflare برا شبكة شركتك، مثل التحميل والألعاب. Speedtest يختار غالباً سيرفر داخل شبكتها، فرقمه أعلى عادةً. الاثنين صح.</Text>
              <Pressable onPress={openOokla} accessibilityRole="button" hitSlop={6} style={({ pressed }) => [pressed && { opacity: 0.7 }]}><Text style={s.link}>قارن مع Speedtest ‹</Text></Pressable>
            </Panel>
          )}
          {!!ca && (
            <Panel line={isDark ? '#7a45e0' : '#fff'} colors={isDark ? ['#2a1470', '#14104a'] : ['#d9c4ff', '#ece2ff']} style={[s.half, !stack && { flex: 1 }]}>
              <View style={s.halfHead}><SigBars on={4} size={18} color={VIOLET} /><Text style={s.halfT} numberOfLines={2}>الترددات وقت القياس</Text></View>
              {ca.map((c, i) => (
                <View key={i} style={s.caRow}>
                  <Text style={s.caK}>{c.role === 'PCC' ? 'أساسي' : 'ثانوي'}</Text>
                  <Text style={s.caV} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65}>{`\u2066${[bandLabel(c.tech, c.band), c.rsrp !== undefined ? `RSRP ${c.rsrp}` : '', c.sinr !== undefined ? `SINR ${Math.round(c.sinr)}` : ''].filter(Boolean).join(' · ')}\u2069`}</Text>
                </View>
              ))}
              {!realScc(ca).length && <Text style={s.body}>ما اشتغل تردد ثانوي حتى مع التحميل. البرج هو اللي يشغّل الدمج، فغالباً ما يدمج تردداتك المختارة الحين.</Text>}
            </Panel>
          )}
        </View>
      )}

      {/* ═══ الخادم والشركة ═══ */}
      <Panel style={s.minis}>
        <View style={s.metaItem}>
          {isp ? <OperatorBadge name={isp} small noEvent fixed /> : <Icon name="tower" size={20} color={VIOLET} />}
          <View style={{ flexShrink: 1, minWidth: 0 }}>
            <Text style={s.metaTop} numberOfLines={1}>{isp ?? 'شركتك'}</Text>
            <Text style={s.metaSub}>الشبكة</Text>
          </View>
        </View>
        <VLine h={30} />
        <View style={s.metaItem}>
          <View style={{ flexShrink: 1, minWidth: 0 }}>
            <Text style={s.metaTop} numberOfLines={1}>{server ? `Cloudflare · ${server}` : 'Cloudflare'}</Text>
            <Text style={s.metaSub}>خادم القياس</Text>
          </View>
          <OrangeCloud size={width < 370 ? 25 : 32} />
        </View>
      </Panel>

      <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}>
        <SideBtn n="history" text="السجل" on={!!log} onPress={toggleLog} />
        <SceneBtn flex height={50} text={running ? 'وقّف الاختبار' : res || err ? 'أعد الاختبار' : 'ابدأ الاختبار'} onPress={() => { if (running) cancel.current = true; else run(); }}
          colors={running ? ['#ff5a6a', '#c81e3a'] : undefined} icon={running ? <Icon name="power" size={20} color="#fff" stroke={2.4} /> : <SG n="play" size={22} color="#fff" w={2.2} />} />
        <SideBtn icon="settings" text="الإعدادات" onPress={() => router.push('/settings' as Href)} />
      </View>

      {!!log && (
        <Panel style={{ gap: 6 }}>
          <Text style={s.cardT}>آخر الاختبارات</Text>
          {!log.length && <Text style={s.body}>ما فيه نتايج محفوظة للحين.</Text>}
          {log.slice(0, 10).map(x => (
            <View key={x.at} style={s.caRow}>
              <Text style={s.caK}>{new Date(x.at).toLocaleString(LOCALE, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</Text>
              <Text style={s.caV} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{`\u2066↓ ${fmtMbps(x.down)}${x.up !== undefined ? `   ↑ ${fmtMbps(x.up)}` : ''} Mbps${x.ping !== undefined ? `   ${x.ping} ms` : ''}\u2069`}</Text>
            </View>
          ))}
        </Panel>
      )}

      <Panel style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10 }}>
        <Icon name="bulb" size={26} color={isDark ? '#ffc83d' : '#ff9416'} stroke={2.1} />
        <Text style={[s.body, { flex: 1 }]}>
          {res ? `استهلك ${res.usedMB} ميقا تقريباً. ` : 'يستهلك تقريباً ٥٠–٣٠٠ ميقا حسب سرعتك. '}
          الرقم سرعة جوالك عبر الراوتر — لو الجوال على واي فاي بعيد أو 2.4، يشمل سرعة الواي فاي.
          {'\n'}خادم القياس: speed.cloudflare.com — ما نرسل أي بيانات شخصية.
        </Text>
      </Panel>
    </ScenePage>
  );
}

/** «قارن مع Speedtest»: تطبيقهم لو مثبّت، وإلا موقعهم — ما نستخدم سيرفراتهم من داخل Bandly (يحتاج ترخيص) */
async function openOokla() {
  try { await Linking.openURL('speedtest://'); return; } catch {}
  Linking.openURL('https://www.speedtest.net').catch(() => {});
}

const s = sheet({
  box: { flex: 1, minWidth: 0, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 4, borderWidth: 1.6, borderRadius: 18, paddingVertical: 6, paddingHorizontal: 13, shadowColor: isDark ? '#3a6bff' : '#3b62b8', shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  boxHead: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  boxLabel: { color: '#fff', fontWeight: '800', fontSize: 13, lineHeight: 20 },
  boxValue: { color: '#fff', fontSize: 25, lineHeight: 32, fontFamily: NUM, textAlign: 'center' },
  boxUnit: { color: '#e3ebff', fontSize: 11.5, lineHeight: 16, fontFamily: FONT.numSemi },
  minis: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', paddingVertical: 7, paddingHorizontal: 6 },
  mini: { flex: 1, minWidth: 0, alignItems: 'center' },
  miniLabel: { color: L.text, fontSize: 11, lineHeight: 18, fontWeight: '700', flexShrink: 1 },
  miniValue: { fontSize: 18.5, lineHeight: 26, fontFamily: NUM, textAlign: 'center' },
  miniUnit: { fontSize: 12, color: L.text, fontFamily: FONT.numSemi },
  center: { position: 'absolute', top: CY + 14, left: 0, right: 0, alignItems: 'center' },
  big: { color: L.text, fontSize: 33, lineHeight: 40, fontFamily: NUM, textAlign: 'center' },
  unitPill: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 1, borderWidth: 1, borderColor: isDark ? '#1f62d0' : '#fff', backgroundColor: isDark ? '#07184f' : '#f3f7ff' },
  unitT: { color: isDark ? '#3fd0ff' : '#0b1259', fontSize: 12, lineHeight: 19, fontWeight: '800' },
  rating: { flex: 1, minWidth: 0, alignItems: 'center', gap: 2 },
  ratingLabel: { color: L.text, fontSize: 12, lineHeight: 19, fontWeight: '800' },
  dot: { width: 7.5, height: 7.5, borderRadius: 4 },
  bloat: { flexDirection: 'row-reverse', alignItems: 'center', gap: 9 },
  bloatT: { color: isDark ? '#ffd83d' : '#a80f1f', fontSize: 13, lineHeight: 21, fontWeight: '800', textAlign: 'right' },
  body: { color: L.sub, fontSize: 11.3, lineHeight: 18, fontWeight: '600', textAlign: 'right' },
  cardT: { color: L.text, fontSize: 13.5, lineHeight: 22, fontWeight: '800', textAlign: 'right' },
  half: { padding: 9, gap: 4, flexGrow: 1 },
  halfHead: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  halfT: { flex: 1, color: L.text, fontSize: 12, lineHeight: 20, fontWeight: '800', textAlign: 'right' },
  link: { color: isDark ? '#7fc0ff' : '#0a50d8', fontSize: 11.5, lineHeight: 19, fontWeight: '800', textAlign: 'right' },
  caRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 7, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 3, backgroundColor: isDark ? '#ffffff10' : '#ffffff70' },
  caK: { color: L.sub, fontSize: 11, lineHeight: 17, fontWeight: '700' },
  caV: { flex: 1, color: L.text, fontSize: 10.3, lineHeight: 17, fontFamily: FONT.numSemi, textAlign: 'left' },
  metaItem: { flex: 1, minWidth: 0, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 5 },
  metaTop: { color: L.text, fontSize: 12.5, lineHeight: 19, fontWeight: '800', textAlign: 'right' },
  metaSub: { color: L.muted, fontSize: 10.5, lineHeight: 16, fontWeight: '600', textAlign: 'right' },
  side: { width: 68, height: 50, alignItems: 'center', justifyContent: 'center', padding: 0, borderRadius: 15 },
  sideT: { color: L.text, fontSize: 11, lineHeight: 17, fontWeight: '800' },
});
