/**
 * ترويسة شاشة الأبراج (تصميم ٢٨ نوفمبر — صورة حسن «bandly-towers»):
 * عدّاد نصف دائري مقطّع لإشارة الخلية الأساسية + SINR/RSRQ/البنق + سطر المرساة (التقنية الثانية)
 * + شريط الحكم «أنت على أفضل برج» تحتها. ألوان الليلي والنهاري من `heroPalette`.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { View, Text, Pressable } from '../i18n/rn';
import { TowerGroup, cellGrade, GRADE_LABEL, GRADE_COLOR, bandName, freqName } from '../utils/towers';
import { OperatorBadge } from './OperatorBadge';
import { TowerPing } from '../store/towerPing';
import { C, isDark } from './theme';
import { sheet } from '../i18n';
import { rsrpPos } from './TechCards';
import Svg, { Path, Circle } from 'react-native-svg';

export const HP = isDark
  ? {
      grad: ['#1b1748', '#0f1733', '#0b2430'] as const,
      border: 'rgba(255,255,255,0.10)',
      tagBg: 'rgba(255,255,255,0.08)', tagFg: '#cfd2ff',
      inset: 'rgba(0,0,0,0.28)', insetBd: 'rgba(255,255,255,0.07)',
      track: 'rgba(255,255,255,0.10)',
      cyan: '#3ee6c8', violet: '#8b7bff', amber: '#ffb547', red: '#ff5d6c', green: '#4ade80', b4: '#9fb3ff',
      okBg: 'rgba(74,222,128,0.12)', okBd: 'rgba(74,222,128,0.28)', okFg: '#a9d9b9',
      warnBg: 'rgba(255,181,71,0.10)', warnBd: 'rgba(255,181,71,0.30)', warnFg: '#ffd9a0',
    }
  : {
      grad: ['#efeaff', '#ffffff', '#e2f9f3'] as const,
      border: 'rgba(106,88,240,0.16)',
      tagBg: 'rgba(106,88,240,0.10)', tagFg: '#4b3fc4',
      inset: 'rgba(255,255,255,0.80)', insetBd: 'rgba(16,24,48,0.07)',
      track: 'rgba(16,24,48,0.09)',
      cyan: '#0aa58a', violet: '#6a58f0', amber: '#c47600', red: '#e0384a', green: '#159947', b4: '#4f6bef',
      okBg: '#e5f7ec', okBd: 'rgba(21,153,71,0.25)', okFg: '#2f7a4c',
      warnBg: '#fff6e6', warnBd: 'rgba(196,118,0,0.25)', warnFg: '#8a5a10',
    };

/** موضع RSRP على العدّاد ٠–١ (‎-120 ضعيف جداً ← ‎-70 ممتاز) */
export const rsrpFrac = (v?: number) => (v === undefined ? 0 : Math.max(0, Math.min(1, (v + 120) / 50)));

const pingColor = (p: TowerPing) => (p.score >= 70 ? HP.green : p.score >= 45 ? HP.amber : HP.red);

const SEGS = ['#ef4444', '#f2562f', '#f97316', '#f59e0b', '#facc15', '#d4e02b', '#a3e635', '#6ee36a', '#4ade80', '#2fcf6b', '#22c55e', '#16a34a'];
const sinrColor = (v?: number) => (v === undefined ? undefined : v >= 20 ? HP.green : v >= 10 ? '#65c466' : v >= 0 ? HP.amber : HP.red);
const rsrqColor = (v?: number) => (v === undefined ? undefined : v >= -10 ? HP.green : v >= -15 ? HP.amber : HP.red);

function Metric({ k, v, hint, color }: { k: string; v?: number | string; hint: string; color?: string }) {
  return (
    <View style={s.m}>
      <View style={[s.mBar, { backgroundColor: color ?? HP.track }]} />
      <Text style={s.mk}>{k}</Text>
      <Text style={[s.mv, color ? { color } : null]}>{v ?? '—'}</Text>
      <Text style={s.mh}>{hint === 'ms' ? 'للسيرفر' : hint}</Text>
    </View>
  );
}

/** رسمة برج بموجات بلون الإشارة */
function TowerIcon({ color }: { color: string }) {
  return (
    <View style={[s.towerBox, { backgroundColor: color + '1c', borderColor: color + '44' }]}>
      <Svg width={46} height={46} viewBox="0 0 46 46">
        <Path d="M23 15 L16 41 M23 15 L30 41 M18.2 33 L27.8 33 M19.6 27 L26.4 27 M17 38 L29 38" stroke={color} strokeWidth={2.2} strokeLinecap="round" fill="none" />
        <Circle cx={23} cy={13} r={3} fill={color} />
        <Path d="M16 7.5 A9 9 0 0 0 16 18.5 M30 7.5 A9 9 0 0 1 30 18.5" stroke={color} strokeWidth={2} strokeLinecap="round" fill="none" opacity={0.85} />
        <Path d="M11.5 3.5 A15 15 0 0 0 11.5 22.5 M34.5 3.5 A15 15 0 0 1 34.5 22.5" stroke={color} strokeWidth={2} strokeLinecap="round" fill="none" opacity={0.45} />
      </Svg>
    </View>
  );
}

export function TowersHero({ primary, anchor, ping, verdict, onVerdict, op }: {
  primary: TowerGroup;
  /** شركة البرج (وقت التجوال = الشركة المستضيفة) */
  op?: string | null;
  /** الخلية الثانية المتصلة بتقنية ثانية (مرساة 4G مع 5G مثلاً) */
  anchor?: TowerGroup;
  ping?: TowerPing;
  verdict?: { ok: boolean; title: string; sub?: string } | null;
  onVerdict?: () => void;
}) {
  const b = primary.best;
  const gr = cellGrade(b);
  const nr = primary.tech === 'NR';
  const freq = freqName(b);
  const aGr = anchor ? cellGrade(anchor.best) : undefined;
  const col = GRADE_COLOR[gr];
  const lit = Math.round(rsrpPos(b.rsrp) * SEGS.length);
  const grad = isDark ? HP.grad : (['#ffffff', col + '14', col + '29'] as const);

  return (
    <View style={{ gap: 12 }}>
      <LinearGradient colors={grad} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={[s.hero, { borderColor: col + (isDark ? '55' : '40') }]}>
        {/* هالة خفيفة بلون الإشارة خلف البرج */}
        <View pointerEvents="none" style={[s.glow, { backgroundColor: col + (isDark ? '26' : '1a') }]} />

        <View style={s.top}>
          <View style={[s.tag, { backgroundColor: col + '1f' }]}>
            <View style={[s.dot, { backgroundColor: col }]} />
            <Text style={[s.tagTxt, { color: col }]}>متصل الحين</Text>
          </View>
          <View style={[s.tech, { backgroundColor: nr ? HP.violet : HP.b4 }]}>
            <Text style={s.techTxt}>{nr ? '5G NR' : '4G LTE'}</Text>
          </View>
        </View>

        <View style={s.idRow}>
          <TowerIcon color={col} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
              <Text style={s.kicker}>الخلية الأساسية</Text>
              <OperatorBadge name={op} small />
            </View>
            <Text style={s.cellName} numberOfLines={1}>{primary.pci ? `خلية ${primary.pci}` : 'خلية بدون رقم'}</Text>
            <Text style={s.cellSub} numberOfLines={1}>
              {primary.site ? `البرج ${primary.site} · ` : ''}{bandName(b)}{freq ? ` · ${freq}` : ''}
            </Text>
          </View>
        </View>

        <View style={s.sigCard}>
          <View style={s.sigTop}>
            <View style={[s.gradePill, { backgroundColor: col + '22', borderColor: col + '55' }]}>
              <Text style={[s.gradeTxt, { color: col }]}>{GRADE_LABEL[gr]}</Text>
            </View>
            <View style={s.valRow}>
              <Text style={s.unit}>dBm</Text>
              <Text style={s.big}>{b.rsrp ?? '—'}</Text>
            </View>
          </View>
          {/* شريط مقطّع أفقي — نفس ألوان عدّاد القراءة (أحمر ← أخضر) */}
          <View style={s.segs}>
            {SEGS.map((c, i) => (
              <View key={i} style={[s.seg, { backgroundColor: i < lit ? c : HP.track }]} />
            ))}
          </View>
          <View style={s.scale}>
            <Text style={s.scaleTxt}>ضعيف</Text>
            <Text style={s.scaleTxt}>قوة الإشارة</Text>
            <Text style={s.scaleTxt}>ممتاز</Text>
          </View>
        </View>

        <View style={s.metrics}>
          <Metric k="SINR" v={b.sinr} hint="النقاء" color={sinrColor(b.sinr)} />
          <Metric k="RSRQ" v={b.rsrq} hint="الجودة" color={rsrqColor(b.rsrq)} />
          <Metric k="البنق" v={ping ? `${ping.ping}ms` : undefined} hint="ms" color={ping ? pingColor(ping) : undefined} />
        </View>

        {!!anchor && (
          <View style={s.anchor}>
            <View style={s.anchorL}>
              <Text style={s.anchorTxt}>المرساة</Text>
              <View style={[s.gen, { backgroundColor: anchor.tech === 'NR' ? HP.violet : HP.b4 }]}>
                <Text style={s.genTxt}>{anchor.tech === 'NR' ? '5G' : '4G'}</Text>
              </View>
              <Text style={s.anchorTxt}>{anchor.pci ? `خلية ${anchor.pci}` : ''} · {bandName(anchor.best)}</Text>
            </View>
            <Text style={[s.anchorVal, { color: aGr ? GRADE_COLOR[aGr] : C.sub }]}>{anchor.best.rsrp ?? '—'} dBm</Text>
          </View>
        )}
      </LinearGradient>

      {!!verdict && (
        <Pressable
          disabled={!onVerdict}
          onPress={onVerdict}
          style={[s.verdict, { backgroundColor: verdict.ok ? HP.okBg : HP.warnBg, borderColor: verdict.ok ? HP.okBd : HP.warnBd }]}
        >
          <View style={[s.vIc, { backgroundColor: verdict.ok ? HP.okBd : HP.warnBd }]}>
            <Text style={[s.vIcTxt, { color: verdict.ok ? HP.green : HP.amber }]}>{verdict.ok ? '✓' : '★'}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.vTitle}>{verdict.title}</Text>
            {!!verdict.sub && <Text style={[s.vSub, { color: verdict.ok ? HP.okFg : HP.warnFg }]}>{verdict.sub}</Text>}
          </View>
          {!!onVerdict && <Text style={[s.vArrow, { color: verdict.ok ? HP.okFg : HP.warnFg }]}>‹</Text>}
        </Pressable>
      )}
    </View>
  );
}

const s = sheet({
  hero: { borderRadius: 26, borderWidth: 1.5, padding: 14, paddingBottom: 14, overflow: 'hidden', gap: 12 },
  glow: { position: 'absolute', width: 220, height: 220, borderRadius: 110, top: -90, right: -70 },
  top: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' },
  tag: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  tagTxt: { fontSize: 12, fontWeight: '800' },
  dot: { width: 7, height: 7, borderRadius: 4 },
  tech: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  techTxt: { color: '#fff', fontSize: 11.5, fontWeight: '900' },
  idRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12 },
  towerBox: { width: 60, height: 60, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  kicker: { color: C.sub, fontSize: 11.5, fontWeight: '700', textAlign: 'right' },
  cellName: { color: C.text, fontSize: 22, fontWeight: '900', textAlign: 'right', lineHeight: 28 },
  cellSub: { color: C.sub, fontSize: 12.5, fontWeight: '700', textAlign: 'right' },
  sigCard: { backgroundColor: HP.inset, borderWidth: 1, borderColor: HP.insetBd, borderRadius: 18, padding: 12, gap: 8 },
  sigTop: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  valRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  big: { color: C.text, fontSize: 38, fontWeight: '900', lineHeight: 44 },
  unit: { color: C.sub, fontSize: 12, fontWeight: '700' },
  gradePill: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 4 },
  gradeTxt: { fontSize: 13, fontWeight: '900' },
  segs: { flexDirection: 'row', gap: 3, direction: 'ltr' },
  seg: { flex: 1, height: 9, borderRadius: 3 },
  scale: { flexDirection: 'row', justifyContent: 'space-between', direction: 'ltr' },
  scaleTxt: { color: C.muted, fontSize: 10, fontWeight: '700' },
  metrics: { flexDirection: 'row-reverse', gap: 8 },
  m: { flex: 1, backgroundColor: HP.inset, borderWidth: 1, borderColor: HP.insetBd, borderRadius: 14, paddingTop: 0, paddingBottom: 7, alignItems: 'center', overflow: 'hidden' },
  mBar: { alignSelf: 'stretch', height: 3, marginBottom: 6 },
  mk: { color: C.sub, fontSize: 11, fontWeight: '700' },
  mv: { color: C.text, fontSize: 18, fontWeight: '900', marginTop: 1 },
  mh: { color: C.muted, fontSize: 9.5, fontWeight: '700' },
  anchor: {
    flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginTop: 0,
    backgroundColor: HP.inset, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: HP.insetBd, paddingHorizontal: 12, paddingVertical: 9,
  },
  anchorL: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, flexShrink: 1 },
  anchorTxt: { color: C.text, opacity: 0.85, fontSize: 12.5, fontWeight: '700' },
  anchorVal: { fontSize: 13, fontWeight: '900' },
  gen: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 },
  genTxt: { color: '#fff', fontSize: 10.5, fontWeight: '900' },
  verdict: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 18, padding: 13 },
  vIc: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  vIcTxt: { fontSize: 17, fontWeight: '900' },
  vTitle: { color: C.text, fontSize: 14.5, fontWeight: '900', textAlign: 'right' },
  vSub: { fontSize: 12, fontWeight: '600', textAlign: 'right', marginTop: 2, lineHeight: 18 },
  vArrow: { fontSize: 20, fontWeight: '800' },
});
