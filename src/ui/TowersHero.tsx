/**
 * بطاقة «متصل الحين» في صفحة الأبراج (تصميم حسن ٢٨ ديسمبر): الخلية + رسمة البرج + القوة بشريط مقطّع
 * + SINR/RSRQ/البنق + النطاقات وأقوى خلية قريبة. HP = ألوان شاشات الأبراج.
 */
import { ReactNode } from 'react';
import { useWindowDimensions, View as RNView } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { View, Text } from '../i18n/rn';
import { TowerGroup, cellGrade, GRADE_LABEL, GRADE_COLOR, bandName } from '../utils/towers';
import { OperatorBadge } from './OperatorBadge';
import { TowerPing } from '../store/towerPing';
import { isDark } from './theme';
import { sheet } from '../i18n';
import { Glow, K, PG } from './PageKit';
import { Icon } from './Icon';
import { SigBars } from './LockDeck';
import { TowerIcon } from './ReadingsHero';
import { TowerScene } from './TowerArt';
import { FONT } from './fonts';
import { ltr } from './deck';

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

const SEGS = ['#ff3d6a', '#ff5a3d', '#ff8a1f', '#ffb01f', '#ffd21f', '#c8e02b', '#8fe03a', '#4fdc5a', '#2fd06a', '#1fc07a'];
type Mark = { t: string; c: string };
const good: Mark = { t: 'ممتاز', c: HP.green }, ok: Mark = { t: 'جيد', c: isDark ? '#9be15d' : '#3f8f1f' }, mid: Mark = { t: 'متوسط', c: HP.amber }, low: Mark = { t: 'ضعيف', c: HP.red };
const sinrMark = (v?: number) => (v === undefined ? undefined : v >= 20 ? good : v >= 10 ? ok : v >= 0 ? mid : low);
const rsrqMark = (v?: number) => (v === undefined ? undefined : v >= -10 ? good : v >= -13 ? ok : v >= -15 ? mid : low);
const pingMark = (p?: TowerPing) => (!p ? undefined : p.score >= 85 ? good : p.score >= 70 ? ok : p.score >= 45 ? mid : low);

function Metric({ k, icon, v, unit, mark }: { k: string; icon: ReactNode; v?: number; unit: string; mark?: Mark }) {
  return (
    <View style={s.m}>
      <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 5 }}>{icon}<Text style={s.mk}>{k}</Text></View>
      <RNView style={{ flexDirection: 'row', alignItems: 'baseline', gap: 2 }}>
        <Text style={[s.mv, !!mark && { color: mark.c }]} numberOfLines={1}>{v ?? '—'}</Text>
        {v !== undefined && <Text style={[s.mu, !!mark && { color: mark.c }]}>{unit}</Text>}
      </RNView>
      <Text style={[s.mh, !!mark && { color: mark.c }]}>{mark?.t ?? '—'}</Text>
    </View>
  );
}

export function TowersHero({ primary, anchor, ping, op, bands, near }: {
  primary: TowerGroup;
  /** شركة البرج (وقت التجوال = الشركة المستضيفة) */
  op?: string | null;
  /** الخلية الثانية المتصلة بتقنية ثانية (مرساة 4G مع 5G مثلاً) */
  anchor?: TowerGroup;
  ping?: TowerPing;
  /** الترددات المستخدمة الحين */
  bands: string;
  /** أقوى خلية مجاورة */
  near?: TowerGroup;
}) {
  const b = primary.best;
  const gr = cellGrade(b);
  const col = GRADE_COLOR[gr];
  const lit = b.rsrp === undefined ? 0 : Math.max(1, Math.round(rsrpFrac(b.rsrp) * SEGS.length));
  const art = useWindowDimensions().width < 370 ? 132 : 158;
  const tech = anchor ? '5G NSA' : primary.tech === 'NR' ? '5G SA' : '4G LTE';

  return (
    <Glow style={{ gap: 8 }}>
      <View style={s.top}>
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <View style={s.live}><View style={s.dot} /><Text style={s.liveT}>متصل الحين</Text><OperatorBadge name={op} small noEvent /></View>
          <View style={s.idRow}>
            <TowerIcon size={44} color={col} />
            <View style={{ flexShrink: 1, minWidth: 0 }}>
              <Text style={s.lbl} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>رقم الخلية (PCI)</Text>
              <Text style={s.id} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{primary.pci ?? '—'}</Text>
              {!!primary.site && <Text style={s.lbl} numberOfLines={1}>البرج {ltr(String(primary.site))}</Text>}
            </View>
          </View>
        </View>
        <View style={{ width: art, alignItems: 'center' }}>
          <TowerScene w={art} h={106} hills={false} />
          <LinearGradient colors={['#8a4bff', '#5a28d8']} style={s.tech}><Text style={s.techT} maxFontSizeMultiplier={1}>{tech}</Text></LinearGradient>
        </View>
      </View>

      <View style={s.sig}>
        <View style={[s.grade, { backgroundColor: col + '26', borderColor: col }]}><Text style={[s.gradeT, { color: col }]}>{GRADE_LABEL[gr]}</Text></View>
        <RNView style={{ flex: 1, gap: 5 }}>
          <RNView style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}><Text style={s.big} maxFontSizeMultiplier={1.1}>{b.rsrp ?? '—'}</Text><Text style={s.unit}>dBm</Text></RNView>
          {/* من اليسار (ضعيف) لليمين (ممتاز) باللغتين */}
          <RNView style={{ flexDirection: 'row', gap: 3 }}>{SEGS.map((c, i) => <RNView key={c} style={{ flex: 1, height: 9, borderRadius: 3, backgroundColor: i < lit ? c : K.track }} />)}</RNView>
        </RNView>
      </View>

      <View style={{ flexDirection: 'row-reverse', gap: 7 }}>
        <Metric k="SINR" v={b.sinr} unit="dB" mark={sinrMark(b.sinr)} icon={<PG n="pulse" size={17} color={K.blue} />} />
        <Metric k="RSRQ" v={b.rsrq} unit="dB" mark={rsrqMark(b.rsrq)} icon={<SigBars on={4} size={15} color={K.blue} />} />
        <Metric k="البنق" v={ping?.ping} unit="ms" mark={pingMark(ping)} icon={<Icon name="clock" size={16} color={K.violet} />} />
      </View>

      <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 7 }}>
        <View style={[s.pill, bands.length > 9 && { flexBasis: '100%' }]}>
          <Icon name="layers" size={18} color={K.violet} />
          <Text style={s.pillL}>النطاقات</Text>
          <Text style={s.pillV} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{ltr(bands || '—')}</Text>
        </View>
        {!!near && (
          <View style={s.pill}>
            <Text style={s.pillL} numberOfLines={1}>أقوى خلية قريبة</Text>
            <Text style={[s.pillV, { color: GRADE_COLOR[cellGrade(near.best)] }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{ltr(`${near.best.rsrp ?? '—'} dBm`)}</Text>
          </View>
        )}
      </View>

      {!!anchor && (
        <View style={s.pill}>
          <PG n="link" size={18} color={K.blue} />
          <Text style={[s.pillL, { flex: 1, textAlign: 'right' }]} numberOfLines={1}>{`ومعها ${anchor.tech === 'NR' ? '5G' : '4G'} · خلية ${anchor.pci ?? '—'} · ${bandName(anchor.best)}`}</Text>
          <Text style={[s.pillV, { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', color: GRADE_COLOR[cellGrade(anchor.best)] }]}>{ltr(`${anchor.best.rsrp ?? '—'} dBm`)}</Text>
        </View>
      )}
    </Glow>
  );
}

const s = sheet({
  top: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 4 },
  live: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  dot: { width: 11, height: 11, borderRadius: 6, backgroundColor: '#2fd06a' },
  liveT: { color: K.green, fontSize: 13, lineHeight: 20, fontWeight: '800' },
  idRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, marginTop: 6 },
  lbl: { color: K.sub, fontSize: 11.5, lineHeight: 18, fontWeight: '600', textAlign: 'right' },
  id: { color: K.text, fontSize: 27, lineHeight: 34, fontFamily: FONT.numHeavy, textAlign: 'right' },
  tech: { position: 'absolute', top: 0, left: 0, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 3, borderWidth: 1, borderColor: '#c79bff' },
  techT: { color: '#fff', fontSize: 12.5, lineHeight: 18, fontFamily: FONT.num },
  sig: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, borderRadius: 16, borderWidth: 1.2, borderColor: K.innerLine, backgroundColor: K.inner, paddingHorizontal: 12, paddingTop: 4, paddingBottom: 11 },
  grade: { borderRadius: 999, borderWidth: 1.4, paddingHorizontal: 15, paddingVertical: 4 },
  gradeT: { fontSize: 14, lineHeight: 22, fontWeight: '800' },
  big: { color: K.text, fontSize: 35, lineHeight: 43, fontFamily: FONT.numHeavy },
  unit: { color: K.sub, fontSize: 13, fontFamily: FONT.numSemi },
  m: { flex: 1, minWidth: 0, alignItems: 'center', borderRadius: 16, borderWidth: 1.2, borderColor: K.innerLine, backgroundColor: K.inner, paddingVertical: 7 },
  mk: { color: K.text, fontSize: 12.5, lineHeight: 19, fontWeight: '700' },
  mv: { color: K.text, fontSize: 21, lineHeight: 28, fontFamily: FONT.numHeavy },
  mu: { color: K.sub, fontSize: 11.5, fontFamily: FONT.numSemi },
  mh: { color: K.sub, fontSize: 11.5, lineHeight: 18, fontWeight: '700' },
  pill: { flex: 1, minWidth: 0, minHeight: 40, flexDirection: 'row-reverse', alignItems: 'center', gap: 6, borderRadius: 14, borderWidth: 1.2, borderColor: K.innerLine, backgroundColor: K.inner, paddingHorizontal: 9 },
  pillL: { color: K.sub, fontSize: 11.5, lineHeight: 18, fontWeight: '700' },
  pillV: { flex: 1, minWidth: 0, color: K.text, fontSize: 13, lineHeight: 19, fontFamily: FONT.num, textAlign: 'left' },
});
