/**
 * صفحة راوتر الفايبر (ONT) — تصميم حسن ١٥ نوفمبر بعد التعديلات:
 * هوية خاصة (فيروزي، «ألياف بصرية») · الإشارة الضوئية رقم كبير + شريط بثلاث مناطق (بدون عدّاد دائري) · التشخيص بجملة ·
 * سرعة آخر اختبار (الراوتر ما يعطيها لحظياً) · الأجهزة وآخر تحديث. اللي الراوتر ما يدعمه ينخفي أو يقول بوضوح.
 */
import React, { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, Href } from 'expo-router';
import { View, Text, Pressable } from '../i18n/rn';
import { EN_MODE, sheet, tr } from '../i18n';
import { P } from './Pro';
import { Icon, type IconName } from './Icon';
import { K } from './PageKit';
import { fitW, FONT } from './fonts';
import { isDark, tBd, tBg } from './theme';
import type { OpticReading } from '../drivers/types';
import { adviseFiber, ETH_UPLINK, fiberLevel, FiberSample } from '../utils/fiberAdvice';
import { FIBER_ZONES, FIBER_MIN, FIBER_MAX, fiberPos, fiberAgo } from '../utils/fiberBar';
import { fmtMbps } from '../utils/speedLive';

const TEAL = '#0f8f7a';
const TONE = { poor: P.red, fair: P.amber, good: P.green } as const;
const LEVEL_TXT = { excellent: 'ممتازة', good: 'جيدة', fair: 'مقبولة', poor: 'فيها مشكلة', unknown: '—' } as const;
const LEVEL_COL = { excellent: P.green, good: P.green, fair: P.amber, poor: P.red, unknown: P.sub } as const;

/** «ألياف بصرية · GPON · شغال من …» — صيغ ثابتة عشان الترجمة */
function fiberSub(mode?: string, uptime?: string): string {
  const m = mode && !/فايبر/.test(mode) ? mode : '';
  if (m && uptime) return `ألياف بصرية · ${m} · شغال من ${uptime}`;
  if (m) return `ألياف بصرية · ${m}`;
  if (uptime) return `ألياف بصرية · شغال من ${uptime}`;
  return 'ألياف بصرية';
}

interface SpeedPoint { down: number; up: number; ping: number; at: number }

export function FiberHero({ routerId, name, mode, online, optic, opticSupported, devices, uptime, updatedAt, hist,
  onAdvisor, onSpeed, onDevices, onWifiCh, wifiOnly, uplink, bare }: {
  routerId: string; name: string; mode?: string; online: boolean | null; optic: OpticReading | null; opticSupported: boolean;
  devices?: number; uptime?: string; updatedAt?: number; hist?: FiberSample[];
  onAdvisor: () => void; onSpeed: () => void; onDevices?: () => void;
  /** قناة الواي فاي — لو الدرايفر يقراها */
  onWifiCh?: () => void;
  /** راوتر واي فاي بدون فايبر (هواوي BE3 — ٤ ديسمبر): بدون «ألياف بصرية» ولا بطاقة الضوء */
  wifiOnly?: boolean;
  /** مكان بطاقة الضوء لراوتر الواي فاي: «النت جاي من…» (UplinkCard) */
  uplink?: React.ReactNode;
  /** الترويسة والضوء فوق في اللوحة الجديدة (NeoFiber) ← الباقي بس */
  bare?: boolean;
}) {
  const [speed, setSpeed] = useState<SpeedPoint | null>(null);
  const [plan, setPlan] = useState(0);
  const [, tick] = useState(0);
  useEffect(() => {
    // آخر اختبار: شاشة السرعة (bandly.lastSpeed) أو بطاقة قبل/بعد في التوجيه (bandly_speed) — الأحدث
    AsyncStorage.multiGet([`bandly.lastSpeed.${routerId}`, `bandly_speed_${routerId}`]).then(([[, a], [, b]]) => {
      const all: SpeedPoint[] = [];
      try { if (a) all.push(JSON.parse(a)); } catch {}
      try { if (b) { const p = JSON.parse(b) as { before?: SpeedPoint; after?: SpeedPoint }; if (p.before) all.push(p.before); if (p.after) all.push(p.after); } } catch {}
      const last = all.filter(x => x && x.at).sort((x, y) => y.at - x.at)[0];
      if (last) setSpeed(last);
    }).catch(() => {});
    AsyncStorage.getItem(`bandly.fiberPlan.${routerId}`).then(v => setPlan(Number(v) || 0)).catch(() => {});
  }, [routerId, updatedAt]);
  // «آخر تحديث» يتحدّث كل دقيقة
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 60_000); return () => clearInterval(t); }, []);

  const rx = optic?.rx;
  const lv = fiberLevel(rx);
  const adv = rx !== undefined ? adviseFiber(rx, optic?.tx, hist ?? []) : null;
  const off = online === false;

  return (
    <View style={{ gap: 9 }}>
      {/* الهوية */}
      {!bare && <View style={[f.id, { backgroundColor: tBg('#e3f6f1'), borderColor: tBd('#9fdccd') }]}>
        <View style={[f.idIcon, { backgroundColor: TEAL }]}><Icon name="globe" size={22} color="#ffffff" stroke={2.2} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={f.idName} numberOfLines={1} adjustsFontSizeToFit>{name}</Text>
          <Text style={f.idSub} numberOfLines={1}>{wifiOnly ? 'راوتر واي فاي' : fiberSub(mode, uptime)}</Text>
        </View>
        <View style={[f.pill, { backgroundColor: off ? P.redSoft : P.greenSoft }]}>
          <View style={[f.pillDot, { backgroundColor: off ? P.red : P.green }]} />
          <Text style={[f.pillTxt, { color: off ? P.red : P.green }]}>{off ? 'مقطوع' : 'متصل'}</Text>
        </View>
      </View>}

      {/* الإشارة الضوئية */}
      {wifiOnly && uplink}
      {!wifiOnly && !bare && <Pressable onPress={onAdvisor} style={[f.card, { borderColor: tBd('#dbe5f3') }]}>
        <View style={f.row}>
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
            <Icon name="sun" size={18} color={LEVEL_COL[lv]} stroke={2.2} />
            <Text style={f.cardTitle}>الإشارة الضوئية</Text>
          </View>
          {rx !== undefined && (
            <View style={[f.chip, { backgroundColor: lv === 'poor' ? P.redSoft : lv === 'fair' ? P.amberSoft : P.greenSoft }]}>
              <Text style={[f.chipTxt, { color: LEVEL_COL[lv] }]}>{`الإشارة ${LEVEL_TXT[lv]}`}</Text>
            </View>
          )}
        </View>

        {rx !== undefined ? (
          <>
            <Text style={[f.big, { color: LEVEL_COL[lv] }]}>
              {rx.toFixed(1)} <Text style={f.bigUnit}>dBm</Text>
            </Text>
            <View style={{ direction: 'ltr', gap: 6 }}>
              <View style={f.bar}>
                {FIBER_ZONES.map(z => (
                  <View key={z.from} style={{ flex: z.to - z.from, backgroundColor: TONE[z.tone], opacity: 0.85 }} />
                ))}
              </View>
              <View style={[f.marker, { left: `${fiberPos(rx) * 100}%` }]} />
              <View style={f.scale}>
                <Text style={f.scaleTxt}>ضعيفة</Text>
                <Text style={f.scaleTxt}>−27</Text>
                <Text style={f.scaleTxt}>ممتازة −8 إلى −24</Text>
                <Text style={f.scaleTxt}>قوية زيادة</Text>
              </View>
            </View>
            {(optic?.tx !== undefined || optic?.tempC !== undefined) && (
              <View style={f.tiles}>
                {optic?.tx !== undefined && <View style={f.tile}><Text style={f.tileLbl}>الإرسال Tx</Text><Text style={f.tileVal}>{`${optic.tx.toFixed(1)} dBm`}</Text></View>}
                {optic?.tempC !== undefined && <View style={f.tile}><Text style={f.tileLbl}>حرارة الوحدة</Text><Text style={f.tileVal}>{`${optic.tempC}°`}</Text></View>}
              </View>
            )}
            {!!adv && (
              <View style={[f.adv, { backgroundColor: P.soft }]}>
                <Text style={[f.advTitle, { color: LEVEL_COL[lv] }]}>{adv.title}</Text>
                <Text style={f.advWhy} numberOfLines={2}>{adv.why}</Text>
                <Text style={f.link}>حالة الفايبر ‹</Text>
              </View>
            )}
          </>
        ) : (
          <Text style={f.none}>
            {optic?.viaEthernet ? ETH_UPLINK.why : opticSupported ? 'ما وصلتنا قراءة الضوء — يا إما الكيبل مفصول، أو النت داخل له من كابل إيثرنت.' : 'راوترك ما يعرض قوة الضوء للحين — نضيفها أول ما توصلنا ملفات صفحته.'}
          </Text>
        )}
      </Pressable>}

      {/* السرعة (آخر اختبار) — الصفوف بتصميم حسن ٢٨ ديسمبر */}
      <View style={f.tiles}>
        <Cell half icon="down" color={K.violet} label="التنزيل" onPress={onSpeed}><Text style={f.spVal} numberOfLines={1}>{speed ? fmtMbps(speed.down) : '—'} <Text style={f.spUnit}>Mbps</Text></Text></Cell>
        <Cell half icon="up" color={K.blue} label="الرفع" onPress={onSpeed}><Text style={f.spVal} numberOfLines={1}>{speed ? fmtMbps(speed.up) : '—'} <Text style={f.spUnit}>Mbps</Text></Text></Cell>
      </View>
      <Cell icon="speed" color={K.muted} label="آخر اختبار سرعة" value={speed ? `${fiberAgo(speed.at)} · بنق ${speed.ping} ms` : 'ما سويت اختبار للحين'} link="اختبر الحين" onPress={onSpeed} />

      {/* عدّة الألياف (٢٣ نوفمبر): السرعة مقابل الباقة + الواي فاي بالغرف */}
      <View style={f.tiles}>
        <Cell half icon="chart" color={K.green} label="سرعتك وباقتك" valueColor={K.green} green
          value={plan && speed ? `${Math.round((speed.down / plan) * 100)}٪ من الباقة` : 'افحص ‹'} onPress={() => router.push(`/planspeed/${routerId}` as Href)} />
        <Cell half icon="wifi" color={K.blue} label="الواي فاي" valueColor={K.blue} value="بالغرف ‹" onPress={() => router.push(`/rooms/${routerId}` as Href)} />
      </View>
      {!!onWifiCh && <Cell icon="tower" color={K.violet} label="قناة الواي فاي" value="القناة الحالية وأنظف قناة لبيتك" link="افتح" onPress={onWifiCh} />}

      {/* الأجهزة + آخر تحديث */}
      <View style={f.tiles}>
        <Cell half icon="users" color={K.violet} label="الأجهزة المتصلة" value={devices !== undefined ? `${devices} متصل الحين` : '—'} onPress={onDevices} />
        <Cell half icon="refresh" color={K.blue} label="آخر تحديث" value={fiberAgo(updatedAt)} />
      </View>
    </View>
  );
}

/** صف/نصف صف: دائرة الأيقونة يمين، العنوان فوق والقيمة تحته، والرابط بآخره */
function Cell({ icon, color, label, value, valueColor, link, half, green, onPress, children }: {
  icon: IconName; color: string; label: string; value?: string; valueColor?: string; link?: string; half?: boolean; green?: boolean; onPress?: () => void; children?: React.ReactNode;
}) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [f.cell, half && f.half, green && { backgroundColor: isDark ? '#063524' : '#f2fcf6', borderColor: isDark ? '#1c8f57' : '#bfe8cf' }, pressed && { opacity: 0.75 }]}>
      <View style={[f.cIcon, half && f.cIconS, { backgroundColor: color + (isDark ? '33' : '1c') }]}><Icon name={icon} size={18} color={color} stroke={2.4} /></View>
      <View style={f.cTxt}>
        <Text style={f.cLbl} numberOfLines={1} adjustsFontSizeToFit={half}>{label}</Text>
        {children ?? <Text style={[f.cVal, !!valueColor && { color: valueColor }]} numberOfLines={half ? 1 : 2} adjustsFontSizeToFit={half}>{value}</Text>}
      </View>
      {!!link && <Text style={[f.cLink, { minWidth: fitW(link + ' ‹', 13) }]} numberOfLines={1}>{tr(link!)} {EN_MODE ? '›' : '‹'}</Text>}
    </Pressable>
  );
}

const f = sheet({
  id: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, borderRadius: 20, borderWidth: 1, padding: 14 },
  idIcon: { width: 44, height: 44, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  idName: { color: P.text, fontSize: 18, fontWeight: '900', textAlign: 'right' },
  idSub: { color: TEAL, fontSize: 12.5, fontWeight: '700', textAlign: 'right' },
  pill: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  pillDot: { width: 8, height: 8, borderRadius: 99 },
  pillTxt: { fontSize: 12.5, fontWeight: '800' },
  card: { backgroundColor: P.card, borderRadius: 20, borderWidth: 1, padding: 14, gap: 10 },
  row: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { color: P.text, fontSize: 15, fontWeight: '900' },
  chip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  chipTxt: { fontSize: 12, fontWeight: '800' },
  big: { fontSize: 44, fontWeight: '900', textAlign: 'center', fontVariant: ['tabular-nums'] },
  bigUnit: { fontSize: 16, fontWeight: '700' },
  bar: { height: 10, borderRadius: 999, overflow: 'hidden', flexDirection: 'row' },
  marker: { position: 'absolute', top: -4, width: 6, height: 18, marginLeft: -3, borderRadius: 3, backgroundColor: P.text, borderWidth: 1.5, borderColor: P.card },
  scale: { flexDirection: 'row', justifyContent: 'space-between' },
  scaleTxt: { color: P.faint, fontSize: 10.5, fontWeight: '700' },
  tiles: { flexDirection: 'row-reverse', gap: 10 },
  tile: { flex: 1, backgroundColor: P.soft, borderRadius: 14, padding: 10, gap: 2 },
  tileLbl: { color: P.sub, fontSize: 12, fontWeight: '700', textAlign: 'right' },
  tileVal: { color: P.text, fontSize: 17, fontWeight: '900', textAlign: 'right' },
  adv: { borderRadius: 14, padding: 10, gap: 3 },
  advTitle: { fontSize: 14, fontWeight: '900', textAlign: 'right' },
  advWhy: { color: P.sub, fontSize: 12.5, lineHeight: 19, textAlign: 'right' },
  link: { color: P.blue, fontSize: 12.5, fontWeight: '800', textAlign: 'right' },
  none: { color: P.sub, fontSize: 13, lineHeight: 20, textAlign: 'right' },
  cell: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, backgroundColor: isDark ? '#07143c' : '#ffffff', borderRadius: 19, borderWidth: 1, borderColor: isDark ? '#2b4488' : '#d5dff5', paddingHorizontal: 11, paddingVertical: 9, minHeight: 60 },
  half: { flex: 1, minWidth: 0, gap: 8, paddingHorizontal: 9 },
  cIconS: { width: 34, height: 34 },
  cIcon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  cTxt: { flex: 1, minWidth: 0 },
  cLbl: { color: K.sub, fontSize: 12, lineHeight: 19, fontWeight: '600', textAlign: 'right' },
  cVal: { color: K.text, fontSize: 14, lineHeight: 22, fontWeight: '800', textAlign: 'right' },
  cLink: { color: K.blue, fontSize: 13, lineHeight: 21, fontWeight: '800', textAlign: 'center' },
  spVal: { color: K.text, fontSize: 19, lineHeight: 25, fontFamily: FONT.numSemi, textAlign: 'right' },
  spUnit: { color: K.sub, fontSize: 12, fontFamily: FONT.numSemi },
});
