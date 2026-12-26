/**
 * «🌍 الأبراج الحقيقية حولك» (٢٩ نوفمبر — طلب حسن): تختار المدى (٣ / ١٠ / ٣٠ كم) ← أبراج شركتك
 * بمواقعها واتجاهها الحقيقي (الشمال فوق) من قاعدة Bandly + OpenCelliD.
 * كل برج: يوصل راوترك الحين؟ ← «ثبّت» · ما يوصل ← «وجّه الأنتنا جهة …» + «🎯 صيد» (توجيه الأنتنا بتنبيه الخلية).
 */
import { useEffect, useState } from 'react';
import { Switch, ActivityIndicator } from 'react-native';
import Svg, { Circle, Line, Text as SvgText, G } from 'react-native-svg';
import { View, Text, Pressable } from '../i18n/rn';
import { CellTower } from '../drivers/types';
import { SaCarrier } from '../utils/towerMap';
import { BRAND_COLOR, brandOf } from '../utils/operatorBrand';
import { OperatorBadge } from './OperatorBadge';
import { RealTower, heardCell, nearestByOp, isOtherOp, dirOf, radarXY, fmtKm } from '../utils/towerDbCore';
import { towersNear, getMapShare, setMapShare } from '../services/towerDb';
import { hasLocation, WHY_TEXT } from '../services/towerLoc';
import { TowerMapView, mapsAvailable } from './TowerMapView';
import { C, isDark } from './theme';
import { HP } from './TowersHero';
import { sheet } from '../i18n';

const RANGES = [3, 10, 30];
const ALL_OPS: SaCarrier[] = ['stc', 'mobily', 'zain'];
const opLabel = (o: SaCarrier) => brandOf(o).label;
const W = 320;
const H = 320;

export function RealTowers({ carrier, cells, canPin, busy, onLock, onHunt, onShareOn }: {
  carrier: SaCarrier | null;
  cells: CellTower[];
  canPin: boolean;
  busy: boolean;
  onLock: (pci: string, tech: 'LTE' | 'NR') => void;
  onHunt: (pci: string) => void;
  /** فعّل المساهمة ← أرسل قراءة الحين */
  onShareOn: () => void;
}) {
  const [range, setRange] = useState(10);
  const [state, setState] = useState<'idle' | 'busy' | { towers: RealTower[]; me: { lat: number; lon: number }; missing: SaCarrier[]; ops: SaCarrier[] } | { err: string }>('idle');
  // «كل الشركات»: تعرف القريب منك لأي شركة قبل ما تشتري شريحة (حسن ٢٦ ديسمبر)
  const [all, setAll] = useState(true);
  // 🗺️ خريطة حقيقية (بناء ١.١.٣) أو الرادار — الخريطة الافتراضية لو المكتبة موجودة
  const [view, setView] = useState<'map' | 'radar'>(() => (mapsAvailable() ? 'map' : 'radar'));
  const [share, setShare] = useState(false);
  useEffect(() => { getMapShare().then(setShare).catch(() => {}); }, []);

  const load = async (r = range, every = all) => {
    setState('busy');
    const ops = every || !carrier ? ALL_OPS : [carrier];
    const res = await towersNear(ops, r);
    setState(res.ok ? { towers: res.towers, me: res.me, missing: res.missing, ops } : { err: WHY_TEXT[res.why] });
  };
  const pick = (r: number) => { setRange(r); if (state !== 'idle') load(r); };

  if (!hasLocation()) {
    return (
      <View style={s.card}>
        <Text style={s.title}>🌍 الأبراج الحقيقية حولك</Text>
        <Text style={s.hint}>{WHY_TEXT.old}</Text>
      </View>
    );
  }

  const towers = typeof state === 'object' && 'towers' in state ? state.towers : [];
  const located = towers.filter(t => t.located);
  const shown = typeof state === 'object' && 'ops' in state ? state : null;
  const multi = !!shown && shown.ops.length > 1;
  const near = nearestByOp(towers);
  const hitOf = (t: RealTower) => (isOtherOp(t, carrier) ? undefined : heardCell(t, cells));
  const cx = W / 2;
  const cy = H / 2;
  const R = 138;

  return (
    <View style={s.card}>
      <View style={s.head}>
        <Text style={s.title}>🌍 الأبراج الحقيقية حولك</Text>
        {!!carrier && <OperatorBadge name={carrier} small />}
      </View>
      {!!carrier && (
        <View style={s.ranges}>
          {[true, false].map(v => (
            <Pressable key={String(v)} disabled={state === 'busy'} onPress={() => { setAll(v); if (state !== 'idle') load(range, v); }} style={[s.rng, v === all && s.rngOn]}>
              <Text style={[s.rngTxt, v === all && { color: '#fff' }]}>{v ? 'كل الشركات' : 'شركتي بس'}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <View style={s.ranges}>
        {RANGES.map(r => (
          <Pressable key={r} onPress={() => pick(r)} style={[s.rng, r === range && s.rngOn]}>
            <Text style={[s.rngTxt, r === range && { color: '#fff' }]}>{r} كم</Text>
          </Pressable>
        ))}
        <Pressable onPress={() => load()} disabled={state === 'busy'} style={[s.go, state === 'busy' && { opacity: 0.6 }]}>
          {state === 'busy' ? <ActivityIndicator color="#fff" size="small" /> : <Text style={s.goTxt}>{state === 'idle' ? 'اعرض' : '↻'}</Text>}
        </Pressable>
      </View>

      {typeof state === 'object' && 'err' in state && <Text style={s.err}>{state.err}</Text>}

      {typeof state === 'object' && 'towers' in state && (
        <>
          {multi && (
            <View style={s.nearBox}>
              <Text style={s.shareTitle}>أقرب برج مسجّل لكل شركة</Text>
              {[...shown!.ops].sort((a, b) => (near.find(t => t.op === a)?.km ?? 1e9) - (near.find(t => t.op === b)?.km ?? 1e9)).map(o => {
                const t = near.find(x => x.op === o);
                return (
                  <View key={o} style={s.nearRow}>
                    <OperatorBadge name={o} small />
                    <Text style={s.nearTxt}>{shown!.missing.includes(o) ? 'ما قدرنا نجيبها — جرّب ↻' : t ? `${fmtKm(t.km)} · ${dirOf(t.bearing)}` : 'ما فيه برج مسجّل بهالمدى'}</Text>
                  </View>
                );
              })}
              <Text style={s.hint}>القريب مو دايماً الأقوى، وعدم التسجيل ما يعني إن الشركة ما تغطي — القاعدة تكبر مع مساهمات الأعضاء.</Text>
            </View>
          )}
          {mapsAvailable() && (
            <View style={s.ranges}>
              {(['map', 'radar'] as const).map(v => (
                <Pressable key={v} onPress={() => setView(v)} style={[s.rng, v === view && s.rngOn]}>
                  <Text style={[s.rngTxt, v === view && { color: '#fff' }]}>{v === 'map' ? '🗺️ خريطة' : '📡 رادار'}</Text>
                </Pressable>
              ))}
            </View>
          )}
          {view === 'map' && mapsAvailable() ? (
            <TowerMapView me={state.me} towers={towers} cells={cells} rangeKm={range} carrier={carrier} multi={multi} />
          ) : (
          <View style={{ width: '100%', maxWidth: 360, aspectRatio: 1, alignSelf: 'center' }}>
            <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`}>
              {[1 / 3, 2 / 3, 1].map(f => (
                <G key={f}>
                  <Circle cx={cx} cy={cy} r={R * f} stroke={HP.track} fill="none" />
                  <SvgText x={cx + 3} y={cy - R * f + 12} fill={C.sub} fontSize={10}>{fmtKm(range * f)}</SvgText>
                </G>
              ))}
              <Line x1={cx} y1={cy - R} x2={cx} y2={cy + R} stroke={HP.track} />
              <Line x1={cx - R} y1={cy} x2={cx + R} y2={cy} stroke={HP.track} />
              <SvgText x={cx} y={cy - R - 6} fill={C.text} fontSize={12} fontWeight="900" textAnchor="middle">N</SvgText>
              {located.map((t, i) => {
                const p = radarXY(t, range, cx, cy, R);
                const heard = !!hitOf(t);
                const col = multi && t.op ? BRAND_COLOR[t.op] : heard ? HP.cyan : t.src === 'ocid' ? C.sub : HP.amber;
                return (
                  <G key={i}>
                    <Circle cx={p.x} cy={p.y} r={heard ? 8 : 6} fill={col} opacity={t.conf === 'low' ? 0.6 : 1} />
                    {heard && <Circle cx={p.x} cy={p.y} r={13} stroke={HP.cyan} strokeWidth={2} fill="none" />}
                  </G>
                );
              })}
              <Circle cx={cx} cy={cy} r={7} fill={C.text} />
            </Svg>
          </View>
          )}
          {multi ? (
          <View style={s.legend}>
            {shown!.ops.map(o => <View key={o} style={s.li}><View style={[s.ld, { backgroundColor: BRAND_COLOR[o] }]} /><Text style={s.lt}>{opLabel(o)}</Text></View>)}
            <View style={s.li}><View style={[s.ld, { borderWidth: 2, borderColor: HP.cyan }]} /><Text style={s.lt}>يوصل راوترك</Text></View>
          </View>
          ) : (
          <View style={s.legend}>
            <View style={s.li}><View style={[s.ld, { backgroundColor: HP.cyan }]} /><Text style={s.lt}>يوصل راوترك</Text></View>
            <View style={s.li}><View style={[s.ld, { backgroundColor: HP.amber }]} /><Text style={s.lt}>ما يوصل للحين</Text></View>
            <View style={s.li}><View style={[s.ld, { backgroundColor: C.sub }]} /><Text style={s.lt}>OpenCelliD</Text></View>
          </View>
          )}

          {towers.length === 0 && (
            <Text style={s.hint}>ما عندنا أبراج مسجلة بهالمدى للحين. فعّل «ساهم في خريطة الأبراج» تحت — كل عضو يفتح هالشاشة من مكان مختلف يكمّل الخريطة.</Text>
          )}
          {towers.slice(0, 12).map((t, i) => {
            const hit = hitOf(t);
            const other = isOtherOp(t, carrier);
            const pci = hit?.pci ?? t.cells[0]?.pci;
            return (
              <View key={i} style={s.row}>
                <View style={{ flex: 1, gap: 2 }}>
                  {!!t.op && <View style={{ flexDirection: 'row-reverse' }}><OperatorBadge name={t.op} small /></View>}
                  <Text style={s.rowTitle}>
                    {t.enb ? `البرج ${t.enb}` : `خلية ${t.cells[0]?.pci ?? '?'}`}{t.located ? ` · ${fmtKm(t.km)} · ${dirOf(t.bearing)}` : ''}
                  </Text>
                  <Text style={s.rowSub}>
                    {t.src === 'ocid' ? 'OpenCelliD' : `Bandly · ${t.points} مكان`}{t.cells.length ? ` · خلايا ${t.cells.map(c => c.pci).slice(0, 4).join('، ')}` : ''}
                    {!t.located ? ' · قيست من مكان واحد، موقعها غير محدد' : t.conf === 'low' ? ' · موقع تقريبي' : ''}
                  </Text>
                  {other ? (
                    <Text style={[s.rowState, { color: C.sub }]}>{t.op && carrier ? `يحتاج شريحة ${opLabel(t.op)}` : 'ما عرفنا شركة شريحتك، فما نقدر نقول يوصلك أو لا'}</Text>
                  ) : (
                  <Text style={[s.rowState, { color: hit ? HP.cyan : HP.amber }]}>
                    {hit ? `✅ يوصل راوترك الحين — خلية ${hit.pci} (${hit.rsrp ?? '—'} dBm)` : t.located ? `📡 ما يوصل — وجّه الأنتنا جهة ${dirOf(t.bearing)}` : '📡 ما يوصل راوترك الحين'}
                  </Text>
                  )}
                </View>
                {hit && canPin && !!hit.pci && (
                  <Pressable style={[s.btn, busy && { opacity: 0.5 }]} disabled={busy} onPress={() => onLock(hit.pci!, t.tech)}>
                    <Text style={s.btnTxt}>📌 ثبّت</Text>
                  </Pressable>
                )}
                {!hit && !other && !!pci && (
                  <Pressable style={[s.btn, { borderColor: HP.amber }]} onPress={() => onHunt(pci)}>
                    <Text style={[s.btnTxt, { color: HP.amber }]}>🎯 صيد</Text>
                  </Pressable>
                )}
              </View>
            );
          })}
        </>
      )}

      <View style={s.shareRow}>
        <Switch
          value={share}
          onValueChange={v => { setShare(v); setMapShare(v).then(() => v && onShareOn()).catch(() => {}); }}
          trackColor={{ true: HP.cyan, false: isDark ? '#3a3f55' : '#d5d9e3' }}
        />
        <View style={{ flex: 1 }}>
          <Text style={s.shareTitle}>ساهم في خريطة الأبراج</Text>
          <Text style={s.hint}>يرسل أرقام خلايا راوترك وقوتها مع موقع تقريبي (حدود ٢٠٠ متر) — بدون اسمك ولا رقمك. كل ما زاد المساهمين صارت المواقع أدق.</Text>
        </View>
      </View>
    </View>
  );
}

const s = sheet({
  card: {
    backgroundColor: C.card, borderRadius: 24, borderWidth: 1, borderColor: C.cardBorder, padding: 14, gap: 10,
    shadowColor: C.shadow, shadowOpacity: isDark ? 0 : 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: isDark ? 0 : 1,
  },
  head: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: C.text, fontSize: 16, fontWeight: '900', textAlign: 'right' },
  nearBox: { gap: 8, borderRadius: 16, borderWidth: 1, borderColor: C.cardBorder, padding: 12 },
  nearRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  nearTxt: { color: C.text, fontSize: 13, fontWeight: '800', flexShrink: 1, textAlign: 'left' },
  ranges: { flexDirection: 'row-reverse', gap: 8, alignItems: 'center' },
  rng: { flex: 1, height: 38, borderRadius: 999, borderWidth: 1.5, borderColor: C.cardBorder, alignItems: 'center', justifyContent: 'center' },
  rngOn: { backgroundColor: HP.violet, borderColor: HP.violet },
  rngTxt: { color: C.text, fontWeight: '800', fontSize: 13 },
  go: { minWidth: 64, height: 38, borderRadius: 999, backgroundColor: HP.cyan, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  goTxt: { color: '#fff', fontWeight: '900', fontSize: 14 },
  err: { color: HP.red, fontSize: 12.5, fontWeight: '700', textAlign: 'right', lineHeight: 19 },
  hint: { color: C.sub, fontSize: 11.5, textAlign: 'right', lineHeight: 17 },
  legend: { flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'center', gap: 12 },
  li: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5 },
  ld: { width: 8, height: 8, borderRadius: 4 },
  lt: { color: C.sub, fontSize: 11.5, fontWeight: '600' },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: C.cardBorder, paddingTop: 10 },
  rowTitle: { color: C.text, fontSize: 14, fontWeight: '900', textAlign: 'right' },
  rowSub: { color: C.sub, fontSize: 11.5, textAlign: 'right' },
  rowState: { fontSize: 12, fontWeight: '800', textAlign: 'right' },
  btn: { borderRadius: 999, borderWidth: 1.5, borderColor: HP.cyan, paddingHorizontal: 12, paddingVertical: 7 },
  btnTxt: { color: HP.cyan, fontWeight: '900', fontSize: 12.5 },
  shareRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: C.cardBorder, paddingTop: 10 },
  shareTitle: { color: C.text, fontSize: 13.5, fontWeight: '900', textAlign: 'right' },
});
