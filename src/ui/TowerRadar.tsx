/**
 * «رادار الأبراج حولك» — كل خلية نقطة: الأقرب للمركز = أقوى (RSRP).
 * الاتجاه توضيحي (الراوتر ما يعطينا اتجاه الخلية) — نوزّع النقاط بزاوية ثابتة عشان ما تتراكب.
 * وقت المسح (`scanning`) الشعاع يلف، والخلايا الجديدة ✨ لها حلقة.
 */
import { useEffect, useRef } from 'react';
import { Animated, Easing } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText, Defs, RadialGradient, LinearGradient as SvgLinear, Stop } from 'react-native-svg';
import { View, Text, Pressable } from '../i18n/rn';
import { TowerGroup } from '../utils/towers';
import { C } from './theme';
import { HP } from './TowersHero';
import { sheet } from '../i18n';

/** نصف القطر النسبي ٠٫٢٢–١ من RSRP (‎-75 قريب ← ‎-115 بعيد) */
export const radarDist = (rsrp?: number) =>
  rsrp === undefined ? 1 : 0.22 + 0.78 * Math.max(0, Math.min(1, (-75 - rsrp) / 40));

const W = 320;
const H = 240;

export function TowerRadar({ current, others, scanning, isFresh, onScan, scanLeft, canScan }: {
  current?: TowerGroup;
  others: TowerGroup[];
  scanning?: boolean;
  isFresh?: (g: TowerGroup) => boolean;
  onScan?: () => void;
  scanLeft?: number;
  canScan?: boolean;
}) {
  const cx = W / 2;
  const cy = H / 2;
  const R = 108;
  const list = others.slice(0, 10);
  // المجاورة موزّعة بالتساوي، وخليتك في نص أول فراغ — ما تتراكب
  const step = (2 * Math.PI) / Math.max(list.length, 1);
  const pts = [
    ...(current ? [{ g: current, mine: true, ang: -1 + step / 2 }] : []),
    ...list.map((g, i) => ({ g, mine: false, ang: -1 + i * step })),
  ].map(p => {
    const d = radarDist(p.g.best.rsrp) * R;
    return { ...p, x: cx + d * Math.cos(p.ang), y: cy + d * Math.sin(p.ang) };
  });
  const label = (g: TowerGroup) => `${g.pci ?? '?'} · ${g.best.rsrp ?? '—'}`;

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

  return (
    <View style={s.wrap}>
      {!!onScan && canScan !== false && (
        <Pressable onPress={onScan} disabled={scanning} style={({ pressed }) => [s.scanBtn, scanning && s.scanBtnOn, pressed && { opacity: 0.8 }]}>
          <Text style={[s.scanTxt, scanning && { color: '#fff' }]}>{scanning ? `يدوّر… ${scanLeft ?? ''}` : '📡 دوّر على الأبراج'}</Text>
        </Pressable>
      )}
      <View style={{ width: '100%', maxWidth: 360, aspectRatio: W / H }}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`}>
          <Defs>
            <RadialGradient id="rg" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={HP.cyan} stopOpacity={0.18} />
              <Stop offset="1" stopColor={HP.cyan} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={cx} cy={cy} r={R + 6} fill="url(#rg)" />
          {[R / 3, (2 * R) / 3, R].map(r => <Circle key={r} cx={cx} cy={cy} r={r} stroke={HP.track} strokeWidth={1} fill="none" />)}
          <Line x1={cx} y1={cy - R} x2={cx} y2={cy + R} stroke={HP.track} />
          <Line x1={cx - R} y1={cy} x2={cx + R} y2={cy} stroke={HP.track} />
          {!scanning && <Path d={sweep} fill={HP.cyan} opacity={0.16} />}
          <Circle cx={cx} cy={cy} r={13} fill={HP.cyan} opacity={0.2} />
          <Circle cx={cx} cy={cy} r={6} fill={HP.cyan} />
          {pts.map((p, i) => isFresh?.(p.g) ? (
            <Circle key={'f' + i} cx={p.x} cy={p.y} r={13} stroke={HP.amber} strokeWidth={2} fill="none" />
          ) : null)}
          {pts.map((p, i) => (
            <Circle key={'d' + i} cx={p.x} cy={p.y} r={p.mine ? 9 : 7} fill={p.mine ? HP.cyan : isFresh?.(p.g) ? HP.amber : HP.red} />
          ))}
          {pts.map((p, i) => (
            <SvgText key={'t' + i} x={p.x} y={p.y < cy ? p.y - 15 : p.y + 23}
              fill={p.mine ? HP.cyan : C.sub} fontSize={11} fontWeight="700" textAnchor="middle">
              {label(p.g)}
            </SvgText>
          ))}
        </Svg>
        {scanning && (
          <Animated.View pointerEvents="none" style={[s.sweepLayer, { transform: [{ rotate: spin }] }]}>
            <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`}>
              <Defs>
                <SvgLinear id="sw" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor={HP.cyan} stopOpacity={0} />
                  <Stop offset="1" stopColor={HP.cyan} stopOpacity={0.45} />
                </SvgLinear>
              </Defs>
              <Path d={sweep} fill="url(#sw)" />
              <Line x1={cx} y1={cy} x2={cx + R} y2={cy} stroke={HP.cyan} strokeWidth={2} />
            </Svg>
          </Animated.View>
        )}
      </View>
      <View style={s.legend}>
        <View style={s.li}><View style={[s.ld, { backgroundColor: HP.cyan }]} /><Text style={s.lt}>خليتك</Text></View>
        <View style={s.li}><View style={[s.ld, { backgroundColor: HP.red }]} /><Text style={s.lt}>مجاورة</Text></View>
        {!!isFresh && <View style={s.li}><View style={[s.ld, { backgroundColor: HP.amber }]} /><Text style={s.lt}>جديدة</Text></View>}
        <Text style={s.lt}>الأقرب للمركز = أقوى</Text>
      </View>
    </View>
  );
}

const s = sheet({
  wrap: { alignItems: 'center' },
  // الزر فوق يسار البطاقة (مكان علامة حسن)
  scanBtn: {
    position: 'absolute', top: 0, left: 0, zIndex: 2,
    borderRadius: 999, borderWidth: 1.5, borderColor: HP.cyan, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: C.card,
  },
  scanBtnOn: { backgroundColor: HP.cyan },
  scanTxt: { color: HP.cyan, fontSize: 12.5, fontWeight: '900' },
  sweepLayer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  legend: { flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'center', gap: 12, marginTop: 2 },
  li: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5 },
  ld: { width: 8, height: 8, borderRadius: 4 },
  lt: { color: C.sub, fontSize: 11.5, fontWeight: '600' },
});
