/**
 * SignalReadout — مربعات RSRP · SINR · RSRQ (الألوان من rsrpLevel/sinrLevel/rsrqLevel الموجودة)،
 * و HeroReading — الرقم الكبير مع الوحدة والسهم.
 * الترتيب يتبع القراءة: بالعربي RSRP يمين، بالإنجليزي يسار. تحت ٣٣٠ الوحدة تنزل تحت الرقم.
 */
import { useState } from 'react';
import { StyleSheet, LayoutChangeEvent, View as RNView } from 'react-native';
import { View, Text } from '../../i18n/rn';
import { rsrpLevel, rsrqLevel, sinrLevel } from '../../utils/signal';
import { Icon, IconName } from '../Icon';
import { TrendMark, Trend } from '../AimMeter';
import { HP, NUM, levelOnField } from './palette';

const LRM = '‎';
/** «‎-95» — علامة LRM قبل السالب عشان ما ينقلب بالعربي */
export const fmtSigned = (v?: number, digits = 0) => (v === undefined || !Number.isFinite(v) ? '—' : `${LRM}${v.toFixed(digits)}`);

function Tile({ label, icon, value, unit, color, stacked }: {
  label: string; icon: IconName; value: string; unit: string; color: string; stacked: boolean;
}) {
  return (
    <View style={st.tile} accessible accessibilityLabel={`${label} ${value} ${unit}`}>
      <View style={st.tileHead}>
        <Icon name={icon} size={15} color={color} />
        <Text style={st.tileLbl} numberOfLines={1}>{label}</Text>
      </View>
      {stacked ? (
        <>
          <Text style={[st.val, NUM, { color }]} maxFontSizeMultiplier={1.3} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
          <Text style={st.unitBelow}>{unit}</Text>
        </>
      ) : (
        <Text style={[st.val, NUM, { color }]} maxFontSizeMultiplier={1.3} numberOfLines={1} adjustsFontSizeToFit>
          {value}<Text style={st.unit}>{` ${unit}`}</Text>
        </Text>
      )}
    </View>
  );
}

export function SignalReadout({ rsrp, sinr, rsrq, compact }: {
  rsrp?: number; sinr?: number; rsrq?: number;
  /** يجبر الوضع المضغوط (بدونه يقيس العرض) */
  compact?: boolean;
}) {
  const [w, setW] = useState(0);
  const stacked = compact ?? (w > 0 && w < 330);
  const onLay = (e: LayoutChangeEvent) => { const nw = Math.round(e.nativeEvent.layout.width); if (nw !== w) setW(nw); };
  return (
    <View style={st.row} onLayout={onLay}>
      <Tile label="RSRP" icon="tower" value={fmtSigned(rsrp)} unit="dBm" color={levelOnField(rsrpLevel(rsrp))} stacked={stacked} />
      <Tile label="SINR" icon="bands" value={fmtSigned(sinr)} unit="dB" color={levelOnField(sinrLevel(sinr))} stacked={stacked} />
      <Tile label="RSRQ" icon="chart" value={fmtSigned(rsrq)} unit="dB" color={levelOnField(rsrqLevel(rsrq))} stacked={stacked} />
    </View>
  );
}

/** الرقم الكبير (RSRP افتراضياً) + الوحدة + السهم */
export function HeroReading({ value, unit = 'dBm', label, trend, tech }: {
  value?: number; unit?: string; label?: string; trend?: Trend; tech?: 'LTE' | 'NR';
}) {
  const c = levelOnField(rsrpLevel(value));
  return (
    <View style={st.hero} accessible accessibilityLabel={`${label ?? 'RSRP'} ${fmtSigned(value)} ${unit}`}>
      {label ? <Text style={st.heroLbl}>{label}</Text> : null}
      {/* رقم + وحدة = ترتيب ثابت (‎-95 dBm) بكل اللغات */}
      <RNView style={st.heroRow}>
        {trend ? <TrendMark t={trend} light /> : null}
        <Text style={[st.heroVal, NUM, { color: value === undefined ? HP.onFieldSub : c }]} maxFontSizeMultiplier={1.3}>{fmtSigned(value)}</Text>
        <Text style={st.heroUnit}>{unit}</Text>
        {tech ? <RNView style={[st.techPill, { backgroundColor: tech === 'NR' ? HP.accentStrong : HP.primaryStrong }]}><Text style={st.techTxt}>{tech === 'NR' ? '5G' : '4G'}</Text></RNView> : null}
      </RNView>
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row-reverse', gap: 8 },
  tile: {
    flex: 1, minHeight: 72, backgroundColor: HP.field, borderRadius: 18, borderWidth: 1, borderColor: HP.fieldLine,
    borderTopColor: HP.fieldEdge, paddingVertical: 10, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', gap: 4,
  },
  tileHead: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5 },
  tileLbl: { color: HP.onFieldSub, fontSize: 12, fontWeight: '700' },
  val: { fontSize: 21, fontWeight: '800', textAlign: 'center' },
  unit: { fontSize: 12, fontWeight: '600', color: HP.onFieldSub },
  unitBelow: { fontSize: 11, fontWeight: '600', color: HP.onFieldSub, marginTop: -3 },
  hero: { alignItems: 'center', gap: 2 },
  heroLbl: { color: HP.onFieldSub, fontSize: 13, fontWeight: '700' },
  heroRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  heroVal: { fontSize: 44, fontWeight: '800' },
  heroUnit: { color: HP.onFieldSub, fontSize: 14, fontWeight: '600' },
  techPill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'center' },
  techTxt: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
});
