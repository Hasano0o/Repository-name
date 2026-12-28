import { StyleSheet, View as RNView } from 'react-native';
import { View, Text } from '../i18n/rn';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import { K, PG } from './PageKit';
import { FONT } from './fonts';
import { isDark } from './theme';
import { fmtBytes } from '../utils/format';

import { sheet } from '../i18n';
/**
 * حلقة استهلاك الشهر (تصميم حسن ٢٨ ديسمبر): التنزيل يمين والرفع يسار.
 * فيه حد للباقة ← الحلقة = كم استهلكت منه · بدون حد ← أزرق تنزيل وبنفسجي رفع.
 */
export function UsageRing({ download, upload, limit = 0, size = 150 }: { download: number; upload: number; limit?: number; size?: number }) {
  const stroke = 13, r = (size - stroke) / 2 - 4, c = 2 * Math.PI * r, cx = size / 2;
  const total = download + upload, d = total ? download / total : 0;
  const pct = limit > 0 ? Math.min(1, total / limit) : 0;
  const ring = { cx, cy: cx, r, fill: 'none', transform: `rotate(-90 ${cx} ${cx})` };
  return (
    <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' }}>
      <Stat icon="trayDown" color={K.blue} label="تنزيل" value={fmtBytes(download)} />
      <RNView style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
          <Defs><LinearGradient id="ringG" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={isDark ? '#c85cff' : '#8a45f0'} /><Stop offset="0.5" stopColor={isDark ? '#5a5cff' : '#3f5cf5'} /><Stop offset="1" stopColor={isDark ? '#1fd0ff' : '#1f8cff'} /></LinearGradient></Defs>
          <Circle cx={cx} cy={cx} r={r} stroke={K.track} strokeWidth={stroke} fill="none" />
          {limit > 0 ? (
            <>
              {isDark && <Circle {...ring} stroke="url(#ringG)" strokeWidth={stroke + 7} opacity={0.22} strokeLinecap="round" strokeDasharray={`${c * pct} ${c}`} />}
              <Circle {...ring} stroke="url(#ringG)" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${c * pct} ${c}`} />
            </>
          ) : total > 0 && (
            <>
              <Circle {...ring} stroke={K.blue} strokeWidth={stroke} strokeDasharray={`${c * d} ${c}`} />
              <Circle {...ring} stroke={K.violet} strokeWidth={stroke} strokeDasharray={`${c * (1 - d)} ${c}`} strokeDashoffset={-c * d} />
            </>
          )}
        </Svg>
        <PG n="db" size={24} color={K.blue} />
        <Text style={[s.total, { maxWidth: size - 40 }, size < 140 && { fontSize: 16.5, lineHeight: 24 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1}>{fmtBytes(total)}</Text>
        <Text style={s.of} numberOfLines={1} maxFontSizeMultiplier={1}>{limit > 0 ? `من ${limit >= 1e12 ? limit / 1e12 + ' تيرا' : fmtBytes(limit).replace('.00', '')}` : 'الإجمالي'}</Text>
      </RNView>
      <Stat icon="trayUp" color={K.violet} label="رفع" value={fmtBytes(upload)} />
    </View>
  );
}

function Stat({ icon, color, label, value }: { icon: 'trayUp' | 'trayDown'; color: string; label: string; value: string }) {
  return (
    <View style={{ flex: 1, minWidth: 0, alignItems: 'center', gap: 2 }}>
      <PG n={icon} size={30} color={color} w={2} />
      <Text style={s.val} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{value}</Text>
      <Text style={s.lbl}>{label}</Text>
    </View>
  );
}

const s = sheet({
  total: { color: K.text, fontSize: 20, lineHeight: 27, fontFamily: FONT.numHeavy },
  of: { color: K.sub, fontSize: 12.5, lineHeight: 19, fontWeight: '700' },
  val: { color: K.text, fontSize: 15.5, lineHeight: 22, fontFamily: FONT.num },
  lbl: { color: K.sub, fontSize: 12.5, lineHeight: 19, fontWeight: '600' },
});
