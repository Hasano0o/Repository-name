/**
 * طبقات قرص البوصلة (svg داخل CompassDial — viewBox 300×300، المركز 150،150).
 * البوصلة «الجوال فوق»: كل زاوية تنرسم نسبةً لاتجاه الجوال (rel = bearing - heading)،
 * فاللي قدامك دايماً فوق — نفس صيد الإشارة الحالي. الاتجاهات فيزيائية: ما تنعكس بالعربي.
 */
import { G, Path, Circle, Line, Text as SvgText, Polygon, Defs, RadialGradient, LinearGradient, Stop } from 'react-native-svg';
import { EN_MODE, tr } from '../../i18n';
import { CARDINALS, heatLevel, binStats, norm, polar, stackMarkers } from '../../utils/huntCore';
import type { HuntStage } from '../../utils/huntCore';
import { HP, TOWER_COLORS, stageColor, SVG_FONT } from './palette';

export const VB = 300;
export const CX = 150;
/** نصف قطر حلقة الحرارة (منتصف القطع) */
export const RING_R = 132;
export const RING_W = 13;
/** القرص الداخلي */
export const DISK_R = 116;

const SEGS = 48; // قطعتين لكل خانة (٢٤ خانة × ١٥°)

/** قوس سميك (قطعة) من a0 لـ a1 بالدرجات (0 فوق، مع عقارب الساعة) */
function arcPath(r: number, a0: number, a1: number): string {
  const p0 = polar(CX, CX, r, a0), p1 = polar(CX, CX, r, a1);
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M ${p0.x.toFixed(2)} ${p0.y.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
}

export function DialDefs({ stage }: { stage: HuntStage }) {
  const c = stageColor(stage);
  return (
    <Defs>
      <RadialGradient id="hkDisk" cx="50%" cy="50%" r="50%">
        <Stop offset="0" stopColor="#0F2A52" stopOpacity="1" />
        <Stop offset="1" stopColor={HP.field} stopOpacity="1" />
      </RadialGradient>
      <LinearGradient id="hkWedge" x1="0.5" y1="1" x2="0.5" y2="0">
        <Stop offset="0" stopColor={c} stopOpacity="0.05" />
        <Stop offset="1" stopColor={c} stopOpacity="0.42" />
      </LinearGradient>
    </Defs>
  );
}

/** القرص الداخلي + دوائر الرادار الخفيفة */
export function DialDisk() {
  return (
    <G>
      <Circle cx={CX} cy={CX} r={DISK_R} fill="url(#hkDisk)" stroke={HP.fieldLine} strokeWidth={1.5} />
      <Circle cx={CX} cy={CX} r={78} fill="none" stroke={HP.fieldLine} strokeWidth={1} opacity={0.7} />
      <Circle cx={CX} cy={CX} r={40} fill="none" stroke={HP.fieldLine} strokeWidth={1} opacity={0.7} />
    </G>
  );
}

/** قطاع «وين تأشر» — ثابت فوق (اتجاه الجوال/الأنتنا)، لونه حسب المرحلة */
export function PointWedge({ spread = 14 }: { spread?: number }) {
  const a = polar(CX, CX, DISK_R - 2, -spread), b = polar(CX, CX, DISK_R - 2, spread);
  return <Path d={`M ${CX} ${CX} L ${a.x} ${a.y} A ${DISK_R - 2} ${DISK_R - 2} 0 0 1 ${b.x} ${b.y} Z`} fill="url(#hkWedge)" />;
}

/** حلقة الحرارة: ٢٤ خانة (كل وحدة قطعتين) — الفاضي = ما مرّينا عليه */
export function HeatRing({ bins, heading }: { bins: (number | null)[]; heading: number }) {
  const n = bins.length || 24;
  const { min, max, best } = binStats(bins);
  const cur = Math.round(norm(heading) / (360 / n)) % n;
  const per = SEGS / n;
  const step = 360 / SEGS;
  const out = [];
  for (let i = 0; i < SEGS; i++) {
    const bin = Math.floor(i / per);
    const lv = heatLevel(bins[bin], min, max);
    const rel = i * step - heading;
    const gap = step * 0.16;
    out.push(
      <Path key={i} d={arcPath(RING_R, rel - step / 2 + gap, rel + step / 2 - gap)}
        stroke={lv === null ? HP.heatEmpty : HP.heat[lv]} strokeWidth={RING_W} strokeLinecap="round" fill="none"
        opacity={bin === cur ? 1 : lv === null ? 1 : 0.92} />,
    );
  }
  // أقوى خانة: حد أبيض · الخانة الحالية: علامة صغيرة
  const bestRel = best >= 0 ? best * (360 / n) - heading : undefined;
  return (
    <G>
      {out}
      {bestRel !== undefined && (
        <Path d={arcPath(RING_R + RING_W / 2 + 3, bestRel - 6, bestRel + 6)} stroke="#FFFFFF" strokeWidth={2.5} strokeLinecap="round" fill="none" />
      )}
    </G>
  );
}

/** التدريج: كل ١٠° خط، كل ٣٠° رقم، والأطراف حروف (نص قائم دايماً) */
export function DialTicks({ heading }: { heading: number }) {
  const els = [];
  for (let d = 0; d < 360; d += 10) {
    const rel = d - heading;
    const major = d % 30 === 0;
    const p0 = polar(CX, CX, DISK_R - 1, rel), p1 = polar(CX, CX, DISK_R - (major ? 10 : 5), rel);
    els.push(<Line key={`t${d}`} x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} stroke={major ? HP.onFieldSub : HP.fieldEdge} strokeWidth={major ? 1.6 : 1} />);
    if (major && d % 90 !== 0) {
      const t = polar(CX, CX, DISK_R - 22, rel);
      els.push(
        <SvgText fontFamily={SVG_FONT} key={`n${d}`} x={t.x} y={t.y + 4} fontSize={11} fill={HP.onFieldMuted} textAnchor="middle" fontWeight="600">{String(d)}</SvgText>,
      );
    }
  }
  for (const c of CARDINALS) {
    const rel = c.deg - heading;
    const t = polar(CX, CX, DISK_R - 26, rel);
    const north = c.deg === 0;
    els.push(
      <SvgText fontFamily={SVG_FONT} key={c.en} x={t.x} y={t.y + (EN_MODE ? 7 : 2)} fontSize={north ? 21 : 18} fontWeight="800"
        fill={north ? HP.errorOnField : HP.onField} textAnchor="middle">{c.en}</SvgText>,
    );
    if (!EN_MODE) {
      els.push(
        <SvgText fontFamily={SVG_FONT} key={`${c.en}ar`} x={t.x} y={t.y + 17} fontSize={10.5} fontWeight="700" fill={HP.onFieldSub} textAnchor="middle">{tr(c.ar)}</SvgText>,
      );
    }
  }
  return <G>{els}</G>;
}

/** علامة «قدامك» الثابتة فوق الحلقة */
export function Lubber({ color = HP.onField }: { color?: string }) {
  const y = CX - RING_R - RING_W / 2 - 2;
  return <Polygon points={`${CX - 7},${y - 9} ${CX + 7},${y - 9} ${CX},${y + 1}`} fill={color} />;
}

/** سهم الاتجاه الهدف — يخضرّ لما تقرّب (لون المرحلة)؛ المحفوظ مفرّغ */
export function DirectionArrow({ rel, stage, source }: { rel: number; stage: HuntStage; source: 'sweep' | 'map' | 'saved' }) {
  const c = stage === 'found' || stage === 'hot' ? stageColor(stage) : HP.primary;
  const tip = polar(CX, CX, DISK_R - 30, rel);
  const base = polar(CX, CX, 30, rel);
  const l = polar(CX, CX, DISK_R - 54, rel - 9), r = polar(CX, CX, DISK_R - 54, rel + 9);
  const hollow = source === 'saved';
  return (
    <G>
      <Line x1={base.x} y1={base.y} x2={tip.x} y2={tip.y} stroke={c} strokeWidth={hollow ? 3 : 6} strokeLinecap="round"
        strokeDasharray={hollow ? '6 6' : undefined} opacity={0.95} />
      <Polygon points={`${tip.x},${tip.y} ${l.x},${l.y} ${r.x},${r.y}`} fill={hollow ? 'none' : c} stroke={c} strokeWidth={hollow ? 2.5 : 1} strokeLinejoin="round" />
      {source === 'map' && <Circle cx={tip.x} cy={tip.y} r={3.5} fill="#FFFFFF" />}
    </G>
  );
}

export interface DialTower {
  id: string;
  /** اتجاه البرج من الشمال */
  bearing: number;
  /** «البرج 110984» أو «خلية 312» */
  title: string;
  colorIndex: number;
  /** map = اتجاه حقيقي (خريطة + GPS) · sweep = من لف الأنتنا */
  kind: 'map' | 'sweep';
  serving?: boolean;
  fresh?: boolean;
}

export const towerColor = (t: Pick<DialTower, 'serving' | 'colorIndex'>) =>
  t.serving ? HP.found : TOWER_COLORS[((t.colorIndex % TOWER_COLORS.length) + TOWER_COLORS.length) % TOWER_COLORS.length];

/** نقاط الأبراج على حافة الحلقة (المتقاربة تتراص للداخل) */
export function TowerMarkers({ towers, heading }: { towers: DialTower[]; heading: number }) {
  const lanes = stackMarkers(towers.map(t => t.bearing));
  return (
    <G>
      {towers.map((t, i) => {
        const p = polar(CX, CX, RING_R - lanes[i] * 13, t.bearing - heading);
        const c = towerColor(t);
        return (
          <G key={t.id}>
            {(t.serving || t.fresh) && <Circle cx={p.x} cy={p.y} r={11} fill="none" stroke={c} strokeWidth={2} opacity={0.6} />}
            <Circle cx={p.x} cy={p.y} r={6.5} fill={t.kind === 'map' ? c : HP.field} stroke={c} strokeWidth={2.5} />
          </G>
        );
      })}
    </G>
  );
}
