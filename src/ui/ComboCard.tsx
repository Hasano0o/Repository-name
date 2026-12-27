import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState } from 'react-native';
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
import { Bars4, Chev, D, DeckCard, TECH_G } from './RouterDeck';
import { LinkIcon } from './ReadingsHero';
import { preferWoke, sleepingBands } from '../utils/caView';
import { carrierRows, weakNote } from '../utils/carrierQuality';
import { LEVEL_COLOR } from '../utils/signal';

import { sheet } from '../i18n';
import { FONT } from './fonts';
/**
 * «تردداتك الحين» في صفحة الراوتر — تصميم حسن ٢٧ ديسمبر ٢٠٢٦: الأساسي 4G + 5G · الثانوية · توزيع العرض · قراءة كل تردد.
 * الضغط في أي مكان يودّي لشاشة التغيير. «نشّط الدمج» صار زر «دمج الترددات» فوق (RouterDeck).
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

export function ComboCard({ r }: { r: SavedRouter }) {
  const [list, setList] = useState<Carrier[] | null>(null);
  /** ثانويات جهّزها البرج بس نايمة الحين (الراوتر نفسه يقولها) */
  const [idle, setIdle] = useState<Carrier[]>([]);
  const alive = useRef(true);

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
      })
      .finally(() => { polling.current = false; });
  }, [r]);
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
  const main = (c: Carrier) => (
    <LinearGradient colors={TECH_G[c.tech]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[s.main, { borderColor: c.tech === 'NR' ? '#c08bff' : '#6fb0ff' }]}>
      <View style={s.mainTop}>
        <Text style={s.star}>{c.tech === 'NR' ? '⚡' : '⭐'}</Text>
        <Text style={s.mainRole}>الأساسي</Text>
        <View style={s.mainPill}><Text style={s.mainPillTxt}>{c.tech === 'NR' ? '5G' : '4G'}</Text></View>
      </View>
      <Text style={s.mainBand} numberOfLines={1} adjustsFontSizeToFit>{bandLabel(c.tech, c.band)}</Text>
      <Text style={s.mainNice} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
        {ltr([freqLabel(c.tech, c.band), mhzOf(c) ? `${mhzOf(c)} MHz` : ''].filter(Boolean).join(' · '))}
      </Text>
    </LinearGradient>
  );
  const parts = [pcc, nrMain, ...secs].filter((c): c is Carrier => !!c && !!mhzOf(c));
  const rows = carrierRows(shown);
  const note = weakNote(rows);
  /** ٢٨ ديسمبر (حسن): هنا «تغيير الترددات»، و«تفاصيل الترددات» صارت زر في «أدوات الراوتر» */
  const change = (
    <Pressable onPress={() => router.push(`/combo/${r.id}` as Href)} accessibilityRole="button" accessibilityLabel="تغيير الترددات" style={({ pressed }) => [s.more, pressed && { opacity: 0.8 }]}>
      <Icon name="layers" color={MORE_FG} size={19} />
      <Text style={s.moreTxt}>تغيير الترددات</Text>
      <View style={s.moreGo}><Chev color={MORE_FG} /></View>
    </Pressable>
  );

  return (
    <Pressable onPress={() => router.push(`/combo/${r.id}` as Href)} style={({ pressed }) => pressed && { opacity: 0.93 }}>
      <DeckCard style={{ gap: 10 }}>
        <View style={s.head}>
          <Icon name="layers" size={32} color={isDark ? '#dfe7ff' : BLUE} stroke={2} />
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
              {main(pcc)}
              {!!nrMain && main(nrMain)}
              {!!nrMain && <View pointerEvents="none" style={s.plusWrap}><View style={s.plus}><Text style={s.plusTxt}>+</Text></View></View>}
            </View>

            <View style={s.secHead}>
              <LinkIcon color={isDark ? '#dfe7ff' : D.text} size={16} />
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
                    <LinearGradient key={i} colors={nr ? SEC_NR : SEC_LTE} style={[s.sec, { borderColor: nr ? '#a66bff' : isDark ? '#e08a2a' : '#ffcf7d' }]}>
                      <View style={[s.secPill, nr && { backgroundColor: '#7c3aed' }]}><Text style={s.secPillTxt}>{nr ? '5G' : '4G'}</Text></View>
                      <Text style={s.secBand} numberOfLines={1} adjustsFontSizeToFit>{bandLabel(c.tech, c.band)}</Text>
                      {!!mhzOf(c) && <Text style={s.secMhz} numberOfLines={1}>{ltr(`${mhzOf(c)} MHz`)}</Text>}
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
                <Bars4 color={TOTAL_FG} size={20} />
                <Text style={s.perTitle}>قراءة كل تردد</Text>
                <Text style={[s.perCol, { width: 42 }]}>RSRP</Text>
                <Text style={[s.perCol, { width: 36 }]}>SINR</Text>
                <View style={{ width: 12 }} />
              </View>
              {rows.map((c, i) => (
                <View key={i} style={s.perRow}>
                  <View style={[s.perChip, { backgroundColor: colOf(c) }]}><Text style={s.perChipTxt} numberOfLines={1}>{bandLabel(c.tech, c.band)}</Text></View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.perRole} numberOfLines={1}>{c.role === 'PCC' || (nrMain && c.tech === 'NR' && c.band === nrMain.band && c.pci === nrMain.pci) ? 'الأساسي' : c.weak ? 'ثانوي ضعيف' : 'ثانوي'}</Text>
                    {!!c.pci && <Text style={s.perPci} numberOfLines={1}>{ltr(`PCI ${c.pci}`)}</Text>}
                  </View>
                  <View style={[s.perTech, { backgroundColor: c.tech === 'NR' ? '#7c3aed' : '#1f5eff' }]}><Text style={s.perTechTxt}>{c.tech === 'NR' ? '5G' : '4G'}</Text></View>
                  <Text style={[s.perNum, { width: 42 }]}>{c.rsrp !== undefined ? ltr(String(c.rsrp)) : '–'}</Text>
                  <Text style={[s.perNum, { width: 36 }]}>{c.sinr !== undefined ? ltr(String(Math.round(c.sinr))) : '–'}</Text>
                  <View style={[s.dot, { marginHorizontal: 1.5, width: 10, height: 10, backgroundColor: LEVEL_COLOR[c.level] }]} />
                </View>
              ))}
              {!!note && <Text style={s.perNote}>{note}</Text>}
              {/* ٦ ديسمبر (عضو SRT858M): «–» للثانوي = الراوتر نفسه ما يعطيها، مو خلل */}
              {rows.some(c => c.rsrp === undefined && c.sinr === undefined) && <Text style={[s.perNote, { color: D.sub, fontWeight: '500' }]}>«–» = راوترك ما يعطي قراءة لهالتردد</Text>}
              {change}
            </View>
          </>
        )}
      </DeckCard>
    </Pressable>
  );
}

const BLUE = isDark ? '#2478ff' : '#0b62ee', NR_FG = isDark ? '#8b3dff' : '#7c3aed', MORE_FG = isDark ? '#ffa53a' : '#0b57d8';
const SEC_LTE: [string, string] = isDark ? ['#6e3a08', '#3a1d05'] : ['#ffe2a3', '#ffd07a'];
const SEC_NR: [string, string] = isDark ? ['#46208f', '#26104f'] : ['#eadcff', '#d6bfff'];

const s = sheet({
  head: { flexDirection: 'row-reverse', alignItems: 'center', gap: 9 },
  title: { color: D.text, fontSize: 18, lineHeight: 27, fontWeight: '800', textAlign: 'right' },
  sub: { color: D.sub, fontSize: 11.5, lineHeight: 17, textAlign: 'right' },
  total: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 7, borderRadius: 14, paddingHorizontal: 11, paddingVertical: 4,
    backgroundColor: isDark ? '#0b3a1c' : '#e4f9e6', borderWidth: 1.2, borderColor: isDark ? '#2fbf5a' : '#a5e3ac',
  },
  totalNum: { color: TOTAL_FG, fontSize: 21, lineHeight: 25, fontFamily: FONT.num },
  totalLbl: { color: TOTAL_FG, fontSize: 10, lineHeight: 13, fontFamily: FONT.numSemi },
  loadRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingVertical: 10 },
  muted: { color: D.sub, fontSize: 12.5, textAlign: 'right' },

  chain: { flexDirection: 'row-reverse', gap: 10 },
  main: { flex: 1, minWidth: 0, borderRadius: 16, borderWidth: isDark ? 1.2 : 0, paddingVertical: 7, paddingHorizontal: 9, alignItems: 'center' },
  mainTop: { alignSelf: 'stretch', flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  star: { fontSize: 16, lineHeight: 22 },
  mainRole: { flex: 1, color: '#fff', fontSize: 12.5, lineHeight: 19, fontWeight: '700', textAlign: 'right' },
  mainPill: { borderRadius: 99, borderWidth: 1, borderColor: '#ffffffb0', backgroundColor: '#ffffff2b', paddingHorizontal: 8 },
  mainPillTxt: { color: '#fff', fontSize: 11.5, lineHeight: 17, fontFamily: FONT.num },
  mainBand: { color: '#fff', fontSize: 28, lineHeight: 34, fontFamily: FONT.num, textAlign: 'center' },
  mainNice: { color: '#fff', fontSize: 11.5, lineHeight: 16, fontFamily: FONT.numSemi, textAlign: 'center' },
  plusWrap: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
  plus: { width: 32, height: 32, borderRadius: 16, backgroundColor: isDark ? '#0d2a78' : '#1257d8', borderWidth: 2, borderColor: isDark ? '#6fb0ff' : '#ffffff', alignItems: 'center', justifyContent: 'center' },
  plusTxt: { color: '#fff', fontSize: 19, lineHeight: 23, fontWeight: '900', textAlign: 'center' },

  secHead: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  secTitle: { color: D.text, fontSize: 13.5, lineHeight: 20, fontWeight: '800' },
  secRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 7 },
  sec: { flexGrow: 1, flexBasis: '29%', borderRadius: 14, borderWidth: 1.2, alignItems: 'center', paddingVertical: 5 },
  secPill: { borderRadius: 99, backgroundColor: isDark ? '#f08a1c' : '#e8730a', paddingHorizontal: 9 },
  secPillTxt: { color: '#fff', fontSize: 10.5, lineHeight: 15, fontFamily: FONT.num },
  secBand: { color: D.text, fontSize: 18, lineHeight: 24, fontFamily: FONT.num },
  secMhz: { color: D.text, fontSize: 11, lineHeight: 15, fontFamily: FONT.numSemi },
  secEmpty: { borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: isDark ? '#4a5f9c' : '#b4c8ea', backgroundColor: D.inner, alignItems: 'center', paddingVertical: 8 },
  emptyTxt: { color: D.text, fontSize: 14, lineHeight: 21, fontWeight: '800' },
  emptySub: { color: D.sub, fontSize: 11, lineHeight: 16 },

  share: { flexDirection: 'row-reverse', height: 9, borderRadius: 99, overflow: 'hidden', gap: 2 },
  shareLbls: { flexDirection: 'row-reverse', flexWrap: 'wrap', columnGap: 14, rowGap: 4, justifyContent: 'center' },
  shareLbl: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5 },
  shareTxt: { color: D.text, fontSize: 11.5, lineHeight: 16, fontFamily: FONT.numSemi },
  dot: { width: 9, height: 9, borderRadius: 5 },

  per: { backgroundColor: isDark ? '#0a1330' : '#f2f7ff', borderRadius: 16, padding: 9, gap: 5, borderWidth: 1.2, borderColor: isDark ? '#3d5aa8' : '#d8e5fa' },
  perHead: { flexDirection: 'row-reverse', alignItems: 'center', gap: 7, paddingHorizontal: 5 },
  perTitle: { flex: 1, color: D.text, fontSize: 14.5, lineHeight: 22, fontWeight: '800', textAlign: 'right' },
  perCol: { color: D.sub, fontSize: 11.5, lineHeight: 16, fontFamily: FONT.numSemi, textAlign: 'center' },
  perRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5, minHeight: 40, paddingHorizontal: 5, borderRadius: 11, borderWidth: 1, borderColor: D.innerLine, backgroundColor: isDark ? D.inner : '#ffffff' },
  perChip: { minWidth: 50, borderRadius: 99, paddingHorizontal: 8, paddingVertical: 3, alignItems: 'center' },
  perChipTxt: { color: '#fff', fontSize: 13.5, lineHeight: 19, fontFamily: FONT.num },
  perRole: { color: D.text, fontSize: 12, lineHeight: 17, fontWeight: '700', textAlign: 'right' },
  perPci: { color: D.muted, fontSize: 10.5, lineHeight: 14, fontFamily: FONT.numSemi, textAlign: 'right' },
  perTech: { borderRadius: 99, paddingHorizontal: 7, paddingVertical: 1 },
  perTechTxt: { color: '#fff', fontSize: 11.5, lineHeight: 17, fontFamily: FONT.num },
  perNum: { color: D.text, fontSize: 15.5, lineHeight: 21, fontFamily: FONT.num, textAlign: 'center' },
  perNote: { color: isDark ? '#ffb04a' : '#b45309', fontSize: 11, lineHeight: 16, fontWeight: '700', textAlign: 'right', paddingHorizontal: 4 },
  more: { minHeight: 42, borderRadius: 99, borderWidth: 1.3, borderColor: isDark ? '#d9822b' : '#5c96f2', backgroundColor: isDark ? '#2a1706' : '#ffffff', flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 9 },
  moreGo: { position: 'absolute', left: 14 },
  moreTxt: { color: MORE_FG, fontSize: 13.5, lineHeight: 20, fontWeight: '800' },
});
