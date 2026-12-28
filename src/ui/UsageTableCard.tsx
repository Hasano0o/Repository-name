/**
 * «تفاصيل الاستهلاك» — جدول مثل صفحة الراوتر (طلب عضو ١٣ نوفمبر)، بشكل حسن ٢٨ ديسمبر:
 * السرعة الحين · هالاتصال (تنزيل/رفع) · هالشهر (تنزيل/رفع) · مدة الاتصال · مدة الشهر.
 * كل سطر يطلع بس لو الراوتر يعطي قيمته.
 */
import { ReactNode } from 'react';
import { View, Text } from '../i18n/rn';
import type { Traffic, Usage } from '../drivers/types';
import { Icon } from './Icon';
import { Glow, Head, K } from './PageKit';
import { SG } from './SceneKit';
import { ltr } from './deck';
import { FONT } from './fonts';
import { fmtBytes, fmtRate, fmtDuration } from '../utils/format';
import { sheet } from '../i18n';

function Row({ label, down, up, last }: { label: string; down: string; up: string; last?: boolean }) {
  return (
    <View style={[s.row, last && { borderBottomWidth: 0 }]}>
      <Text style={s.label}>{label}</Text>
      <Text style={[s.val, { color: K.blue }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{ltr(`↓ ${down}`)}</Text>
      <Text style={[s.val, { color: K.violet }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{ltr(`↑ ${up}`)}</Text>
    </View>
  );
}
function Time({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <View style={s.tile}>
      {icon}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.tileL} numberOfLines={1}>{label}</Text>
        <Text style={s.tileV} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65}>{value}</Text>
      </View>
    </View>
  );
}

export function UsageTableCard({ traffic, usage }: { traffic: Traffic | null; usage: Usage | null }) {
  if (!traffic && !usage) return null;
  const hasSession = traffic?.sessionDownBytes !== undefined || traffic?.sessionUpBytes !== undefined;
  const up = !!traffic && traffic.connectedSecs > 0;
  return (
    <Glow>
      <Head icon={<Icon name="trend" size={19} color="#fff" stroke={2.3} />} title="تفاصيل الاستهلاك" />
      <View style={{ marginTop: -8 }}>
        {!!traffic && <Row label="السرعة الحين" down={fmtRate(traffic.downBytesPerSec)} up={fmtRate(traffic.upBytesPerSec)} last={!hasSession && !usage} />}
        {!!traffic && hasSession && <Row label="هالاتصال" down={fmtBytes(traffic.sessionDownBytes ?? 0)} up={fmtBytes(traffic.sessionUpBytes ?? 0)} last={!usage} />}
        {!!usage && <Row label="هالشهر" down={fmtBytes(usage.downloadBytes)} up={fmtBytes(usage.uploadBytes)} last />}
      </View>
      {(up || !!usage?.monthSecs) && (
        <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
          {up && <Time icon={<SG n="stopwatch" size={24} color={K.violet} />} label="مدة الاتصال" value={fmtDuration(traffic!.connectedSecs)} />}
          {!!usage?.monthSecs && <Time icon={<SG n="calendar" size={23} color={K.violet} />} label="مدة الشهر" value={fmtDuration(usage.monthSecs)} />}
        </View>
      )}
    </Glow>
  );
}

const s = sheet({
  row: { flexDirection: 'row-reverse', alignItems: 'center', paddingVertical: 9, gap: 6, borderBottomWidth: 1, borderBottomColor: K.div },
  label: { width: 92, color: K.text, fontSize: 13, lineHeight: 20, fontWeight: '700', textAlign: 'right' },
  val: { flex: 1, minWidth: 0, fontSize: 14, fontFamily: FONT.num, textAlign: 'center' },
  tile: { flex: 1, minWidth: 0, flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderRadius: 14, borderWidth: 1.2, borderColor: K.innerLine, backgroundColor: K.inner, paddingHorizontal: 10, paddingVertical: 7 },
  tileL: { color: K.sub, fontSize: 11.5, lineHeight: 17, fontWeight: '600', textAlign: 'right' },
  tileV: { color: K.text, fontSize: 13.5, lineHeight: 21, fontWeight: '800', textAlign: 'right' },
});
