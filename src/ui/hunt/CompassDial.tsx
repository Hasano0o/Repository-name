/**
 * CompassDial — بوصلة الصيد: حلقة الحرارة + التدريج + سهم الهدف + الأبراج + شعاع المسح،
 * وفي النص اتجاهك الحين وهدف البرج. «الجوال فوق» (اللي قدامك فوق) مثل صيد الإشارة الحالي.
 * عرض بس: الشاشة ترسل heading والخانات والأبراج — المكون ما يقرأ الحساس ولا الراوتر.
 * الاتجاهات فيزيائية ← ما تنعكس بالعربي (RN View مباشرة، مو i18n/rn).
 */
import { useState } from 'react';
import { StyleSheet, View as RNView, Pressable, LayoutChangeEvent } from 'react-native';
import Svg from 'react-native-svg';
import { Text } from '../../i18n/rn';
import { L, EN_MODE } from '../../i18n';
import { diff, dirName, norm, polar, stageOf, tagAnchor, turnOf, roundDeg } from '../../utils/huntCore';
import type { HuntStage } from '../../utils/huntCore';
import { Icon } from '../Icon';
import { HP, NUM } from './palette';
import { DialDefs, DialDisk, DialTicks, DirectionArrow, HeatRing, Lubber, PointWedge, TowerMarkers, VB, towerColor } from './DialLayers';
import type { DialTower } from './DialLayers';
import { SweepBeam } from './SweepBeam';

export type { DialTower } from './DialLayers';

export interface DialTarget {
  bearing: number;
  source: 'sweep' | 'map' | 'saved';
  /** «هدف البرج» افتراضياً */
  label?: string;
}

export interface CompassDialProps {
  /** اتجاه الجوال من الشمال (الشاشة تنعّمه) */
  heading: number;
  /** ٢٤ خانة (كل ١٥°) — null = ما مرّينا عليها */
  bins?: (number | null)[];
  target?: DialTarget;
  /** لو ما انعطت تنحسب من الفرق (بدون ثبات = ما فيه «لقيناه») */
  stage?: HuntStage;
  towers?: DialTower[];
  onTowerPress?: (id: string) => void;
  sweep?: { running: boolean; coverage?: number };
  /** المقاس بالبكسل — بدونه ياخذ عرض الأب (بحد ٣٤٠) */
  size?: number;
  showTags?: boolean;
}

const TAG_W = 82, TAG_H = 40;
const EMPTY: (number | null)[] = Array(24).fill(null);

export function CompassDial(p: CompassDialProps) {
  const [w, setW] = useState(0);
  const size = p.size ?? Math.min(w, 340);
  const onLay = (e: LayoutChangeEvent) => { const nw = Math.round(e.nativeEvent.layout.width); if (nw !== w) setW(nw); };
  const heading = norm(p.heading);
  const delta = p.target ? diff(p.target.bearing, heading) : undefined;
  const stage = p.stage ?? stageOf(delta);
  const k = size / VB;
  const towers = p.towers ?? [];
  const turn = turnOf(delta);

  const a11y = L(
    `البوصلة: قدامك ${dirName(heading)} ${Math.round(heading)}°` + (delta === undefined ? '' : turn ? `، لف ${turn === 'right' ? 'يمين' : 'يسار'} ${roundDeg(delta)}°` : '، الاتجاه مضبوط'),
    `Compass: facing ${Math.round(heading)}°` + (delta === undefined ? '' : turn ? `, turn ${turn} ${roundDeg(delta)}°` : ', on target'),
  );

  return (
    <RNView onLayout={p.size ? undefined : onLay} style={{ width: '100%', alignItems: 'center' }}>
      {size > 0 && (
        <RNView style={{ width: size, height: size }} accessible accessibilityRole="image" accessibilityLabel={a11y} accessibilityLiveRegion="polite">
          <Svg width={size} height={size} viewBox={`0 0 ${VB} ${VB}`}>
            <DialDefs stage={stage} />
            <DialDisk />
            <PointWedge />
            <HeatRing bins={p.bins ?? EMPTY} heading={heading} />
            <DialTicks heading={heading} />
            {p.target && <DirectionArrow rel={p.target.bearing - heading} stage={stage} source={p.target.source} />}
            <TowerMarkers towers={towers} heading={heading} />
            <Lubber />
          </Svg>

          {p.sweep && <SweepBeam running={p.sweep.running} coverage={p.sweep.coverage} size={size} />}

          {/* النص: اتجاهك الحين + هدف البرج */}
          <RNView pointerEvents="none" style={[StyleSheet.absoluteFill, st.center]}>
            <RNView style={[st.hub, { width: 92 * k, height: 92 * k, borderRadius: 46 * k }]}>
              <Text style={[st.deg, NUM, { fontSize: Math.max(22, 30 * k) }]} maxFontSizeMultiplier={1.3}>{`${Math.round(heading)}°`}</Text>
              <Text style={[st.degLbl, { fontSize: Math.max(10, 11 * k) }]} maxFontSizeMultiplier={1.2} numberOfLines={1}>الاتجاه الحالي</Text>
            </RNView>
            {p.target && (
              <RNView style={[st.target, { marginTop: 6 * k }]}>
                <Text style={[st.targetLbl, { fontSize: Math.max(10, 11 * k) }]} numberOfLines={1}>{p.target.label ?? 'هدف البرج'}</Text>
                <Text style={[st.targetVal, NUM, { fontSize: Math.max(13, 15 * k) }]} maxFontSizeMultiplier={1.3}>{`${Math.round(norm(p.target.bearing))}°`}</Text>
              </RNView>
            )}
          </RNView>

          {/* بطاقات الأبراج — نص قائم دايماً، مكانها يتبع الزاوية على الشاشة */}
          {p.showTags !== false && towers.map(t => {
            const rel = t.bearing - heading;
            const pt = polar(size / 2, size / 2, size * 0.47, rel);
            const an = tagAnchor(rel);
            let left = an.h === 'left' ? pt.x - TAG_W + 10 : an.h === 'right' ? pt.x - 10 : pt.x - TAG_W / 2;
            let top = an.v === 'top' ? pt.y - TAG_H + 8 : an.v === 'bottom' ? pt.y - 8 : pt.y - TAG_H / 2;
            left = Math.max(0, Math.min(size - TAG_W, left));
            top = Math.max(0, Math.min(size - TAG_H, top));
            const c = towerColor(t);
            return (
              <Pressable key={t.id} onPress={p.onTowerPress ? () => p.onTowerPress!(t.id) : undefined}
                hitSlop={6} accessibilityRole="button"
                accessibilityLabel={L(`${t.title}، اتجاه ${Math.round(norm(t.bearing))}°`, `${t.title}, bearing ${Math.round(norm(t.bearing))}°`)}
                style={[st.tag, { left, top, borderColor: c }]}>
                <RNView style={{ flexDirection: EN_MODE ? 'row' : 'row-reverse', alignItems: 'center', gap: 4 }}>
                  <Icon name="tower" size={14} color={c} />
                  <Text style={st.tagTitle} numberOfLines={1}>{t.title}</Text>
                </RNView>
                <Text style={[st.tagDeg, NUM]}>{`${Math.round(norm(t.bearing))}°`}</Text>
              </Pressable>
            );
          })}
        </RNView>
      )}
    </RNView>
  );
}

const st = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  hub: {
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(7,24,47,0.82)', borderWidth: 1, borderColor: HP.fieldLine,
  },
  deg: { color: HP.onField, fontWeight: '800' },
  degLbl: { color: HP.onFieldSub, fontWeight: '600', marginTop: -2 },
  target: {
    alignItems: 'center', backgroundColor: HP.fieldRaised, borderWidth: 1, borderColor: HP.fieldLine,
    borderRadius: 14, paddingHorizontal: 12, paddingVertical: 3,
  },
  targetLbl: { color: HP.onFieldSub, fontWeight: '600' },
  targetVal: { color: HP.onField, fontWeight: '800' },
  tag: {
    position: 'absolute', width: TAG_W, height: TAG_H, borderRadius: 10, borderWidth: 1.5,
    backgroundColor: 'rgba(14,36,70,0.94)', paddingHorizontal: 6, justifyContent: 'center',
  },
  tagTitle: { color: HP.onField, fontSize: 11, fontWeight: '700', flexShrink: 1 },
  tagDeg: { color: HP.onField, fontSize: 12, fontWeight: '800', textAlign: 'center' },
});
