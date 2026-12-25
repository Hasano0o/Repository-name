import { tintEdge, tintGrad } from './cardTint';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { View, Text, Pressable } from '../i18n/rn';
import { useFocusEffect, router, Href } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { SavedRouter } from '../store/routers';
import { withSession } from '../store/sessions';
import { Carrier } from '../drivers/types';
import { getWoke, onWoke } from '../services/caWake';
import { useCaActivate } from './useCaActivate';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { bandLabel, friendlyBand } from '../utils/bands';
import { Icon } from './Icon';
import { C, R, tBd, tBg, isDark } from './theme';
import { preferWoke, sleepingBands } from '../utils/caView';
import { carrierRows, hasPerCarrier, weakNote, CqLevel } from '../utils/carrierQuality';
import { LEVEL_COLOR } from '../utils/signal';

import { sheet } from '../i18n';
import { FONT } from './fonts';
/**
 * بطاقة «الأساسي والثانوي» في صفحة الراوتر — بنفس روح بطاقات الإشارة:
 * شارة كبيرة للأساسي (متدرّجة) + علامة ربط + شارات الثانوي، ومجموع عرض النطاق.
 * الضغط في أي مكان يودّي لشاشة التغيير.
 */
const GRAD = {
  LTE: ['#1f5eff', '#3b8bff'] as [string, string],
  NR: ['#5b3df5', '#9466ff'] as [string, string],
};
/**
 * ثلاث ألوان ثابتة في كل التطبيق (اختيار حسن): الأساسي أزرق · الثانوي 4G برتقالي · 5G بنفسجي
 */
export const SEC_ORANGE = '#f97316';
const GRAD_SEC_LTE: [string, string] = ['#ea580c', '#fb923c'];
const GRAD_NR_SEC: [string, string] = ['#7c3aed', '#a78bfa'];
const secGrad = (c: Carrier): [string, string] => (c.tech === 'NR' ? GRAD_NR_SEC : GRAD_SEC_LTE);

const mhzOf = (c: Carrier) => (typeof c.bandwidth === 'number' && c.bandwidth > 0 ? c.bandwidth : undefined);
/** الثانوي بالترتيب من الأعرض للأضيق (تصميم ٢٨ نوفمبر: حجم المربع على قد عرض النطاق) */
const byMhz = (l: Carrier[]) => [...l].sort((a, b) => (mhzOf(b) ?? 0) - (mhzOf(a) ?? 0));

/** أعمدة الإشارة الخضراء جنب المجموع */
function TotalBars() {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2.5, height: 20 }}>
      {[7, 11, 15, 20].map(h => <View key={h} style={{ width: 4.5, height: h, borderRadius: 1.5, backgroundColor: TOTAL_FG }} />)}
    </View>
  );
}
const TOTAL_FG = isDark ? '#4bf08a' : '#12a150';

export function ComboCard({ r, tint }: { r: SavedRouter; tint?: string }) {
  const [list, setList] = useState<Carrier[] | null>(null);
  /** ثانويات جهّزها البرج بس نايمة الحين (الراوتر نفسه يقولها) */
  const [idle, setIdle] = useState<Carrier[]>([]);
  const alive = useRef(true);

  const reload = useCallback(() => {
    withSession(r, async d => {
      const l = d.getCarriers ? await d.getCarriers() : [];
      return { l, idle: d.idleCarriers?.() ?? [] };
    })
      .catch(() => ({ l: [] as Carrier[], idle: [] as Carrier[] }))
      .then(x => { if (alive.current) { setList(x.l); setIdle(x.idle); } });
  }, [r]);
  useFocusEffect(useCallback(() => {
    alive.current = true;
    reload();
    return () => { alive.current = false; };
  }, [reload]));

  // «نشّط الدمج» (src/ui/useCaActivate)
  const { act, msg: actMsg, activate, label: actLabel } = useCaActivate(r, reload);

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
  const anchor = pcc ? bandLabel(pcc.tech, pcc.band) : '';

  const secTiles = (raw: Carrier[]) => { const list = byMhz(raw); return list.slice(0, 4).map((c, i) => list.length === 2 ? (
    // ثانويين ← مربع مضغوط بصف واحد: «الثانوي · 4G» + الوصف يمين، والتردد يسار (طلب حسن ٢٩ نوفمبر: أصغر)
    <LinearGradient key={i} colors={secGrad(c)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[s.sec, s.secLine, { flexGrow: 1, flexBasis: 0 }]}>
      <View style={{ flex: 1, alignItems: 'flex-end', gap: 2 }}>
        <View style={s.secPill}><Text style={s.secPillTxt} numberOfLines={1}>الثانوي · {c.tech === 'NR' ? '5G' : '4G'}</Text></View>
        <Text style={s.secNice} numberOfLines={1} adjustsFontSizeToFit>{friendlyBand(c.tech, c.band)}</Text>
      </View>
      <Text style={[s.secBand, { fontSize: 20, lineHeight: 24 }]} numberOfLines={1} adjustsFontSizeToFit>{bandLabel(c.tech, c.band)}</Text>
    </LinearGradient>
  ) : (
    <LinearGradient key={i} colors={secGrad(c)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      style={[s.sec, list.length > 2 ? s.secSmall : { flexGrow: mhzOf(c) ?? 10, flexBasis: 0 }]}>
      <View style={[s.secTop, list.length > 2 && { justifyContent: 'center' }]}>
        <View style={s.secPill}><Text style={s.secPillTxt} numberOfLines={1}>الثانوي</Text></View>
        {list.length <= 2 && <Text style={s.secTech}>{c.tech === 'NR' ? '5G' : '4G'}</Text>}
      </View>
      <Text style={[s.secBand, list.length > 2 ? { fontSize: 17, lineHeight: 20 } : null]} numberOfLines={1} adjustsFontSizeToFit>
        {bandLabel(c.tech, c.band)}
      </Text>
      {list.length <= 2 && (
        <Text style={s.secNice} numberOfLines={1} adjustsFontSizeToFit>
          {friendlyBand(c.tech, c.band)}{mhzOf(c) ? ` · ${mhzOf(c)}MHz` : ''}
        </Text>
      )}
    </LinearGradient>
  )); };
  const linkDot = (on: boolean) => (
    <View style={s.link}>
      <View style={s.linkLine} />
      <View style={[s.plus, !on && { backgroundColor: C.rowBg }]}>
        <Text style={[s.plusTxt, !on && { color: C.muted }]}>+</Text>
      </View>
      <View style={s.linkLine} />
    </View>
  );
  const groupHead = (title: string, txt: string) => (
    <View style={s.gHead}>
      <Text style={s.gTitle}>{title}</Text>
      <Text style={s.gTxt} numberOfLines={1}>{txt}</Text>
    </View>
  );
  const nsaSecs = nsa ? [...chainScc, ...nrScc] : [];

  return (
    <Pressable
      onPress={() => router.push(`/combo/${r.id}` as Href)}
      style={({ pressed }) => [s.card, tintEdge(tint), pressed && { opacity: 0.9 }]}
    >
      {/* الرأس */}
      <View style={s.head}>
        <LinearGradient colors={tintGrad(tint, GRAD.LTE)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.icon}>
          <Icon name="layers" size={21} color="#ffffff" />
        </LinearGradient>
        <View style={{ flex: 1, alignItems: 'flex-end' }}>
          <Text style={s.title}>الأساسي والثانوي</Text>
          <Text style={s.sub} numberOfLines={1}>{fromWoke ? 'الدمج وقت التحميل (قريناه بتحميل قصير)' : 'التردد اللي يمسك الاتصال، واللي ينضم معه'}</Text>
        </View>
        {total > 0 && (
          <View style={s.total}>
            <TotalBars />
            <View style={{ alignItems: 'center' }}>
              <Text style={s.totalNum}>{total}</Text>
              <Text style={s.totalLbl}>MHz</Text>
            </View>
          </View>
        )}
      </View>

      {/* السلسلة */}
      {list === null ? (
        <View style={s.loadRow}>
          <Text style={s.muted}>نقرأ الترددات…</Text>
          <ActivityIndicator size="small" color={C.blue} />
        </View>
      ) : !pcc ? (
        <Text style={[s.muted, { paddingVertical: 8 }]}>اضغط تشوف الترددات الحالية وتغيّرها</Text>
      ) : (
        nsa && nrMain ? (
          /* NSA (حسن ٢٣ نوفمبر): الأساسي 4G + رئيسي 5G جنب بعض فوق، والثانوي كله لحاله تحت */
          <View style={{ gap: 8 }}>
            {groupHead('الأساسي', `${bandLabel(nrMain.tech, nrMain.band)} مربوط على ${anchor} — لو طاح ${anchor} يطيح معه`)}
            <View style={s.chain}>
              <LinearGradient colors={GRAD.LTE} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[s.main, { flex: 1 }]}>
                <View style={s.mainTop}>
                  <Text style={s.star}>⭐</Text>
                  <View style={s.mainPill}><Text style={s.mainPillTxt}>الأساسي 4G</Text></View>
                </View>
                <Text style={s.mainBand} numberOfLines={1} adjustsFontSizeToFit>{bandLabel(pcc.tech, pcc.band)}</Text>
                <Text style={s.mainNice} numberOfLines={1} adjustsFontSizeToFit>
                  {friendlyBand(pcc.tech, pcc.band)}{mhzOf(pcc) ? `  ·  ${mhzOf(pcc)}MHz` : ''}
                </Text>
              </LinearGradient>
              {linkDot(true)}
              <LinearGradient colors={GRAD.NR} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[s.main, { flex: 1 }]}>
                <View style={s.mainTop}>
                  <Text style={s.star}>⚡</Text>
                  <View style={s.mainPill}><Text style={s.mainPillTxt}>الأساسي 5G</Text></View>
                </View>
                <Text style={s.mainBand} numberOfLines={1} adjustsFontSizeToFit>{bandLabel(nrMain.tech, nrMain.band)}</Text>
                <Text style={s.mainNice} numberOfLines={1} adjustsFontSizeToFit>
                  {friendlyBand(nrMain.tech, nrMain.band)}{mhzOf(nrMain) ? `  ·  ${mhzOf(nrMain)}MHz` : ''}
                </Text>
              </LinearGradient>
            </View>

            {groupHead('الثانوي', nsaSecs.length ? 'ينضم مع الأساسي ويزيد السرعة' : 'يجي وقت التحميل')}
            {nsaSecs.length === 0 ? (
              <View style={[s.sec, s.secEmpty, { minHeight: 44 }]}>
                <Text style={s.emptyTxt}>{sleepSecs.length ? `💤 ${sleepSecs.join(' + ')}` : 'بدون دمج'}</Text>
                {sleepSecs.length > 0 && <Text style={s.emptySub}>نايم — يصحى وقت التحميل</Text>}
              </View>
            ) : (
              <View style={s.secRow}>
                {nsaSecs.slice(0, 6).map((c, i) => (
                  <LinearGradient key={i} colors={secGrad(c)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                    style={[s.secCell, { flexBasis: nsaSecs.length <= 3 ? '30%' : '22%' }]}>
                    <Text style={s.secTech}>{c.tech === 'NR' ? '5G' : '4G'}</Text>
                    <Text style={[s.secBand, { fontSize: 19, lineHeight: 22 }]} numberOfLines={1} adjustsFontSizeToFit>
                      {bandLabel(c.tech, c.band)}
                    </Text>
                    {!!mhzOf(c) && <Text style={s.secNice} numberOfLines={1}>{mhzOf(c)}MHz</Text>}
                  </LinearGradient>
                ))}
              </View>
            )}
          </View>
        ) : (
        <View style={[s.chain2, chainScc.length > 0 && chainScc.length <= 2 && { height: chainScc.length === 2 ? 120 : 84 }]}>
          {/* الأساسي */}
          <LinearGradient colors={GRAD[pcc.tech]} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={s.main2}>
            <View style={s.mainTop}>
              <View style={s.mainPill}><Text style={s.mainPillTxt}>الأساسي</Text></View>
              <Text style={s.star}>⭐</Text>
            </View>
            <Text style={s.mainBand2} numberOfLines={1} adjustsFontSizeToFit>{bandLabel(pcc.tech, pcc.band)}</Text>
            
            <Text style={s.mainNice2} numberOfLines={1} adjustsFontSizeToFit>
              {friendlyBand(pcc.tech, pcc.band)}{mhzOf(pcc) ? `  ·  ${mhzOf(pcc)}MHz` : ''}
            </Text>
          </LinearGradient>

          {/* الثانوي */}
          <View style={s.side2}>
            {chainScc.length === 0 ? (
              <View style={[s.sec, s.secEmpty]}>
                <Text style={s.secLbl}>الثانوي</Text>
                <Text style={s.emptyTxt} numberOfLines={1} adjustsFontSizeToFit>{sleepSecs.length ? `💤 ${sleepSecs.join(' + ')}` : 'بدون دمج'}</Text>
                <Text style={s.emptySub}>{sleepSecs.length ? 'نايم — يصحى وقت التحميل' : 'يجي وقت التحميل'}</Text>
              </View>
            ) : secTiles(chainScc)}
          </View>

          {/* الربط */}
          <View pointerEvents="none" style={s.plusWrap}>
            <View style={[s.plus2, chainScc.length === 0 && { backgroundColor: C.rowBg, borderColor: C.cardBorder }]}>
              <Text style={[s.plusTxt2, chainScc.length === 0 && { color: C.muted }]}>+</Text>
            </View>
          </View>
        </View>
        )
      )}

      {/* توزيع عرض النطاق: مين شايل السرعة — بنفس الألوان (أساسي أزرق · ثانوي برتقالي · 5G بنفسجي) */}
      {(() => {
        const parts = [pcc, ...byMhz(scc)].filter((c): c is Carrier => !!c && !!mhzOf(c));
        if (parts.length < 2 || total <= 0) return null;
        const colOf = (c: Carrier) => (c.role === 'PCC' ? C.blue : c.tech === 'NR' ? '#7c3aed' : SEC_ORANGE);
        return (
          <View style={{ gap: 5 }}>
            <View style={s.share}>
              {parts.map((c, i) => (
                <View key={i} style={{ flex: mhzOf(c)!, backgroundColor: colOf(c) }} />
              ))}
            </View>
            <View style={s.shareLbls}>
              {parts.map((c, i) => (
                <View key={i} style={s.shareLbl}>
                  <View style={[s.shareDot, { backgroundColor: colOf(c) }]} />
                  <Text style={s.shareTxt}>{bandLabel(c.tech, c.band)} {mhzOf(c)}</Text>
                </View>
              ))}
            </View>
          </View>
        );
      })()}

      {/* قراءة كل تردد لحاله (حسن ٢٨ نوفمبر) — بس لو الراوتر يعطي قراءة للثانوي */}
      {!!shown && hasPerCarrier(shown) && (() => {
        const rows = carrierRows(shown);
        const note = weakNote(rows);
        const colOf = (c: { role: string; tech: string }) => (c.role === 'PCC' ? C.blue : c.tech === 'NR' ? '#7c3aed' : SEC_ORANGE);
        const lvCol = (l: CqLevel) => LEVEL_COLOR[l];
        return (
          <View style={s.per}>
            <View style={s.perHead}>
              <TotalBars />
              <Text style={s.perTitle}>قراءة كل تردد</Text>
              <Text style={[s.perCol, { width: 50 }]}>RSRP</Text>
              <Text style={[s.perCol, { width: 34 }]}>SINR</Text>
            </View>
            {rows.map((c, i) => (
              <View key={i} style={[s.perRow, c.weak && s.perWeak]}>
                <View style={[s.perChip, { backgroundColor: colOf(c) }]}>
                  <Text style={s.perChipTxt} numberOfLines={1}>{bandLabel(c.tech, c.band)}</Text>
                </View>
                <View style={{ flex: 1, alignItems: 'flex-end' }}>
                  <Text style={s.perRole} numberOfLines={1}>{c.role === 'PCC' ? 'الأساسي' : nrMain && c.tech === 'NR' && c.band === nrMain.band && c.pci === nrMain.pci ? 'الأساسي 5G' : c.weak ? 'ثانوي ضعيف' : 'ثانوي'}</Text>
                  {!!c.pci && <Text style={s.perPci} numberOfLines={1}>PCI {c.pci}</Text>}
                </View>
                <Text style={[s.perNum, { width: 50, color: c.rsrp !== undefined ? C.text : C.muted }]}>{c.rsrp !== undefined ? c.rsrp : '—'}</Text>
                <Text style={[s.perNum, { width: 34, color: c.sinr !== undefined ? C.text : C.muted }]}>{c.sinr !== undefined ? Math.round(c.sinr) : '—'}</Text>
                <View style={[s.perDot, { backgroundColor: lvCol(c.level) }]} />
              </View>
            ))}
            {!!note && <Text style={s.perNote}>{note}</Text>}
            {/* ٦ ديسمبر (عضو SRT858M): «—» للثانوي = الراوتر نفسه ما يعطيها، مو خلل */}
            {rows.some(c => c.rsrp === undefined && c.sinr === undefined) && (
              <Text style={s.perNote}>«—» = راوترك ما يعطي قراءة لهالتردد (حتى صفحته نفسها ما تعرضها) — نعرض اللي يعطيه بس.</Text>
            )}
          </View>
        );
      })()}

      {/* «نشّط الدمج» — دايماً (حسن ٢٢ نوفمبر)؛ والدمج شغال ← يأكّده «الدمج شغال» */}
      {!!pcc && (
        <View style={{ gap: 6 }}>
          <Pressable onPress={() => activate((nsa ? nsaSecs : scc).length > 0)} disabled={!!act} accessibilityRole="button" accessibilityLabel="نشّط الدمج"
            style={({ pressed }) => [s.wake, pressed && { opacity: 0.8 }]}>
            {act ? <ActivityIndicator size="small" color={SEC_ORANGE} /> : <Icon name="spark" size={16} color={SEC_ORANGE} />}
            <Text style={s.wakeTxt}>{actLabel}</Text>
          </Pressable>
          {!!actMsg && !act && <Text style={[s.wakeMsg, { color: actMsg.ok ? '#12b76a' : C.sub }]}>{actMsg.text}</Text>}
        </View>
      )}

      {/* الزر */}
      <LinearGradient colors={['#2f6bff', '#6a4cff']} start={{ x: 1, y: 0 }} end={{ x: 0, y: 0 }} style={s.btn}>
        <Text style={s.btnTxt}>غيّر الأساسي والثانوي</Text>
        <View style={{ transform: [{ scaleX: -1 }] }}>
          <Icon name="chevron" size={16} color="#ffffff" />
        </View>
      </LinearGradient>
    </Pressable>
  );
}

const s = sheet({
  card: {
    backgroundColor: isDark ? '#13234a' : C.card, borderRadius: R.lg, padding: 14, gap: 14,
    borderWidth: 1, borderColor: isDark ? '#4a68b866' : tBd('#c9d8f5'), marginBottom: 4,
    shadowColor: isDark ? '#2f6bff' : C.shadow, shadowOpacity: isDark ? 0.35 : 0.08, shadowRadius: isDark ? 18 : 12, shadowOffset: { width: 0, height: 6 }, elevation: 3,
  },
  chain2: { flexDirection: 'row-reverse', alignItems: 'stretch', gap: 12 },
  main2: {
    flex: 1, borderRadius: 14, padding: 7, justifyContent: 'space-between', alignItems: 'center', minHeight: 80,
    borderWidth: 1, borderColor: '#a0c4ff88', shadowColor: '#1e5bff', shadowOpacity: 0.4, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 4,
  },
  mainBand2: { color: '#ffffff', fontSize: 26, lineHeight: 30, fontFamily: FONT.numHeavy, textAlign: 'center', includeFontPadding: false },
  mainNice2: { color: '#ffffffeb', fontSize: 11.5, fontWeight: '800', textAlign: 'center' },
  side2: { flex: 1, gap: 10 },
  plusWrap: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
  plus2: {
    width: 30, height: 30, borderRadius: 15, backgroundColor: '#1e5bff', borderWidth: 2, borderColor: '#9ec0ff',
    alignItems: 'center', justifyContent: 'center', shadowColor: '#2f6bff', shadowOpacity: 0.8, shadowRadius: 8, elevation: 5,
  },
  plusTxt2: { color: '#ffffff', fontSize: 18, fontWeight: '900', marginTop: -2 },
  head: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  icon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  title: { color: C.text, fontSize: 17, fontWeight: '900' },
  sub: { color: C.sub, fontSize: 11.5, marginTop: 1, textAlign: 'right' },
  total: {
    flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5,
    backgroundColor: isDark ? '#12402a' : '#e6f8ee', borderWidth: 1, borderColor: isDark ? '#4bf08a44' : '#12a15033',
  },
  totalNum: { color: TOTAL_FG, fontSize: 22, lineHeight: 24, fontFamily: FONT.numHeavy },
  totalLbl: { color: TOTAL_FG, fontSize: 10, fontFamily: FONT.numSemi, marginTop: -2 },

  loadRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingVertical: 10 },
  muted: { color: C.sub, fontSize: 12.5, textAlign: 'right' },

  chain: { flexDirection: 'row-reverse', alignItems: 'stretch' },
  main: { flex: 0.8, borderRadius: 16, padding: 8, justifyContent: 'space-between', alignItems: 'center', minHeight: 72 },
  mainTop: { alignSelf: 'stretch', flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  mainPill: { borderRadius: 999, borderWidth: 1, borderColor: '#ffffff99', backgroundColor: '#ffffff26', paddingHorizontal: 8, paddingVertical: 1 },
  mainPillTxt: { color: '#ffffff', fontSize: 11, fontWeight: '900' },
  star: { fontSize: 15 },
  mainBand: { color: '#ffffff', fontSize: 22, lineHeight: 26, fontFamily: FONT.numHeavy, textAlign: 'center', includeFontPadding: false },
  mainNice: { color: '#ffffffe6', fontSize: 9, fontWeight: '700', textAlign: 'center' },

  link: { width: 26, alignItems: 'center', justifyContent: 'center' },
  linkLine: { flex: 1, width: 2, backgroundColor: C.track, borderRadius: 1 },
  plus: { width: 20, height: 20, borderRadius: 10, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center', marginVertical: 3 },
  plusTxt: { color: '#ffffff', fontSize: 14, fontWeight: '900', marginTop: -2 },

  side: { flex: 1.2, gap: 6, flexDirection: 'row-reverse', flexWrap: 'wrap', alignContent: 'stretch' },
  sec: { flexGrow: 1, flexBasis: '100%', borderRadius: 12, padding: 6, justifyContent: 'space-between', alignItems: 'center', minHeight: 52, borderWidth: 1, borderColor: '#ffd29688' },
  secSmall: { flexBasis: '45%', minHeight: 33, padding: 5, gap: 2, justifyContent: 'center' },
  secEmpty: { backgroundColor: C.rowBg, borderWidth: 1, borderColor: C.cardBorder, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  secTop: { alignSelf: 'stretch', flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  secPill: { borderRadius: 999, borderWidth: 1, borderColor: '#ffffff99', backgroundColor: '#ffffff26', paddingHorizontal: 8, paddingVertical: 1 },
  secPillTxt: { color: '#ffffff', fontSize: 10.5, fontWeight: '900' },
  secTech: { color: '#ffffff', fontSize: 11.5, fontFamily: FONT.numHeavy, backgroundColor: '#00000024', borderRadius: 7, paddingHorizontal: 6, overflow: 'hidden' },
  secLbl: { color: C.sub, fontSize: 10.5, fontWeight: '800', textAlign: 'right' },
  secLine: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 50, paddingHorizontal: 10 },
  secBand: { color: '#ffffff', fontSize: 19, lineHeight: 22, fontFamily: FONT.numHeavy, textAlign: 'center', includeFontPadding: false },
  secNice: { color: '#ffffffeb', fontSize: 11, fontWeight: '800', textAlign: 'center' },
  emptyTxt: { color: C.text, fontSize: 15, fontWeight: '800' },
  emptySub: { color: C.muted, fontSize: 10 },

  gHead: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  gChip: { borderRadius: 7, paddingHorizontal: 6, paddingVertical: 1 },
  gChipTxt: { color: '#ffffff', fontSize: 10.5, fontFamily: FONT.numHeavy },
  gTitle: { color: C.text, fontSize: 12.5, fontWeight: '900' },
  secRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6 },
  secCell: { flexGrow: 1, borderRadius: 14, paddingVertical: 6, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', gap: 1, minHeight: 58 },
  gTxt: { flex: 1, color: C.sub, fontSize: 10.5, fontWeight: '700', textAlign: 'right' },

  share: { flexDirection: 'row-reverse', height: 9, borderRadius: 99, overflow: 'hidden', gap: 3, backgroundColor: C.track },
  shareLbls: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  shareLbl: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
  shareDot: { width: 7, height: 7, borderRadius: 4 },
  shareTxt: { color: C.text, fontSize: 11.5, fontFamily: FONT.numHeavy },
  btn: {
    height: 44, borderRadius: 999,
    flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6,
  },
  btnTxt: { color: '#ffffff', fontSize: 13.5, fontWeight: '900' },
  wake: {
    height: 46, borderRadius: 999, borderWidth: 1.5, borderColor: SEC_ORANGE, backgroundColor: isDark ? '#3a1d0c' : '#fff4ec',
    shadowColor: SEC_ORANGE, shadowOpacity: isDark ? 0.45 : 0.15, shadowRadius: 10, shadowOffset: { width: 0, height: 0 }, elevation: 2,
    flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6,
  },
  wakeTxt: { color: isDark ? '#ffb04a' : SEC_ORANGE, fontSize: 15, fontWeight: '900' },
  per: { backgroundColor: isDark ? '#0f1c3d' : C.rowBg, borderRadius: 18, padding: 10, gap: 2, borderWidth: 1, borderColor: isDark ? '#4a68b844' : C.lineSoft },
  perHead: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, paddingHorizontal: 2, paddingBottom: 2 },
  perTitle: { flex: 1, color: C.text, fontSize: 14, fontWeight: '900', textAlign: 'right' },
  perCol: { color: C.sub, fontSize: 11, fontFamily: FONT.numSemi, textAlign: 'center' },
  perRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 4, borderRadius: 10, borderTopWidth: 1, borderTopColor: isDark ? '#ffffff12' : C.lineSoft },
  perWeak: { backgroundColor: tBg('#fff1ec') },
  perChip: { minWidth: 50, borderRadius: 11, paddingHorizontal: 8, paddingVertical: 5, alignItems: 'center' },
  perChipTxt: { color: '#ffffff', fontSize: 14, fontFamily: FONT.numHeavy },
  perRole: { color: C.text, fontSize: 13, fontWeight: '800' },
  perPci: { color: C.muted, fontSize: 11, fontFamily: FONT.numSemi, writingDirection: 'ltr' },
  perNum: { fontSize: 16, fontFamily: FONT.numHeavy, textAlign: 'center', writingDirection: 'ltr' },
  perDot: { width: 9, height: 9, borderRadius: 5 },
  perNote: { color: SEC_ORANGE, fontSize: 11, fontWeight: '800', textAlign: 'right', paddingHorizontal: 2, paddingTop: 2 },
  wakeMsg: { fontSize: 11.5, textAlign: 'center', fontWeight: '700' },
});
