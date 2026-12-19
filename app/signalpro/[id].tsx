/**
 * وزن الإشارة المتقدم (١٩ ديسمبر ٢٠٢٦ — تصميم حسن) — للفني وقت تركيب ووزن الأنتنا.
 * قراءة بس: ما نكتب شي في الراوتر من هنا، والأدوات تفتح شاشاتها المعروفة بحماياتها.
 * التبويبات: القراءات (مباشرة) · أدوات · السجل (قياسات محفوظة) · مقارنة (قبل/بعد) · تقرير (PDF وواتساب).
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Dimensions, Linking, Platform, Share, View as RNView } from 'react-native';
import { router, Href, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { ScrollView, View, Text, Pressable, TextInput } from '../../src/i18n/rn';
import { sheet, LOCALE } from '../../src/i18n';
import { getRouter, SavedRouter } from '../../src/store/routers';
import { withSession } from '../../src/store/sessions';
import { addMeasure, loadMeasures, removeMeasure } from '../../src/store/measures';
import type { Signal } from '../../src/drivers/types';
import { lteOf, nrOf, compare, measureText, Measure, TechRead } from '../../src/utils/measureCore';
import { overallLevel, rsrpLevel, rsrqLevel, rssiLevel, sinrLevel, parseBands, parseNrBands, Level } from '../../src/utils/signal';
import { BAND_FREQ, NR_FREQ } from '../../src/utils/bands';
import { brandOf } from '../../src/utils/operatorBrand';
import { jpegToPdf, fromBase64 } from '../../src/utils/pdfImage';
import { haptic } from '../../src/utils/haptic';
import { Icon, IconName } from '../../src/ui/Icon';
import { FONT } from '../../src/ui/fonts';
import { TechPage, TechHeader, GoldBadge, TechCard, CardTitle, TechBtn, SegGauge, StatusPill, K, LVL, LTR } from '../../src/ui/TechKit';

type Tab = 'read' | 'tools' | 'log' | 'diff' | 'report';
const TABS: { id: Tab; t: string; icon: IconName }[] = [
  { id: 'read', t: 'القراءات', icon: 'bands' },
  { id: 'tools', t: 'أدوات', icon: 'settings' },
  { id: 'log', t: 'السجل', icon: 'clock' },
  { id: 'diff', t: 'مقارنة', icon: 'chart' },
  { id: 'report', t: 'تقرير', icon: 'report' },
];
const POLL_MS = 1500;
/** جوال صغير (٣٤٠–٣٦٠): أربع خانات بالصف تحتاج أرقام أصغر */
const SMALL = Dimensions.get('window').width < 375;
const TECH_NAME = 'bandly.techName';
const ltr = (x: string) => `⁦${x}⁩`;
const pct = (v: number | undefined, lo: number, hi: number) => (v === undefined ? null : (v - lo) / (hi - lo));

function bandText(tech: '4G' | '5G', band?: string): string | undefined {
  const list = tech === '5G' ? parseNrBands(band) : parseBands(band).filter(b => b.startsWith('B'));
  if (!list.length) return band;
  const f = (tech === '5G' ? NR_FREQ : BAND_FREQ)[parseInt(list[0].slice(1), 10)];
  return `${list[0]}${f ? ` (${f})` : ''}${list.length > 1 ? ` +${list.length - 1}` : ''}`;
}

function Metric({ label, v, unit, level, lo, hi, calc }: { label: string; v?: number; unit: string; level: Level; lo: number; hi: number; calc?: boolean }) {
  const lv: Level = v === undefined ? 'unknown' : level;
  return (
    <View style={s.metric} accessible accessibilityLabel={v === undefined ? label : `${label} ${v} ${unit}`}>
      <Text style={s.mLbl} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
      <SegGauge pct={pct(v, lo, hi)} color={calc ? '#8d9be0' : LVL[lv].c} />
      <RNView style={[s.mVal, LTR]}>
        <Text style={s.mNum} numberOfLines={1} adjustsFontSizeToFit>{v === undefined ? '—' : ltr(`${Math.round(v * 10) / 10}`)}</Text>
        {v !== undefined && <Text style={s.mUnit}>{unit}</Text>}
      </RNView>
      {/* المحسوب من RSRP وRSRQ ما نقيّمه — الراوتر ما عطاه */}
      <StatusPill level={calc ? 'unknown' : lv} text={calc ? 'تقديري' : undefined} bg={calc ? '#3b4fc4' : undefined} icon={calc ? 'sliders' : undefined} />
    </View>
  );
}
function Info({ k, v }: { k: string; v?: string }) {
  if (!v) return null;
  return (
    <View style={s.info}>
      <Text style={s.infoK} numberOfLines={1}>{k}</Text>
      <Text style={s.infoV} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{ltr(v)}</Text>
    </View>
  );
}
function ReadCard({ tech, r }: { tech: '4G' | '5G'; r?: TechRead }) {
  const nr = tech === '5G';
  const p = nr ? 'SS-' : '';
  return (
    <TechCard>
      <View style={s.rHead}>
        <CardTitle icon={nr ? 'tower' : 'bands'} text={nr ? 'شبكة الجيل الخامس' : 'شبكة الجيل الرابع'} />
        <LinearGradient colors={K.primary} style={[s.techTag, LTR]}>
          <Text style={s.techTagT}>{tech}</Text>
          <View style={s.techTagIn}><Text style={s.techTagS}>{nr ? 'NR' : 'LTE'}</Text></View>
        </LinearGradient>
      </View>
      {!r ? <Text style={s.none}>{nr ? 'الراوتر مو متصل بـ 5G الحين' : 'ما فيه قراءة 4G الحين'}</Text> : (
        <>
          <View style={s.row4}>
            <Metric label={`${p}RSRP`} v={r.rsrp} unit="dBm" level={rsrpLevel(r.rsrp)} lo={-120} hi={-70} />
            <Metric label={`${p}RSRQ`} v={r.rsrq} unit="dB" level={rsrqLevel(r.rsrq)} lo={-22} hi={-5} />
            <Metric label={`${p}SINR`} v={r.sinr} unit="dB" level={sinrLevel(r.sinr)} lo={-5} hi={28} />
            <Metric label={`${p}RSSI`} v={r.rssi} unit="dBm" level={rssiLevel(r.rssi)} lo={-100} hi={-50} calc={r.rssiCalc} />
          </View>
          <View style={s.infos}>
            <Info k={nr ? 'NR-ARFCN' : 'EARFCN'} v={r.ch} />
            <Info k={nr ? 'NR Band' : 'Band'} v={bandText(tech, r.band)} />
            <Info k="PCI" v={r.pci} />
            <Info k="Cell ID" v={r.cell} />
            <Info k="TAC" v={r.tac} />
            {!r.cell && <Info k="BW" v={r.width} />}
          </View>
        </>
      )}
    </TechCard>
  );
}

const whenOf = (at: number) => new Date(at).toLocaleString(LOCALE, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const levelOf = (m: { lte?: TechRead; nr?: TechRead }): Level => overallLevel(m.nr ?? m.lte);
const short = (m: Measure) => ltr([m.nr?.rsrp !== undefined && `5G ${m.nr.rsrp}`, m.lte?.rsrp !== undefined && `4G ${m.lte.rsrp}`].filter(Boolean).join(' · '));

export default function SignalPro() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [info, setInfo] = useState<SavedRouter | null>(null);
  const [tab, setTab] = useState<Tab>('read');
  const [first, setFirst] = useState<'5G' | '4G'>('5G');
  const [sig, setSig] = useState<Signal | null>(null);
  const [operator, setOperator] = useState<string>();
  const [can, setCan] = useState<{ signal: boolean; bands: boolean; cells: boolean } | null>(null);
  const [err, setErr] = useState('');
  const [list, setList] = useState<Measure[]>([]);
  const [pair, setPair] = useState<string[]>([]);
  const [place, setPlace] = useState('');
  const [tech, setTech] = useState('');
  const [note, setNote] = useState('');
  const [repId, setRepId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const shot = useRef<RNView>(null);

  useEffect(() => {
    getRouter(id).then(r => { setInfo(r); if (!r) setErr('الراوتر غير موجود'); }).catch(() => setErr('الراوتر غير موجود'));
    loadMeasures(id).then(setList);
    AsyncStorage.getItem(TECH_NAME).then(v => v && setTech(v)).catch(() => {});
  }, [id]);

  // قراءة مباشرة وقت ما الشاشة مفتوحة — الطلب الجاي بعد ما يرد اللي قبله (ما نزحم الراوتر)
  useFocusEffect(useCallback(() => {
    if (!info) return;
    let alive = true;
    activateKeepAwakeAsync('signalpro').catch(() => {});
    (async () => {
      let known = false;
      while (alive) {
        try {
          if (!known) {
            const c = await withSession(info, async d => ({ signal: !!d.getSignal, bands: !!d.getBandConfig, cells: !!d.getCells }));
            if (!alive) return;
            known = true; setCan(c);
            if (!c.signal) return;
            withSession(info, async d => (d.getNetworkInfo ? d.getNetworkInfo() : null)).then(n => { if (alive && n?.operator) setOperator(brandOf(n.operator).label); }).catch(() => {});
          }
          const x = await withSession(info, d => d.getSignal!());
          if (!alive) return;
          setSig(x); setErr('');
        } catch (e: any) {
          if (!alive) return;
          // القراءة القديمة ما تبقى كأنها الحين
          setSig(null); setErr(e?.message ?? 'تعذّر الوصول للراوتر');
          await new Promise(r => setTimeout(r, 3000));
        }
        await new Promise(r => setTimeout(r, POLL_MS));
      }
    })();
    return () => { alive = false; deactivateKeepAwake('signalpro'); };
  }, [info]));

  const lte = lteOf(sig), nr = nrOf(sig);
  const now = (): Measure | null => (!info || (!lte && !nr) ? null
    : { id: `${Date.now()}`, at: Date.now(), place: place.trim(), router: info.name, operator,
      lte: lte && { ...lte, band: bandText('4G', lte.band) }, nr: nr && { ...nr, band: bandText('5G', nr.band) } });

  const save = async (): Promise<Measure | null> => {
    const m = now();
    if (!m) { Alert.alert('ما فيه قراءة', 'انتظر لين تطلع القراءات وبعدها احفظ.'); return null; }
    try { setList(await addMeasure(id, m)); haptic.success(); return m; }
    catch { Alert.alert('ما انحفظ القياس', 'الذاكرة ممتلئة أو التطبيق ما قدر يكتب — جرّب مرة ثانية.'); return null; }
  };
  const saveBtn = async () => { if (await save()) Alert.alert('✓ انحفظ القياس', 'تلقاه في «السجل»، وتقدر تقارنه بقياس ثاني.'); };
  const toReport = async () => { const m = await save(); if (m) { setRepId(m.id); setTab('report'); } };
  const del = (m: Measure) => Alert.alert('حذف القياس؟', m.place || whenOf(m.at), [
    { text: 'إلغاء', style: 'cancel' },
    { text: 'حذف', style: 'destructive', onPress: async () => { try { setList(await removeMeasure(id, m.id)); setPair(p => p.filter(x => x !== m.id)); if (repId === m.id) setRepId(null); } catch {} } },
  ]);

  const go = (path: string) => () => router.push(path as Href);
  const tools: { t: string; en: string; icon: IconName; on: boolean; go: () => void }[] = [
    { t: 'اتجاه البوصلة', en: 'Compass', icon: 'compass', on: true, go: go(`/hunt/${id}`) },
    { t: 'اختبار السرعة', en: 'Speed Test', icon: 'speed', on: true, go: go(`/speed/${id}`) },
    { t: 'فحص الترددات', en: 'Scan Bands', icon: 'layers', on: !!can?.bands, go: go(`/optimize/${id}`) },
    { t: 'قفل البرج', en: 'Cell Lock', icon: 'tower', on: !!can?.cells, go: go(`/towers/${id}`) },
    { t: 'قفل النطاق', en: 'Band Lock', icon: 'lock', on: !!can?.bands, go: go(`/bands/${id}`) },
  ];
  const more: typeof tools = [
    { t: 'توجيه بالصوت', en: 'Audio Aim', icon: 'sound', on: true, go: go(`/aim/${id}`) },
    { t: 'الأماكن', en: 'Places', icon: 'pin', on: true, go: go(`/places/${id}`) },
    { t: 'التفاصيل', en: 'Details', icon: 'trend', on: true, go: go(`/details/${id}`) },
    { t: 'سجل اليوم', en: 'History', icon: 'clock', on: true, go: go(`/history/${id}`) },
  ];
  const toolTile = (x: typeof tools[number], i: number, wide?: boolean) => (
    <Pressable key={x.en} accessibilityRole="button" accessibilityLabel={x.t} accessibilityState={{ disabled: !x.on }}
      onPress={x.on ? x.go : () => Alert.alert(x.t, 'هالراوتر ما يسمح فيها من التطبيق.')}
      style={({ pressed }) => [s.tool, wide && s.toolWide, i === 0 && s.toolOn, !x.on && { opacity: 0.45 }, pressed && { opacity: 0.7 }]}>
      <Icon name={x.icon} size={wide ? 26 : 22} color={K.violet} stroke={2.1} />
      <Text style={[s.toolT, wide && { fontSize: 13.5 }]} numberOfLines={2}>{x.t}</Text>
      <Text style={s.toolE} numberOfLines={1}>{x.en}</Text>
    </Pressable>
  );

  const rep = list.find(m => m.id === repId) ?? list[0];
  // التقرير ياخذ اسم الموقع المكتوب الحين لو القياس بدون اسم
  const repM = rep ? { ...rep, place: place.trim() || rep.place } : null;
  const keepTech = () => { AsyncStorage.setItem(TECH_NAME, tech.trim()).catch(() => {}); };

  const whatsapp = async (m: Measure | null) => {
    if (!m) { Alert.alert('ما فيه قراءة', 'انتظر لين تطلع القراءات وبعدها شاركها.'); return; }
    const text = measureText(m, LVL[levelOf(m)].t, tech.trim(), note.trim());
    try { await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`); }
    catch { Share.share({ message: text }).catch(() => {}); }
  };
  const pdf = async () => {
    if (!repM || busy) return;
    setBusy(true); keepTech();
    try {
      const b64 = await captureRef(shot, { format: 'jpg', quality: 0.95, result: 'base64' });
      const bytes = jpegToPdf(fromBase64(b64));
      const name = `Bandly-${new Date(repM.at).toISOString().slice(0, 16).replace(/[-:T]/g, '')}.pdf`;
      const f = new File(Paths.cache, name);
      if (f.exists) f.delete();
      f.create(); f.write(bytes);
      await Sharing.shareAsync(f.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'تقرير قياس الإشارة' });
    } catch (e: any) {
      Alert.alert('ما طلع التقرير', e?.message ?? 'جرّب مرة ثانية');
    } finally { setBusy(false); }
  };

  const togglePair = (mid: string) => setPair(p => (p.includes(mid) ? p.filter(x => x !== mid) : [...p, mid].slice(-2)));
  const two = pair.map(x => list.find(m => m.id === x)).filter((m): m is Measure => !!m).sort((a, b) => a.at - b.at);

  const bar = (
    <TechCard>
      <View style={s.btns}>
        <TechBtn text="حفظ القياس" icon="folder" onPress={saveBtn} />
        <TechBtn text="تصدير PDF" icon="report" kind="line" onPress={toReport} />
        <TechBtn text="مشاركة مع العميل" icon="send" kind="green" onPress={() => whatsapp(now())} />
      </View>
    </TechCard>
  );
  const row = (m: Measure, right?: ReactNode, onPress?: () => void, on?: boolean) => (
    <Pressable key={m.id} onPress={onPress} disabled={!onPress} style={[s.mRow, on && s.mRowOn]}>
      <View style={[s.dot, { backgroundColor: LVL[levelOf(m)].c }]} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.mRowT} numberOfLines={1}>{m.place || 'بدون اسم'}</Text>
        <Text style={s.mRowS} numberOfLines={1}>{`${whenOf(m.at)} · ${short(m)}`}</Text>
      </View>
      {right}
    </Pressable>
  );
  const placeInput = (
    <TextInput value={place} onChangeText={setPlace} placeholder="اسم الموقع — مثلاً: سطح بيت أبو محمد" placeholderTextColor={K.sub} maxLength={50} style={s.input} />
  );

  return (
    <TechPage>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 28 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <TechHeader brand title="وزن الإشارة المتقدم" icon="aim" sub="أداة احترافية لقياس وتوجيه وتحسين شبكات 4G و5G" badge={<GoldBadge small text="وضع الفني" />} />
        <View style={s.body}>
          <View style={s.tabs}>
            {TABS.map(x => {
              const on = tab === x.id;
              return (
                <Pressable key={x.id} onPress={() => setTab(x.id)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[s.tab, on && s.tabOn]}>
                  {on && <LinearGradient colors={K.primary} style={s.fill} />}
                  <View style={{ zIndex: 1 }}><Icon name={x.icon} size={20} color={on ? '#ffffff' : K.violet} stroke={2.2} /></View>
                  <Text style={[s.tabT, on && { color: '#ffffff' }]} numberOfLines={1} adjustsFontSizeToFit>{x.t}</Text>
                </Pressable>
              );
            })}
          </View>

          {can && !can.signal ? (
            <TechCard><Text style={s.none}>هالجهاز ما فيه إشارة جوال (فايبر أو راوتر بدون شريحة)، فما فيه قراءات 4G و5G نقيسها.</Text></TechCard>
          ) : tab === 'read' ? (
            <>
              <View style={s.seg}>
                {(['5G', '4G'] as const).map(x => (
                  <Pressable key={x} onPress={() => setFirst(x)} accessibilityRole="button" accessibilityState={{ selected: first === x }} style={[s.segB, first === x && s.segOn]}>
                    {first === x && <LinearGradient colors={K.primary} style={s.fill} />}
                    <Text style={s.segT}>{x}</Text>
                    <View style={s.segIn}><Text style={s.segS}>{x === '5G' ? 'NR' : 'LTE'}</Text></View>
                  </Pressable>
                ))}
              </View>
              {!!err && <View style={s.err}><Text style={s.errT}>{err}</Text></View>}
              {!sig && !err ? <ActivityIndicator color="#ffffff" size="large" style={{ marginVertical: 70 }} /> : !!sig && (
                first === '5G'
                  ? <><ReadCard tech="5G" r={nr} /><ReadCard tech="4G" r={lte} /></>
                  : <><ReadCard tech="4G" r={lte} /><ReadCard tech="5G" r={nr} /></>
              )}
              <TechCard>
                <CardTitle icon="settings" text="أدوات مساعدة للفني" />
                <View style={s.tools}>{tools.map((x, i) => toolTile(x, i))}</View>
              </TechCard>
              {bar}
            </>
          ) : tab === 'tools' ? (
            <TechCard>
              <CardTitle icon="settings" text="أدوات مساعدة للفني" />
              <View style={s.toolsWrap}>{[...tools, ...more].map(x => toolTile(x, 1, true))}</View>
            </TechCard>
          ) : tab === 'log' ? (
            <>
              <TechCard>
                <CardTitle icon="plus" text="قياس جديد" />
                {placeInput}
                <TechBtn text="حفظ القياس الحالي" icon="folder" flex={false} onPress={saveBtn} />
              </TechCard>
              <TechCard>
                <CardTitle icon="clock" text="القياسات المحفوظة" />
                {!list.length && <Text style={s.none}>ما فيه قياسات للحين. احفظ قياس قبل التوجيه وقياس بعده وقارنهم.</Text>}
                {list.map(m => row(m, (
                  <Pressable onPress={() => del(m)} hitSlop={10} accessibilityRole="button" accessibilityLabel="حذف القياس"><Icon name="trash" size={18} color={LVL.poor.c} /></Pressable>
                ), () => { setRepId(m.id); setPlace(''); setTab('report'); }))}
              </TechCard>
            </>
          ) : tab === 'diff' ? (
            <>
              {two.length === 2 && (
                <TechCard>
                  <CardTitle icon="chart" text="قبل وبعد" />
                  <View style={s.dHead}>
                    <Text style={[s.dCell, s.dSub, { flex: 1.2 }]} />
                    <Text style={[s.dCell, s.dSub]} numberOfLines={2}>{two[0].place || 'قبل'}</Text>
                    <Text style={[s.dCell, s.dSub]} numberOfLines={2}>{two[1].place || 'بعد'}</Text>
                    <Text style={[s.dCell, s.dSub]}>الفرق</Text>
                  </View>
                  {(['nr', 'lte'] as const).map(k => {
                    const rows = compare(two[0][k], two[1][k]);
                    if (!rows.length) return null;
                    return rows.map(r => (
                      <View key={k + r.key} style={s.dRow}>
                        <Text style={[s.dCell, s.dKey]} numberOfLines={1}>{ltr(`${k === 'nr' ? '5G' : '4G'} ${r.label}`)}</Text>
                        <Text style={[s.dCell, s.dNum]}>{r.a === undefined ? '—' : ltr(`${r.a}`)}</Text>
                        <Text style={[s.dCell, s.dNum]}>{r.b === undefined ? '—' : ltr(`${r.b}`)}</Text>
                        <Text style={[s.dCell, s.dNum, r.better !== undefined && { color: r.better ? LVL.excellent.c : LVL.poor.c }]}>
                          {r.d === undefined ? '—' : ltr(`${r.d > 0 ? '+' : ''}${r.d}`)}
                        </Text>
                      </View>
                    ));
                  })}
                </TechCard>
              )}
              <TechCard>
                <CardTitle icon="check" text="اختر قياسين" />
                {list.length < 2 && <Text style={s.none}>تحتاج قياسين محفوظين على الأقل — واحد قبل التوجيه وواحد بعده.</Text>}
                {list.map(m => {
                  const on = pair.includes(m.id);
                  return row(m, on ? <Icon name="check" size={20} color={K.violet} stroke={3} /> : undefined, () => togglePair(m.id), on);
                })}
              </TechCard>
            </>
          ) : (
            <>
              <TechCard>
                <CardTitle icon="report" text="بيانات التقرير" />
                {placeInput}
                <TextInput value={tech} onChangeText={setTech} onBlur={keepTech} placeholder="اسم الفني (اختياري)" placeholderTextColor={K.sub} maxLength={40} style={s.input} />
                <TextInput value={note} onChangeText={setNote} placeholder="ملاحظة للعميل (اختياري)" placeholderTextColor={K.sub} maxLength={200} multiline style={[s.input, { minHeight: 62, paddingTop: 10, textAlignVertical: 'top' }]} />
              </TechCard>
              {!repM ? <TechCard><Text style={s.none}>احفظ قياس أول، وبعدها يطلع تقريره هنا.</Text></TechCard> : (
                <>
                  <RNView ref={shot} collapsable={false}><ReportSheet m={repM} tech={tech.trim()} note={note.trim()} /></RNView>
                  <TechCard>
                    <View style={s.btns}>
                      {/* نسخة الويندوز ما تقدر تصوّر الورقة (view-shot يحتاج مكتبة) — هناك الواتساب بس */}
                      {Platform.OS !== 'web' && <TechBtn text="تصدير PDF" icon="report" busy={busy} onPress={pdf} />}
                      <TechBtn text="مشاركة مع العميل" icon="send" kind="green" onPress={() => { keepTech(); whatsapp(repM); }} />
                    </View>
                  </TechCard>
                </>
              )}
            </>
          )}
        </View>
      </ScrollView>
    </TechPage>
  );
}

/** ورقة التقرير — ألوان ثابتة فاتحة (تنطبع) */
function ReportSheet({ m, tech, note }: { m: Measure; tech: string; note: string }) {
  const lv = levelOf(m);
  const block = (name: string, r?: TechRead) => !r ? null : (
    <View style={p.block}>
      <Text style={p.bTitle}>{ltr(`${name}${r.band ? ` · ${r.band}` : ''}`)}</Text>
      <View style={p.grid}>
        {([['RSRP', r.rsrp, 'dBm', rsrpLevel(r.rsrp)], ['SINR', r.sinr, 'dB', sinrLevel(r.sinr)], ['RSRQ', r.rsrq, 'dB', rsrqLevel(r.rsrq)]] as [string, number | undefined, string, Level][]).map(([k, v, u, l]) => (
          <View key={k} style={p.cell}>
            <Text style={p.k}>{k}</Text>
            <Text style={p.v}>{v === undefined ? '—' : ltr(`${v}`)}<Text style={p.u}>{v === undefined ? '' : ` ${u}`}</Text></Text>
            <Text style={[p.l, { color: LVL[v === undefined ? 'unknown' : l].pill }]}>{LVL[v === undefined ? 'unknown' : l].t}</Text>
          </View>
        ))}
      </View>
      <Text style={p.ids}>{ltr([r.pci && `PCI ${r.pci}`, r.ch && `CH ${r.ch}`, r.cell && `Cell ${r.cell}`, r.tac && `TAC ${r.tac}`].filter(Boolean).join('   '))}</Text>
    </View>
  );
  const kv = (k: string, v?: string) => (v ? <View style={p.kv}><Text style={p.kvK}>{k}</Text><Text style={p.kvV}>{v}</Text></View> : null);
  return (
    <View style={p.sheet}>
      <LinearGradient colors={['#2F6BFF', '#7C5CFF']} start={{ x: 1, y: 0 }} end={{ x: 0, y: 0 }} style={p.head}>
        <Text style={p.title}>تقرير قياس الإشارة</Text>
        <Text style={p.brand}>Bandly</Text>
      </LinearGradient>
      <View style={p.in}>
        <View style={[p.res, { backgroundColor: LVL[lv].pill }]}><Text style={p.resT}>{`النتيجة: ${LVL[lv].t}`}</Text></View>
        {kv('الموقع', m.place)}
        {kv('التاريخ', new Date(m.at).toLocaleString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' }))}
        {kv('الراوتر', m.router)}
        {kv('الشركة', m.operator)}
        {kv('الفني', tech)}
        {block('5G', m.nr)}
        {block('4G', m.lte)}
        {!!note && <View style={p.block}><Text style={p.kvK}>ملاحظة</Text><Text style={p.note}>{note}</Text></View>}
        <Text style={p.foot}>bandly.store</Text>
      </View>
    </View>
  );
}

const s = sheet({
  body: { paddingHorizontal: 12, gap: 12 },
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  tabs: { flexDirection: 'row-reverse', gap: 6 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 60, borderRadius: 16, backgroundColor: K.card, borderWidth: 1.5, borderColor: K.border, overflow: 'hidden', paddingHorizontal: 2 },
  tabOn: { borderColor: '#c9bcff' },
  tabT: { color: K.text, fontSize: 12, fontWeight: '800' },
  seg: { flexDirection: 'row', alignSelf: 'center', borderRadius: 999, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.55)', backgroundColor: 'rgba(16,28,98,0.6)', overflow: 'hidden' },
  segB: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, minWidth: 130, borderRadius: 999, overflow: 'hidden' },
  segOn: { borderWidth: 1.5, borderColor: '#e2dbff' },
  segT: { color: '#ffffff', fontSize: 20, fontFamily: FONT.numHeavy },
  segIn: { backgroundColor: '#ffffff', borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 },
  segS: { color: '#3a19b8', fontSize: 11, fontFamily: FONT.num },
  err: { backgroundColor: '#7f1d1d', borderRadius: 14, padding: 12 },
  errT: { color: '#ffffff', fontSize: 13, fontWeight: '700', textAlign: 'center' },
  rHead: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  techTag: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 12, paddingVertical: 5, paddingHorizontal: 14 },
  techTagT: { color: '#ffffff', fontSize: 18, fontFamily: FONT.numHeavy },
  techTagIn: { backgroundColor: '#ffffff', borderRadius: 5, paddingHorizontal: 4 },
  techTagS: { color: '#3a19b8', fontSize: 10.5, fontFamily: FONT.num },
  none: { color: K.sub, fontSize: 13, lineHeight: 21, textAlign: 'center', paddingVertical: 12 },
  row4: { flexDirection: 'row-reverse', gap: 6 },
  metric: { flex: 1, minWidth: 0, alignItems: 'center', gap: 3, backgroundColor: K.inner, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 5 },
  mLbl: { color: K.text, fontSize: 12, fontFamily: FONT.numSemi },
  mVal: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 2, marginTop: -14, maxWidth: '100%' },
  mNum: { color: K.text, fontSize: SMALL ? 16 : 19, fontFamily: FONT.num, flexShrink: 1 },
  mUnit: { color: K.sub, fontSize: SMALL ? 8 : 9.5, fontWeight: '700' },
  infos: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6 },
  info: { flexGrow: 1, flexBasis: '17%', minWidth: 54, alignItems: 'center', backgroundColor: K.inner, borderRadius: 12, paddingVertical: 6, paddingHorizontal: 5 },
  infoK: { color: K.sub, fontSize: 10, fontFamily: FONT.numSemi },
  infoV: { color: K.text, fontSize: SMALL ? 10.5 : 12, fontFamily: FONT.num },
  tools: { flexDirection: 'row-reverse', gap: 6 },
  toolsWrap: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 },
  tool: { flex: 1, minWidth: 0, alignItems: 'center', gap: 3, backgroundColor: K.inner, borderRadius: 14, borderWidth: 1.5, borderColor: 'transparent', paddingVertical: 10, paddingHorizontal: 3 },
  toolWide: { flexBasis: '30%', flexGrow: 1, flexShrink: 0, paddingVertical: 14 },
  toolOn: { borderColor: K.violet },
  toolT: { color: K.text, fontSize: 11, lineHeight: 15, fontWeight: '800', textAlign: 'center' },
  toolE: { color: K.sub, fontSize: SMALL ? 8 : 9.5, fontFamily: FONT.numSemi },
  btns: { flexDirection: 'row-reverse', gap: 8 },
  input: { backgroundColor: K.inner, borderRadius: 14, borderWidth: 1, borderColor: K.line, minHeight: 46, paddingHorizontal: 12, color: K.text, fontSize: 14, textAlign: 'right' },
  mRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, minHeight: 54, backgroundColor: K.inner, borderRadius: 14, borderWidth: 1.5, borderColor: 'transparent', paddingHorizontal: 12, paddingVertical: 8 },
  mRowOn: { borderColor: K.violet },
  mRowT: { color: K.text, fontSize: 14, fontWeight: '800', textAlign: 'right' },
  mRowS: { color: K.sub, fontSize: 11.5, textAlign: 'right' },
  dot: { width: 12, height: 12, borderRadius: 6 },
  dHead: { flexDirection: 'row-reverse', alignItems: 'center' },
  dRow: { flexDirection: 'row-reverse', alignItems: 'center', minHeight: 38, borderTopWidth: 1, borderTopColor: K.line },
  dCell: { flex: 1, textAlign: 'center' },
  dSub: { color: K.sub, fontSize: 11.5, fontWeight: '700' },
  dKey: { flex: 1.2, color: K.text, fontSize: 12, fontFamily: FONT.numSemi },
  dNum: { color: K.text, fontSize: 14.5, fontFamily: FONT.num },
});
const p = sheet({
  sheet: { backgroundColor: '#ffffff', borderRadius: 18, overflow: 'hidden' },
  head: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, paddingHorizontal: 16 },
  title: { color: '#ffffff', fontSize: 18, fontWeight: '800' },
  brand: { color: '#ffffff', fontSize: 18, fontFamily: FONT.num },
  in: { padding: 16, gap: 8 },
  res: { alignSelf: 'stretch', borderRadius: 12, paddingVertical: 9, alignItems: 'center' },
  resT: { color: '#ffffff', fontSize: 16, fontWeight: '800' },
  kv: { flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 10 },
  kvK: { color: '#54609a', fontSize: 12.5, fontWeight: '700', textAlign: 'right' },
  kvV: { color: '#131b47', fontSize: 13, fontWeight: '800', flexShrink: 1, textAlign: 'left' },
  block: { backgroundColor: '#f1f4ff', borderRadius: 14, padding: 10, gap: 6 },
  bTitle: { color: '#4a1fd6', fontSize: 14, fontFamily: FONT.num, textAlign: 'right' },
  grid: { flexDirection: 'row-reverse', gap: 8 },
  cell: { flex: 1, alignItems: 'center', backgroundColor: '#ffffff', borderRadius: 10, paddingVertical: 8 },
  k: { color: '#54609a', fontSize: 11, fontFamily: FONT.numSemi },
  v: { color: '#131b47', fontSize: 19, fontFamily: FONT.num },
  u: { color: '#54609a', fontSize: 10 },
  l: { fontSize: 12, fontWeight: '800' },
  ids: { color: '#54609a', fontSize: 11, textAlign: 'center', fontFamily: FONT.numSemi },
  note: { color: '#131b47', fontSize: 13, lineHeight: 21, textAlign: 'right' },
  foot: { color: '#54609a', fontSize: 11, textAlign: 'center', fontFamily: FONT.numSemi },
});
