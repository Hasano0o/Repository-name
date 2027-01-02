import { runRouterOp } from '../../src/utils/routerOp';
import { useLeaveGuard } from '../../src/ui/useLeaveGuard';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, } from 'react-native';
import { View, Text, Pressable } from '../../src/i18n/rn';
import { useLocalSearchParams, useFocusEffect, router, Href } from 'expo-router';
import { useAutoStart } from '../../src/assistant/auto';
import { SavedRouter, getRouter } from '../../src/store/routers';
import { withSession } from '../../src/store/sessions';
import { safeApply, trialMessage, readSnapOrStop, restoreOrFree } from '../../src/utils/safeLock';
import { savePending } from '../../src/store/pendingRestore';
import { BandConfig, CellTower } from '../../src/drivers/types';
import { OptTarget, buildCandidates, targetName, targetKey } from '../../src/utils/optimize';
import { servingBands, verifyServing, knownBands } from '../../src/utils/bandVerify';
import { seenOperatorBands } from '../../src/store/operator';
import { bandLabel, freqLabel } from '../../src/utils/bands';
import { saveProfile } from '../../src/store/profiles';
import { Icon } from '../../src/ui/Icon';
import { L, Panel } from '../../src/ui/LockDeck';
import { ScenePage, VIOLET } from '../../src/ui/SceneKit';
import { Facts, hueAt, MergeHead, MergeHero, MergeRow, MT, RL, StartBtn, Tag } from '../../src/ui/MergeKit';
import { ManualPickCard } from '../../src/ui/ManualPickCard';
import {
  testBand, scoreResult, gradeLabel, verdictText,
  BandTestResult, TestMode,
} from '../../src/utils/bandTest';

import { HOME_MS, homeScore, worthSwitch } from '../../src/utils/homeTune';
import { measureLatency } from '../../src/utils/latency';
import { sheet } from '../../src/i18n';
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

function scoreColor(sc: number): string {
  if (sc >= 0.8) return '#16a34a';
  if (sc >= 0.6) return '#22c55e';
  if (sc >= 0.4) return '#f59e0b';
  if (sc >= 0.25) return '#f97316';
  return '#dc2626';
}

function rowSummary(r: BandTestResult): string {
  const parts: string[] = [];
  if (r.rsrpAvg !== undefined) parts.push(`RSRP ${r.rsrpAvg.toFixed(0)}`);
  if (r.sinrAvg !== undefined) parts.push(`SINR ${r.sinrAvg.toFixed(1)}`);
  if (r.speedMbps !== undefined) parts.push(`${r.speedMbps.toFixed(1)}Mbps`);
  if (r.nr5g) parts.push('⚡ يفتح 5G');
  if (r.latency) parts.push(r.latency.samples ? `تذبذب ${r.latency.jitter}ms · فقد ${r.latency.lossPct}%` : 'ما فيه نت');
  if (r.disconnectCount > 0) parts.push(`${r.disconnectCount} قطعة`);
  if (r.pciChanges > 0) parts.push(`برج متغير`);
  return parts.join(' · ');
}

function rowDetail(r: BandTestResult): string {
  const parts: string[] = [];
  if (r.rsrpMin !== undefined && r.rsrpMax !== undefined) {
    parts.push(`RSRP ${r.rsrpMin.toFixed(0)}…${r.rsrpMax.toFixed(0)}`);
  }
  if (r.sinrMin !== undefined && r.sinrMax !== undefined) {
    parts.push(`SINR ${r.sinrMin.toFixed(1)}…${r.sinrMax.toFixed(1)}`);
  }
  parts.push(`ثبات ${r.onlinePct}%`);
  return parts.join(' · ');
}

const isComboT = (t: OptTarget) => !!(t.lte || t.nr);
const nameOf = (t: OptTarget) => (isComboT(t) ? targetName(t) : bandLabel(t.tech, t.band));
/** يطبّق المرشّح: تردد واحد، أو دمج (4G كلها مع بعض، و5G لو محددة) */
const applyTarget = (d: any, t: OptTarget) => (
  isComboT(t) ? d.setBand!(t.lte ?? 'keep', t.nr)
  : t.tech === 'NR' ? d.setBand!('keep', [t.band]) : d.setBand!([t.band], undefined)
);

export default function OptimizeScreen() {
  const { id, use } = useLocalSearchParams<{ id: string; use?: string }>();
  /** «مقاطع وبيت»: نفس الفحص والقفل الآمن، بس الحكم على الثبات (utils/homeTune) */
  const home = use === 'home';
  const scoreOf = useCallback((r: BandTestResult) => (home ? homeScore(r) : scoreResult(r)), [home]);
  const what = home ? 'مقاطع وبيت' : 'المُحسّن التلقائي';
  /** درجة ثبات إعداد العضو قبل ما نغيّر شي */
  const [nowScore, setNowScore] = useState<number | undefined>(undefined);
  const [info, setInfo] = useState<SavedRouter | null>(null);
  const [cfg, setCfg] = useState<BandConfig | null>(null);
  const [cands, setCands] = useState<OptTarget[]>([]);
  /** «اختار بنفسي» */
  const [pickLte, setPickLte] = useState<number[]>([]);
  const [pickNr, setPickNr] = useState<number[]>([]);
  const [mode, setMode] = useState<TestMode>('quick');
  const [rows, setRows] = useState<BandTestResult[]>([]);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const cancel = useRef(false);
  // خروج وقت الفحص ← تأكيد (كان يكمل بالخلفية ويطلع «الراوتر مشغول» لو رجع)
  useLeaveGuard(running, { what, onStop: () => { cancel.current = true; } });
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; cancel.current = true; };
  }, []);

  const load = useCallback(async (r: SavedRouter) => {
    const [c, cells, sig, car] = await withSession(r, async d => Promise.all([
      d.getBandConfig ? d.getBandConfig() : Promise.resolve(null),
      d.getCells ? d.getCells().catch(() => [] as CellTower[]) : Promise.resolve([] as CellTower[]),
      d.getSignal ? d.getSignal().catch(() => null) : Promise.resolve(null),
      d.getCarriers ? d.getCarriers().catch(() => []) : Promise.resolve([]),
    ]));
    // المعروفة لمنطقتك: المتصل الحين + اللي انشافت شغالة على شبكتك (مو كل اللي يدعمه الراوتر)
    const known = knownBands(servingBands(sig, car as any), await seenOperatorBands(r.id).catch(() => null));
    if (!mounted.current) return;
    setCfg(c);
    const fromCells: OptTarget[] = [];
    for (const x of cells) if (x.band) fromCells.push({ tech: x.tech, band: x.band });
    const cs = buildCandidates(fromCells, c?.supported ?? [], c?.nrPreferred ?? c?.nrSupported ?? [], 6, known);
    setCands(cs);
    setPickLte(p => (p.length ? p : cs.filter(x => x.tech === 'LTE').map(x => x.band)));
    setPickNr(p => (p.length ? p : cs.filter(x => x.tech === 'NR').map(x => x.band)));
  }, []);

  useFocusEffect(useCallback(() => {
    let alive = true;
    (async () => {
      const r = await getRouter(id);
      if (!alive) return;
      if (!r) { setError('الراوتر غير موجود'); setLoading(false); return; }
      setInfo(r);
      try { await load(r); } catch (e: any) { setError(e?.message ?? String(e)); }
      if (alive) setLoading(false);
    })();
    return () => { alive = false; };
  }, [id, load]));

  const waitOnline = async (r: SavedRouter, ms: number) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (cancel.current) return false;
      await sleep(2500);
      try {
        const ok = await withSession(r, async d => (d.isConnected ? d.isConnected() : true));
        if (ok) return true;
      } catch {}
    }
    return false;
  };

  const run = async (override?: OptTarget[]) => {
    const base = override ?? cands;
    if (!info || !cfg || !base.length) return;
    await runRouterOp(info, 'مُحسّن الترددات', async op => {
    const origLte = cfg.locked;
    const origNr = cfg.nrLocked;
    cancel.current = false;
    setRunning(true); setError(''); setRows([]);
    // لقطة كاملة قبل أول أمر (٢٢ ديسمبر): هواوي بدون lock-freq يثبّت 4G بتحويل الشبكة لـ «4G فقط»، وsetBand(origLte)
    // يرجّع الترددات بس ← 5G يبقى طافي بعد الفحص. ومحفوظة على الجوال لو انقطع التطبيق في النص.
    let snap: Awaited<ReturnType<typeof readSnapOrStop>> = null;
    try { snap = await readSnapOrStop(info); } catch (e: any) {
      if (mounted.current) { setRunning(false); setError(e?.message ?? String(e)); }
      return;
    }
    if (snap) await savePending(info.id, snap, 'optimize', what);
    const restoreOrig = async () => {
      if (snap) {
        const rs = await restoreOrFree(info, snap, st => { if (mounted.current) setStatus(st); }, op);
        return rs.exact && rs.online;
      }
      try { await withSession(info, d => d.setBand!(origLte, origNr), false); } catch {}
      return true;
    };
    const list: BandTestResult[] = base.map(t => ({
      tech: t.tech, band: t.band, status: 'pending' as const,
      disconnectCount: 0, totalSamples: 0, onlinePct: 100,
      pciChanges: 0, durationMs: 0, samples: [],
    }));
    setRows([...list]);

    const upd = (i: number, p: Partial<BandTestResult>) => {
      list[i] = { ...list[i], ...p };
      if (mounted.current) setRows([...list]);
    };

    let nrRejects = 0;
    let combosAdded = false;
    let base0: number | undefined;
    if (mounted.current) setNowScore(undefined);
    try {
      // «مقاطع وبيت»: نقيس إعداده الحالي أول — لو هو الأثبت ما نغيّر عليه شي
      if (home) {
        if (mounted.current) setStatus('نقيس ثبات إعدادك الحالي...');
        const sig = await withSession(info, async d => (d.getSignal ? d.getSignal().catch(() => null) : null), false).catch(() => null);
        const tech = sig && sig.rsrp === undefined && sig.nrRsrp !== undefined ? 'NR' as const : 'LTE' as const;
        const m = await testBand(info, tech, 0, { mode: 'quick', ms: HOME_MS, isCancelled: () => cancel.current });
        if (m.status === 'done' && !cancel.current) {
          base0 = homeScore(m, await measureLatency(20, 2000));
          if (mounted.current) setNowScore(base0);
        }
        if (mounted.current) setStatus('');
      }
      for (let i = 0; i < list.length || !combosAdded; i++) {
        if (cancel.current) break;
        // خلصنا الترددات المفردة ← نجرب الدمج: أفضل 4G مع بعض + أفضل 5G (مثل B1+B3+n78)
        // التثبيت على تردد واحد يقطع الدمج (CA) — فالدمج غالباً أسرع بكثير
        if (i >= list.length) {
          combosAdded = true;
          const singles = list.filter(r => r.status === 'done' && !r.lte && !r.nr);
          const lteTop = singles.filter(r => r.tech === 'LTE').sort((a, b) => scoreOf(b) - scoreOf(a)).map(r => r.band).slice(0, 3);
          const nrTop = singles.filter(r => r.tech === 'NR').sort((a, b) => scoreOf(b) - scoreOf(a)).map(r => r.band);
          const nrBest = nrTop.length ? [nrTop[0]] : origNr; // [] = 5G على وضعه الأصلي
          const combos: { lte: number[]; nr?: number[] }[] = [];
          if (lteTop.length >= 2) combos.push({ lte: lteTop.slice(0, 2), nr: nrBest });
          if (lteTop.length >= 3) combos.push({ lte: lteTop.slice(0, 3), nr: nrBest });
          if (lteTop.length >= 2 && nrTop.length >= 2) combos.push({ lte: lteTop.slice(0, 2), nr: nrTop.slice(0, 2) });
          for (const c of combos) {
            const t: BandTestResult = {
              tech: 'LTE', band: c.lte[0], lte: c.lte, nr: c.nr, status: 'pending',
              disconnectCount: 0, totalSamples: 0, onlinePct: 100, pciChanges: 0, durationMs: 0, samples: [],
            };
            list.push(t);
          }
          if (combos.length && mounted.current) setRows([...list]);
          if (i >= list.length) break;
        }
        const { tech, band } = list[i];
        const isCombo = !!(list[i].lte || list[i].nr);
        // الراوتر رفض ترددين 5G ورا بعض = ما يسمح بقفل 5G على هالترددات — بس n78/n41 نجربهم دايماً
        if (!isCombo && tech === 'NR' && nrRejects >= 2 && band !== 78 && band !== 41) { upd(i, { status: 'failed', note: 'تخطيناه — راوترك ما يسمح بتثبيت هذا التردد' }); continue; }
        upd(i, { status: 'testing', note: isCombo ? 'نجرب الدمج...' : 'نقفل التردد...' });
        try {
          await withSession(info, d => applyTarget(d, list[i]), false);
          upd(i, { note: 'ننتظر الاتصال...' });
          const ok = await waitOnline(info, 35000);
          if (cancel.current) { upd(i, { status: 'pending', note: undefined }); break; }
          if (!ok) { upd(i, { status: 'failed', note: 'ما اتصل على هذا التردد' }); continue; }
          // نتأكد إن الراوتر فعلاً انتقل للتردد (بعضها يتجاهل التثبيت ← كنا ننسب نتيجة B3 لـ B40)
          {
            const t = list[i];
            const sv = await withSession(info, async d => servingBands(
              d.getSignal ? await d.getSignal().catch(() => null) : null,
              d.getCarriers ? await d.getCarriers().catch(() => []) : [],
            ), false).catch(() => null);
            const want = isCombo ? { lte: t.lte ?? null, nr: t.nr?.length ? t.nr : null } : tech === 'NR' ? { nr: [band] } : { lte: [band] };
            const v = sv ? verifyServing(want, sv) : { ok: true };
            if (!v.ok) { upd(i, { status: 'failed', note: v.why }); continue; }
          }

          await sleep(2500);
          upd(i, { note: 'نقيس بالتفصيل...' });

          const res = await testBand(info, tech, band, {
            mode: home ? 'quick' : mode,
            ms: home ? HOME_MS : undefined,
            isCancelled: () => cancel.current,
            onProgress: p => {
              const merged: Partial<BandTestResult> = { ...p };
              delete (merged as any).elapsedMs;
              upd(i, { ...merged, note: 'نقيس...' });
            },
          });

          if (res.status === 'done') {
            if (home && !cancel.current) {
              upd(i, { status: 'testing', note: 'نقيس التذبذب والفقد...' });
              res.latency = await measureLatency(20, 2000);
            }
            upd(i, { ...res, note: undefined });
          } else if (res.status === 'pending') {
            upd(i, { status: 'pending', note: undefined });
          } else {
            upd(i, { ...res, note: 'فشل القياس' });
          }
        } catch (e: any) {
          const msg = String(e?.message ?? '');
          if (/رفض/.test(msg)) {
            if (tech === 'NR' && !isCombo) nrRejects++;
            // نخلي رد الراوتر ظاهر (بين القوسين) — يفيدنا لو أرسل لنا المستخدم صورة
            const raw = (msg.match(/\(([^()]*)\)\s*$/) || [])[1];
            upd(i, { status: 'failed', note: 'راوترك ما يقبل هذا التردد (ما تغيّر شي)' + (raw ? ` — ${raw}` : '') });
          } else {
            upd(i, { status: 'failed', note: msg || 'خطأ' });
          }
        }

      }
    } finally {
      // ترتيب النتائج
      const done = list.filter(r => r.status === 'done');
      const ranked = [...done].sort((a, b) => scoreOf(b) - scoreOf(a));
      const best = ranked[0];

      if (best && !cancel.current && mounted.current) {
        setStatus('نرجّع إعدادك الأصلي للمقارنة...');
        try {
          if (!(await restoreOrig())) throw new Error('ما قدرنا نرجّع إعدادك بالضبط، فما ثبّتنا شي. من صفحة الراوتر اضغط «رجّع الإشارة».');
          if (!snap) await waitOnline(info, 45000);
          if (home && !worthSwitch(homeScore(best), base0)) {
            if (mounted.current) Alert.alert('إعدادك الحالي ثابت', 'ما لقينا تردد أثبت منه بفرق واضح، فرجّعناه مثل ما كان وما ثبّتنا شي.');
            throw new Error('__kept_original__');
          }

          const label = `التثبيت على ${nameOf(best)}`;
          const res = await safeApply({
            op,
            r: info,
            key: `band:${targetKey(best)}`,
            label,
            // التثبيت يطفي 5G ← لازم 5G يدخل بالمقارنة، وإلا نحكم «أفضل» وهو خسر 5G
            withNr: best.tech === 'NR' || !!best.nr || !!cfg.lteLockKills5g,
            apply: d => applyTarget(d, best),
            revert: d => d.setBand!(origLte, origNr),
            onStatus: st => { if (mounted.current) setStatus(st); },
          });
          if (!res.kept) {
            if (mounted.current) {
              const m = trialMessage(res, label);
              Alert.alert(m.title, m.body + '\n\nيعني إعدادك الحالي هو الأفضل.');
            }
            throw new Error('__kept_original__');
          }
          try {
            await saveProfile({
              routerId: info.id,
              name: (home ? 'مقاطع وبيت — ' : 'أفضل تردد — ') + nameOf(best),
              bands: best.lte ?? (best.tech === 'NR' ? origLte : [best.band]),
              nrBands: best.nr ?? (best.tech === 'NR' ? [best.band] : origNr),
              mode: cfg.mode,
            });
          } catch {}
          if (mounted.current) {
            const sc = scoreOf(best);
            const why = verdictText(best, ranked[ranked.length - 1] ?? best);
            Alert.alert(
              'تم التحسين',
              `ثبّتناك على ${nameOf(best)} — التقييم ${gradeLabel(sc)} (${Math.round(sc * 100)}%).\n` +
              (why ? `السبب: ${why}\n` : '') +
              'وحفظناه كملف تعريف.',
            );
          }
        } catch (e: any) {
          if (mounted.current && e?.message !== '__kept_original__') setError(e?.message ?? String(e));
        }
      } else {
        setStatus('نرجّع إعدادك السابق...');
        const back = await restoreOrig().catch(() => false);
        if (!back && mounted.current) setError('ما قدرنا نرجّع إعدادك بالضبط. من صفحة الراوتر اضغط «رجّع الإشارة».');
      }

      if (mounted.current) {
        setRunning(false);
        setStatus('');
        try { await load(info); } catch {}
      }
    }
    });
  };

  /** «ثبّت هذي» — صف من النتائج أو اختيار العضو، بنفس الحماية */
  const applyOne = (t: OptTarget) => {
    if (!info || !cfg || running) return;
    const label = `التثبيت على ${nameOf(t)}`;
    Alert.alert(label, 'بنثبّتها بأمان: نقيس قبل وبعد، ولو ما كانت أفضل نرجع إعدادك.', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'ثبّت', onPress: async () => {
          setRunning(true); setError('');
          try {
            const origLte = cfg.locked, origNr = cfg.nrLocked;
            const res = await safeApply({
              r: info,
              key: `band:${targetKey(t)}`,
              label,
              withNr: t.tech === 'NR' || !!t.nr?.length || !!cfg.lteLockKills5g,
              apply: d => applyTarget(d, t),
              revert: d => d.setBand!(origLte, origNr),
              onStatus: st => { if (mounted.current) setStatus(st); },
            });
            const m = trialMessage(res, label);
            Alert.alert(m.title, m.body);
          } catch (e: any) {
            if (mounted.current) setError(e?.message ?? String(e));
          } finally {
            if (mounted.current) { setRunning(false); setStatus(''); try { await load(info); } catch {} }
          }
        },
      },
    ]);
  };

  // فتحها المساعد («أفضل تردد») ← نعرض التأكيد مباشرة: التجربة تقطع النت
  useAutoStart(!loading && !!cfg && cands.length > 0 && !running, () => Alert.alert(
    'تجربة الترددات؟',
    `بتنجرّب ${cands.length} ترددات وينقاس كل واحد. النت بينقطع شوي مع كل تردد (تقريباً ${cands.length * 2} دقايق).\n\nلو ما لقينا أفضل من إعدادك، نرجّعه زي ما كان.`,
    [{ text: 'لا', style: 'cancel' }, { text: 'ابدأ', onPress: () => { run(); } }],
  ));

  const done = rows.filter(r => r.status === 'done');
  const ranked = [...done].sort((a, b) => scoreOf(b) - scoreOf(a));
  const best = ranked[0];
  const canRun = !!cfg && cands.length > 0 && !running;
  const estMin = home ? Math.ceil(((cands.length + 1) * 40) / 60) : mode === 'full' ? Math.ceil((cands.length * 65) / 60) : Math.ceil((cands.length * 12) / 60);
  const myCands: OptTarget[] = [
    ...[...pickLte].sort((a, b) => a - b).map(b => ({ tech: 'LTE' as const, band: b })),
    ...[...pickNr].sort((a, b) => a - b).map(b => ({ tech: 'NR' as const, band: b })),
  ].slice(0, 10);

  return (
    <ScenePage art="best" title={home ? 'مقاطع وبيت' : 'المُحسِّن التلقائي'} sub={home ? 'نجرب كل تردد ونثبّتك على الأثبت' : 'نجرب كل تردد ونثبّتك على الأفضل'} icon={<Icon name={home ? 'homeplay' : 'speed'} size={24} color={VIOLET} stroke={2.2} />}>
      {!!error && <Panel><Text style={MT.err}>{error}</Text></Panel>}

      <MergeHero art="r4" emoji={home ? '🎬' : '🚀'} title={home ? 'مشاهدة بدون تقطيع' : 'أسرع إنترنت'}
        text={home ? 'يقيس ثبات إعدادك الحالي، وبعده كل تردد: القطعات والتذبذب والفقد، ويثبّت الأثبت. ترددات بس بدون قفل خلايا، ولو إعدادك هو الأثبت نخليه.' : 'يجرب كل تردد متاح، يقيس القوة والنقاء والاستقرار والسرعة، ويثبّتك على الأفضل تلقائياً — ويحفظه كملف تعريف.'}>
        {loading ? <ActivityIndicator color={VIOLET} /> : (
          <>
            <Text style={[MT.body, { color: L.text }]}>المرشّحون: {cands.map(c => bandLabel(c.tech, c.band)).join('، ') || 'ما فيه'} — وبعدها نجرب دمج الأفضل مع بعض</Text>
            {!home && <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
              {([['quick', 'فحص سريع', '6 ثواني / تردد'], ['full', 'فحص دقيق', '55 ثانية + سرعة']] as const).map(([k, t, d]) => {
                const on = mode === k;
                return (
                  <Pressable key={k} onPress={() => !running && setMode(k)} disabled={running} accessibilityRole="button" accessibilityState={{ selected: on }}
                    style={[s.mode, on && s.modeOn, running && !on && { opacity: 0.5 }]}>
                    <Text style={[s.modeT, on && { color: '#fff' }]}>{t}</Text>
                    <Text style={[s.modeS, on && { color: '#e6dcff' }]}>{d}</Text>
                  </Pressable>
                );
              })}
            </View>}
            <Facts items={[{ icon: 'time', a: `~${estMin} دقيقة`, b: 'للفحص كامل' }, { icon: 'bars', a: 'ينقطع الاتصال', b: 'وقت الفحص' }, { icon: 'data', a: home ? 'استهلاك بسيط' : mode === 'full' ? '~30 ميقا' : 'بدون استهلاك', b: !home && mode === 'full' ? 'لكل تردد' : 'من الباقة' }]} />
            {!!cfg?.lteLockKills5g && (
              <Text style={MT.warn}>راوترك يطفي 5G وقت تجربة ترددات 4G، ويرجع بعد الفحص. ونثبّت التردد بس لو كان أفضل من إعدادك مع 5G.</Text>
            )}
            {running
              ? <StartBtn stop text="إيقاف" onPress={() => { cancel.current = true; }} />
              : <StartBtn off={!canRun} text={home ? 'ابدأ التوليف' : 'ابدأ التحسين'} onPress={() => run()} />}
            {home && nowScore !== undefined && <Text style={MT.body}>ثبات إعدادك الحالي: {Math.round(nowScore * 100)}% — {gradeLabel(nowScore)}</Text>}
            {running && !!status && <Text style={MT.status}>{status}</Text>}
            {!running && (
              <Pressable style={MT.ghost} onPress={() => router.push(`/anchor/${id}` as Href)} accessibilityRole="button">
                <Text style={MT.ghostT}>🔍 مرساة 5G — أي تردد يفتح 5G؟</Text>
              </Pressable>
            )}
          </>
        )}
      </MergeHero>

      {!!cfg && !!info && (
        <ManualPickCard
          routerId={info.id} cfg={cfg}
          lteTop={cands.filter(x => x.tech === 'LTE').map(x => x.band)}
          nrTop={cands.filter(x => x.tech === 'NR').map(x => x.band)}
          pickLte={pickLte} pickNr={pickNr} setPickLte={setPickLte} setPickNr={setPickNr}
          running={running} tower
          intro="اختار الترددات اللي تبي نجرّبها — نقيس كل وحدة لحالها، وبعدها نجرّب دمج الأفضل منها مع بعض. أو ثبّت اختيارك كله على طول."
          preview={myCands.length ? `بنجرب: ${myCands.map(c => bandLabel(c.tech, c.band)).join('، ')} — وبعدها دمج الأفضل` : null}
          needHint="اختار تردد واحد على الأقل."
          onTry={() => run(myCands)}
          onApply={() => applyOne({
            tech: pickLte.length ? 'LTE' : 'NR', band: (pickLte[0] ?? pickNr[0]) ?? 0,
            lte: pickLte.length ? [...pickLte].sort((a, b) => a - b) : undefined,
            nr: pickNr.length ? [...pickNr].sort((a, b) => a - b) : undefined,
          })}
        />
      )}

      {rows.length > 0 && (
        <Panel style={{ gap: 7 }}>
          <MergeHead icon={<Icon name="chart" size={26} color={VIOLET} stroke={2.1} />} title="النتائج" sub={running ? undefined : 'اضغط أي نتيجة عشان تثبّتها'} />
          {ranked.length > 0 && (
            <Text style={MT.strong}>
              🏆 الأفضل: {nameOf(best)} — {gradeLabel(scoreOf(best))} ({Math.round(scoreOf(best) * 100)}%)
            </Text>
          )}
          {rows.map((r, i) => {
            const isBest = !!best && targetKey(best) === targetKey(r);
            const sc = r.status === 'done' ? scoreOf(r) : 0;
            return (
              <MergeRow key={i} hue={hueAt(i)} hot={isBest} combo title={nameOf(r)} sub={r.status === 'done' ? (r.lte || r.nr ? 'دمج' : freqLabel(r.tech, r.band)) : r.note}
                disabled={running} onPress={r.status === 'done' ? () => applyOne(r) : undefined}
                tag={r.status === 'done' ? (
                  <View style={{ alignItems: 'center' }}>
                    <Text style={[MT.strong, { color: scoreColor(sc) }]}>{Math.round(sc * 100)}%</Text>
                    <Text style={MT.nums}>{gradeLabel(scoreOf(r))}</Text>
                  </View>
                ) : r.status === 'testing' ? <ActivityIndicator color={VIOLET} /> : <Tag text={r.status === 'failed' ? 'فشل' : 'بالانتظار'} tone={r.status === 'failed' ? 'red' : 'grey'} />}>
                {r.status === 'done' && (
                  <>
                    <Text style={[MT.nums, { color: L.text }]}>{RL}{rowSummary(r)}</Text>
                    <Text style={MT.nums}>{RL}{rowDetail(r)}</Text>
                  </>
                )}
              </MergeRow>
            );
          })}
          {ranked.length > 1 && (
            <Text style={MT.body}>
              {(() => {
                const worst = ranked[ranked.length - 1];
                const why = verdictText(best, worst);
                return why
                  ? `💡 الفرق بين الأفضل والأسوأ: ${why}`
                  : '💡 الفرق بين الترددات طفيف — أي واحد يكفي.';
              })()}
            </Text>
          )}
        </Panel>
      )}
    </ScenePage>
  );
}

const s = sheet({
  mode: { flex: 1, alignItems: 'center', borderRadius: 14, borderWidth: 1.3, borderColor: L.line === '#ffffff' ? '#cfdcf5' : L.line, paddingVertical: 6 },
  modeOn: { backgroundColor: '#6a35e8', borderColor: '#a070ff' },
  modeT: { color: L.text, fontSize: 13, lineHeight: 20, fontWeight: '800' },
  modeS: { color: L.muted, fontSize: 10.5, lineHeight: 16, fontWeight: '600' },
});
