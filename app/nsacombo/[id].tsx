import { runRouterOp } from '../../src/utils/routerOp';
import { useLeaveGuard } from '../../src/ui/useLeaveGuard';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, } from 'react-native';
import { View, Text, Pressable } from '../../src/i18n/rn';
import { useLocalSearchParams, router, Href } from 'expo-router';
import { SavedRouter, getRouter } from '../../src/store/routers';
import { reportError } from '../../src/services/errors';
import { withSession } from '../../src/store/sessions';
import { BandConfig, Carrier, CellTower } from '../../src/drivers/types';
import { snapshot, waitOnline, trialMessage, Snapshot, safeApply } from '../../src/utils/safeLock';
import { trafficBurst } from '../../src/utils/nrprobe';
import { ManualPickCard } from '../../src/ui/ManualPickCard';
import { squashBands, manualCombos } from '../../src/utils/nsaPick';
import { Icon } from '../../src/ui/Icon';
import { L, Panel } from '../../src/ui/LockDeck';
import { InfoDot } from '../../src/ui/PilotKit';
import { ScenePage, VIOLET } from '../../src/ui/SceneKit';
import { BandPills, comboNote, Facts, hueAt, InfoCard, MergeHead, MergeHero, MergeRow, MT, RL, StartBtn, Tag } from '../../src/ui/MergeKit';

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const COMBO_MAX_MS = 90_000;
const TIMEOUT = Symbol('timeout');
/** حد أقصى لكل تركيبة — ما نخلي المستخدم ينتظر للأبد لو الراوتر علق */
function capped<T>(p: Promise<T>, ms: number): Promise<T | typeof TIMEOUT> {
  return new Promise(res => {
    const t = setTimeout(() => res(TIMEOUT), ms);
    p.then(v => { clearTimeout(t); res(v); }, () => { clearTimeout(t); res(TIMEOUT); });
  });
}

interface Combo { lte: number[]; nr: number[] }

function comboName(c: Combo): string {
  const l = c.lte.map(b => `B${b}`).join('+');
  const n = c.nr.map(b => `n${b}`).join('+');
  if (l && n) return `${l} + ${n}`;
  return l || n;
}

interface Row extends Combo {
  status: 'pending' | 'testing' | 'done' | 'failed';
  note?: string;
  startedAt?: number;
  snap?: Snapshot | null;
}

/**
 * التركيبات: أفضل 4G مع بعض + 5G (مثل B1+B3+n78) أول — التثبيت على 4G واحد يقطع دمج 4G
 * فغالباً أبطأ. بعدها كل 4G لحاله مع 5G.
 */
function buildCombos(lteTop: number[], nrTop: number[]): Combo[] {
  const out: Combo[] = [];
  const seen = new Set<string>();
  const add = (lte: number[], nr: number[]) => {
    const k = comboName({ lte, nr });
    if (!seen.has(k)) { seen.add(k); out.push({ lte, nr }); }
  };
  for (const nr of nrTop.slice(0, 2)) {
    if (lteTop.length >= 2) add(lteTop.slice(0, 2), [nr]);
    if (lteTop.length >= 3) add(lteTop.slice(0, 3), [nr]);
  }
  for (const nr of nrTop) for (const lte of lteTop) add([lte], [nr]);
  return out.slice(0, 8);
}

export default function NsaCombo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [info, setInfo] = useState<SavedRouter | null>(null);
  const [cfg, setCfg] = useState<BandConfig | null>(null);
  const [lteTop, setLteTop] = useState<number[]>([]);
  const [nrTop, setNrTop] = useState<number[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState('');
  const [finished, setFinished] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  /** «افتح الكل»: كل ترددات الراوتر بدل التركيبات الجاهزة */
  const [all, setAll] = useState(false);
  const cancel = useRef(false);
  /** «اختار بنفسي» — الترددات المختارة */
  const [pickLte, setPickLte] = useState<number[]>([]);
  const [pickNr, setPickNr] = useState<number[]>([]);
  // خروج وقت الفحص ← تأكيد (كان يكمل بالخلفية ويطلع «الراوتر مشغول» لو رجع)
  useLeaveGuard(running, { what: 'فحص الدمج', onStop: () => { cancel.current = true; } });
  const mounted = useRef(true);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setTick(x => x + 1), 1000);
    return () => clearInterval(t);
  }, [running]);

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
        if (!mounted.current) return;
        setCfg(c);

        // أفضل ترددات 4G: من النواقل + الأبراج + المدعومة
        const score = new Map<number, number>();
        for (const x of car) if (x.tech === 'LTE') score.set(x.band, Math.max(score.get(x.band) ?? -999, (x.rsrp ?? -100) + 50));
        for (const x of cells) if (x.tech === 'LTE' && x.band && x.rsrp !== undefined) {
          score.set(x.band, Math.max(score.get(x.band) ?? -999, x.rsrp));
        }
        const lteList = [...score.entries()]
          .filter(([b]) => c.supported.includes(b))
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([b]) => b);

        // ترددات 5G من المدعومة (نأخذ الشائعة أول)
        const NR_PREF = [78, 41, 40, 77, 1, 3, 5, 8, 20, 28];
        // اللي الراوتر يقبل تثبيته أول (nrPreferred) — قائمة «المدعومة» العامة فيها ترددات يرفضها ZTE
        const nrPool = c.nrPreferred?.length ? c.nrPreferred : c.nrSupported;
        const nrList = NR_PREF.filter(b => nrPool.includes(b)).slice(0, 3);

        setLteTop(lteList);
        setNrTop(nrList);
        setPickLte(lteList.slice(0, 1));
        setPickNr(nrList.slice(0, 1));
        setRows(buildCombos(lteList, nrList).map(x => ({ ...x, status: 'pending' })));
      } catch (e: any) {
        if (mounted.current) setError(e?.message ?? String(e));
      reportError('nsacombo', e, info);
      } finally {
        if (mounted.current) setLoading(false);
      }
    })();
    return () => { mounted.current = false; cancel.current = true; };
  }, [id]);

  const start = (custom?: Combo[]) => {
    if (!info || !cfg) return;
    const list = custom ?? rows;
    if (!list.length) return;
    const mins = Math.ceil((list.length * 55) / 60);
    Alert.alert(
      'دمج 4G + 5G (NSA)',
      `بنجرب ${list.length} تركيبة (${list.map(comboName).join('، ')}).\n\n` +
      `⏱ ~${mins} دقيقة · 📶 ينقطع الاتصال · 📊 ~30 ميقا/تركيبة (نصحّي 5G بتحميل قصير).\n\n` +
      'بالآخر نرجع إعدادك تلقائياً.',
      [{ text: 'إلغاء', style: 'cancel' }, { text: 'ابدأ', onPress: () => run(list) }],
    );
  };

  const run = async (combos: Combo[]) => {
    if (!info || !cfg) return;
    await runRouterOp(info, 'تجربة تركيبات NSA', async () => {
    cancel.current = false;
    setRunning(true); setFinished(false); setError('');
    const list: Row[] = combos.map(r => ({ lte: r.lte, nr: r.nr, status: 'pending' }));
    setRows([...list]);
    const upd = (i: number, p: Partial<Row>) => {
      list[i] = { ...list[i], ...p };
      if (mounted.current) setRows([...list]);
    };
    try {
      for (let i = 0; i < list.length; i++) {
        if (cancel.current) break;
        const c = list[i];
        upd(i, { status: 'testing', note: 'نثبّت...', startedAt: Date.now() });
        setStatus(`تركيبة ${i + 1} من ${list.length}`);
        let gone = false; // لو طوّلت وتخطيناها، ما نخلي بقيتها تكمّل بالخلفية وتلخبط التركيبة الجاية
        const u = (p: Partial<Row>) => { if (!gone) upd(i, p); };
        const one = async () => {
          await withSession(info, d => d.setBand!(c.lte, c.nr), false);
          if (gone) return;
          u({ note: 'ننتظر الاتصال...' });
          const ok = await waitOnline(info, 40000, () => cancel.current || gone);
          if (gone) return;
          if (cancel.current) { u({ status: 'pending', note: undefined, startedAt: undefined }); return 'stop'; }
          if (!ok) { u({ status: 'failed', note: 'ما اتصل' }); return; }
          u({ note: 'نصحّي 5G...' });
          // الـ5G في NSA ما ينضاف إلا مع تحميل مستمر — نحمّل ١٥ ثانية ونقيس وسطه
          const burst = trafficBurst(15000, 35_000_000, () => cancel.current || gone);
          await sleep(4000);
          if (gone) return;
          u({ note: 'نقيس...' });
          const snap = await snapshot(info, true, 4);
          await burst.catch(() => 0);
          u({ status: snap ? 'done' : 'failed', snap, note: snap ? undefined : 'فشل القياس' });
        };
        try {
          const pending = one();
          const r = await capped(pending, COMBO_MAX_MS);
          if (r === 'stop') break;
          if (r === TIMEOUT) {
            gone = true;
            // انتهت المهلة بس أوامر هالتركيبة ممكن لسا شغالة على الراوتر — ننتظرها تخلص فعلاً
            // قبل التركيبة الجاية (لا أمرين فوق بعض)
            setStatus('الراوتر لسا ينفّذ التركيبة اللي طوّلت — ننتظره يخلص...');
            await pending.catch(() => {});
          }
          if (r === TIMEOUT && list[i].status === 'testing') {
            upd(i, { status: 'failed', note: 'طوّل الراوتر — تخطيناها' });
          }
        } catch (e: any) {
          upd(i, { status: 'failed', note: e?.message ?? 'خطأ' });
        }
      }
    } finally {
      try { await withSession(info, d => d.setBand!(cfg.locked, cfg.nrLocked), false); } catch {}
      await waitOnline(info, 45000, () => false);
      if (mounted.current) { setRunning(false); setFinished(true); setStatus(''); }
    }
    });
  };

  const apply = (pick?: Combo, withNr?: boolean) => {
    const best = pick ?? bestRow;
    if (!info || !cfg || !best) return;
    const label = `تثبيت ${comboName(best)}`;
    Alert.alert(label, 'بنثبّتها بأمان: نقيس قبل وبعد، ولو ما كانت أفضل نرجع إعدادك.', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'ثبّت', onPress: async () => {
          setRunning(true);
          try {
            const res = await safeApply({
              r: info,
              key: `nsa:${best.lte.join('+')}:${best.nr.join('+')}`,
              label,
              withNr: withNr ?? true,
              finishable: true,
              apply: d => d.setBand!(best.lte, best.nr),
              revert: d => d.setBand!(cfg.locked, cfg.nrLocked),
              onStatus: st => { if (mounted.current) setStatus(st); },
            });
            const m = trialMessage(res, label);
            Alert.alert(m.title, m.body);
          } catch (e: any) {
            setError(e?.message ?? String(e));
            reportError('nsacombo', e, info);
          } finally {
            if (mounted.current) { setRunning(false); setStatus(''); }
          }
        },
      },
    ]);
  };

  const done = rows.filter(r => r.status === 'done' && r.snap);
  const ranked = [...done].sort((a, b) => (b.snap!.cap) - (a.snap!.cap));
  const best = ranked[0];
  const bestRow = best;
  const myCombos = manualCombos(pickLte, pickNr);

  return (
    <ScenePage art="merge" title="دمج 4G + 5G" sub="دمج الترددات لسرعة أعلى وثبات أفضل" icon={<Icon name="layers" size={23} color={VIOLET} stroke={2.1} />}>
      <MergeHero art="g5" emoji="🔗" title="دمج 4G + 5G (NSA)" text="الراوتر يدمج تردد 4G (المرساة) مع تردد 5G في نفس الوقت. اختيار الثنائي الصح يفرق كثير في السرعة، فنجرب كم تركيبة ونقول لك الأسرع.">
        {loading ? <ActivityIndicator color={VIOLET} /> : lteTop.length && nrTop.length ? <BandPills lte={lteTop} nr={nrTop} /> : (
          <Text style={MT.warn}>{!nrTop.length
            ? 'راوترك ما يسمح نثبّت ترددات 5G — بس الـ5G يشتغل تلقائي فوق تردد 4G «مرساة». نجرب كل تردد 4G ونشوف أيها يفتح 5G.'
            : 'ما لقينا ترددات 4G قوية — جرّب لاحقاً.'}</Text>
        )}
        {!loading && rows.length > 0 && <Facts items={[{ icon: 'layers', a: `${rows.length} تركيبات`, b: 'نجربها تلقائياً' }, { icon: 'bars', a: 'ينقطع الاتصال', b: 'لحظات' }, { icon: 'time', a: 'حوالي دقيقة', b: 'لكل تجربة' }]} />}
        {!loading && rows.length > 0 && (
          <StartBtn stop={running} text={running ? 'إيقاف (ونرجع إعدادك)' : finished ? 'أعد التجربة' : 'ابدأ التجربة'} onPress={running ? () => { cancel.current = true; } : () => start()} />
        )}
        {!loading && !error && !nrTop.length && (
          <StartBtn icon="search" text="دوّر على المرساة — أي تردد 4G يفتح 5G؟" onPress={() => router.replace(`/anchor/${id}` as Href)} />
        )}
        {!!status && <Text style={MT.status}>{status}</Text>}
        {!!error && <Text style={MT.err}>{error}</Text>}
      </MergeHero>

      {finished && (
        <Panel line={best ? L.on : undefined} style={{ gap: 8 }}>
          {best ? (
            <>
              <Text style={MT.strong}>
                🏆 أفضل تركيبة: {comboName(best)} — {best.snap?.nr ? 'اشتغل 5G ✓' : '5G ما اشتغل'} ({squashBands(best.snap?.bands || '—')})
              </Text>
              {!rows.some(r => r.snap?.nr) && (
                <Text style={MT.body}>
                  ولا تركيبة شغّلت الـ5G. يعني البرج ما يضيف 5G مع هالترددات الحين (غالباً زحمة أو تغطية 5G ضعيفة عندك) — مو عطل في راوترك. التلقائي يبقى أفضل لك، أو جرّب بوقت ثاني.
                </Text>
              )}
              <StartBtn icon="lock" off={running} text={`ثبّت ${comboName(best)} بأمان`} onPress={() => apply(best, !!best.snap?.nr)} />
            </>
          ) : <Text style={MT.strong}>ما قدرنا نقيس أي تركيبة — جرّب مرة ثانية.</Text>}
        </Panel>
      )}

      {rows.length > 0 && (
        <MergeHead emoji="👆" title="اختر بنفسك" sub="اضغط تركيبة جاهزة ونثبّتها لك بأمان"
          right={!!cfg && !!info && nrTop.length > 0 ? (
            <Pressable onPress={() => setAll(v => !v)} accessibilityRole="button" accessibilityState={{ expanded: all }} style={MT.ghost}><Text style={MT.ghostT}>{all ? 'اخفِ الترددات' : 'كل الترددات'}</Text></Pressable>
          ) : undefined} />
      )}
      {all && !loading && !!cfg && !!info && nrTop.length > 0 && (
        <ManualPickCard
          routerId={info.id} cfg={cfg} lteTop={lteTop} nrTop={nrTop} defaultOpen
          pickLte={pickLte} pickNr={pickNr} setPickLte={setPickLte} setPickNr={setPickNr}
          running={running}
          intro="اختار تردد 4G (المرساة) وتردد 5G أو أكثر — تقدر تجرّبها وتقارن، أو تثبّتها على طول."
          preview={myCombos.length ? `بنجرب: ${myCombos.map(comboName).join('، ')}` : null}
          needHint="اختار تردد 4G واحد على الأقل وتردد 5G واحد على الأقل."
          onTry={() => start(myCombos)}
          onApply={() => apply({ lte: [...pickLte].sort((x, y) => x - y), nr: [...pickNr].sort((x, y) => x - y) })}
        />
      )}

      {rows.map((r, i) => {
        const isBest = finished && best && comboName(best) === comboName(r);
        const first = !finished && !running && i === 0 && r.status === 'pending';
        return (
          <MergeRow key={comboName(r)} combo hue={hueAt(i)} hot={!!isBest || first} title={(r.lte.map(b => 'B' + b).concat(r.nr.map(b => 'n' + b))).join(' + ')}
            sub={r.status === 'pending' ? comboNote(r.lte, r.nr) : r.snap ? undefined : r.note}
            disabled={running} onPress={() => apply(r, r.snap ? !!r.snap.nr : r.nr.length > 0)}
            tag={r.status === 'testing' ? <ActivityIndicator size="small" color={VIOLET} />
              : r.snap ? <Tag text={r.snap.nr ? '5G ✓' : '5G ✗'} tone={r.snap.nr ? 'green' : 'grey'} />
              : r.status === 'failed' ? <Tag text="ما ضبطت" tone="red" />
              : first ? <Tag text="موصى به" star /> : undefined}
            right={r.status === 'testing' && r.startedAt ? <Text style={MT.nums}>{Math.round((Date.now() - r.startedAt) / 1000)}ث</Text> : undefined}>
            {r.snap && (
              <Text style={MT.nums}>
                {RL}{squashBands(r.snap.bands || '—')} · {r.snap.carriers} نواقل · {Math.round(r.snap.bw)} MHz
                {r.snap.sinr !== undefined ? ` · SINR ${Math.round(r.snap.sinr)}` : ''}
                {r.snap.rsrp !== undefined ? ` · RSRP ${Math.round(r.snap.rsrp)}` : ''}
              </Text>
            )}
          </MergeRow>
        );
      })}

      <InfoCard icon={<InfoDot />} text={finished
        ? 'علامة الصح جنب 5G تعني إن الراوتر اتصل فعلاً على 5G في هذي التركيبة. تقدر تضغط أي تركيبة فوق وتثبّتها بدل الأفضل.'
        : 'التركيبات تختلف حسب منطقتك وراوترك، ونعرض اللي يدعمها جهازك بس.'} />
    </ScenePage>
  );
}
