/**
 * «قفل الخلية» — نافذة لحالها (٢ يناير ٢٠٢٧ — طلب حسن): وش وضعك ← اختر الخلية ← زر واحد.
 * النصيحة والترتيب في utils/cellPick، والحماية (قياس قبل وبعد وإرجاع) في safeApply مثل باقي التثبيتات.
 */
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Alert, LayoutChangeEvent, RefreshControl, ScrollView, View as RNView } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { View, Text, Pressable } from '../../src/i18n/rn';
import { sheet } from '../../src/i18n';
import { SavedRouter, getRouter } from '../../src/store/routers';
import { withSession, routerWrite } from '../../src/store/sessions';
import { SeenCell, rememberSeen, seenKey } from '../../src/store/seenCells';
import { BandConfig, Carrier, CellLockState, CellTower, Signal } from '../../src/drivers/types';
import { servingFromSignal } from '../../src/utils/cellScan';
import { enbOf } from '../../src/utils/towerMap';
import { bandLabel } from '../../src/utils/bands';
import { freqName } from '../../src/utils/towers';
import { cellLockOpts, pickRows, pickTip, PickRow, PickTag } from '../../src/utils/cellPick';
import { safeApply, loadTrials, trialMessage, Trial } from '../../src/utils/safeLock';
import { isDark } from '../../src/ui/theme';
import { Chip, Glow, Head, Hint, K, MainBtn, PG, pageHead, SoftBtn, Tile, WarnBar, WavePage } from '../../src/ui/PageKit';
import { TowerScene } from '../../src/ui/TowerArt';
import { SigBars } from '../../src/ui/LockDeck';
import { Icon } from '../../src/ui/Icon';
import { ManualLock, ManualTarget } from '../../src/ui/ManualLock';
import { ErrorCard, Skeleton } from '../../src/ui/States';
import { ltr } from '../../src/ui/deck';
import { FONT } from '../../src/ui/fonts';

type Tech = 'LTE' | 'NR';
const W = '#fff';
const SHOW = 6;

const TAG: Record<PickTag, { t: string; fg: string; bg: string } | null> = {
  locked: { t: 'مقفلة', fg: isDark ? '#ffd76a' : '#8a5200', bg: isDark ? '#3d2c08' : '#fff0d0' },
  best: { t: 'الأنسب', fg: isDark ? '#6ff0ac' : '#07693a', bg: isDark ? '#0b3a26' : '#dcf7e8' },
  current: { t: 'خليتك', fg: isDark ? '#8fd0ff' : '#0d4fc0', bg: isDark ? '#0d2c5c' : '#e0ecff' },
  slow: { t: 'سرعة أقل', fg: isDark ? '#ffcf70' : '#8a5200', bg: isDark ? '#3d2c08' : '#fff0d0' },
  weak: { t: 'ضعيفة', fg: isDark ? '#ff9aa6' : '#a81c2e', bg: isDark ? '#45131f' : '#ffe3e7' },
  failed: { t: 'ما نفعت قبل', fg: isDark ? '#ff9aa6' : '#a81c2e', bg: isDark ? '#45131f' : '#ffe3e7' },
  ok: null,
};
const KIND = { serving: 'الأساسية', secondary: 'مدموجة معك', neighbor: 'مجاورة' } as const;
const barColor = (n: number) => (n >= 3 ? K.green : n === 2 ? K.gold : K.red);

function CellPick({ r, on, onPress }: { r: PickRow; on: boolean; onPress: () => void }) {
  const tag = TAG[r.tag];
  const name = r.band ? bandLabel(r.tech, r.band) : r.tech === 'NR' ? '5G' : '4G';
  const mhz = freqName({ tech: r.tech, band: r.band });
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`خلية ${r.pci}`}
      style={({ pressed }) => [s.cell, on && s.cellOn, pressed && { opacity: 0.8 }]}>
      <RNView style={[s.dot, on && { borderColor: K.pickLine }]}>{on && <RNView style={[s.dotIn, { backgroundColor: K.pickLine }]} />}</RNView>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={s.line}>
          <Text style={s.band} maxFontSizeMultiplier={1.15}>{name}</Text>
          <Text style={s.pci} numberOfLines={1} maxFontSizeMultiplier={1.15}>{`خلية ${r.pci}`}</Text>
        </View>
        <View style={s.line}>
          <Text style={s.kind} maxFontSizeMultiplier={1.15}>{KIND[r.kind]}</Text>
          {(r.bw || mhz) ? <Text style={s.mhz} numberOfLines={1} maxFontSizeMultiplier={1.15}>{r.bw ? `عرض ${r.bw} ميقا` : `تردد ${mhz}`}</Text> : null}
        </View>
      </View>
      <RNView style={{ alignItems: 'flex-start', gap: 4 }}>
        {!!tag && <Text style={[s.tag, { color: tag.fg, backgroundColor: tag.bg }]} numberOfLines={1} maxFontSizeMultiplier={1}>{tag.t}</Text>}
        <RNView style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {r.rsrp !== undefined && <Text style={s.dbm} maxFontSizeMultiplier={1}>{ltr(String(r.rsrp))}</Text>}
          <SigBars on={r.bars} size={17} color={barColor(r.bars)} />
        </RNView>
      </RNView>
    </Pressable>
  );
}

export default function CellLockScreen() {
  const q = useLocalSearchParams<{ id: string; tech?: string; arfcn?: string; pci?: string }>();
  const { id } = q;
  const insets = useSafeAreaInsets();
  const preset = q.arfcn && q.pci ? { tech: (q.tech === 'NR' ? 'NR' : 'LTE') as Tech, arfcn: q.arfcn, pci: q.pci } : undefined;
  const [info, setInfo] = useState<SavedRouter | null>(null);
  const [cells, setCells] = useState<CellTower[]>([]);
  const [ca, setCa] = useState<Carrier[]>([]);
  const [sig, setSig] = useState<Signal | null>(null);
  const [locks, setLocks] = useState<CellLockState[]>([]);
  const [seen, setSeen] = useState<SeenCell[]>([]);
  const [cfg, setCfg] = useState<BandConfig | null>(null);
  const [trials, setTrials] = useState<Trial[]>([]);
  const [can, setCan] = useState({ cell: false, channel: false, risk: '' });
  const [loading, setLoading] = useState(true);
  const [fresh, setFresh] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [tech, setTech] = useState<Tech>(preset?.tech ?? 'LTE');
  const [sel, setSel] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [manual, setManual] = useState(!!preset);
  const [barH, setBarH] = useState(150);
  const scroll = useRef<ScrollView>(null);
  const alive = useRef(true);
  const picked = useRef(!!preset);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; timers.current.forEach(clearTimeout); }; }, []);

  const load = useCallback(async (r: SavedRouter) => {
    try {
      // بالتسلسل: بعض الراوترات ما تحب الطلبات المتوازية
      const got = await withSession(r, async d => {
        const list = d.getCells ? await d.getCells() : [];
        const s1 = d.getSignal ? await d.getSignal().catch(() => null) : null;
        return {
          cells: list.length ? list : servingFromSignal(s1), sig: s1,
          ca: d.getCarriers ? await d.getCarriers().catch(() => [] as Carrier[]) : [],
          locks: d.getCellLocks ? await d.getCellLocks().catch(() => [] as CellLockState[])
            : d.getCellLock ? await d.getCellLock().then(x => (x ? [x] : [])).catch(() => [] as CellLockState[]) : [],
          cfg: d.getBandConfig ? await d.getBandConfig().catch(() => null) : null,
          cell: typeof d.lockCell === 'function' && typeof d.unlockCell === 'function' && !d.cellLockRisk,
          channel: typeof d.lockChannel === 'function' && !d.cellLockRisk, risk: d.cellLockRisk ?? '',
        };
      });
      const known = await rememberSeen(r.id, got.cells);
      const tr = await loadTrials(r.id);
      if (!alive.current) return;
      setError('');
      setCells(got.cells); setSig(got.sig); setCa(got.ca); setLocks(got.locks); setCfg(got.cfg); setSeen(known); setTrials(tr);
      setCan({ cell: got.cell, channel: got.channel && !!got.cfg?.bandRoles, risk: got.risk });
      // الراوتر على 5G لحاله ← نبدأ من 5G (لين العضو يختار بنفسه)
      if (!picked.current && !got.cells.some(c => c.tech === 'LTE') && got.cells.some(c => c.tech === 'NR')) setTech('NR');
    } catch (e: any) {
      if (alive.current) setError(e?.message ?? String(e));
    }
  }, []);

  useFocusEffect(useCallback(() => {
    let here = true;
    (async () => {
      const r = await getRouter(id);
      if (!here) return;
      if (!r) { setError('الراوتر غير موجود'); setLoading(false); return; }
      setInfo(r);
      await load(r);
      if (here) setLoading(false);
    })();
    return () => { here = false; };
  }, [id, load]));

  const refresh = async () => {
    if (!info || fresh || busy) return;
    setFresh(true);
    await load(info);
    if (alive.current) setFresh(false);
  };
  /** الراوتر ياخذ وقت ينتقل بعد التثبيت/الفك ← نعيد القراءة لحالنا */
  const later = (r: SavedRouter) => {
    timers.current.forEach(clearTimeout);
    timers.current = [12000, 35000].map(ms => setTimeout(() => { if (alive.current) load(r); }, ms));
  };

  const run = async (o: Omit<Parameters<typeof safeApply>[0], 'r'>) => {
    if (!info || busy) return;
    setBusy(true);
    try {
      const m = trialMessage(await safeApply({ finishable: true, ...o, r: info }), o.label);
      Alert.alert(m.title, m.body);
      later(info);
    } catch (e: any) {
      Alert.alert('ما ثبتت', e?.message ?? String(e));
    } finally {
      await load(info);
      if (alive.current) setBusy(false);
    }
  };

  const unlock = (t?: Tech) => {
    if (!info) return;
    Alert.alert('فك القفل', 'الراوتر يرجع يختار الخلية بنفسه ويدمج الترددات. ممكن النت ينقطع دقيقة.', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'فك', onPress: async () => {
          setBusy(true);
          try {
            await routerWrite(info, d => d.unlockCell!(t), { label: 'فك التثبيت' });
            Alert.alert('تم', 'انفك القفل، والراوتر رجع يختار بنفسه');
            later(info);
          } catch (e: any) {
            Alert.alert('ما انفك القفل', e?.message ?? String(e));
          } finally {
            await load(info);
            if (alive.current) setBusy(false);
          }
        },
      },
    ]);
  };

  const onManual = (t: ManualTarget) => { run(cellLockOpts(t, locks)); };
  const onChannel = (t: { tech: Tech; band: number; arfcn: string }) => {
    const back = cellLockOpts({ ...t, pci: '' }, locks);
    run({ key: `chan:${t.tech}:${t.arfcn}`, label: `قفل القناة ${bandLabel(t.tech, t.band)} · قناة ${t.arfcn}`, withNr: t.tech === 'NR', apply: d => d.lockChannel!(t), revert: back.revert });
  };

  const rows = pickRows(tech, cells, ca, seen, locks, trials);
  const cur = rows.find(r => r.key === sel) ?? rows.find(r => r.tag === 'best') ?? rows.find(r => r.tag !== 'locked') ?? rows[0];
  const shown = all ? rows : rows.slice(0, SHOW);
  const mine = locks.filter(l => l.pci);
  const site = enbOf(sig);
  const nowPci = sig?.pci ?? sig?.nrPci;
  const no5g = tech === 'NR' && cfg?.nrLockable === false;
  // هواوي بدون lock-freq: القفل والترددات من نفس الباب — غالباً الراوتر يرفضه
  const unsure = info?.driverId === 'huawei-lte' && can.cell && !!cfg && !cfg.bandRoles;
  const pick = (t: Tech) => { picked.current = true; setTech(t); setSel(null); setAll(false); };
  const canGo = !loading && can.cell && !!cur && !no5g && !manual; // الكتابة اليدوية لها زرها
  const nm = cur?.band ? bandLabel(cur.tech, cur.band) : '';

  const note = (icon: ReactNode, text: string) => <View style={s.note}>{icon}<Text style={s.noteT}>{text}</Text></View>;

  return (
    <RNView style={{ flex: 1 }}>
      <WavePage title="قفل الخلية" navy scrollRef={scroll} icon={<Icon name="lock" size={24} color="#ffd25a" />} scene={<TowerScene w={128} h={88} dark />}
        refreshControl={<RefreshControl refreshing={fresh} onRefresh={refresh} tintColor="#fff" colors={[K.blue]} />}>
        {loading && <><Skeleton h={92} radius={22} /><Skeleton h={340} radius={22} /></>}
        {!!error && <ErrorCard message={error} onRetry={info ? () => load(info) : undefined} />}

        {!loading && !error && (
          <Glow>
            {mine.length === 0 ? (
              <View style={s.state}>
                <Tile size={42} colors={['#22c46e', '#0a8a4a']}><Icon name="antenna" size={22} color={W} /></Tile>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.stT}>غير مقفل، الراوتر يختار لحاله</Text>
                  {!!nowPci && <Text style={s.stS}>{site ? `أنت الحين على خلية ${nowPci} · برج ${site}` : `أنت الحين على خلية ${nowPci}`}</Text>}
                </View>
              </View>
            ) : mine.map(l => {
              const on = cells.some(c => c.kind !== 'neighbor' && c.pci === l.pci && (!l.tech || c.tech === l.tech));
              return (
                <View key={`${l.tech}${l.pci}`} style={s.state}>
                  <Tile size={42} colors={['#ffc53d', '#f08a10']}><Icon name="lock" size={21} color={W} /></Tile>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.stT}>{l.band ? `مقفل على خلية ${l.pci} · ${bandLabel(l.tech ?? 'LTE', l.band)}` : `مقفل على خلية ${l.pci}`}</Text>
                    <Text style={[s.stS, { color: on ? K.green : K.gold }]}>{on ? 'الراوتر متصل عليها الحين' : 'الراوتر لسا ما اتصل عليها'}</Text>
                  </View>
                  <SoftBtn flex={false} text="فك القفل" onPress={() => unlock(l.tech)} off={busy} />
                </View>
              );
            })}
          </Glow>
        )}

        {!loading && !error && !can.cell && (
          <WarnBar icon={<Icon name="lock" size={20} color={K.gold} />}>{can.risk || 'راوترك ما يدعم قفل الخلية. تقدر تثبّت التردد بداله من «تثبيت الترددات».'}</WarnBar>
        )}
        {!loading && !error && unsure && (
          <WarnBar icon={<Icon name="lock" size={20} color={K.gold} />}>الغالب راوترك ما يسمح بقفل الخلية. تقدر تجرّب، ولو رفض ما يتغير شي.</WarnBar>
        )}

        {!loading && !error && can.cell && (
          <Glow>
            <Head icon={<PG n="pulse" size={19} color={W} />} title="اختر الخلية" right={
              <Pressable onPress={refresh} hitSlop={10} accessibilityRole="button" accessibilityLabel="تحديث" style={[s.re, fresh && { opacity: 0.5 }]}><Icon name="refresh" size={18} color={K.blue} stroke={2.3} /></Pressable>} />
            <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
              <Chip label="4G" on={tech === 'LTE'} onPress={() => pick('LTE')} />
              <Chip label="5G" on={tech === 'NR'} onPress={() => pick('NR')} tone="violet" />
            </View>
            {no5g ? <Hint center>راوترك يقفل خلايا 4G بس، وما يقبل قفل خلية 5G.</Hint> : (
              <>
                {shown.map(r => <CellPick key={r.key} r={r} on={cur?.key === r.key} onPress={() => { setSel(r.key); setManual(false); }} />)}
                {rows.length > SHOW && (
                  <Pressable onPress={() => setAll(v => !v)} accessibilityRole="button" style={s.more}><Text style={s.moreT}>{all ? 'اعرض أقل' : `اعرض الكل (${rows.length})`}</Text></Pressable>
                )}
                {!rows.length && <Hint center>{tech === 'NR' ? 'ما ظهرت خلايا 5G الحين. حدّث بعد شوي، أو اكتب الأرقام بنفسك تحت.' : 'ما ظهرت خلايا 4G الحين. حدّث بعد شوي، أو اكتب الأرقام بنفسك تحت.'}</Hint>}
              </>
            )}
          </Glow>
        )}

        {!loading && !error && can.cell && (
          <>
            <Pressable onPress={() => setManual(v => !v)} accessibilityRole="button" accessibilityState={{ expanded: manual }} style={s.more}>
              <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
                <PG n="pen" size={17} color={K.blue} />
                <Text style={s.moreT}>أكتب الأرقام بنفسي (للمحترفين)</Text>
                <RNView style={manual && { transform: [{ rotate: '180deg' }] }}><PG n="chevD" size={17} color={K.blue} w={2.4} /></RNView>
              </View>
            </Pressable>
            {manual && (
              <ManualLock initial={preset} seen={seen} busy={busy} onLock={onManual} onLockChannel={can.channel ? onChannel : undefined}
                visible={new Set(cells.filter(c => c.pci && c.arfcn).map(c => seenKey({ tech: c.tech, pci: c.pci!, arfcn: c.arfcn! })))} />
            )}
          </>
        )}
        {canGo && <RNView style={{ height: Math.max(0, barH - insets.bottom - 24) }} />}
      </WavePage>

      {canGo && cur && (
        <RNView style={s.bar} onLayout={(e: LayoutChangeEvent) => setBarH(e.nativeEvent.layout.height)}>
          <LinearGradient colors={K.panel} style={[s.barIn, { paddingBottom: insets.bottom + 12 }]}>
            <Text style={s.tip}>{pickTip(cur)}</Text>
            {cur.tag === 'locked'
              ? <MainBtn text="فك القفل" icon={<Icon name="lock" size={19} color={W} />} busy={busy} onPress={() => unlock(tech)} />
              : <MainBtn text={nm ? `ثبّت على خلية ${cur.pci} · ${nm}` : `ثبّت على خلية ${cur.pci}`} icon={<Icon name="lock" size={19} color={W} />} busy={busy} onPress={() => run(cellLockOpts(cur, locks))} />}
            {cur.tag !== 'locked' && note(<Text style={[s.noteT, { color: K.green }]}>✓</Text>, 'النت يقطع شوي والدمج ممكن يوقف. لو ما اتصل نرجّعك لحاله، ولو صار أضعف نسألك.')}
          </LinearGradient>
        </RNView>
      )}
    </RNView>
  );
}

const s = sheet({
  state: { flexDirection: 'row-reverse', alignItems: 'center', gap: 11 },
  stT: { color: K.text, fontSize: 15, lineHeight: 24, fontWeight: '800', textAlign: 'right' },
  stS: { color: K.sub, fontSize: 12.5, lineHeight: 20, fontWeight: '600', textAlign: 'right' },
  re: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: K.inner, borderWidth: 1, borderColor: K.innerLine },
  cell: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, minHeight: 64, borderRadius: 16, borderWidth: 1.5, borderColor: K.innerLine, backgroundColor: K.inner, paddingHorizontal: 11, paddingVertical: 8 },
  cellOn: { borderColor: K.pickLine, backgroundColor: K.pick[0] },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: K.muted, alignItems: 'center', justifyContent: 'center' },
  dotIn: { width: 10, height: 10, borderRadius: 5 },
  line: { flexDirection: 'row-reverse', alignItems: 'center', gap: 7 },
  band: { color: K.text, fontSize: 17, lineHeight: 25, fontFamily: FONT.num },
  pci: { color: K.text, fontSize: 14, lineHeight: 22, fontWeight: '700', flexShrink: 1 },
  kind: { color: K.sub, fontSize: 12, lineHeight: 19, fontWeight: '600' },
  mhz: { color: K.muted, fontSize: 12, lineHeight: 19, fontWeight: '600', flexShrink: 1 },
  tag: { fontSize: 11.5, lineHeight: 18, fontWeight: '800', borderRadius: 9, paddingHorizontal: 8, paddingVertical: 1, overflow: 'hidden' },
  dbm: { color: K.text, fontSize: 14, lineHeight: 20, fontFamily: FONT.num },
  more: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  moreT: { color: K.blue, fontSize: 13.5, lineHeight: 21, fontWeight: '800' },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopWidth: 1, borderTopColor: K.innerLine, shadowColor: '#001a5c', shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: -4 }, elevation: 12 },
  barIn: { paddingHorizontal: 14, paddingTop: 10, gap: 8 },
  tip: { color: K.text, fontSize: 13, lineHeight: 20, fontWeight: '700', textAlign: 'right' },
  note: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 6 },
  noteT: { color: K.sub, fontSize: 11.5, lineHeight: 18, fontWeight: '600', textAlign: 'right', flexShrink: 1 },
});
