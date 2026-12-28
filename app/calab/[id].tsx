import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert } from 'react-native';
import { View, Text } from '../../src/i18n/rn';
import { useLocalSearchParams } from 'expo-router';
import { SavedRouter, getRouter } from '../../src/store/routers';
import { withSession } from '../../src/store/sessions';
import { BandConfig, Carrier, CellTower } from '../../src/drivers/types';
import { labBands, seenBands, buildAllCombos, runCaLab, LabRow, Combo } from '../../src/utils/bandLab';
import { snapshot, safeApply, trialMessage, Snapshot } from '../../src/utils/safeLock';
import { C, tFg } from '../../src/ui/theme';
import { ManualPickCard } from '../../src/ui/ManualPickCard';
import { squashBands } from '../../src/utils/nsaPick';
import { Icon } from '../../src/ui/Icon';
import { L, Panel } from '../../src/ui/LockDeck';
import { CardHead, ScenePage, SG, Toggle, VIOLET } from '../../src/ui/SceneKit';
import { BandPills, comboNote, Facts, hueAt, MergeHead, MergeHero, MergeRow, MT, RL, StartBtn, Stats, Tag } from '../../src/ui/MergeKit';

const rowLabel = (r: { bands: number[]; nrBands?: number[] }) =>
  r.bands.map(b => 'B' + b).join('+') +
  (r.nrBands?.length ? ' + ' + r.nrBands.map(b => 'n' + b).join('+') : '');

function gradeSpeed(mbps?: number): { label: string; color: string } {
  if (mbps === undefined) return { label: '—', color: C.muted };
  if (mbps >= 40) return { label: 'ممتاز', color: tFg('#16a34a') };
  if (mbps >= 20) return { label: 'جيد', color: tFg('#22c55e') };
  if (mbps >= 8) return { label: 'مقبول', color: tFg('#f59e0b') };
  return { label: 'ضعيف', color: tFg('#dc2626') };
}

function gradePing(ms?: number): { label: string; color: string } {
  if (ms === undefined) return { label: '—', color: C.muted };
  if (ms <= 40) return { label: 'ممتاز', color: tFg('#16a34a') };
  if (ms <= 80) return { label: 'جيد', color: tFg('#22c55e') };
  if (ms <= 150) return { label: 'مقبول', color: tFg('#f59e0b') };
  return { label: 'ضعيف', color: tFg('#dc2626') };
}

export default function CaLab() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [info, setInfo] = useState<SavedRouter | null>(null);
  const [cfg, setCfg] = useState<BandConfig | null>(null);
  const [lteTop, setLteTop] = useState<number[]>([]);
  const [nrTop, setNrTop] = useState<number[]>([]);
  const [base, setBase] = useState<Snapshot | null>(null);
  const [rows, setRows] = useState<LabRow[]>([]);
  const [measureSpeed, setMeasureSpeed] = useState(true);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState('');
  const [finished, setFinished] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const cancel = useRef(false);
  const mounted = useRef(true);
  /** «اختار بنفسي» */
  const [pickLte, setPickLte] = useState<number[]>([]);
  const [pickNr, setPickNr] = useState<number[]>([]);

  useEffect(() => {
    mounted.current = true;
    (async () => {
      const r = await getRouter(id);
      if (!r) { setError('الراوتر غير موجود'); setLoading(false); return; }
      setInfo(r);
      try {
        const { c, car, cells } = await withSession(r, async d => ({
          c: d.getBandConfig ? await d.getBandConfig() : null,
          car: d.getCarriers ? await d.getCarriers().catch(() => [] as Carrier[]) : [],
          cells: d.getCells ? await d.getCells().catch(() => [] as CellTower[]) : [],
        }));
        if (!c) throw new Error('راوترك ما يدعم تثبيت الترددات.');
        const seen = await seenBands(r.id);
        if (!mounted.current) return;
        setCfg(c);

        const ltes = labBands(c, car, cells, seen).slice(0, 3);
        const NR_PREF = [78, 41, 40, 77, 1, 3, 5, 8, 20, 28];
        const nrs = NR_PREF.filter(b => c.nrSupported.includes(b)).slice(0, 3);

        setLteTop(ltes);
        setNrTop(nrs);
        setPickLte(ltes.slice(0, 2));
        setPickNr(nrs.slice(0, 1));

        const combos: Combo[] = buildAllCombos(ltes, nrs);
        setRows(combos.map(x => ({ bands: x.lte, nrBands: x.nr, status: 'pending' })));
      } catch (e: any) {
        if (mounted.current) setError(e?.message ?? String(e));
      } finally {
        if (mounted.current) setLoading(false);
      }
    })();
    return () => { mounted.current = false; cancel.current = true; };
  }, [id]);

  const start = (custom?: Combo[]) => {
    if (!info || !cfg) return;
    const list: LabRow[] = custom ? custom.map(x => ({ bands: x.lte, nrBands: x.nr, status: 'pending' })) : rows;
    if (!list.length) return;
    const mins = Math.ceil((list.length * (measureSpeed ? 55 : 30)) / 60);
    const mbEst = measureSpeed ? list.length * 25 : list.length * 10;
    Alert.alert(
      'مختبر الدمج',
      `بنجرب ${list.length} تركيبة (${custom ? 'اختيارك' : '4G فردي + 4G+5G + 4G مزدوج'}).\n\n` +
      `⏱ ~${mins} دقيقة · 📶 ينقطع الاتصال · 📊 ~${mbEst} ميقا.\n\n` +
      'بالآخر نرجع إعدادك تلقائياً.',
      [{ text: 'إلغاء', style: 'cancel' }, { text: 'ابدأ', onPress: () => run(list) }],
    );
  };

  const run = async (from: LabRow[]) => {
    if (!info || !cfg) return;
    cancel.current = false;
    setRunning(true); setFinished(false); setError('');
    const list: LabRow[] = from.map(r => ({ bands: r.bands, nrBands: r.nrBands, status: 'pending' }));
    setRows([...list]);
    try {
      setStatus('نقيس الإعداد الحالي (التلقائي)...');
      const b = await snapshot(info, true, 3);
      if (mounted.current) setBase(b);
      setStatus('');
      await runCaLab({
        r: info, cfg, rows: list,
        update: (i, p) => { list[i] = { ...list[i], ...p }; if (mounted.current) setRows([...list]); },
        isCancelled: () => cancel.current,
        measureSpeed,
      });
      if (mounted.current) setFinished(true);
    } catch (e: any) {
      if (mounted.current) setError(e?.message ?? String(e));
    } finally {
      if (mounted.current) { setRunning(false); setStatus(''); }
    }
  };

  const done = rows.filter(r => r.status === 'done' && r.snap);
  // الترتيب: نفضّل السرعة، وإلا السعة
  const ranked = [...done].sort((a, b) => {
    const sa = a.speedMbps ?? 0;
    const sb = b.speedMbps ?? 0;
    if (sb !== sa) return sb - sa;
    return (b.snap!.cap) - (a.snap!.cap);
  });
  const best = ranked[0];
  const bestRow = best;
  const best5g = ranked.find(r => r.nrActive);
  const myCombos: Combo[] = pickLte.length ? buildAllCombos([...pickLte].sort((a, b) => a - b), [...pickNr].sort((a, b) => a - b)).slice(0, 12) : [];

  const apply = (pick?: { bands: number[]; nrBands?: number[] }) => {
    const best = pick ?? bestRow;
    if (!info || !cfg || !best) return;
    const lbl = rowLabel(best);
    Alert.alert(`تثبيت ${lbl}`, 'بنثبّتها بأمان: نقيس قبل وبعد، ولو ما كانت أفضل نرجع إعدادك.', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'ثبّت', onPress: async () => {
          setRunning(true);
          try {
            const res = await safeApply({
              r: info,
              key: `band:LTE:${best.bands.join('+')}:NR:${(best.nrBands ?? []).join('+')}`,
              label: lbl,
              withNr: (best.nrBands?.length ?? 0) > 0,
              apply: d => d.setBand!(best.bands, best.nrBands && best.nrBands.length ? best.nrBands : cfg.nrLocked),
              revert: d => d.setBand!(cfg.locked, cfg.nrLocked),
              onStatus: st => { if (mounted.current) setStatus(st); },
            });
            const m = trialMessage(res, lbl);
            Alert.alert(m.title, m.body);
          } catch (e: any) {
            setError(e?.message ?? String(e));
          } finally {
            if (mounted.current) { setRunning(false); setStatus(''); }
          }
        },
      },
    ]);
  };

  const secs = measureSpeed ? 55 : 30;
  return (
    <ScenePage art="merge" title="دمج 4G + 4G" sub="نجرب التركيبات ونقيس سرعتها الحقيقية" icon={<Icon name="layers" size={23} color={VIOLET} stroke={2.1} />}>
      <MergeHero art="r4" emoji="🔗" title="مختبر الدمج" text="نجرّب ترددات 4G لحالها، ومع بعض، ومع 5G لو راوترك يدعمه — ونقيس السرعة الحقيقية والبنق على كل تركيبة ونقول لك الأفضل.">
        {loading ? <ActivityIndicator color={VIOLET} /> : lteTop.length ? <BandPills lte={lteTop} nr={nrTop} /> : <Text style={MT.warn}>ما لقينا ترددات كافية</Text>}
        {!loading && rows.length > 0 && (
          <Facts items={[{ icon: 'layers', a: `${rows.length} تركيبات`, b: 'نجربها تلقائياً' }, { icon: 'bars', a: 'ينقطع الاتصال', b: 'لحظات' }, { icon: 'time', a: `~${Math.ceil((rows.length * secs) / 60)} دقيقة`, b: 'للفحص كامل' }]} />
        )}
        <CardHead icon={<SG n="updown" size={22} color={VIOLET} w={2.1} />} title="قياس السرعة الفعلية" sub="يستهلك ~٢٥ ميقا/تركيبة · أوقفه للاقتصاد"
          right={<Toggle on={measureSpeed} disabled={running} onPress={() => setMeasureSpeed(v => !v)} label="قياس السرعة الفعلية" />} />
        {!loading && rows.length > 0 && (
          <StartBtn stop={running} text={running ? 'إيقاف (ونرجع إعدادك)' : finished ? 'أعد التجربة' : 'ابدأ التجربة'} onPress={running ? () => { cancel.current = true; } : () => start()} />
        )}
        {!!status && <Text style={MT.status}>{status}</Text>}
        {!!error && <Text style={MT.err}>{error}</Text>}
      </MergeHero>

      {finished && (
        <Panel line={best ? L.on : undefined} style={{ gap: 8 }}>
          {best ? (
            <>
              <Text style={MT.strong}>
                {best5g && best5g === best
                  ? `🥇 الأفضل: ${rowLabel(best)} — سرعة ${best.speedMbps?.toFixed(1) ?? '—'} Mbps`
                  : best.nrBands?.length
                    ? `🥇 الأفضل (بدون 5G نشط): ${rowLabel(best)}`
                    : `🥇 الأفضل: ${rowLabel(best)}`}
              </Text>
              {best5g && best5g !== best && (
                <Text style={MT.body}>
                  📡 الأفضل مع 5G نشط: {rowLabel(best5g)} — {best5g.speedMbps?.toFixed(1) ?? '—'} Mbps
                </Text>
              )}
              <StartBtn icon="lock" off={running} text={`ثبّت ${rowLabel(best)} بأمان`} onPress={() => apply(best)} />
              <Text style={MT.body}>تقدر تضغط أي تركيبة تحت وتثبّتها بدل الأفضل.</Text>
            </>
          ) : <Text style={MT.strong}>ما قدرنا نقيس — جرّب مرة ثانية.</Text>}
        </Panel>
      )}

      {!loading && !!cfg && !!info && (
        <ManualPickCard
          routerId={info.id} cfg={cfg} lteTop={lteTop} nrTop={nrTop}
          pickLte={pickLte} pickNr={pickNr} setPickLte={setPickLte} setPickNr={setPickNr}
          running={running} tower
          intro="اختار ترددات 4G و5G اللي تبي تجرّبها — نجرّب كل وحدة لحالها، وكل 4G مع كل 5G، و4G مع بعض. أو ثبّت اختيارك كله على طول."
          preview={myCombos.length ? `🧪 ${myCombos.length} تركيبة: ${myCombos.map(c => rowLabel({ bands: c.lte, nrBands: c.nr })).join('، ')}` : null}
          needHint="اختار تردد 4G واحد على الأقل (5G اختياري)."
          onTry={() => start(myCombos)}
          onApply={() => apply({ bands: [...pickLte].sort((a, b) => a - b), nrBands: [...pickNr].sort((a, b) => a - b) })}
        />
      )}

      {rows.length > 0 && (
        <Panel style={{ gap: 7 }}>
          <MergeHead icon={<Icon name="layers" size={27} color={VIOLET} stroke={2} />} title="تركيبات جاهزة للدمج" sub="اضغط أي تركيبة ونثبّتها بأمان: نقيس قبل وبعد" />
          {base && (
            <MergeRow hue="blue" icon="star" title="الإعداد الحالي (التلقائي)" tag={<Tag text="مرجع" tone="grey" />}>
              <Text style={MT.nums}>
                {RL}{base.bands || '—'} · {base.carriers} نواقل · {Math.round(base.bw)} MHz
                {base.nr ? ' · 5G ✓' : ''}
              </Text>
            </MergeRow>
          )}
          {rows.map((r, i) => {
            const isBest = finished && best === r;
            const isBest5g = finished && !isBest && best5g === r;
            return (
              <MergeRow key={i} combo hue={hueAt(i)} hot={isBest} title={(isBest ? '🥇 ' : isBest5g ? '🥈 ' : '') + rowLabel(r).replace(/\+/g, ' + ').replace(/ +/g, ' ')}
                sub={r.status === 'pending' ? comboNote(r.bands, r.nrBands) : r.status !== 'done' ? r.note : undefined}
                disabled={running} onPress={() => apply(r)}
                tag={r.status === 'testing' ? <ActivityIndicator size="small" color={VIOLET} />
                  : r.status === 'failed' ? <Tag text="ما ضبطت" tone="red" />
                  : r.status === 'done' && r.speedMbps !== undefined ? <View><Text style={[MT.strong, { color: gradeSpeed(r.speedMbps).color }]}>{r.speedMbps.toFixed(1)} Mbps</Text></View> : undefined}>
                {r.status === 'done' && (
                  <Stats items={[
                    ...(r.pingMs !== undefined ? [{ v: `${r.pingMs} ms`, k: 'بنق', c: gradePing(r.pingMs).color }] : []),
                    ...(r.nrActive ? [{ v: '5G ✓', k: 'نشط' }] : []),
                    ...(r.snap?.carriers !== undefined ? [{ v: String(r.snap.carriers), k: 'نواقل' }] : []),
                    ...(r.snap?.bw !== undefined ? [{ v: `${Math.round(r.snap.bw)} MHz`, k: 'عرض' }] : []),
                  ]} />
                )}
                {r.status === 'done' && r.snap && (
                  <Text style={MT.nums}>
                    RSRP {r.snap.rsrp !== undefined ? Math.round(r.snap.rsrp) : '—'} dBm
                    {r.snap.sinr !== undefined ? ` · SINR ${Math.round(r.snap.sinr)}` : ''}
                    {r.snap.bands ? ` · ${squashBands(r.snap.bands)}` : ''}
                  </Text>
                )}
              </MergeRow>
            );
          })}
        </Panel>
      )}
    </ScenePage>
  );
}
