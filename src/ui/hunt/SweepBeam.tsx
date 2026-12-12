/**
 * SweepBeam — شعاع المسح البنفسجي يلف فوق القرص (١٥ث لفة = نفس «دوّر على الأبراج»)،
 * وقوس رفيع برا الحلقة يبيّن كم غطّينا من الدورة. «تقليل الحركة» ← بدون دوران، التغطية بس.
 */
import { useEffect } from 'react';
import { StyleSheet, View as RNView } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { polar } from '../../utils/huntCore';
import { HP } from './palette';
import { CX, DISK_R, RING_R, RING_W, VB } from './DialLayers';

export function SweepBeam({ running, durationMs = 15000, coverage, size }: {
  running: boolean; durationMs?: number; coverage?: number; size: number;
}) {
  const reduce = useReducedMotion();
  const rot = useSharedValue(0);
  useEffect(() => {
    if (running && !reduce) {
      rot.value = 0;
      rot.value = withRepeat(withTiming(360, { duration: durationMs, easing: Easing.linear }), -1, false);
    } else {
      cancelAnimation(rot);
    }
    return () => cancelAnimation(rot);
  }, [running, reduce, durationMs, rot]);
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${rot.value}deg` }] }));

  const cov = Math.max(0, Math.min(1, coverage ?? 0));
  const a = polar(CX, CX, DISK_R, -40), b = polar(CX, CX, DISK_R, 0);
  const covR = RING_R + RING_W / 2 + 5;
  const c0 = polar(CX, CX, covR, 0), c1 = polar(CX, CX, covR, cov * 359.9);
  return (
    <RNView pointerEvents="none" style={[StyleSheet.absoluteFill, { width: size, height: size }]}>
      {running && !reduce && (
        <Animated.View style={[StyleSheet.absoluteFill, spin]}>
          <Svg width={size} height={size} viewBox={`0 0 ${VB} ${VB}`}>
            <Defs>
              <LinearGradient id="hkBeam" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor={HP.beam} stopOpacity="0" />
                <Stop offset="1" stopColor={HP.beam} stopOpacity="0.5" />
              </LinearGradient>
            </Defs>
            <Path d={`M ${CX} ${CX} L ${a.x} ${a.y} A ${DISK_R} ${DISK_R} 0 0 1 ${b.x} ${b.y} Z`} fill="url(#hkBeam)" />
          </Svg>
        </Animated.View>
      )}
      {cov > 0 && (
        <Svg width={size} height={size} viewBox={`0 0 ${VB} ${VB}`} style={StyleSheet.absoluteFill}>
          <Path d={`M ${c0.x} ${c0.y} A ${covR} ${covR} 0 ${cov > 0.5 ? 1 : 0} 1 ${c1.x} ${c1.y}`}
            stroke={HP.accentOnField} strokeWidth={2.5} strokeLinecap="round" fill="none" opacity={0.9} />
        </Svg>
      )}
    </RNView>
  );
}
