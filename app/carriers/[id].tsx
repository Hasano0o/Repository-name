/** «النطاقات النشطة» — كل نطاق شغال على الراوتر وقراءته. تصميم حسن ٢٨ ديسمبر ٢٠٢٦ (ليلي ونهاري). */
import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshControl, useWindowDimensions, View as RNView } from 'react-native';
import { View, Text, Pressable } from '../../src/i18n/rn';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, LinearGradient as SvgGrad, Path, Stop } from 'react-native-svg';
import { useLocalSearchParams, router, Href } from 'expo-router';
import { SavedRouter, getRouter } from '../../src/store/routers';
import { withSession } from '../../src/store/sessions';
import { Carrier } from '../../src/drivers/types';
import { LEVEL_LABEL, Level, overallLevel, signalScore } from '../../src/utils/signal';
import { bandLabel, bandMhz } from '../../src/utils/bands';
import { isDark } from '../../src/ui/theme';
import { FONT } from '../../src/ui/fonts';
import { ltr } from '../../src/ui/deck';
import { TowerIcon } from '../../src/ui/ReadingsHero';
import { Glyph, L, LockButton, LockPage, Panel, SigBars } from '../../src/ui/LockDeck';
import { Icon } from '../../src/ui/Icon';
import { Skeleton, ErrorCard } from '../../src/ui/States';
import { EN_MODE, sheet } from '../../src/i18n';

/** لون كل نطاق بترتيبه: أزرق · أخضر · بنفسجي · برتقالي */
const HUE: [string, string][] = [['#1f9bff', '#0a3fe8'], ['#1fd257', '#067a35'], ['#a24dff', '#4a10d0'], ['#ffa62e', '#d95f00']];
const LV: Record<Level, string> = isDark
  ? { excellent: '#35f04a', good: '#35f04a', fair: '#ffb02e', poor: '#ff5470', unknown: '#8f9dcb' }
  : { excellent: '#12a324', good: '#12a324', fair: '#e07800', poor: '#d92d3a', unknown: '#6670a3' };
const BARS: Record<Level, number> = { excellent: 4, good: 4, fair: 2, poor: 1, unknown: 0 };
const freqOf = (c: Carrier) => [bandMhz(c.tech, c.band) ? `${bandMhz(c.tech, c.band)} MHz` : '', c.bandwidth ? `${c.bandwidth} MHz` : ''].filter(Boolean).join(' · ');

/** الجملة التي تترجم الجدول إلى قرار */
function verdictOf(list: Carrier[]): { text: string; tone: 'ok' | 'warn'; weak?: Carrier } {
  if (!list.length) {
    return { text: 'ما قدرنا نقرأ النطاقات النشطة من راوترك الآن.', tone: 'warn' };
  }
  if (list.length === 1) {
    const c = list[0];
    return {
      tone: 'warn',
      text: `راوترك على نطاق واحد فقط (${bandLabel(c.tech, c.band)}) — ما فيه دمج ترددات الآن. ` +
        'الدمج يحتاج تغطية جيدة لأكثر من تردد في موقعك.',
    };
  }
  const rated = list.filter(c => c.sinr !== undefined || c.rsrp !== undefined);
  const weak = rated
    .filter(c => c.role === 'SCC')
    .sort((a, b) => signalScore(a) - signalScore(b))[0];
  if (weak && signalScore(weak) < 0.35) {
    return {
      tone: 'warn',
      weak,
      text: `النطاق ${bandLabel(weak.tech, weak.band)} ضعيف${weak.sinr !== undefined ? ` (SINR ${weak.sinr})` : ''}` +
        ' — نطاق ضعيف داخل الدمج يقلّل السرعة بدل ما يزيدها. جرّب تثبّت الراوتر على الترددات القوية فقط.',
    };
  }
  return {
    tone: 'ok',
    text: `راوترك يدمج ${list.length} نطاقات وكلها بحالة جيدة. هذا أفضل وضع ممكن في موقعك الحالي.`,
  };
}

export default function Carriers() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const narrow = useWindowDimensions().width < 370;
  /** بطاقات كاملة، أو صفوف مختصرة */
  const [view, setView] = useState<'cards' | 'list'>('cards');
  const [info, setInfo] = useState<SavedRouter | null>(null);
  const [list, setList] = useState<Carrier[]>([]);
  const [supported, setSupported] = useState(true);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const alive = useRef(true);

  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const load = useCallback(async (r: SavedRouter) => {
    setError('');
    try {
      const res = await withSession(r, async d => ({
        ok: !!d.getCarriers,
        rows: d.getCarriers ? await d.getCarriers() : [],
      }));
      if (!alive.current) return;
      setSupported(res.ok);
      setList(res.rows);
    } catch (e: any) {
      if (alive.current) setError(e?.message ?? String(e));
    }
  }, []);

  useEffect(() => {
    (async () => {
      const r = await getRouter(id);
      if (!r) { setError('الراوتر غير موجود'); setLoading(false); return; }
      setInfo(r);
      await load(r);
      if (alive.current) setLoading(false);
    })();
  }, [id, load]);

  const onRefresh = useCallback(async () => {
    if (!info) return;
    setRefreshing(true);
    await load(info);
    if (alive.current) setRefreshing(false);
  }, [info, load]);

  const verdict = verdictOf(list);
  const totalBw = list.reduce((a, c) => a + (c.bandwidth ?? 0), 0);
  const withBw = list.filter(c => c.bandwidth !== undefined).length;
  const partial = list.some(c => c.role === 'SCC' && c.sinr === undefined && c.rsrp === undefined);

  return (
    <LockPage title="النطاقات النشطة" sub="تفاصيل النطاقات الحالية على الراوتر" icon="tower" art="bands"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#fff" colors={['#1f7bf5']} />}>
      {loading && (
        <View style={{ gap: 10 }}>
          <Skeleton h={62} radius={18} /><Skeleton h={150} radius={18} /><Skeleton h={150} radius={18} />
        </View>
      )}
      {!!error && <ErrorCard message={error} onRetry={info ? () => load(info) : undefined} retrying={refreshing} />}
      {!loading && !error && !supported && (
        <Panel><Text style={s.head}>غير مدعوم</Text><Text style={s.note}>راوترك ما يكشف تفاصيل النطاقات النشطة.</Text></Panel>
      )}
      {!loading && !error && supported && (
        <>
          <Panel style={s.sum}>
            <RNView style={[s.dot, { backgroundColor: '#1f8fff' }]}><Text style={s.i} maxFontSizeMultiplier={1}>i</Text></RNView>
            <Text style={[s.sumT, { flex: 1 }]}>{verdict.text}</Text>
            <RNView style={s.vline} />
            <View style={{ alignItems: 'center' }}>
              <Text style={s.sumN}>{list.length === 1 ? 'نطاق واحد' : `${list.length} نطاقات`}</Text>
              <Text style={[s.sumN, { color: verdict.tone === 'ok' ? L.green : LV.fair }]}>{list.length === 1 ? 'نشط' : 'نشطة'}</Text>
            </View>
            {verdict.tone === 'ok' && <RNView style={[s.dot, { backgroundColor: '#14b84a' }]}><Icon name="check" size={16} color="#fff" stroke={3.4} /></RNView>}
          </Panel>
          {verdict.weak && info && <LockButton text="افتح تثبيت الترددات" icon="lock" off={false} onPress={() => router.push(`/bands/${info.id}` as Href)} />}

          {list.length > 0 && (
            <View style={s.bar}>
              <SigBars on={4} size={21} color={isDark ? '#35b8ff' : '#3f7bf0'} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.head}>النطاقات النشطة</Text>
                {totalBw > 0 && <Text style={s.note}>{withBw < list.length ? `إجمالي عرض النطاق ${totalBw} MHz (من ${withBw})` : `إجمالي عرض النطاق ${totalBw} MHz`}</Text>}
              </View>
              <Panel style={s.seg}>
                {(['list', 'cards'] as const).map(v => (
                  <Pressable key={v} onPress={() => setView(v)} accessibilityRole="button" accessibilityState={{ selected: view === v }} accessibilityLabel={v === 'list' ? 'عرض مختصر' : 'عرض كامل'} style={s.segB}>
                    {view === v && <LinearGradient colors={['#1f9bff', '#3a4bf0']} style={s.segOn} />}
                    <RNView>{v === 'list' ? <Glyph n="list" size={18} color={view === v ? '#fff' : L.sub} w={2.4} /> : <Icon name="grid" size={18} color={view === v ? '#fff' : L.sub} stroke={2.4} />}</RNView>
                  </Pressable>
                ))}
              </Panel>
            </View>
          )}

          {list.map((c, i) => <CarrierCard key={i + c.tech + c.band} c={c} i={i} short={view === 'list'} narrow={narrow} />)}

          {partial && <Text style={s.note}>بعض الراوترات تعطي قراءة الأساسي بس. النطاقات الثانية نعرضها باسمها بدون أرقام — هذا حد الراوتر، مو نقص في القراءة.</Text>}
        </>
      )}
    </LockPage>
  );
}

function CarrierCard({ c, i, short, narrow }: { c: Carrier; i: number; short: boolean; narrow: boolean }) {
  const hue = HUE[i % HUE.length], lvl = overallLevel(c), color = LV[lvl];
  const known = c.sinr !== undefined || c.rsrp !== undefined;
  const pct = Math.round(signalScore(c) * 100), pcc = c.role === 'PCC', id = `c${i}`;
  const role = (
    <RNView style={[s.role, { backgroundColor: pcc ? '#1667f0' : isDark ? '#1c3a80' : '#c9d9f7' }]}>
      <Text style={[s.roleT, !pcc && !isDark && { color: '#1b2f78' }]} maxFontSizeMultiplier={1}>{c.role}</Text>
    </RNView>
  );
  if (short) {
    return (
      <Panel line={isDark ? hue[1] : '#fff'} style={s.short}>
        <LinearGradient colors={hue} style={s.shortB}><Text style={s.shortBT} maxFontSizeMultiplier={1}>{bandLabel(c.tech, c.band)}</Text></LinearGradient>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.freq} numberOfLines={1}>{ltr(freqOf(c) || '—')}</Text>
          <Text style={s.note} numberOfLines={1}>{ltr(`RSRP ${c.rsrp ?? '—'} · SINR ${c.sinr ?? '—'}`)}</Text>
        </View>
        {known && <Text style={[s.state, { color, fontSize: 12.5 }]}>{LEVEL_LABEL[lvl]}</Text>}
        {role}
      </Panel>
    );
  }
  return (
    <Panel line={isDark ? hue[0] + 'aa' : '#fff'} style={s.card}>
      <RNView pointerEvents="none" style={[s.art, EN_MODE && { transform: [{ scaleX: -1 }] }]}>
        <Svg width={96} height={62} viewBox="0 0 96 62">
          <Path d="M0 62C40 58 52 40 66 24S88 6 96 0V62z" fill={hue[0]} opacity={isDark ? 0.35 : 0.3} />
          <Path d="M18 62C52 58 62 46 74 34S90 22 96 18V62z" fill={hue[1]} opacity={isDark ? 0.6 : 0.35} />
        </Svg>
      </RNView>
      <RNView pointerEvents="none" style={[s.corner, EN_MODE && { transform: [{ scaleX: -1 }] }]}>
        <Svg width={76} height={31} viewBox="0 0 76 31">
          <Defs><SvgGrad id={id} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={hue[0]} /><Stop offset="1" stopColor={hue[1]} /></SvgGrad></Defs>
          <Path d="M0 0H76V31H32C20 31 17 23 12 14S6 1 0 0z" fill={`url(#${id})`} />
        </Svg>
      </RNView>
      <View style={s.cornerT}><Text style={s.band} maxFontSizeMultiplier={1}>{bandLabel(c.tech, c.band)}</Text></View>

      <View style={s.top}>
        <View style={{ width: 70 }} />
        <View style={{ flex: 1, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <Text style={s.freq} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{ltr(freqOf(c) || (c.tech === 'NR' ? '5G' : '4G'))}</Text>
          <Glyph n="pulse" color={isDark ? '#1fd0ff' : '#1f5ff0'} size={19} w={2.2} />
        </View>
        {role}
      </View>
      <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: narrow ? 6 : 9, paddingRight: narrow ? 12 : 34 }}>
        <View style={{ flex: 1, flexDirection: 'row-reverse', gap: 6 }}>
          <Box k="RSRP" u="dBm" v={c.rsrp} /><Box k="RSRQ" u="dB" v={c.rsrq} /><Box k="SINR" u="dB" v={c.sinr} good={(c.sinr ?? -99) >= 13} />
        </View>
        <RNView style={[s.vline, { height: 40 }]} />
        <View style={{ alignItems: 'center', width: narrow ? 58 : 70 }}>
          <SigBars on={BARS[lvl]} size={25} color={color} />
          <Text style={[s.state, { color }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{known ? LEVEL_LABEL[lvl] : 'بدون قراءة'}</Text>
          <Text style={s.tiny}>حالة النطاق</Text>
        </View>
      </View>
      {known && (
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingRight: narrow ? 12 : 34 }}>
          <RNView style={[s.pct, { borderColor: isDark ? color + '88' : '#c9d9f7' }]}><Text style={s.pctT} maxFontSizeMultiplier={1}>{ltr(`${pct}%`)}</Text></RNView>
          <RNView style={[s.track, { flexDirection: 'row' }]}><RNView style={{ width: `${pct}%`, height: 7, borderRadius: 4, backgroundColor: color }} /></RNView>
        </View>
      )}
      {!!(c.pci || c.arfcn) && (
        <View style={s.ids}>
          {!!c.arfcn && <Icon name="layers" size={16} color={isDark ? '#35b8ff' : '#3f55a0'} stroke={2} />}
          {!!c.arfcn && <Text style={s.idT}>{ltr(`ARFCN: ${c.arfcn}`)}</Text>}
          {!!c.arfcn && !!c.pci && <RNView style={[s.vline, { height: 12, marginHorizontal: 8 }]} />}
          {!!c.pci && <TowerIcon size={16} color={isDark ? '#8f7bff' : '#3f55a0'} />}
          {!!c.pci && <Text style={s.idT}>{ltr(`PCI: ${c.pci}`)}</Text>}
        </View>
      )}
    </Panel>
  );
}
function Box({ k, u, v, good }: { k: string; u: string; v?: number; good?: boolean }) {
  return (
    <RNView style={[s.box, good && s.boxGood]}>
      <Text style={s.boxK} maxFontSizeMultiplier={1.1}>{k}</Text>
      <Text style={s.boxU} maxFontSizeMultiplier={1}>{u}</Text>
      <Text style={[s.boxV, good && { color: isDark ? '#b4ff3d' : '#0a6b2a' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{v !== undefined ? ltr(String(v)) : '—'}</Text>
    </RNView>
  );
}

const s = sheet({
  sum: { flexDirection: 'row-reverse', alignItems: 'center', gap: 9, borderRadius: 20 },
  sumT: { color: L.text, fontSize: 12.5, lineHeight: 20, fontWeight: '700', textAlign: 'right' },
  sumN: { color: L.text, fontSize: 12.5, lineHeight: 19, fontWeight: '800' },
  dot: { width: 25, height: 25, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  i: { color: '#fff', fontSize: 15, lineHeight: 20, fontFamily: FONT.num },
  vline: { width: 1.2, height: 32, backgroundColor: isDark ? '#2f55a8' : '#a9bbe6' },
  bar: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingHorizontal: 4, marginTop: 4 },
  head: { color: L.text, fontSize: 15.5, lineHeight: 24, fontWeight: '800', textAlign: 'right' },
  note: { color: L.sub, fontSize: 11, lineHeight: 17, fontWeight: '600', textAlign: 'right' },
  seg: { flexDirection: 'row-reverse', padding: 2, borderRadius: 13 },
  segB: { width: 36, height: 28, alignItems: 'center', justifyContent: 'center' },
  segOn: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 11 },
  card: { padding: 0, paddingVertical: 8, paddingLeft: 12, gap: 8, overflow: 'hidden', borderRadius: 18 },
  corner: { position: 'absolute', right: 0, top: 0 },
  cornerT: { position: 'absolute', right: 0, top: 0, width: 62, height: 30, alignItems: 'center', justifyContent: 'center', zIndex: 2 },
  art: { position: 'absolute', right: 0, bottom: 0 },
  band: { color: '#fff', fontSize: 17, lineHeight: 24, fontFamily: FONT.num },
  top: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, minHeight: 23 },
  freq: { color: L.text, fontSize: 13.5, lineHeight: 20, fontFamily: FONT.num, flexShrink: 1 },
  role: { borderRadius: 11, paddingHorizontal: 10, paddingVertical: 2 },
  roleT: { color: '#fff', fontSize: 11.5, lineHeight: 17, fontFamily: FONT.num },
  box: { flex: 1, minWidth: 0, alignItems: 'center', borderRadius: 10, paddingVertical: 4, backgroundColor: isDark ? '#0d2560' : '#dbe8ff', borderWidth: 1, borderColor: isDark ? '#1f418c' : '#dbe8ff' },
  boxGood: { backgroundColor: isDark ? '#0a3a3c' : '#d4f5e2', borderColor: isDark ? '#1c7a62' : '#d4f5e2' },
  boxK: { color: L.text, fontSize: 10.5, lineHeight: 15, fontFamily: FONT.num },
  boxU: { color: L.muted, fontSize: 9, lineHeight: 12, fontFamily: FONT.num },
  boxV: { color: L.text, fontSize: 16, lineHeight: 22, fontFamily: FONT.num },
  state: { fontSize: 14, lineHeight: 21, fontWeight: '800' },
  tiny: { color: L.muted, fontSize: 9.5, lineHeight: 14, fontWeight: '600' },
  pct: { borderRadius: 11, borderWidth: 1, paddingHorizontal: 8, backgroundColor: isDark ? '#0a1c50' : '#f2f7ff' },
  pctT: { color: L.text, fontSize: 11.5, lineHeight: 18, fontFamily: FONT.num },
  track: { flex: 1, height: 7, borderRadius: 4, backgroundColor: isDark ? '#1a2f6b' : '#cbd6ee', overflow: 'hidden' },
  ids: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6, paddingRight: 40 },
  idT: { color: L.text, fontSize: 11.5, lineHeight: 17, fontFamily: FONT.num },
  short: { flexDirection: 'row-reverse', alignItems: 'center', gap: 9, paddingVertical: 8 },
  shortB: { width: 48, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  shortBT: { color: '#fff', fontSize: 15, lineHeight: 21, fontFamily: FONT.num },
});
