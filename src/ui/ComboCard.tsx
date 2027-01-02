import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, useWindowDimensions, View as RNView } from 'react-native';
import Svg, { Circle, Defs, LinearGradient as SvgGrad, Path, Rect, Stop } from 'react-native-svg';
import { View, Text, Pressable } from '../i18n/rn';
import { useFocusEffect, router, Href } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { SavedRouter } from '../store/routers';
import { withSession, isRouterBusy } from '../store/sessions';
import { Carrier } from '../drivers/types';
import { getWoke, onWoke, noteCarriers } from '../services/caWake';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { bandLabel, freqLabel } from '../utils/bands';
import { Icon } from './Icon';
import { isDark } from './theme';
import { Bars4, D } from './RouterDeck';
import { LinkIcon } from './ReadingsHero';
import { NeonCard } from './HomeArt';
import { K, PG } from './PageKit';
import { preferWoke, sleepingBands } from '../utils/caView';
import { carrierLevel, carrierRows, weakNote } from '../utils/carrierQuality';
import { LEVEL_COLOR } from '../utils/signal';
import { agoText, bandLastFor, BandLastMap, mergeBandLast } from '../utils/bandLastCore';

import { EN_MODE, sheet } from '../i18n';
import { FONT } from './fonts';
/**
 * «تردداتك الحين» في صفحة الراوتر — تصميم حسن ٢٩ ديسمبر ٢٠٢٦ (صورتين، نهاري وليلي؛ قبله ٢٧ ديسمبر): الأساسي ببرجه · الثانوية · توزيع العرض · قراءة كل تردد.
 * RSRP/SINR فوق الجدول: تختار النقطة الملوّنة تقيّم أي رقم (العمودين ظاهرين دايماً).
 * الضغط في أي مكان يودّي لشاشة التغيير. «نشّط الدمج» زر لحاله فوق (RouterDeck).
 */
/**
 * ثلاث ألوان ثابتة في كل التطبيق (اختيار حسن): الأساسي أزرق · الثانوي 4G برتقالي · 5G بنفسجي
 */
export const SEC_ORANGE = '#f97316';
const mhzOf = (c: Carrier) => (typeof c.bandwidth === 'number' && c.bandwidth > 0 ? c.bandwidth : undefined);
/** الثانوي بالترتيب من الأعرض للأضيق (تصميم ٢٨ نوفمبر: حجم المربع على قد عرض النطاق) */
const byMhz = (l: Carrier[]) => [...l].sort((a, b) => (mhzOf(b) ?? 0) - (mhzOf(a) ?? 0));

const TOTAL_FG = isDark ? '#4bf08a' : '#0a7d2c';
const ltr = (x: string) => '\u2066' + x + '\u2069';

type G3 = [string, string, ...string[]];
const HERO: Record<'LTE' | 'NR', { bg: G3; edge: G3 }> = {
  LTE: isDark ? { bg: ['#0a3fc0', '#0a1c78', '#2a1290'], edge: ['#2aa6ff', '#4a6cff', '#b04cff'] } : { bg: ['#0a95ff', '#0f55f5', '#5a3cf0'], edge: ['#8fd0ff', '#8fb0ff', '#c0a8ff'] },
  NR: isDark ? { bg: ['#7a2fe8', '#3a1296', '#1c0f6a'], edge: ['#d08bff', '#8a4dff', '#4a8cff'] } : { bg: ['#a04cff', '#6d2fe0', '#3f3cf0'], edge: ['#e0c0ff', '#c0a8ff', '#a9c0ff'] },
};
/** أمواج أسفل البطاقة (id مختلف لكل لون) */
const HeroWaves = ({ id, a, b, o = 0.5 }: { id: string; a: string; b: string; o?: number }) => (
  <Svg width="100%" height="100%" viewBox="0 0 360 90" preserveAspectRatio="none">
    <Defs><SvgGrad id={'cw' + id} x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={a} /><Stop offset="1" stopColor={b} /></SvgGrad></Defs>
    <Path d="M0 62C40 52 80 84 150 84S280 50 360 62V90H0z" fill={`url(#cw${id})`} opacity={o * 0.6} /><Path d="M0 74C50 62 100 90 180 88S300 66 360 76V90H0z" fill={`url(#cw${id})`} opacity={o} />
    <Path d="M0 62C40 52 80 84 150 84S280 50 360 62" stroke="#ffffff" strokeWidth={1} fill="none" opacity={isDark ? 0.25 : 0.45} />
  </Svg>
);
/** برج أبيض وحوله البث */
const HeroTower = ({ w }: { w: number }) => (
  <Svg width={w} height={w * 1.12} viewBox="0 0 80 90">
    <Circle cx={40} cy={26} r={24} fill="#8fdcff" opacity={0.14} />
    {[[13, 0.95], [21, 0.6]].map(([r, o]) => <Path key={r} d={`M${40 - r * 0.8} ${26 - r * 0.7}A${r * 1.1} ${r * 1.1} 0 0 0 ${40 - r * 0.8} ${26 + r * 0.7}M${40 + r * 0.8} ${26 - r * 0.7}A${r * 1.1} ${r * 1.1} 0 0 1 ${40 + r * 0.8} ${26 + r * 0.7}`} stroke="#a9e4ff" strokeWidth={2.6} strokeLinecap="round" fill="none" opacity={o} />)}
    <Path d="M37 32L22 90M43 32l15 58M34.500 45h11M31 58.500h18M27.500 72h25M34.500 45L49 58.500 27.500 72 57 88M45.500 45L31 58.500 52.500 72 23 88" stroke="#e3f3ff" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round" fill="none" opacity={0.92} />
    <Circle cx={40} cy={26} r={6} fill="#ffffff" /><Circle cx={40} cy={26} r={2.6} fill="#2a7cff" />
  </Svg>
);
const Spectrum = ({ color, w = 30 }: { color: string; w?: number }) => (
  <Svg width={w} height={w * 0.72} viewBox="0 0 30 22">{[5, 8, 13, 21, 12].map((h, i) => <Rect key={i} x={1 + i * 6} y={22 - h} width={3.8} height={h} rx={1.9} fill={color} />)}</Svg>
);

export function ComboCard({ r }: { r: SavedRouter }) {
  const { width } = useWindowDimensions();
  const narrow = width < 372;
  /** النقطة الملوّنة تقيّم أي رقم */
  const [by, setBy] = useState<'rsrp' | 'sinr'>('rsrp');
  const [list, setList] = useState<Carrier[] | null>(null);
  /** ثانويات جهّزها البرج بس نايمة الحين (الراوتر نفسه يقولها) */
  const [idle, setIdle] = useState<Carrier[]>([]);
  const alive = useRef(true);

  /** آخر قراءة لكل تردد (bandLastCore) — تنعرض باهتة للثانوي اللي الراوتر ما يعطي قراءته */
  const [last, setLast] = useState<BandLastMap>({});
  const lastRef = useRef<BandLastMap | null>(null);
  useEffect(() => { lastRef.current = null; setLast({}); }, [r.id]);
  const keepLast = useCallback(async (l: Carrier[]) => {
    const k = `bandly.bandLast.${r.id}`;
    try {
      if (!lastRef.current) { const v = await AsyncStorage.getItem(k); lastRef.current = v ? JSON.parse(v) as BandLastMap : {}; }
      const next = mergeBandLast(lastRef.current, l, Date.now());
      if (next !== lastRef.current) { lastRef.current = next; await AsyncStorage.setItem(k, JSON.stringify(next)); }
    } catch {}
    if (alive.current && lastRef.current) setLast(lastRef.current);
  }, [r.id]);

  const polling = useRef(false);
  const hasSec = useRef(false);
  /** quiet = تحديث دوري: لو فشلت القراءة نخلي المعروض */
  const reload = useCallback((quiet = false) => {
    if (polling.current) return;
    polling.current = true;
    withSession(r, async d => {
      const l = d.getCarriers ? await d.getCarriers() : [];
      return { l, idle: d.idleCarriers?.() ?? [] };
    }, !quiet)
      .catch(() => (quiet ? null : { l: [] as Carrier[], idle: [] as Carrier[] }))
      .then(x => {
        if (!x || (quiet && !x.l.length)) return;
        hasSec.current = noteCarriers(r.id, x.l);
        if (alive.current) { setList(x.l); setIdle(x.idle); }
        void keepLast(x.l);
      })
      .finally(() => { polling.current = false; });
  }, [r, keepLast]);
  useFocusEffect(useCallback(() => {
    alive.current = true;
    reload();
    // الثانوي يصحى وينام مع التحميل: نقرا كل ٨ث لين نشوفه (وبعدها كل ٢٤ث)، وأول ما يرجع للتطبيق من سبيد تست
    let n = 0;
    const tick = () => { if (AppState.currentState === 'active' && !isRouterBusy(r)) reload(true); };
    const t = setInterval(() => { n++; if (!hasSec.current || n % 3 === 0) tick(); }, 8000);
    const sub = AppState.addEventListener('change', x => { if (x === 'active') tick(); });
    return () => { alive.current = false; clearInterval(t); sub.remove(); };
  }, [reload]));

  // الدمج وقت التحميل (services/caWake — صفحة الراوتر تقراه بتحميل قصير): لو الحين بدون ثانوي ونفس الأساسي ← نعرضه
  const [woke, setWoke] = useState(() => getWoke(r.id));
  useEffect(() => {
    setWoke(getWoke(r.id));
    return onWoke(x => { if (x === r.id) setWoke(getWoke(x)); });
  }, [r.id]);
  // آخر دمج شفناه (صفحة الراوتر تحفظه bandly.lastCa.<id>) — الثانوي ينام لما ما فيه تحميل،
  // فبدل «بدون دمج» نعرض آخر ثانوي «نايم» (حسن ٢٩ نوفمبر: «ليش بدون دمج وهو موجود فوق»)
  const [lastCa, setLastCa] = useState<{ bands: string[]; at: number } | null>(null);
  useEffect(() => {
    AsyncStorage.getItem(`bandly.lastCa.${r.id}`).then(v => setLastCa(v ? JSON.parse(v) : null)).catch(() => {});
  }, [r.id, list]);
  const live = list ?? [];
  const fromWoke = !!list && preferWoke(live, woke?.carriers);
  const shown = fromWoke ? woke!.carriers : list;
  const pcc = shown?.find(c => c.role === 'PCC');
  const pccLbl = pcc ? bandLabel(pcc.tech, pcc.band) : '';
  const lastBands = lastCa && pcc && Date.now() - lastCa.at < 2 * 3600_000 && lastCa.bands.some(b => b.toLowerCase() === pccLbl.toLowerCase())
    ? lastCa.bands : [];
  const sleepSecs = sleepingBands(shown ?? [], fromWoke ? [] : idle.map(c => bandLabel(c.tech, c.band)), lastBands);
  const scc = (shown ?? []).filter(c => c.role === 'SCC');
  const total = [pcc, ...scc].reduce((a, c) => a + ((c && mhzOf(c)) || 0), 0);
  // NSA (حسن ٢٣ نوفمبر): الأساسي 4G وفيه 5G ← مجموعتين: 4G (أساسي + ثانوي 4G) و 5G (رئيسي 5G مربوط على الأساسي + ثانوي 5G)
  const nrAll = scc.filter(c => c.tech === 'NR');
  const nsa = !!pcc && pcc.tech === 'LTE' && nrAll.length > 0;
  const nrMain = nsa ? nrAll[0] : undefined;
  const nrScc = nsa ? nrAll.slice(1) : [];
  const chainScc = nsa ? scc.filter(c => c.tech === 'LTE') : scc;
  const secs = byMhz(nsa ? [...chainScc, ...nrScc] : chainScc);
  const colOf = (c: { role: string; tech: string }) => (c.tech === 'NR' ? NR_FG : c.role === 'PCC' ? BLUE : SEC_ORANGE);
  /** بطاقة الأساسي: وحدة عريضة ببرجها، أو نصفين (4G + 5G) */
  const main = (c: Carrier, half: boolean) => {
    const g = HERO[c.tech], nr = c.tech === 'NR';
    const info = [freqLabel(c.tech, c.band), mhzOf(c) ? `${mhzOf(c)} MHz` : ''].filter(Boolean).join(' • ');
    return (
      <RNView style={{ flex: 1, minWidth: 0 }}>
        <NeonCard glow={g.edge[0]} edge={g.edge} panel={g.bg} style={[s.main, half && s.mainHalf]} bg={<HeroWaves id={nr ? 'n' : 'l'} a={nr ? '#ff8bff' : '#4fd0ff'} b={nr ? '#5a8cff' : '#c08bff'} o={isDark ? 0.45 : 0.4} />}>
          {!half && <View pointerEvents="none" style={[s.towerAt, narrow && s.towerSm]}><HeroTower w={narrow ? 52 : 62} /></View>}
          <View style={half ? s.mainTop : s.roleAt}>
            <View style={s.role}><Text style={s.star}>{nr ? '⚡' : '⭐'}</Text><Text style={s.mainRole} numberOfLines={1} maxFontSizeMultiplier={1.1}>الأساسي</Text></View>
            {half && <View style={s.mainPill}><Text style={s.mainPillTxt} maxFontSizeMultiplier={1.1}>{nr ? '5G' : '4G'}</Text></View>}
          </View>
          {!half && <View style={[s.mainPill, s.techAt]}><Text style={s.mainPillTxt} maxFontSizeMultiplier={1.1}>{nr ? '5G' : '4G'}</Text></View>}
          <Text style={[s.mainBand, half && { fontSize: 28, lineHeight: 35 }]} numberOfLines={1} maxFontSizeMultiplier={1.1}>{bandLabel(c.tech, c.band)}</Text>
          {!!info && <View style={[s.nice, half && { paddingHorizontal: 6 }]}><Text style={[s.mainNice, half && { fontSize: 11 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.1}>{ltr(info)}</Text></View>}
        </NeonCard>
      </RNView>
    );
  };
  const parts = [pcc, nrMain, ...secs].filter((c): c is Carrier => !!c && !!mhzOf(c));
  const rows = carrierRows(shown);
  const note = weakNote(rows);
  const now = Date.now();
  const old = rows.map(c => bandLastFor(last, c, now));
  const blank = rows.filter((c, i) => c.rsrp === undefined && c.sinr === undefined && !old[i]);
  /** ٢٨ ديسمبر (حسن): هنا «تغيير الترددات»، و«تفاصيل الترددات» صارت زر في «أدوات الراوتر» */
  const change = (
    <Pressable onPress={() => router.push(`/combo/${r.id}` as Href)} accessibilityRole="button" accessibilityLabel="تغيير الترددات" style={({ pressed }) => pressed && { opacity: 0.8 }}>
      <LinearGradient colors={isDark ? ['#1f7bff', '#1a3df0', '#a03cf0'] : ['#1f9bff', '#1a50f5', '#8a3cf8']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.2 }} style={s.more}>
        {/* نفس الترتيب باللغتين */}
        <RNView style={[s.moreIn, { flexDirection: 'row' }]}>
          <RNView style={s.moreTile}><Icon name="sliders" color="#fff" size={23} stroke={2.2} /></RNView>
          <View style={s.moreMid}><Icon name="layers" color="#fff" size={23} stroke={2.2} /><Text style={s.moreTxt} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.15}>تغيير الترددات</Text></View>
          <RNView style={s.moreGo}><Icon name="chevron" color="#fff" size={20} stroke={2.8} /></RNView>
        </RNView>
      </LinearGradient>
    </Pressable>
  );
  const cols = secs.length === 3 || secs.length > 4 ? 3 : 2;

  return (
    <Pressable onPress={() => router.push(`/combo/${r.id}` as Href)} style={({ pressed }) => pressed && { opacity: 0.93 }}>
      <NeonCard glow="#4a5cff" edge={isDark ? ['#2a6cff', '#3a45c0', '#8a4dff'] : ['#c3d8fb', '#d6e0fb', '#d3c8fa']} panel={isDark ? ['#040c2c', '#030822', '#0a0a34'] : ['#e9f3ff', '#f8fbff', '#eef1ff']} style={s.wrap}
        bg={<RNView style={s.waveAt}><HeroWaves id="f" a={isDark ? '#0a6cff' : '#5fb4ff'} b={isDark ? '#8a3cff' : '#b9a0ff'} o={isDark ? 0.4 : 0.45} /></RNView>}>
        <View style={s.head}>
          <LinearGradient colors={isDark ? ['#1a2a86', '#0e1650'] : ['#1f8cff', '#2a4cf5']} style={s.headTile}><Icon name="layers" size={27} color="#ffffff" stroke={2} /></LinearGradient>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.title}>تردداتك الحين</Text>
            <Text style={s.sub} numberOfLines={2}>{fromWoke ? 'الدمج وقت التحميل (آخر ١٠ دقايق)' : 'قراءة وتحليل الترددات النشطة على الراوتر'}</Text>
          </View>
          {total > 0 && (
            <View style={s.total}>
              <View style={{ alignItems: 'center' }}>
                <Text style={s.totalNum}>{total}</Text>
                <Text style={s.totalLbl}>MHz</Text>
              </View>
              <Bars4 color={TOTAL_FG} size={28} />
            </View>
          )}
        </View>

        {list === null ? (
          <View style={s.loadRow}>
            <Text style={s.muted}>نقرأ الترددات…</Text>
            <ActivityIndicator size="small" color={BLUE} />
          </View>
        ) : !pcc ? (
          <>
            <Text style={[s.muted, { paddingVertical: 8 }]}>اضغط تشوف الترددات الحالية وتغيّرها</Text>
            {change}
          </>
        ) : (
          <>
            {/* NSA (حسن ٢٣ نوفمبر): أساسي 4G + رئيسي 5G جنب بعض فوق، والثانوي كله تحت */}
            <View style={s.chain}>
              {main(pcc, !!nrMain)}
              {!!nrMain && main(nrMain, true)}
              {!!nrMain && <View pointerEvents="none" style={s.plusWrap}><View style={s.plus}><Text style={s.plusTxt}>+</Text></View></View>}
            </View>

            <View style={s.secHead}>
              <LinkIcon color={isDark ? '#dfe7ff' : '#1a55f0'} size={19} />
              <Text style={s.secTitle}>الترددات الثانوية</Text>
            </View>
            {secs.length === 0 ? (
              <View style={s.secEmpty}>
                <Text style={s.emptyTxt}>{sleepSecs.length ? `💤 ${sleepSecs.join(' + ')}` : 'بدون دمج'}</Text>
                <Text style={s.emptySub}>{sleepSecs.length ? 'نايم — يصحى وقت التحميل' : 'يجي وقت التحميل'}</Text>
              </View>
            ) : (
              <View style={s.secRow}>
                {secs.slice(0, 6).map((c, i) => {
                  const nr = c.tech === 'NR';
                  return (
                    <LinearGradient key={i} colors={nr ? SEC_NR : SEC_LTE} style={[s.sec, { flexBasis: cols === 3 ? '30%' : '45%', borderColor: nr ? '#a66bff' : isDark ? '#f08a1c' : '#ffc48a' }, cols === 3 && s.secCol]}>
                      {!isDark && <RNView pointerEvents="none" style={s.secWave}><HeroWaves id={nr ? 'sn' : 'sl'} a={nr ? '#c9a6ff' : '#ffc48a'} b={nr ? '#b48bff' : '#ffb066'} o={0.5} /></RNView>}
                      {cols === 2 && <Spectrum color={nr ? NR_FG : SEC_BAR} w={narrow ? 23 : 28} />}
                      <View style={{ flexShrink: 1, alignItems: 'center' }}>
                        <Text style={s.secBand} numberOfLines={1} maxFontSizeMultiplier={1.1}>{bandLabel(c.tech, c.band)}</Text>
                        {!!mhzOf(c) && <Text style={s.secMhz} numberOfLines={1} maxFontSizeMultiplier={1.1}>{ltr(`${mhzOf(c)} MHz`)}</Text>}
                      </View>
                      <View style={[s.secPill, nr && { backgroundColor: '#7c3aed' }]}><Text style={[s.secPillTxt, nr && { color: '#ffffff' }]} maxFontSizeMultiplier={1.1}>{nr ? '5G' : '4G'}</Text></View>
                    </LinearGradient>
                  );
                })}
              </View>
            )}

            {/* توزيع عرض النطاق: مين شايل السرعة */}
            {parts.length > 1 && (
              <View style={{ gap: 6 }}>
                <View style={s.share}>{parts.map((c, i) => <View key={i} style={{ flex: mhzOf(c)!, backgroundColor: colOf(c) }} />)}</View>
                <View style={s.shareLbls}>
                  {parts.map((c, i) => (
                    <View key={i} style={s.shareLbl}>
                      <View style={[s.dot, { backgroundColor: colOf(c) }]} />
                      <Text style={s.shareTxt}>{ltr(`${bandLabel(c.tech, c.band)} (${c.tech === 'NR' ? '5G' : '4G'})`)}</Text>
                    </View>
                  ))}
                </View>
              </View>
            )}

            <View style={s.per}>
              <View style={s.perHead}>
                <Bars4 color={TOTAL_FG} size={21} />
                <Text style={s.perTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>قراءة كل تردد</Text>
                <RNView style={s.seg}>
                  {(['sinr', 'rsrp'] as const).map(k => (
                    <Pressable key={k} onPress={() => setBy(k)} hitSlop={{ top: 9, bottom: 9 }} accessibilityRole="button" accessibilityLabel={`لوّن النقطة حسب ${k.toUpperCase()}`} accessibilityState={{ selected: by === k }} style={[s.segB, by === k && s.segOn]}>
                      <Text style={[s.segT, by === k && { color: '#ffffff' }]} maxFontSizeMultiplier={1.1}>{k.toUpperCase()}</Text>
                    </Pressable>
                  ))}
                </RNView>
              </View>
              <View style={s.perCols}>
                <View style={{ flex: 1 }} />
                <Text style={[s.perCol, { width: 44 }, by === 'rsrp' && { color: BLUE_T }]} maxFontSizeMultiplier={1}>RSRP</Text>
                <Text style={[s.perCol, { width: 36 }, by === 'sinr' && { color: BLUE_T }]} maxFontSizeMultiplier={1}>SINR</Text>
                <View style={{ width: 13 }} />
              </View>
              {rows.map((c, i) => (
                <View key={i} style={s.perRow}>
                  <View style={[s.perChip, { backgroundColor: colOf(c) }]}><Text style={s.perChipTxt} numberOfLines={1} maxFontSizeMultiplier={1.1}>{bandLabel(c.tech, c.band)}</Text></View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.perRole} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.1}>{c.role === 'PCC' || (nrMain && c.tech === 'NR' && c.band === nrMain.band && c.pci === nrMain.pci) ? 'الأساسي' : c.weak ? 'ثانوي ضعيف' : 'ثانوي'}</Text>
                    {!!c.pci && <Text style={s.perPci} numberOfLines={1} maxFontSizeMultiplier={1.1}>{ltr(`PCI ${c.pci}`)}</Text>}
                    {!!old[i] && <Text style={[s.perPci, { fontFamily: undefined }]} numberOfLines={1} maxFontSizeMultiplier={1.1}>{agoText(old[i]!.at, now)}</Text>}
                  </View>
                  {!narrow && !EN_MODE && <><View style={s.perLine} /><View style={[s.perTech, { backgroundColor: c.tech === 'NR' ? '#7c3aed' : BLUE }]}><Text style={s.perTechTxt} maxFontSizeMultiplier={1.1}>{c.tech === 'NR' ? '5G' : '4G'}</Text></View></>}
                  <Text style={[s.perNum, { width: 44 }, !!old[i] && s.perOld]} numberOfLines={1} maxFontSizeMultiplier={1}>{(c.rsrp ?? old[i]?.rsrp) !== undefined ? ltr(String(c.rsrp ?? old[i]?.rsrp)) : '–'}</Text>
                  <Text style={[s.perNum, { width: 36 }, !!old[i] && s.perOld]} numberOfLines={1} maxFontSizeMultiplier={1}>{(c.sinr ?? old[i]?.sinr) !== undefined ? ltr(String(Math.round((c.sinr ?? old[i]?.sinr)!))) : '–'}</Text>
                  <View style={[s.dot, { width: 13, height: 13, borderRadius: 7, backgroundColor: LEVEL_COLOR[carrierLevel({ [by]: c[by] })] }]} />
                </View>
              ))}
              {!!note && <View style={s.warn}><PG n="info" size={21} color={WARN_FG} w={2.2} /><Text style={s.warnT}>{EN_MODE ? note : '\u200f' + note}</Text></View>}
              {/* ٦ ديسمبر (عضو SRT858M): «–» للثانوي = الراوتر نفسه ما يعطيها، مو خلل */}
              {blank.length > 0 && <Text style={[s.perNote, { color: D.sub, fontWeight: '500' }]}>«–» = راوترك ما يعطي قراءة لهالتردد</Text>}
              {blank.some(c => c.tech === 'LTE' && c.role === 'SCC') && <Text style={[s.perNote, { color: D.sub, fontWeight: '500' }]}>خلّه أساسي مرة وارجع هنا: نحفظ قراءته ونعرضها لك</Text>}
              {old.some(Boolean) && <Text style={[s.perNote, { color: D.sub, fontWeight: '500' }]}>الرقم الباهت = آخر قراءة للتردد، مو مباشرة</Text>}
              {change}
            </View>
          </>
        )}
      </NeonCard>
    </Pressable>
  );
}

const BLUE = isDark ? '#1f7bff' : '#0b6cf5', BLUE_T = isDark ? '#8fc0ff' : '#0b57d8', NR_FG = isDark ? '#8b3dff' : '#7c3aed', WARN_FG = isDark ? '#ffb02e' : '#b84a00', SEC_BAR = isDark ? '#ff9a2e' : '#f06a0a';
const SEC_LTE: [string, string] = isDark ? ['#4a2a10', '#2a180c'] : ['#fff8f0', '#ffeeda'];
const SEC_NR: [string, string] = isDark ? ['#3a1a80', '#1c0f4a'] : ['#faf5ff', '#ecdfff'];

const s = sheet({
  wrap: { paddingHorizontal: 11, paddingTop: 12, paddingBottom: 14, gap: 11 },
  waveAt: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 74 },
  head: { flexDirection: 'row-reverse', alignItems: 'center', gap: 9 },
  headTile: { width: 44, height: 44, borderRadius: 14, borderWidth: 1.2, borderColor: isDark ? '#4a5cd8' : '#cfe0ff', alignItems: 'center', justifyContent: 'center' },
  title: { color: K.text, fontSize: 19, lineHeight: 29, fontWeight: '800', textAlign: 'right' },
  sub: { color: K.sub, fontSize: 11.5, lineHeight: 18, fontWeight: '500', textAlign: 'right' },
  total: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 7, borderRadius: 16, paddingHorizontal: 11, paddingVertical: 5,
    backgroundColor: isDark ? '#062a1a' : '#e4fbe9', borderWidth: 1.3, borderColor: isDark ? '#1fae60' : '#4cb869',
  },
  totalNum: { color: TOTAL_FG, fontSize: 22, lineHeight: 26, fontFamily: FONT.num },
  totalLbl: { color: TOTAL_FG, fontSize: 11, lineHeight: 14, fontFamily: FONT.numSemi },
  loadRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingVertical: 10 },
  muted: { color: K.sub, fontSize: 12.5, lineHeight: 20, textAlign: 'right' },

  chain: { flexDirection: 'row-reverse', gap: 9 },
  main: { minHeight: 94, paddingVertical: 9, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', gap: 3 },
  mainHalf: { paddingHorizontal: 9 },
  mainTop: { alignSelf: 'stretch', flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  roleAt: { position: 'absolute', top: 10, right: 10 },
  techAt: { position: 'absolute', top: 10, left: 10 },
  towerAt: { position: 'absolute', bottom: -3, left: 36 },
  towerSm: { left: 24 },
  role: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4, borderRadius: 99, borderWidth: 1.2, borderColor: '#ffffff80', backgroundColor: '#ffffff1f', paddingHorizontal: 8, paddingVertical: 1.5 },
  star: { fontSize: 13, lineHeight: 20 },
  mainRole: { color: '#ffffff', fontSize: 12, lineHeight: 20, fontWeight: '800', textAlign: 'right' },
  mainPill: { borderRadius: 99, borderWidth: 1.2, borderColor: '#ffffffb0', backgroundColor: '#ffffff26', paddingHorizontal: 9, paddingVertical: 1 },
  mainPillTxt: { color: '#ffffff', fontSize: 12.5, lineHeight: 18, fontFamily: FONT.num },
  mainBand: { color: '#ffffff', fontSize: 34, lineHeight: 41, fontFamily: FONT.num, textAlign: 'center' },
  nice: { maxWidth: '100%', borderRadius: 99, borderWidth: 1, borderColor: '#ffffff66', backgroundColor: isDark ? '#0a145080' : '#0a2aa055', paddingHorizontal: 10, paddingVertical: 2 },
  mainNice: { color: '#ffffff', fontSize: 12.5, lineHeight: 18, fontFamily: FONT.numSemi, textAlign: 'center' },
  plusWrap: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center', zIndex: 5, elevation: 12 },
  plus: { width: 32, height: 32, borderRadius: 16, backgroundColor: isDark ? '#0d2a78' : '#1257d8', borderWidth: 2, borderColor: isDark ? '#6fb0ff' : '#ffffff', alignItems: 'center', justifyContent: 'center' },
  plusTxt: { color: '#ffffff', fontSize: 19, lineHeight: 23, fontWeight: '900', textAlign: 'center' },

  secHead: { flexDirection: 'row-reverse', alignItems: 'center', gap: 7, paddingHorizontal: 3 },
  secTitle: { color: K.text, fontSize: 15.5, lineHeight: 24, fontWeight: '800' },
  secRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 9 },
  sec: { flexGrow: 1, minWidth: 0, minHeight: 60, borderRadius: 17, borderWidth: 1.3, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 5, paddingHorizontal: 11, paddingVertical: 7, overflow: 'hidden' },
  secCol: { flexDirection: 'column-reverse', justifyContent: 'center', gap: 3, paddingHorizontal: 5 },
  secWave: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 34 },
  secPill: { borderRadius: 99, backgroundColor: isDark ? '#ff8a1f' : '#c85200', paddingHorizontal: 9 },
  secPillTxt: { color: isDark ? '#2a1200' : '#ffffff', fontSize: 11.5, lineHeight: 18, fontFamily: FONT.num },
  secBand: { color: K.text, fontSize: 20, lineHeight: 26, fontFamily: FONT.num, textAlign: 'center' },
  secMhz: { color: isDark ? '#f0e3d6' : '#3f4470', fontSize: 12, lineHeight: 17, fontFamily: FONT.numSemi, textAlign: 'center' },
  secEmpty: { borderRadius: 17, borderWidth: 1.2, borderStyle: 'dashed', borderColor: K.innerLine, backgroundColor: K.inner, alignItems: 'center', paddingVertical: 8 },
  emptyTxt: { color: K.text, fontSize: 14, lineHeight: 22, fontWeight: '800' },
  emptySub: { color: K.sub, fontSize: 11.5, lineHeight: 18 },

  share: { flexDirection: 'row-reverse', height: 10, borderRadius: 99, overflow: 'hidden', gap: 2.5 },
  shareLbls: { flexDirection: 'row-reverse', flexWrap: 'wrap', columnGap: 16, rowGap: 4, justifyContent: 'center' },
  shareLbl: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5 },
  shareTxt: { color: K.text, fontSize: 12.5, lineHeight: 18, fontFamily: FONT.numSemi },
  dot: { width: 10, height: 10, borderRadius: 5 },

  per: { backgroundColor: isDark ? '#050f33' : '#fbfdff', borderRadius: 20, padding: 9, gap: 7, borderWidth: 1.3, borderColor: isDark ? '#2f55c0' : '#c0d0f5' },
  perHead: { flexDirection: 'row-reverse', alignItems: 'center', gap: 7, paddingHorizontal: 3 },
  perTitle: { flex: 1, minWidth: 0, color: K.text, fontSize: 15.5, lineHeight: 24, fontWeight: '800', textAlign: 'right' },
  seg: { flexDirection: 'row', borderRadius: 99, borderWidth: 1.2, borderColor: K.innerLine, backgroundColor: isDark ? '#0b1a46' : '#dfe8fa', padding: 2 },
  segB: { borderRadius: 99, paddingHorizontal: 11, paddingVertical: 3 },
  segOn: { backgroundColor: BLUE },
  segT: { color: isDark ? '#aab8e6' : '#4a5488', fontSize: 11.5, lineHeight: 18, fontFamily: FONT.num },
  perCols: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 9, backgroundColor: isDark ? '#0b1a46' : '#e6eefc' },
  perCol: { color: K.sub, fontSize: 11, lineHeight: 16, fontFamily: FONT.numSemi, textAlign: 'center' },
  perRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, minHeight: 46, paddingHorizontal: 7, borderRadius: 15, borderWidth: 1.1, borderColor: isDark ? '#26407f' : '#cfdbf5', backgroundColor: isDark ? '#07143c' : '#ffffff' },
  perChip: { minWidth: 50, borderRadius: 99, paddingHorizontal: 8, paddingVertical: 4, alignItems: 'center' },
  perChipTxt: { color: '#ffffff', fontSize: 14.5, lineHeight: 20, fontFamily: FONT.num },
  perRole: { color: K.text, fontSize: 12.5, lineHeight: 19, fontWeight: '700', textAlign: 'right' },
  perPci: { color: K.sub, fontSize: 11, lineHeight: 15, fontFamily: FONT.numSemi, textAlign: 'right' },
  perLine: { width: 1, height: 24, backgroundColor: isDark ? '#3a529a' : '#b9c8ea' },
  perTech: { borderRadius: 99, paddingHorizontal: 8, paddingVertical: 1.5 },
  perTechTxt: { color: '#ffffff', fontSize: 11.5, lineHeight: 17, fontFamily: FONT.num },
  perNum: { color: K.text, fontSize: 16, lineHeight: 22, fontFamily: FONT.num, textAlign: 'center' },
  perOld: { opacity: 0.5 },
  perNote: { color: WARN_FG, fontSize: 11.5, lineHeight: 18, fontWeight: '700', textAlign: 'right', paddingHorizontal: 4 },
  warn: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderRadius: 16, borderWidth: 1.2, borderColor: isDark ? '#7a5a1c' : '#ffcf9c', backgroundColor: isDark ? '#1f1a18' : '#fff1e0', paddingHorizontal: 12, paddingVertical: 7 },
  warnT: { flex: 1, minWidth: 0, color: WARN_FG, fontSize: 12.5, lineHeight: 20, fontWeight: '800', textAlign: 'center' },
  more: { borderRadius: 18, borderWidth: 1.2, borderColor: isDark ? '#8fb0ff' : '#ffffff', overflow: 'hidden' },
  moreIn: { alignItems: 'center', minHeight: 50, paddingHorizontal: 5 },
  moreTile: { width: 44, height: 40, borderRadius: 13, borderWidth: 1, borderColor: '#ffffff55', backgroundColor: isDark ? '#0a1e80aa' : '#0a6cf0aa', alignItems: 'center', justifyContent: 'center' },
  moreMid: { flex: 1, minWidth: 0, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 9 },
  moreGo: { width: 44, alignItems: 'center' },
  moreTxt: { color: '#ffffff', fontSize: 17, lineHeight: 27, fontWeight: '800', flexShrink: 1 },
});
