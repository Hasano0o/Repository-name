/**
 * SignalArc — القوس المقطّع لوضع العدّاد (توجيه الأنتنا). حسن اختار ستايل «مقطع» (٢٨ نوفمبر).
 * التعبئة = الإشارة الحين، المثلث الأبيض = مكانها، العلامة الذهبية = أفضل قراءة بالجلسة.
 * ضعيف يسار ← قوي يمين بكل اللغات (مقياس فيزيائي — نفس AimArc). المحتوى (children) في النص.
 */
import { ReactNode, useState } from 'react';
import { StyleSheet, View as RNView, LayoutChangeEvent } from 'react-native';
import Svg, { Path, Polygon, Text as SvgText } from 'react-native-svg';
import { frac, polar } from '../../utils/huntCore';
import { HP, SVG_FONT } from './palette';

const VBW = 300, VBH = 212, CX = 150, CY = 156, R = 128, SW = 18;
const SPAN = 100; // من -100° لـ +100° (0 = فوق)

function seg(a0: number, a1: number) {
  const p0 = polar(CX, CY, R, a0), p1 = polar(CX, CY, R, a1);
  return `M ${p0.x.toFixed(2)} ${p0.y.toFixed(2)} A ${R} ${R} 0 0 1 ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
}

export function SignalArc({ value, best, min = -120, max = -70, segments = 20, ends = ['0%', '100%'], children, size }: {
  /** نفس وحدة min/max (RSRP افتراضياً) */
  value?: number;
  best?: number;
  min?: number;
  max?: number;
  segments?: number;
  /** نص الطرفين (يسار، يمين) */
  ends?: [string, string];
  children?: ReactNode;
  /** العرض — بدونه ياخذ عرض الأب (بحد ٣٤٠) */
  size?: number;
}) {
  const [w, setW] = useState(0);
  const width = size ?? Math.min(w, 340);
  const height = (width * VBH) / VBW;
  const onLay = (e: LayoutChangeEvent) => { const nw = Math.round(e.nativeEvent.layout.width); if (nw !== w) setW(nw); };
  const f = frac(value, min, max);
  const fb = frac(best, min, max);
  const lit = f === undefined ? 0 : Math.round(f * segments);
  const step = (SPAN * 2) / segments;
  const gap = step * 0.2;

  const ang = (t: number) => -SPAN + t * SPAN * 2;
  const pointer = f === undefined ? undefined : (() => {
    const a = ang(f);
    const tip = polar(CX, CY, R + SW / 2 + 3, a);
    const l = polar(CX, CY, R + SW / 2 + 15, a - 4), r = polar(CX, CY, R + SW / 2 + 15, a + 4);
    return `${tip.x},${tip.y} ${l.x},${l.y} ${r.x},${r.y}`;
  })();
  const bestMark = fb === undefined ? undefined : (() => {
    const a = ang(fb);
    const p0 = polar(CX, CY, R - SW / 2 - 6, a), p1 = polar(CX, CY, R - SW / 2 - 15, a);
    return { p0, p1 };
  })();
  const e0 = polar(CX, CY, R, -SPAN), e1 = polar(CX, CY, R, SPAN);

  return (
    <RNView onLayout={size ? undefined : onLay} style={{ width: '100%', alignItems: 'center' }}>
      {width > 0 && (
        <RNView style={{ width, height }}>
          <Svg width={width} height={height} viewBox={`0 0 ${VBW} ${VBH}`}>
            {Array.from({ length: segments }, (_, i) => {
              const on = i < lit;
              const t = segments > 1 ? i / (segments - 1) : 1;
              const color = HP.heat[Math.min(HP.heat.length - 1, Math.round(t * (HP.heat.length - 1)))];
              return (
                <Path key={i} d={seg(-SPAN + i * step + gap / 2, -SPAN + (i + 1) * step - gap / 2)}
                  stroke={on ? color : HP.fieldRaised} strokeWidth={SW} fill="none" strokeLinecap="butt"
                  opacity={on ? 1 : 0.9} />
              );
            })}
            {bestMark && (
              <Path d={`M ${bestMark.p0.x} ${bestMark.p0.y} L ${bestMark.p1.x} ${bestMark.p1.y}`} stroke={HP.warnOnField} strokeWidth={3} strokeLinecap="round" />
            )}
            {pointer && <Polygon points={pointer} fill="#FFFFFF" />}
            <SvgText fontFamily={SVG_FONT} x={e0.x + 2} y={e0.y + 22} fontSize={12} fill={HP.onFieldSub} textAnchor="middle" fontWeight="600">{ends[0]}</SvgText>
            <SvgText fontFamily={SVG_FONT} x={e1.x - 2} y={e1.y + 22} fontSize={12} fill={HP.onFieldSub} textAnchor="middle" fontWeight="600">{ends[1]}</SvgText>
          </Svg>
          <RNView pointerEvents="box-none" style={[StyleSheet.absoluteFill, st.center, { top: (height * (CY - R + SW + 18)) / VBH, bottom: (height * (VBH - CY - 4)) / VBH }]}>{children}</RNView>
        </RNView>
      )}
    </RNView>
  );
}

const st = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
});
