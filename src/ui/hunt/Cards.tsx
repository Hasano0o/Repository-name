/**
 * بطاقات الصيد: HuntHeader · TargetCellChip · TargetCard · TowerListItem · FoundCard · HuntStateCard · DemoNotice.
 * المصطلحات (قرار ٢٨ نوفمبر): «برج» للكلام العام ورقم eNB، وأي PCI = «خلية».
 */
import { ReactNode } from 'react';
import { StyleSheet, View as RNView, Pressable } from 'react-native';
import { View, Text } from '../../i18n/rn';
import { EN_MODE, tr } from '../../i18n';
import { fmtKm } from '../../utils/towerDbCore';
import { dirName } from '../../utils/huntCore';
import { PressScale, SuccessCheck } from '../moments';
import { Icon, IconName } from '../Icon';
import { HP, NUM, ltr, fmtDeg } from './palette';
import { towerColor } from './DialLayers';
import { fmtSigned } from './SignalReadout';

const ROW = EN_MODE ? 'row' : 'row-reverse';

// ═══ HuntHeader ═══

export function HuntHeader({ title, sub, icon = 'target', status, muted, onToggleMute }: {
  title: string;
  sub?: string;
  icon?: IconName;
  status?: { text: string; tone: 'idle' | 'warm' | 'found' | 'err' };
  muted?: boolean;
  onToggleMute?: () => void;
}) {
  const toneColor = status?.tone === 'found' ? HP.foundText : status?.tone === 'warm' ? HP.warnText : status?.tone === 'err' ? HP.errorText : HP.sub;
  return (
    <View style={st.header}>
      <View style={st.headTop}>
        {status ? (
          <RNView style={[st.pill, { flexDirection: ROW, borderColor: toneColor }]}>
            <RNView style={[st.dot, { backgroundColor: toneColor }]} />
            <Text style={[st.pillTxt, { color: toneColor }]}>{status.text}</Text>
          </RNView>
        ) : <RNView />}
        {onToggleMute ? (
          <Pressable onPress={onToggleMute} hitSlop={8} accessibilityRole="switch" accessibilityState={{ checked: !muted }}
            accessibilityLabel={muted ? 'شغّل الصوت' : 'اكتم الصوت'} style={st.mute}>
            <Icon name={muted ? 'mic-off' : 'sound'} size={20} color={HP.text} />
          </Pressable>
        ) : null}
      </View>
      <RNView style={{ flexDirection: ROW, alignItems: 'center', gap: 8 }}>
        <Text style={st.hTitle} accessibilityRole="header">{title}</Text>
        <Icon name={icon} size={24} color={HP.primaryText} />
      </RNView>
      {sub ? <Text style={st.hSub}>{sub}</Text> : null}
    </View>
  );
}

// ═══ TargetCellChip ═══

export function TargetCellChip({ pci, enb, state, onEdit, onClear }: {
  pci?: string; enb?: number;
  state: 'idle' | 'watching' | 'neighbour' | 'serving';
  onEdit?: () => void; onClear?: () => void;
}) {
  const c = state === 'serving' ? HP.foundOnField : state === 'neighbour' ? HP.warnOnField : state === 'watching' ? HP.accentOnField : HP.onFieldSub;
  const txt = state === 'idle' || !pci ? 'حدّد خلية تبيها'
    : state === 'serving' ? (enb ? `وصلت لخلية ${pci} · البرج ${enb}` : `وصلت لخلية ${pci}`)
      : state === 'neighbour' ? `خلية ${pci} قريبة — كمّل` : `خلية ${pci} · ننتظرها`;
  return (
    <Pressable onPress={onEdit} accessibilityRole="button" accessibilityLabel={txt}
      style={[st.chip, { flexDirection: ROW, borderColor: c, borderStyle: state === 'idle' ? 'dashed' : 'solid' }]}>
      <Icon name={state === 'serving' ? 'check' : 'target'} size={16} color={c} />
      <Text style={[st.chipTxt, NUM, { color: c }]} numberOfLines={1}>{txt}</Text>
      {onClear && state !== 'idle' ? (
        <Pressable onPress={onClear} hitSlop={10} accessibilityRole="button" accessibilityLabel="امسح الخلية المستهدفة" style={st.chipX}>
          <Text style={st.chipXTxt}>✕</Text>
        </Pressable>
      ) : null}
    </Pressable>
  );
}

// ═══ TargetCard ═══

/** بطاقة الخلية المستهدفة: PCI + رقم البرج + التردد والتقنية */
export function TargetCard({ pci, enb, band, bandName, tech }: {
  pci?: string; enb?: number; band?: string; bandName?: string; tech: 'LTE' | 'NR';
}) {
  return (
    <View style={st.target}>
      <View style={st.targetHalf}>
        <Text style={st.tLbl}>الخلية المستهدفة</Text>
        <RNView style={{ flexDirection: ROW, alignItems: 'center', gap: 6 }}>
          <Icon name="tower" size={18} color={HP.primaryOnField} />
          <Text style={[st.tVal, NUM]}>{pci ? `PCI ${pci}` : '—'}</Text>
        </RNView>
        {enb ? <Text style={[st.tSub, NUM]}>{`البرج ${enb}`}</Text> : null}
      </View>
      <RNView style={st.vline} />
      <View style={st.targetHalf}>
        <Text style={st.tLbl}>التردد</Text>
        <RNView style={{ flexDirection: ROW, alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
          {band ? <RNView style={[st.band, { borderColor: HP.primary }]}><Text style={[st.bandTxt, NUM, { color: HP.primaryOnField }]}>{band}</Text></RNView> : null}
          <RNView style={[st.band, { borderColor: tech === 'NR' ? HP.accent : HP.primary }]}>
            <Text style={[st.bandTxt, { color: tech === 'NR' ? HP.accentOnField : HP.primaryOnField }]}>{tech === 'NR' ? '5G' : '4G'}</Text>
          </RNView>
        </RNView>
        {bandName ? <Text style={st.tSub}>{bandName}</Text> : null}
      </View>
    </View>
  );
}

// ═══ TowerListItem ═══

export function TowerListItem({ enb, pci, band, km, bearing, colorIndex, reach, onAction }: {
  enb?: number; pci?: string; band?: string; km?: number; bearing?: number; colorIndex: number;
  reach: 'serving' | 'heard' | 'far';
  onAction?: () => void;
}) {
  const c = towerColor({ colorIndex, serving: reach === 'serving' });
  const title = enb ? `البرج ${enb}` : pci ? `خلية ${pci}` : 'برج';
  const line2 = [pci && enb ? `خلية ${pci}` : '', band ?? ''].filter(Boolean).join(' · ');
  const line3 = [km !== undefined ? tr(fmtKm(km)) : '', bearing !== undefined ? tr(dirName(bearing)) : ''].filter(Boolean).join(' · ');
  return (
    <View style={st.tower}>
      <RNView style={[st.tDot, { backgroundColor: c }]} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[st.towerTitle, NUM]} numberOfLines={1}>{title}</Text>
        {line2 ? <Text style={[st.towerSub, NUM]} numberOfLines={1}>{line2}</Text> : null}
        {line3 ? <Text style={[st.towerSub, NUM]} numberOfLines={1}>{line3}</Text> : null}
      </View>
      {reach === 'serving' ? (
        <RNView style={[st.badge, { borderColor: HP.foundText }]}><Text style={[st.badgeTxt, { color: HP.foundText }]}>متصل الحين</Text></RNView>
      ) : (
        <PressScale onPress={onAction} style={[st.act, { backgroundColor: reach === 'heard' ? HP.primaryStrong : HP.accentStrong }]}>
          <Text style={st.actTxt} numberOfLines={1}>{reach === 'heard' ? 'ثبّت على الخلية' : 'صيد'}</Text>
        </PressScale>
      )}
    </View>
  );
}

// ═══ FoundCard ═══

export function FoundCard({ deg, start, now, onSave, onRetry, play = 0 }: {
  deg: number;
  start?: { rsrp?: number };
  now?: { rsrp?: number };
  onSave?: () => void;
  onRetry?: () => void;
  /** يتغيّر ← تنعاد حركة ✓ */
  play?: number;
}) {
  const gain = start?.rsrp !== undefined && now?.rsrp !== undefined ? Math.round(now.rsrp - start.rsrp) : undefined;
  return (
    <View style={st.found}>
      <SuccessCheck size={64} color={HP.found} play={play} buzz={false} />
      <Text style={st.foundTitle}>هنا أفضل اتجاه، ثبّتها</Text>
      <Text style={[st.foundSub, NUM]}>{`${tr(dirName(deg))} · ${fmtDeg(deg)}`}</Text>
      {gain !== undefined && gain > 0 ? <Text style={[st.foundGain, NUM]}>{`تحسّنت ${ltr(`${gain} dB`)}`}</Text> : null}
      <Text style={st.foundHint}>لا تحرّكها بعد</Text>
      <RNView style={{ flexDirection: ROW, gap: 10, alignSelf: 'stretch', marginTop: 6 }}>
        {/* PressScale يطبّق الستايل على الداخل — العرض المتساوي من الغلاف */}
        <RNView style={{ flex: 1 }}>
          <PressScale onPress={onSave} style={[st.btn, { backgroundColor: HP.found }]}>
            <Text style={[st.btnTxt, { color: HP.onFound }]} numberOfLines={1}>احفظ الاتجاه</Text>
          </PressScale>
        </RNView>
        <RNView style={{ flex: 1 }}>
          <PressScale onPress={onRetry} style={[st.btn, st.btnGhost]}>
            <Text style={[st.btnTxt, { color: HP.onField }]} numberOfLines={1}>أعد الصيد</Text>
          </PressScale>
        </RNView>
      </RNView>
    </View>
  );
}

// ═══ HuntStateCard ═══

export type HuntStateKind = 'loading' | 'nomod' | 'nosensor' | 'calibrate' | 'nosignal' | 'nolocation' | 'nocells';

const STATE_COPY: Record<HuntStateKind, { icon: IconName; title: string; body: string; action?: string }> = {
  loading: { icon: 'compass', title: 'نجهّز البوصلة…', body: 'لحظة ونبدأ' },
  nomod: { icon: 'refresh', title: 'حدّث التطبيق', body: 'البوصلة تحتاج آخر نسخة من Bandly', action: 'حدّث الحين' },
  nosensor: { icon: 'compass', title: 'جوالك ما فيه بوصلة', body: 'نكمّل بالعدّاد والصوت بدون اتجاه' },
  calibrate: { icon: 'compass', title: 'البوصلة تحتاج معايرة', body: 'حرّك الجوال بشكل ٨ في الهوا مرتين' },
  nosignal: { icon: 'wifi', title: 'ننتظر قراءة الراوتر…', body: 'تأكد إن الجوال على واي فاي الراوتر', action: 'أعد الاتصال' },
  nolocation: { icon: 'pin', title: 'نحتاج موقعك', body: 'عشان نعرف اتجاه البرج الحقيقي — بدونه نعتمد على لف الأنتنا', action: 'اسمح بالموقع' },
  nocells: { icon: 'tower', title: 'راوترك ما يعرض الأبراج حوله', body: 'الصيد يشتغل على قراءة البرج المتصل بس' },
};

export function HuntStateCard({ kind, onAction }: { kind: HuntStateKind; onAction?: () => void }) {
  const c = STATE_COPY[kind];
  return (
    <View style={st.state} accessible accessibilityLabel={`${c.title}. ${c.body}`}>
      <RNView style={st.stateIcon}><Icon name={c.icon} size={24} color={HP.primaryText} /></RNView>
      <Text style={st.stateTitle}>{c.title}</Text>
      <Text style={st.stateBody}>{c.body}</Text>
      {c.action && onAction ? (
        <PressScale onPress={onAction} style={[st.btn, { backgroundColor: HP.primaryStrong, alignSelf: 'stretch' }]}>
          <Text style={[st.btnTxt, { color: HP.onPrimary }]}>{c.action}</Text>
        </PressScale>
      ) : null}
    </View>
  );
}

// ═══ DemoNotice ═══

export function DemoNotice({ children }: { children?: ReactNode }) {
  return (
    <View style={st.demo}>
      <Icon name="bulb" size={18} color={HP.warnText} />
      <Text style={st.demoTxt}>{children ?? 'قراءات تجريبية للعرض بس — مو بيانات راوتر حقيقية'}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  header: { alignItems: 'center', gap: 4 },
  headTop: { flexDirection: 'row-reverse', alignSelf: 'stretch', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 },
  pill: { alignItems: 'center', gap: 6, borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  pillTxt: { fontSize: 12, fontWeight: '800' },
  mute: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  hTitle: { color: HP.text, fontSize: 23, fontWeight: '800' },
  hSub: { color: HP.sub, fontSize: 13, fontWeight: '600', textAlign: 'center' },

  chip: {
    alignItems: 'center', gap: 8, minHeight: 44, borderRadius: 999, borderWidth: 1.5,
    paddingHorizontal: 14, backgroundColor: HP.field, alignSelf: 'stretch',
  },
  chipTxt: { flex: 1, fontSize: 14, fontWeight: '700', textAlign: 'right' },
  chipX: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  chipXTxt: { color: HP.onFieldSub, fontSize: 15, fontWeight: '700' },

  target: {
    flexDirection: 'row-reverse', backgroundColor: HP.field, borderRadius: 22, borderWidth: 1, borderColor: HP.fieldLine,
    borderTopColor: HP.fieldEdge, paddingVertical: 12, paddingHorizontal: 10,
  },
  targetHalf: { flex: 1, alignItems: 'center', gap: 4 },
  vline: { width: 1, backgroundColor: HP.fieldLine, marginVertical: 4 },
  tLbl: { color: HP.onFieldSub, fontSize: 12, fontWeight: '700' },
  tVal: { color: HP.onField, fontSize: 18, fontWeight: '800' },
  tSub: { color: HP.onFieldSub, fontSize: 12, fontWeight: '600' },
  band: { borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  bandTxt: { fontSize: 13, fontWeight: '800' },

  tower: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 12, backgroundColor: HP.surface, borderRadius: 18,
    borderWidth: 1, borderColor: HP.surfaceLine, paddingVertical: 12, paddingHorizontal: 14,
  },
  tDot: { width: 14, height: 14, borderRadius: 7 },
  towerTitle: { color: HP.text, fontSize: 15, fontWeight: '800', textAlign: 'right' },
  towerSub: { color: HP.sub, fontSize: 12, fontWeight: '600', textAlign: 'right' },
  badge: { borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  badgeTxt: { fontSize: 12, fontWeight: '800' },
  act: { minHeight: 44, borderRadius: 14, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  actTxt: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },

  found: {
    alignItems: 'center', gap: 4, backgroundColor: HP.field, borderRadius: 24, borderWidth: 1.5,
    borderColor: HP.found, borderTopColor: HP.found, padding: 18,
  },
  foundTitle: { color: HP.foundOnField, fontSize: 20, fontWeight: '800', textAlign: 'center', marginTop: 6 },
  foundSub: { color: HP.onField, fontSize: 15, fontWeight: '700' },
  foundGain: { color: HP.foundOnField, fontSize: 14, fontWeight: '800' },
  foundHint: { color: HP.onFieldSub, fontSize: 12, fontWeight: '600' },
  btn: { minHeight: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  btnGhost: { borderWidth: 1.5, borderColor: HP.fieldLine },
  btnTxt: { fontSize: 15, fontWeight: '800' },

  state: {
    alignItems: 'center', gap: 6, backgroundColor: HP.surface, borderRadius: 22, borderWidth: 1, borderColor: HP.surfaceLine,
    padding: 18,
  },
  stateIcon: {
    width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1.5, borderColor: HP.surfaceLine,
  },
  stateTitle: { color: HP.text, fontSize: 16, fontWeight: '800', textAlign: 'center' },
  stateBody: { color: HP.sub, fontSize: 13, fontWeight: '600', textAlign: 'center', marginBottom: 6 },

  demo: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderRadius: 16, borderWidth: 1, borderColor: HP.surfaceLine,
    backgroundColor: HP.surface, paddingVertical: 10, paddingHorizontal: 12,
  },
  demoTxt: { flex: 1, color: HP.sub, fontSize: 12, fontWeight: '600', textAlign: 'right' },
});
