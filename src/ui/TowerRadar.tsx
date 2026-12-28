/**
 * «رادار الأبراج حولك» — كل خلية نقطة: الأقرب للمركز = أقوى (RSRP).
 * الاتجاه توضيحي (الراوتر ما يعطينا اتجاه الخلية) — نوزّع النقاط بزاوية ثابتة عشان ما تتراكب.
 * وقت المسح (`scanning`) الشعاع يلف، والخلايا الجديدة ✨ لها حلقة.
 */
import { useEffect, useRef } from 'react';
import { Animated, Easing } from 'react-native';
import Svg, { Circle, G, Line, Path, Text as SvgText, Defs, RadialGradient, LinearGradient as SvgLinear, Stop } from 'react-native-svg';
import { View, Text } from '../i18n/rn';
import { TowerGroup } from '../utils/towers';
import { K } from './PageKit';
import { FONT } from './fonts';
import { HP } from './TowersHero';
import { sheet } from '../i18n';

/** نصف القطر النسبي ٠٫٢٢–١ من RSRP (‎-75 قريب ← ‎-115 بعيد) */
export const radarDist = (rsrp?: number) =>
  rsrp === undefined ? 1 : 0.22 + 0.78 * Math.max(0, Math.min(1, (-75 - rsrp) / 40));

const W = 200;
const H = 200;

export function TowerRadar({ current, others, scanning, isFresh }: {
  current?: TowerGroup;
  others: TowerGroup[];
  scanning?: boolean;
  isFresh?: (g: TowerGroup) => boolean;
}) {
  const cx = W / 2;
  const cy = H / 2;
  const R = 88;
  const list = others.slice(0, 10);
  // المجاورة موزّعة بالتساوي، وخليتك في نص أول فراغ — ما تتراكب
  const step = (2 * Math.PI) / Math.max(list.length, 1);
  const pts = [
    ...(current ? [{ g: current, mine: true, ang: -1 + step / 2 }] : []),
    ...list.map((g, i) => ({ g, mine: false, ang: -1 + i * step })),
  ].map(p => {
    const d = Math.max(0.42, radarDist(p.g.best.rsrp)) * (R - 8);
    return { ...p, x: cx + d * Math.cos(p.ang), y: cy + d * Math.sin(p.ang) };
  });

  // الشعاع يلف وقت المسح
  const rot = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!scanning) { rot.stopAnimation(); rot.setValue(0); return; }
    const loop = Animated.loop(Animated.timing(rot, { toValue: 1, duration: 2200, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [scanning, rot]);
  const spin = rot.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const sweep = `M ${cx} ${cy} L ${cx + R} ${cy} A ${R} ${R} 0 0 0 ${cx + R * Math.cos(-0.8)} ${cy + R * Math.sin(-0.8)} Z`;
  const green = '#19c98a';

  return (
    <View style={{ width: '100%', aspectRatio: 1 }}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`}>
        <Defs>
          <RadialGradient id="rg" cx="50%" cy="50%" r="50%"><Stop offset="0" stopColor={green} stopOpacity={0.4} /><Stop offset="1" stopColor={green} stopOpacity={0.03} /></RadialGradient>
        </Defs>
        <Circle cx={cx} cy={cy} r={R} fill="url(#rg)" />
        {[R / 3, (2 * R) / 3].map(r => <Circle key={r} cx={cx} cy={cy} r={r} stroke={green} strokeOpacity={0.35} strokeWidth={1} fill="none" />)}
        <Circle cx={cx} cy={cy} r={R} stroke={K.sub} strokeOpacity={0.7} strokeWidth={1.4} fill="none" />
        <Line x1={cx} y1={cy - R} x2={cx} y2={cy + R} stroke={green} strokeOpacity={0.35} />
        <Line x1={cx - R} y1={cy} x2={cx + R} y2={cy} stroke={green} strokeOpacity={0.35} />
        {[0, 1, 2, 3, 4, 5, 6, 7].map(i => {
          const a = (i * Math.PI) / 4;
          return <Line key={i} x1={cx + (R - 4) * Math.cos(a)} y1={cy + (R - 4) * Math.sin(a)} x2={cx + (R + 4) * Math.cos(a)} y2={cy + (R + 4) * Math.sin(a)} stroke={K.sub} strokeWidth={1.6} />;
        })}
        {!scanning && <Path d={sweep} fill={green} opacity={0.3} />}
        <Circle cx={cx} cy={cy} r={12} fill={green} opacity={0.35} /><Circle cx={cx} cy={cy} r={5} fill="#ffffff" stroke={green} strokeWidth={2.5} />
        {pts.map((p, i) => {
          const col = p.mine ? HP.cyan : isFresh?.(p.g) ? HP.amber : HP.red;
          return (
            <G key={i}>
              <Circle cx={p.x} cy={p.y} r={12} fill={col} opacity={0.22} /><Circle cx={p.x} cy={p.y} r={6.5} fill={col} />
              <SvgText x={p.x} y={p.y < cy && !p.mine ? p.y - 13 : p.y + 22} fill={K.text} fontSize={11.5} fontFamily={FONT.num} textAnchor="middle">{p.g.pci ?? '?'}</SvgText>
            </G>
          );
        })}
      </Svg>
      {scanning && (
        <Animated.View pointerEvents="none" style={[s.sweepLayer, { transform: [{ rotate: spin }] }]}>
          <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`}>
            <Defs><SvgLinear id="sw" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={green} stopOpacity={0} /><Stop offset="1" stopColor={green} stopOpacity={0.6} /></SvgLinear></Defs>
            <Path d={sweep} fill="url(#sw)" />
            <Line x1={cx} y1={cy} x2={cx + R} y2={cy} stroke={green} strokeWidth={2} />
          </Svg>
        </Animated.View>
      )}
    </View>
  );
}

/** مفتاح ألوان النقاط */
export function RadarLegend({ fresh }: { fresh: boolean }) {
  const L = ({ c, t }: { c: string; t: string }) => <View style={s.li}><View style={[s.ld, { backgroundColor: c }]} /><Text style={s.lt}>{t}</Text></View>;
  return (
    <View style={s.legend}>
      <L c={HP.cyan} t="خليتك" /><L c={HP.red} t="مجاورة" />{fresh && <L c={HP.amber} t="جديدة" />}
      <Text style={s.lt}>الأقرب للمركز = أقوى</Text>
    </View>
  );
}

const s = sheet({
  sweepLayer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  legend: { flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'center', gap: 12 },
  li: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5 },
  ld: { width: 8, height: 8, borderRadius: 4 },
  lt: { color: K.sub, fontSize: 11, lineHeight: 17, fontWeight: '600' },
});
