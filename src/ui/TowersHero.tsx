/**
 * ترويسة شاشة الأبراج (تصميم ٢٨ نوفمبر — صورة حسن «bandly-towers»):
 * عدّاد نصف دائري مقطّع لإشارة الخلية الأساسية + SINR/RSRQ/البنق + سطر المرساة (التقنية الثانية)
 * + شريط الحكم «أنت على أفضل برج» تحتها. ألوان الليلي والنهاري من `heroPalette`.
 */
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import { View, Text, Pressable } from '../i18n/rn';
import { TowerGroup, cellGrade, GRADE_LABEL, GRADE_COLOR, bandName, freqName } from '../utils/towers';
import { TowerPing } from '../store/towerPing';
import { C, isDark } from './theme';
import { sheet } from '../i18n';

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

const SEGS = 18;
/** موضع RSRP على العدّاد ٠–١ (‎-120 ضعيف جداً ← ‎-70 ممتاز) */
export const rsrpFrac = (v?: number) => (v === undefined ? 0 : Math.max(0, Math.min(1, (v + 120) / 50)));

function segColor(i: number) {
  const t = i / (SEGS - 1);
  return t < 0.34 ? HP.red : t < 0.67 ? HP.amber : HP.cyan;
}

/** عدّاد نصف دائري مقطّع — اختيار حسن «مقطع» (٢٨ نوفمبر) */
function SegGauge({ frac, size }: { frac: number; size: number }) {
  const r = size / 2 - 10;
  const cx = size / 2;
  const cy = size / 2;
  const on = Math.round(frac * SEGS);
  const gap = 0.045;
  const step = Math.PI / SEGS;
  const paths = Array.from({ length: SEGS }, (_, i) => {
    const a0 = Math.PI - i * step - gap / 2;
    const a1 = Math.PI - (i + 1) * step + gap / 2;
    const p = (a: number) => `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy - r * Math.sin(a)).toFixed(2)}`;
    return { d: `M ${p(a0)} A ${r} ${r} 0 0 1 ${p(a1)}`, c: i < on ? segColor(i) : HP.track };
  });
  return (
    <Svg width={size} height={size / 2 + 6}>
      {paths.map((x, i) => <Path key={i} d={x.d} stroke={x.c} strokeWidth={12} strokeLinecap="round" fill="none" />)}
    </Svg>
  );
}

const pingColor = (p: TowerPing) => (p.score >= 70 ? HP.green : p.score >= 45 ? HP.amber : HP.red);

export function TowersHero({ primary, anchor, ping, verdict, onVerdict }: {
  primary: TowerGroup;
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

  return (
    <View style={{ gap: 12 }}>
      <LinearGradient colors={HP.grad} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={s.hero}>
        <View style={s.top}>
          <View style={s.tag}>
            <View style={[s.dot, { backgroundColor: HP.cyan }]} />
            <Text style={s.tagTxt}>الخلية الأساسية</Text>
          </View>
          <View style={s.tag}><Text style={[s.tagTxt, { color: nr ? HP.violet : HP.cyan }]}>{nr ? '5G NR' : '4G LTE'}</Text></View>
        </View>

        <View style={s.gaugeWrap}>
          <SegGauge frac={rsrpFrac(b.rsrp)} size={220} />
          <View style={s.valBox}>
            <View style={s.valRow}>
              <Text style={s.unit}>dBm</Text>
              <Text style={s.big}>{b.rsrp ?? '—'}</Text>
            </View>
          </View>
        </View>
        <View style={{ alignItems: 'center' }}>
          <Text style={[s.grade, { color: GRADE_COLOR[gr], backgroundColor: HP.inset }]}>{GRADE_LABEL[gr]}</Text>
        </View>
        <Text style={s.cellLine}>
          {primary.pci ? `خلية ${primary.pci}` : 'خلية بدون رقم'} · {bandName(b)}{freq ? ` · ${freq}` : ''}{primary.site ? ` · البرج ${primary.site}` : ''}
        </Text>

        <View style={s.metrics}>
          <View style={s.m}><Text style={s.mk}>SINR</Text><Text style={s.mv}>{b.sinr ?? '—'}</Text></View>
          <View style={s.m}><Text style={s.mk}>RSRQ</Text><Text style={s.mv}>{b.rsrq ?? '—'}</Text></View>
          <View style={s.m}>
            <Text style={s.mk}>البنق</Text>
            <Text style={[s.mv, ping ? { color: pingColor(ping) } : null]}>{ping ? `${ping.ping}ms` : '—'}</Text>
          </View>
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
  hero: { borderRadius: 26, borderWidth: 1, borderColor: HP.border, padding: 16, paddingBottom: 14, overflow: 'hidden' },
  top: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' },
  tag: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, backgroundColor: HP.tagBg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  tagTxt: { color: HP.tagFg, fontSize: 12, fontWeight: '800' },
  dot: { width: 6, height: 6, borderRadius: 3 },
  gaugeWrap: { alignItems: 'center', marginTop: 6, height: 122 },
  valBox: { position: 'absolute', bottom: 0, left: 0, right: 0, alignItems: 'center' },
  valRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  big: { color: C.text, fontSize: 46, fontWeight: '900', lineHeight: 52 },
  unit: { color: C.sub, fontSize: 12, fontWeight: '700' },
  grade: { fontSize: 12, fontWeight: '800', paddingHorizontal: 12, paddingVertical: 3, borderRadius: 999, overflow: 'hidden', marginTop: 4 },
  cellLine: { color: C.text, opacity: 0.85, fontSize: 13.5, fontWeight: '700', textAlign: 'center', marginTop: 8 },
  metrics: { flexDirection: 'row-reverse', gap: 8, marginTop: 12 },
  m: { flex: 1, backgroundColor: HP.inset, borderWidth: 1, borderColor: HP.insetBd, borderRadius: 14, paddingVertical: 8, alignItems: 'center' },
  mk: { color: C.sub, fontSize: 11, fontWeight: '700' },
  mv: { color: C.text, fontSize: 18, fontWeight: '900', marginTop: 1 },
  anchor: {
    flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginTop: 10,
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
