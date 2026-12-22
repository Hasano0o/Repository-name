import { useCallback, useEffect, useRef, useState } from 'react';
import { useLeaveGuard } from '../../src/ui/useLeaveGuard';
import { ActivityIndicator, Alert, Share } from 'react-native';
import { ScrollView, View, Text, Pressable } from '../../src/i18n/rn';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useFocusEffect, router, Href, Stack } from 'expo-router';
import { useAutoStart } from '../../src/assistant/auto';
import { SavedRouter, getRouter } from '../../src/store/routers';
import { withSession } from '../../src/store/sessions';
import { runRouterOp } from '../../src/utils/routerOp';
import { estimateLoad } from '../../src/utils/congestion';
import { safeApply, trialMessage, readSnapOrStop, restoreOrFree } from '../../src/utils/safeLock';
import { savePending } from '../../src/store/pendingRestore';
import { BandConfig, CellTower, RouterDriver } from '../../src/drivers/types';
import {
  LatencyResult, REGIONS, REGION_KEY, regionById, regionUrls, measureUrl, measureWifi,
  gameScore, scoreWord, scoreLight, diagnose, Diagnosis, Light,
} from '../../src/utils/latency';
import { saveProfile } from '../../src/store/profiles';
import { saveGameLock } from '../../src/store/gameLock';
import { buildWeekly, weeklyLines } from '../../src/utils/weekly';
import { Consent, TowerRef, TowerInfo, getConsent, setConsent, currentTower, currentNet, fetchTower, reportTest } from '../../src/services/community';
import { AreaCompare } from '../../src/ui/AreaCompare';
import { addGameLog, listGameLog, periodStats, PeriodStat } from '../../src/store/gameLog';
import { RushCard } from '../../src/ui/RushCard';
import { bandLabel, freqLabel } from '../../src/utils/bands';
import { C, tFg } from '../../src/ui/theme';
import { GlassCard } from '../../src/ui/GlassCard';
import { RegionGrid } from '../../src/ui/RegionGrid';
import { GamePrepCard } from '../../src/ui/GamePrepCard';
import { AccelCheckCard } from '../../src/ui/AccelCheckCard';
import { ModeChips } from '../../src/ui/ModeChips';
import { ServerMap, ExtraServer } from '../../src/ui/ServerMap';
import { GameIntro } from '../../src/ui/GameIntro';
import { GameBadge } from '../../src/ui/GameBadge';
import { GAME_KEY, gameById, regionForGame, preferOrder } from '../../src/utils/games';
import { rankedIds } from '../../src/utils/serverRank';
import { accelServers } from '../../src/services/accel';

import { sheet, LOCALE } from '../../src/i18n';
type Tech = 'LTE' | 'NR';
type Kind = 'base' | 'band' | 'lteOnly';
interface Target { key: string; kind: Kind; tech?: Tech; band?: number; label: string; sub?: string }
interface Row extends Target {
  status: 'pending' | 'testing' | 'done' | 'failed';
  note?: string;
  res?: LatencyResult;
  score?: number;
}

const LTE_ONLY = '03';
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

const lightColor = (l: Light) => (l === 'green' ? C.green : l === 'yellow' ? '#e0a100' : C.red);
const lightEmoji = (l: Light) => (l === 'green' ? '🟢' : l === 'yellow' ? '🟡' : '🔴');
const scoreColor = (sc: number) => lightColor(scoreLight(sc));

/** جملة واحدة تلخّص الفرق بين قبل وبعد التثبيت */
function cmpVerdict(b: LatencyResult, a: LatencyResult): string {
  const d = b.median - a.median;
  if (d >= 5) return `البنق نزل ${d}ms ✅ — اتصالك صار أسرع للعب`;
  if (a.jitter + 3 <= b.jitter) return `التذبذب نزل من ${b.jitter} إلى ${a.jitter}ms ✅ — اللعب بيكون أثبت`;
  if (d <= -5) return `البنق زاد ${-d}ms — جرّب الفحص مرة ثانية بوقت ثاني`;
  return 'النتيجة قريبة من قبل — الفرق بسيط الحين';
}

/** نص المشاركة (واتساب/تويتر...) */
function cmpText(c: { label: string; region: string; before: LatencyResult; after: LatencyResult; bScore: number; aScore: number }): string {
  return [
    '🎮 نتيجة مُحسّن الألعاب في Bandly',
    `سيرفرات ${c.region} · على ${c.label}`,
    `قبل: بنق ${c.before.median}ms · تذبذب ${c.before.jitter}ms · فقد ${c.before.lossPct}% (${c.bScore}/100)`,
    `بعد: بنق ${c.after.median}ms · تذبذب ${c.after.jitter}ms · فقد ${c.after.lossPct}% (${c.aScore}/100)`,
    cmpVerdict(c.before, c.after),
    '',
    'أندرويد: https://play.google.com/store/apps/details?id=com.hasan.bandly',
    'آيفون: https://apps.apple.com/sa/app/id6819877993',
  ].join('\n');
}


// لون كل خيار في مُحسّن اللعبة: الحالي أزرق، 5G بنفسجي، 4G أخضر، «4G فقط» تركوازي
const GREEN_DEEP = '#1f9e63';
const TEAL = '#0f8fa8';
const tileColor = (t: Target) => (t.kind === 'base' ? C.blue : t.kind === 'lteOnly' ? TEAL : t.tech === 'NR' ? C.violet : GREEN_DEEP);
const tileIcon = (t: Target) => (t.kind === 'base' ? '⚙️' : t.kind === 'lteOnly' ? '📡' : '📶');

type Panel = 'time' | 'tips' | 'week';

export default function GameScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [info, setInfo] = useState<SavedRouter | null>(null);
  const [cfg, setCfg] = useState<BandConfig | null>(null);
  /** فايبر/كابل (ما فيه getSignal) ← نخفي أدوات الترددات ونشخّص بدون برج */
  const [wired, setWired] = useState(false);
  const [avail, setAvail] = useState<Target[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [region, setRegion] = useState(REGIONS[0].id);
  const [regionRes, setRegionRes] = useState<Record<string, LatencyResult>>({});
  const [regionWarn, setRegionWarn] = useState('');
  const [regionAt, setRegionAt] = useState<number | null>(null);
  const [regionNow, setRegionNow] = useState('');
  // سيرفر Bandly (المسرّع) — يطلع في «أي سيرفر أقرب لك؟» للمقارنة
  const [bandlyRes, setBandlyRes] = useState<ExtraServer[]>([]);
  const [check, setCheck] = useState<{ game: LatencyResult; wifi: LatencyResult | null; dx: Diagnosis; note?: string } | null>(null);
  const [periods, setPeriods] = useState<PeriodStat[]>([]);
  const [weekly, setWeekly] = useState<string[]>([]);
  const [consent, setConsentState] = useState<Consent>(null);
  const [tower, setTower] = useState<TowerRef | null>(null);
  const [community, setCommunity] = useState<TowerInfo | null>(null);
  const [commLoading, setCommLoading] = useState(false);
  const [areaTick, setAreaTick] = useState(0);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [running, setRunning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  // قبل وبعد التثبيت — نعرضها كبطاقة قابلة للمشاركة
  const [compare, setCompare] = useState<{ label: string; region: string; before: LatencyResult; bScore: number; after: LatencyResult; aScore: number } | null>(null);
  const scanRegRef = useRef(REGIONS[0]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  // الدخولية (موسيقى + حركة) — تختفي لحالها بعد ثانيتين تقريباً
  // 'intro' = أول ما تنفتح (موسيقى ← «وش بتلعب؟») · 'pick' = من زر «غيّر» · null = مقفولة
  const [intro, setIntro] = useState<'intro' | 'pick' | null>('intro');
  const [gameId, setGameId] = useState<string | null>(null);
  const cancel = useRef(false);
  // خروج وقت الفحص ← تأكيد (كان يكمل بالخلفية ويطلع «الراوتر مشغول» لو رجع)
  useLeaveGuard(running, { what: 'مُحسّن الألعاب', onStop: () => { cancel.current = true; } });
  const mounted = useRef(true);

  const reg = regionById(region);
  const game = gameById(gameId);

  useEffect(() => {
    mounted.current = true;
    AsyncStorage.getItem(REGION_KEY).then(v => { if (v && mounted.current) setRegion(regionById(v).id); }).catch(() => {});
    AsyncStorage.getItem(GAME_KEY).then(v => { if (v && gameById(v) && mounted.current) setGameId(v); }).catch(() => {});
    // آخر نتيجة «أي سيرفر أقرب لك؟» — تظهر لحالها بدل ما تختفي كل ما تفتح الشاشة
    AsyncStorage.getItem('bandly.regionCompare').then(v => {
      if (!v || !mounted.current) return;
      try {
        const j = JSON.parse(v);
        if (j?.res && Date.now() - j.at < 7 * 86400000) { setRegionRes(j.res); setRegionAt(j.at); setRegionWarn(j.warn ?? ''); if (Array.isArray(j.extra)) setBandlyRes(j.extra); }
      } catch {}
    }).catch(() => {});
    return () => { mounted.current = false; cancel.current = true; };
  }, []);

  const pickRegion = (rid: string) => {
    if (running || busy) return;
    setRegion(rid);
    setCheck(null);
    AsyncStorage.setItem(REGION_KEY, rid).catch(() => {});
  };

  /** اختار لعبة من «وش بتلعب؟» ← نحفظها، ونقرّب المنطقة لو منطقته الحالية مو من مناطق اللعبة */
  const onIntroDone = (gid?: string) => {
    setIntro(null);
    const g = gameById(gid);
    if (!g) return;
    setGameId(g.id);
    AsyncStorage.setItem(GAME_KEY, g.id).catch(() => {});
    const rid = regionForGame(g, region);
    if (rid !== region) pickRegion(rid);
  };

  const refreshPeriods = useCallback(async (r: SavedRouter, rid: string) => {
    const list = await listGameLog(r.id);
    const w = await buildWeekly(r.id).catch(() => null);
    if (mounted.current) {
      setPeriods(periodStats(list, rid));
      setWeekly(w && (w.checks >= 2 || w.sessions >= 1) ? weeklyLines(w) : []);
    }
  }, []);

  useEffect(() => { if (info) refreshPeriods(info, region); }, [info, region, refreshPeriods]);

  const refreshCommunity = useCallback(async (r: SavedRouter, rid: string) => {
    const c = await getConsent();
    if (!mounted.current) return;
    setConsentState(c);
    if (c !== 'on') return;
    setCommLoading(true);
    try {
      const t = await currentTower(r);
      if (!mounted.current) return;
      setTower(t);
      setCommunity(t ? await fetchTower(t, rid) : null);
    } finally {
      if (mounted.current) setCommLoading(false);
    }
  }, []);

  useEffect(() => { if (info && !running) refreshCommunity(info, region); }, [info, region, running, refreshCommunity]);

  const answerConsent = async (v: 'on' | 'off') => {
    await setConsent(v);
    setConsentState(v);
    if (v === 'on' && info) refreshCommunity(info, region);
  };

  const load = useCallback(async (r: SavedRouter) => {
    try {
      const [c, cells] = await withSession(r, async d => { if (!d.getSignal && mounted.current) setWired(true); return Promise.all([
        d.getBandConfig ? d.getBandConfig() : Promise.resolve(null),
        d.getCells ? d.getCells().catch(() => [] as CellTower[]) : Promise.resolve([] as CellTower[]),
      ]); });
      if (!mounted.current) return;
      setCfg(c);
      const seen = new Map<string, Target>();
      for (const x of cells) {
        if (!x.band) continue;
        const k = x.tech + x.band;
        seen.set(k, { key: k, kind: 'band', tech: x.tech, band: x.band, label: bandLabel(x.tech, x.band), sub: freqLabel(x.tech, x.band) || undefined });
      }
      const bands = [...seen.values()].sort((a, b) => (a.tech === b.tech ? a.band! - b.band! : a.tech === 'NR' ? -1 : 1));
      const list: Target[] = [{ key: 'base', kind: 'base', label: 'إعدادك الحالي', sub: 'للمقارنة' }];
      const hasNr = !!c && (c.nrSupported.length > 0 || cells.some(x => x.tech === 'NR'));
      if (c && hasNr && c.mode !== LTE_ONLY && c.modes.some(m => m.value === LTE_ONLY)) {
        list.push({ key: 'lteOnly', kind: 'lteOnly', label: '4G فقط', sub: 'بدون 5G' });
      }
      list.push(...bands);
      setAvail(list);
      setPicked(prev => (prev.length ? prev.filter(k => list.some(t => t.key === k)) : list.slice(0, 5).map(t => t.key)));
    } catch (e: any) {
      if (mounted.current) setError(e?.message ?? String(e));
    }
  }, []);

  useFocusEffect(useCallback(() => {
    let alive = true;
    (async () => {
      const r = await getRouter(id);
      if (!alive) return;
      if (!r) { setError('الراوتر غير موجود'); setLoading(false); return; }
      setInfo(r);
      await load(r);
      if (alive) setLoading(false);
    })();
    return () => { alive = false; };
  }, [id, load]));

  /* ═══ جاهز للعب؟ ═══ */
  const readyCheck = async () => {
    if (!info) return;
    setBusy(true);
    setError('');
    try {
      setStatus('نفحص الواي فاي...');
      const wifi = await measureWifi(info.host, 10).catch(() => null);
      setStatus(`نقيس البنق لسيرفرات ${reg.name}...`);
      // نقرأ استهلاك الراوتر أثناء القياس — نكشف لو فيه جهاز ثاني يحمّل
      const readDown = () => withSession(info, async d => (d.getTraffic ? d.getTraffic() : null)).then(t => t?.downBytesPerSec).catch(() => undefined);
      let [game, down1] = await Promise.all([measureUrl(regionUrls(reg), 20), sleep(1500).then(readDown)]);
      // المنطقة المختارة ما ردت؟ نجرب باقي المناطق بدل ما نطلع صفر
      let used = reg;
      let note: string | undefined;
      if (!game.samples) {
        for (const r2 of REGIONS) {
          if (r2.id === reg.id) continue;
          setStatus(`خوادم ${reg.name} ما ردت — نجرب ${r2.name}...`);
          const g2 = await measureUrl(regionUrls(r2), 20);
          if (g2.samples) { game = g2; used = r2; break; }
        }
        if (used !== reg) note = `خوادم ${reg.name} ما ترد من شبكتك الحين (${game.error ?? 'انتهت المهلة'}) — قسنا على ${used.name} بدالها`;
      }
      let sinr: number | undefined;
      let towerLoad: number | undefined;
      let down2: number | undefined;
      try {
        const [sig, tr] = await withSession(info, async d => Promise.all([
          d.getSignal ? d.getSignal() : Promise.resolve(null),
          d.getTraffic ? d.getTraffic().catch(() => null) : Promise.resolve(null),
        ]));
        sinr = sig?.sinr ?? sig?.nrSinr;
        towerLoad = sig ? estimateLoad(sig.rsrq, sig.sinr) : undefined;
        down2 = tr?.downBytesPerSec;
      } catch {}
      const downs = [down1, down2].filter((x): x is number => typeof x === 'number');
      const down = downs.length ? Math.max(...downs) : undefined;
      const dx = diagnose(game, wifi, sinr, down, wired, towerLoad);
      if (!mounted.current) return;
      setCheck({ game, wifi, dx, note });
      if (game.samples) {
        await addGameLog(info.id, { at: Date.now(), region: used.id, score: dx.score, median: game.median, jitter: game.jitter, lossPct: game.lossPct });
        // للمقارنة بين الشرائح في الحي (لو المستخدم مفعّل المشاركة)
        if ((await getConsent()) === 'on') {
          const net = await currentNet(info);
          if (net?.operator) {
            await reportTest(net, { setup: '_check', region: used.id, score: dx.score, ping: game.median, jitter: game.jitter, loss: game.lossPct }).catch(() => {});
            setAreaTick(t => t + 1);
          }
        }
        refreshPeriods(info, reg.id);
      }
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      if (mounted.current) { setBusy(false); setStatus(''); }
    }
  };

  /* ═══ أي سيرفر أقرب ═══ */
  const compareRegions = async () => {
    setBusy(true);
    setRegionRes({});
    setBandlyRes([]);
    setRegionWarn('');
    setRegionAt(null);
    // قراءة الراوتر بمهلة — ما نخلي القياس يعلق لو الراوتر مشغول
    const readDown = () => (info
      ? Promise.race([
          withSession(info, async d => (d.getTraffic ? d.getTraffic() : null)).then(t => t?.downBytesPerSec).catch(() => undefined),
          sleep(4000).then(() => undefined),
        ])
      : Promise.resolve(undefined));
    const all: Record<string, LatencyResult> = {};
    let warn = '';
    const downs: number[] = [];
    const got: LatencyResult[] = [];
    try {
      for (const r of REGIONS) {
        if (!mounted.current) return;
        setRegionNow(r.name);
        const [res, dn] = await Promise.all([measureUrl(regionUrls(r), 8), readDown()]);
        if (typeof dn === 'number') downs.push(dn);
        if (res.samples) got.push(res);
        all[r.id] = res;
        if (mounted.current) setRegionRes(p => ({ ...p, [r.id]: res }));
      }
      // سيرفر Bandly (من accel.json على الرسيفر) — يمر من نفس الطريق، فالمقارنة عادلة
      const extra: ExtraServer[] = [];
      try {
        for (const sv of await accelServers()) {
          if (!mounted.current) return;
          setRegionNow('سيرفر Bandly');
          const res = await measureUrl(`${sv.url.replace(/\/+$/, '')}/ping`, 8);
          extra.push({ id: sv.id, name: sv.name, res });
        }
      } catch {}
      if (mounted.current) setBandlyRes(extra);
      // تحقق من صحة القياس: تحميل شغال، أو أرقام متساوية بشكل غير منطقي
      const heavy = downs.length ? Math.max(...downs) : 0;
      const meds = got.map(g => g.median);
      if (heavy > 1024 * 1024) {
        warn = `⚠️ الراوتر كان يحمّل ${(heavy / 1048576).toFixed(1)} ميقابايت/ث وقت القياس — الأرقام أعلى من الحقيقة. وقّف التحميل وقِس مرة ثانية`;
      } else if (meds.length >= 3 && Math.max(...meds) - Math.min(...meds) < 30 && Math.min(...meds) > 120) {
        warn = '⚠️ كل المناطق طلعت متقاربة بشكل غريب — غالباً فيه تحميل شغال أو الشبكة مزحومة الحين. قِس مرة ثانية بعد شوي';
      }
      const at = Date.now();
      if (mounted.current) { setRegionWarn(warn); setRegionAt(at); }
      AsyncStorage.setItem('bandly.regionCompare', JSON.stringify({ at, res: all, warn, extra })).catch(() => {});
    } finally {
      if (mounted.current) { setBusy(false); setRegionNow(''); }
    }
  };

  /* ═══ مُحسّن اللعبة ═══ */
  const waitOnline = async (r: SavedRouter, ms: number) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (cancel.current) return false;
      await sleep(3000);
      try {
        const ok = await withSession(r, async d => (d.isConnected ? d.isConnected() : true));
        if (ok) return true;
      } catch {}
    }
    return false;
  };

  const applyTarget = (t: Target, c: BandConfig) => (d: RouterDriver): Promise<void> => {
    if (t.kind === 'lteOnly') return d.setNetworkMode!(LTE_ONLY);
    if (t.kind === 'band') return t.tech === 'NR' ? d.setBand!('keep', [t.band!]) : d.setBand!([t.band!], undefined);
    return Promise.resolve();
  };

  const run = async () => {
    if (!info || !cfg) return;
    // الترتيب: الحالي أولاً، بعده 4G فقط (ونرجّع الوضع)، بعدها الترددات
    const order: Kind[] = ['base', 'lteOnly', 'band'];
    const targets = avail
      .filter(a => picked.includes(a.key))
      .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
    if (!targets.length) { Alert.alert('اختر', 'حدد خياراً واحداً على الأقل'); return; }

    const orig = cfg;
    const scanTower = (await getConsent()) === 'on' ? await currentTower(info) : null;
    // نتأكد إن خوادم المنطقة ترد قبل ما نقطع النت — وإلا نختار منطقة ترد
    let scanReg = reg;
    setStatus(`نتأكد إن خوادم ${reg.name} ترد...`);
    if (!(await measureUrl(regionUrls(reg), 2)).samples) {
      for (const r2 of REGIONS) {
        if (r2.id !== reg.id && (await measureUrl(regionUrls(r2), 2)).samples) { scanReg = r2; break; }
      }
      if (scanReg === reg) { setStatus(''); Alert.alert('ما فيه خادم يرد', 'ولا منطقة ردت من شبكتك الحين — تأكد إن النت شغال وجرب بعد شوي'); return; }
      Alert.alert('غيّرنا المنطقة', `خوادم ${reg.name} ما ترد من شبكتك الحين، فبنقيس على ${scanReg.name} بدالها`);
    }
    setStatus('');
    scanRegRef.current = scanReg;
    setCompare(null);
    // الفحص كله عملية وحدة على الراوتر: ما يبدأ لو فيه عملية ثانية، ولا تدخل عليه عملية ثانية
    await runRouterOp(info, 'فحص البنق', async op => {
    let modeChanged = false;
    let bandChanged = false;
    cancel.current = false;
    setRunning(true);
    setError('');
    // نفس المُحسّن: لقطة كاملة (وضع الشبكة + الترددات) — setBand لحاله يخلي هواوي على «4G فقط» بعد الفحص
    let snap: Awaited<ReturnType<typeof readSnapOrStop>> = null;
    if (targets.some(t => t.kind !== 'base')) {
      try { snap = await readSnapOrStop(info); } catch (e: any) {
        if (mounted.current) { setRunning(false); setError(e?.message ?? String(e)); }
        return;
      }
      if (snap) await savePending(info.id, snap, 'ping', 'فحص البنق');
    }

    const list: Row[] = targets.map(t => ({ ...t, status: 'pending' }));
    setRows([...list]);
    const upd = (i: number, p: Partial<Row>) => {
      list[i] = { ...list[i], ...p };
      if (mounted.current) setRows([...list]);
    };

    try {
      for (let i = 0; i < list.length; i++) {
        if (cancel.current) break;
        const t = list[i];
        upd(i, { status: 'testing', note: t.kind === 'base' ? 'نقيس...' : 'نطبّق الإعداد...' });
        try {
          if (t.kind !== 'base') {
            await withSession(info, applyTarget(t, orig), false);
            if (t.kind === 'lteOnly') modeChanged = true; else bandChanged = true;
            upd(i, { note: 'ننتظر الاتصال...' });
            const ok = await waitOnline(info, 35000);
            if (cancel.current) { upd(i, { status: 'pending', note: undefined }); break; }
            if (!ok) { upd(i, { status: 'failed', note: 'ما اتصل على هذا الإعداد' }); continue; }
            upd(i, { note: `نقيس البنق لـ${scanReg.name}...` });
            await sleep(3000);
          }
          const res = await measureUrl(regionUrls(scanReg), 20);
          if (!res.samples) { upd(i, { status: 'failed', note: res.error ? `ما وصلنا للسيرفر — ${res.error}` : 'ما وصلنا للسيرفر' }); }
          else {
            const score = gameScore(res);
            upd(i, { status: 'done', res, score, note: undefined });
            await addGameLog(info.id, { at: Date.now(), region: scanReg.id, score, median: res.median, jitter: res.jitter, lossPct: res.lossPct, setup: t.label });
            if (scanTower && t.kind !== 'base') {
              reportTest(scanTower, { setup: t.label, region: scanReg.id, score, ping: res.median, jitter: res.jitter, loss: res.lossPct }).catch(() => {});
            }
          }
        } catch (e: any) {
          upd(i, { status: 'failed', note: e?.message ?? 'خطأ' });
        }
        // بعد اختبار 4G فقط نرجّع الوضع قبل ما نجرب الترددات
        if (t.kind === 'lteOnly' && modeChanged) {
          setStatus('نرجّع وضع الشبكة...');
          try { await withSession(info, d => d.setNetworkMode!(orig.mode), false); modeChanged = false; } catch {}
          await waitOnline(info, 30000);
          setStatus('');
        }
      }
    } finally {
      setStatus('نرجّع إعدادك السابق...');
      try {
        if (snap) {
          const rs = await restoreOrFree(info, snap, st => { if (mounted.current) setStatus(st); }, op);
          if (!(rs.exact && rs.online) && mounted.current) setError('ما قدرنا نرجّع إعدادك بالضبط. من صفحة الراوتر اضغط «رجّع الإشارة».');
        } else if (modeChanged) await withSession(info, d => d.setNetworkMode!(orig.mode), false);
        if (!snap && bandChanged) await withSession(info, d => d.setBand!(orig.locked, orig.nrLocked), false);
      } catch {}
      if (mounted.current) {
        setRunning(false);
        setStatus('');
        await load(info);
        refreshPeriods(info, scanReg.id);
      }
    }
    });
  };

  const ranked = rows.filter(r => r.status === 'done' && r.score !== undefined).sort((a, b) => b.score! - a.score!);
  const best = ranked[0];
  const baseRow = rows.find(r => r.kind === 'base' && r.status === 'done');
  const bestIsBase = !!best && (best.kind === 'base' || (!!baseRow && best.score! - baseRow.score! < 5));
  const onlyBase = !!best && best.kind === 'base' && ranked.length === 1;

  const applyBest = () => {
    if (!info || !cfg || !best || best.kind === 'base') return;
    // تثبيت تردد واحد = بدون دمج: أقل بنق وقت القياس، بس بعد ساعات (زحمة الليل) ممكن يعلق عليه والنت يوقف.
    // فالتثبيت للعب مؤقت افتراضياً، وينفك لحاله لو النت طاح (services/gameLockGuard) — عضو MC801A ٨ نوفمبر
    const single = best.kind === 'band';
    Alert.alert(
      'ثبّت للعب',
      `بنطبّق «${best.label}» — درجة ${best.score}/100، بنق ${best.res!.median}ms وتذبذب ${best.res!.jitter}ms.` +
      (single ? '\n\n⚠️ تردد واحد يعني بدون دمج — السرعة أقل، وبعد ساعات ممكن يعلق. ننصح بساعتين للعب وبعدها نرجّع إعدادك لحالنا.' : '') +
      '\nولو النت طاح عليه نرجّع إعدادك على طول.',
      [
        { text: 'إلغاء', style: 'cancel' },
        { text: 'ساعتين (ننصح)', onPress: () => applyBestFor(2) },
        { text: 'دائم', onPress: () => applyBestFor(null) },
      ],
    );
  };

  const applyBestFor = async (hours: number | null) => {
    if (!info || !cfg || !best || best.kind === 'base') return;
    setBusy(true);
    try {
      const label = `${best.label} للألعاب`;
      const res = await safeApply({
        r: info,
        key: best.kind === 'lteOnly' ? 'mode:lteOnly' : `band:${best.tech}:${best.band}`,
        label,
        withNr: best.tech === 'NR',
        apply: applyTarget(best, cfg),
        revert: d => (best.kind === 'lteOnly' ? d.setNetworkMode!(cfg.mode) : d.setBand!(cfg.locked, cfg.nrLocked)),
      });
      await load(info);
      const m = trialMessage(res, label);
      let saved = false;
      if (res.kept && baseRow?.res) {
        // نقيس بعد التثبيت على نفس المنطقة اللي قسنا عليها قبل — عشان المقارنة تكون عادلة
        try {
          setStatus('نقيس البنق بعد التثبيت...');
          await waitOnline(info, 30000);
          const after = await measureUrl(regionUrls(scanRegRef.current), 20);
          if (after.samples && mounted.current) {
            setCompare({ label: best.label, region: scanRegRef.current.name, before: baseRow.res, bScore: baseRow.score ?? gameScore(baseRow.res), after, aScore: gameScore(after) });
          }
        } catch {} finally { setStatus(''); }
      }
      if (res.kept) {
        try {
          const now = await withSession(info, async d => (d.getBandConfig ? d.getBandConfig() : null));
          if (now) {
            await saveProfile({ routerId: info.id, name: 'وضع الألعاب', bands: now.locked, nrBands: now.nrLocked, mode: now.mode, role: 'game' });
            saved = true;
          }
          // نحفظ «تثبيت اللعب» عشان نرجّع إعدادك لما يخلص الوقت أو لو النت طاح عليه
          await saveGameLock({
            routerId: info.id,
            at: Date.now(),
            until: hours === null ? null : Date.now() + hours * 3600_000,
            label,
            kind: best.kind === 'lteOnly' ? 'lteOnly' : 'band',
            applied: now
              ? { lte: now.locked, nr: now.nrLocked, mode: now.mode }
              : best.kind === 'lteOnly' ? { lte: cfg.locked, nr: cfg.nrLocked, mode: LTE_ONLY }
              : best.tech === 'NR' ? { lte: cfg.locked, nr: [best.band!] } : { lte: [best.band!], nr: cfg.nrLocked },
            prev: { lte: cfg.locked, nr: cfg.nrLocked, mode: cfg.mode },
          });
        } catch {}
      }
      const timeNote = res.kept
        ? hours === null
          ? '\n\n🔁 لو النت طاح عليه نرجّع إعدادك لحالنا.'
          : `\n\n⏱ بعد ${hours === 2 ? 'ساعتين' : `${hours} ساعات`} نرجّع إعدادك لحالنا (والدمج يرجع)، ولو النت طاح قبلها نرجّعه على طول.`
        : '';
      Alert.alert(m.title, m.body + timeNote + (saved ? '\n\n🎮 انحفظ كـ«وضع الألعاب» — ترجع له بضغطة من صفحة الراوتر.' : ''));
    } catch (e: any) {
      Alert.alert('ما تم', e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  const toggle = (k: string) => {
    if (running) return;
    setPicked(p => (p.includes(k) ? p.filter(x => x !== k) : [...p, k]));
  };

  const changing = picked.filter(k => k !== 'base').length;
  const mins = Math.max(1, Math.ceil((changing * 60 + 20) / 60));

  // فتحها المساعد («أبي أقل بنق») ← تأكيد مباشر بنفس الخيارات المختارة تلقائياً
  useAutoStart(!loading && !!info && !!cfg && picked.length > 0 && !busy && !running, () => Alert.alert(
    'البحث عن أقل بنق؟',
    `بقيس البنق لسيرفرات ${reg.name} على إعدادك الحالي${changing ? ` و${changing} إعدادات ثانية` : ''} (تقريباً ${mins} دقيقة).${changing ? ' النت بينقطع شوي مع كل تغيير، وبعدها نرجّع إعدادك.' : ''}`,
    [{ text: 'لا', style: 'cancel' }, { text: 'ابدأ', onPress: () => { run(); } }],
  ));
  const hasHistory = periods.some(p => p.count > 0);
  const bestPeriod = [...periods].filter(p => p.count >= 2 && p.avgScore !== undefined).sort((a, b) => b.avgScore! - a.avgScore!)[0];
  const worstPeriod = [...periods].filter(p => p.count >= 2 && p.avgScore !== undefined).sort((a, b) => a.avgScore! - b.avgScore!)[0];

  return (
    <LinearGradient colors={[C.bgTop, C.bgBottom]} style={{ flex: 1 }}>
      <Stack.Screen options={{ headerShown: !intro }} />
      <ScrollView contentContainerStyle={[s.page, { paddingBottom: insets.bottom + 40 }]}>
        {loading && <View style={s.center}><ActivityIndicator size="large" color={C.blue} /></View>}

        {!!error && <View style={s.errBox}><Text style={s.err}>{error}</Text></View>}

        {!!status && (
          <View style={s.statusBox}>
            <Text style={s.statusText}>{status}</Text>
            <ActivityIndicator color={C.blue} />
          </View>
        )}

        {!loading && (
          <GameBadge
            game={game}
            pingMs={regionRes[region]?.samples ? regionRes[region].median : undefined}
            regionName={reg.name}
            onChange={() => setIntro('pick')}
            onNat={info ? () => router.push(`/gameboost/${info.id}` as Href) : undefined}
            disabled={running || busy}
          />
        )}

        {!loading && (
          <View style={s.guide}>
            {([['١', 'اختار سيرفر لعبتك'], ['٢', 'افحص قبل ما تلعب'], ['٣', 'حسّن لو فيه لاق']] as const).map(([n, t], i) => (
              <View key={n} style={s.guideStep}>
                <View style={[s.guideNum, { backgroundColor: ['#2f6bff', '#22c55e', '#8448f5'][i] }]}><Text style={s.guideNumTxt}>{n}</Text></View>
                <Text style={s.guideTxt} numberOfLines={2}>{t}</Text>
              </View>
            ))}
          </View>
        )}

        {!loading && <Section n="١" title="سيرفر لعبتك" sub="اختار نفس المنطقة اللي تلعب عليها، أو خلّنا نقيس ونقولك الأقرب" />}

        {!loading && (
          <RegionGrid value={region} onPick={pickRegion} disabled={running || busy} title="المنطقة اللي تلعب عليها" ranked={preferOrder(game, rankedIds(regionRes))} />
        )}

        {!loading && (
          <ServerMap
            res={regionRes}
            extra={bandlyRes}
            at={regionAt}
            warn={regionWarn}
            now={regionNow}
            total={REGIONS.length}
            current={region}
            busy={busy || running}
            onMeasure={compareRegions}
            onPick={pickRegion}
          />
        )}

        {!loading && <Section n="٢" title="قبل ما تلعب" sub="جهّز الراوتر وافحص خطك قبل المباراة" />}

        {!loading && info && <GamePrepCard info={info} reg={reg} disabled={running || busy} />}

        {!loading && (
          <GlassCard title="جاهز للعب؟" icon="🎮" tint={C.greenSoft} collapsible={false}>
            {check ? (
              <>
                {!!check.note && <Text style={s.fallbackNote}>⚠️ {check.note}</Text>}
                <View style={[s.verdict, { borderColor: lightColor(check.dx.light) }]}>
                  <Text style={[s.verdictScore, { color: lightColor(check.dx.light) }]}>{check.dx.score}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[s.verdictTitle, { color: lightColor(check.dx.light) }]}>
                      {lightEmoji(check.dx.light)} {check.dx.title}
                    </Text>
                    {!!check.dx.cause && <Text style={s.verdictCause}>{check.dx.cause}</Text>}
                    {!!check.dx.fix && <Text style={s.verdictFix}>💡 {check.dx.fix}</Text>}
                    {!!check.dx.action && info && (
                      <Pressable onPress={() => router.push(`/${check.dx.action === 'devices' ? 'device' : 'aim'}/${info.id}` as Href)}>
                        <Text style={s.verdictLink}>{check.dx.action === 'devices' ? 'افتح الأجهزة ‹' : 'افتح توجيه الأنتنا ‹'}</Text>
                      </Pressable>
                    )}
                  </View>
                </View>
                <View style={s.statRow}>
                  <Stat v={`${check.game.median}`} u="ms" l="البنق" c={check.game.median < 50 ? C.green : check.game.median < 90 ? '#e0a100' : C.red} />
                  <Stat v={`${check.game.jitter}`} u="ms" l="التذبذب" c={check.game.jitter < 10 ? C.green : check.game.jitter < 25 ? '#e0a100' : C.red} />
                  <Stat v={`${check.game.lossPct}`} u="%" l="الفقد" c={check.game.lossPct === 0 ? C.green : C.red} />
                  <Stat
                    v={check.wifi && check.wifi.samples ? `${check.wifi.min}` : '—'} u="ms" l="الراوتر"
                    c={!check.wifi || !check.wifi.samples ? C.sub : check.wifi.lossPct >= 20 || check.wifi.min > 60 ? C.red : C.green}
                  />
                </View>
              </>
            ) : (
              <Text style={s.hint}>فحص 20 ثانية قبل الجيم: يقيس البنق لسيرفر لعبتك والواي فاي والإشارة، ويقولك وين المشكلة لو فيه</Text>
            )}
            <GradBtn
              label={busy ? 'نفحص...' : check ? 'افحص مرة ثانية' : 'افحص الحين'}
              icon="⚡"
              onPress={readyCheck}
              disabled={busy || running}
            />
          </GlassCard>
        )}

        {/* الأوضاع بضغطة (ألعاب / مشاهدة / اجتماعات) — انتقلت هنا من صفحة الراوتر */}
        {!loading && info && !wired && <ModeChips r={info} />}

        {!loading && !!info && <Section n="٣" title="لو فيه لاق" sub="أدوات تدوّر لك أقل بنق وتكشف سبب التقطيع" />}

        {!loading && avail.length > 1 && !cfg && !wired && (
          <Text style={s.hint}>راوترك ما يدعم قفل الترددات — مُحسّن اللعبة غير متاح</Text>
        )}

        {!loading && avail.length > 1 && cfg && (
          <GlassCard title="مُحسّن اللعبة" icon="🔬" tint={C.goldSoft} collapsible={false}>
            <Text style={s.hint}>
              نجرّب كل خيار ونقيس البنق لسيرفرات {reg.name} فعلياً، ونعطي كل واحد درجة من 100. النت بينقطع أثناء الفحص، وبعده نرجّع إعدادك
            </Text>

            <View style={s.grid}>
              {avail.map(a => {
                const on = picked.includes(a.key);
                const col = tileColor(a);
                return (
                  <Pressable
                    key={a.key}
                    style={[s.band, { borderColor: col }, on && { backgroundColor: col }, running && s.dim]}
                    onPress={() => toggle(a.key)}
                  >
                    <Text style={s.bandIcon}>{tileIcon(a)}</Text>
                    <Text style={[s.bandName, { color: on ? C.onAccent : col }]}>{a.label}</Text>
                    <Text style={[s.bandFreq, on && { color: C.onAccentSoft }]}>{a.sub || ' '}</Text>
                  </Pressable>
                );
              })}
            </View>

            {!running ? (
              <GradBtn label={`ابدأ الفحص (${mins} دقيقة تقريباً)`} icon="▶" onPress={run} disabled={busy || !picked.length} />
            ) : (
              <Pressable style={[s.btnGhost, { borderColor: C.red }]} onPress={() => { cancel.current = true; }}>
                <Text style={[s.btnGhostText, { color: C.red }]}>إيقاف</Text>
              </Pressable>
            )}

            {rows.map(r => {
              const col = r.score === undefined ? C.sub : scoreColor(r.score);
              return (
                <View key={r.key} style={[s.row, best && r.key === best.key && !running && s.rowBest]}>
                  <View style={s.rowHead}>
                    <View style={s.rowState}>
                      {r.status === 'testing' && <ActivityIndicator size="small" color={C.blue} />}
                      {r.status === 'done' && r.score !== undefined ? (
                        <Text style={[s.rowScore, { color: col }]}>{r.score}<Text style={s.rowScoreOf}>/100</Text></Text>
                      ) : (
                        <Text style={[s.rowNote, { color: r.status === 'failed' ? C.red : C.sub }]}>
                          {r.status === 'pending' ? 'بالانتظار' : r.note}
                        </Text>
                      )}
                    </View>
                    <Text style={[s.rowName, r.tech === 'NR' && { color: C.violet }]}>{r.label}</Text>
                  </View>
                  {r.res && (
                    <>
                      <View style={s.barTrack}><View style={[s.barFill, { width: `${Math.max(4, r.score ?? 0)}%`, backgroundColor: col }]} /></View>
                      <Text style={s.rowVals}>
                        {scoreWord(r.score ?? 0)} · بنق {r.res.median}ms · تذبذب {r.res.jitter}ms · فقد {r.res.lossPct}%
                      </Text>
                    </>
                  )}
                </View>
              );
            })}

            {!running && best && (
              <View style={s.bestBox}>
                {onlyBase ? (
                  // ما انجرّب غير الإعداد الحالي (الباقي انرفض/محجوب) — ما نقول «الأفضل» وهو ما انقارن بشي
                  <Text style={[s.bestTitle, { color: C.sub }]}>
                    ما قدرنا نجرّب الخيارات الثانية على راوترك — إعدادك الحالي {best.score}/100{best.score! < 45 ? '. اللاق غالباً من الإشارة أو ضغط البرج — جرّب «توجيه الأنتنا» أو وقت ثاني' : ''}
                  </Text>
                ) : bestIsBase ? (
                  <Text style={s.bestTitle}>إعدادك الحالي هو الأفضل للعب الحين 👌 — ما يحتاج تغيّر شي</Text>
                ) : (
                  <>
                    <Text style={s.bestTitle}>
                      الأفضل لـ{reg.name}: {best.label} — {best.score}/100
                      {baseRow ? ` (إعدادك الحالي ${baseRow.score})` : ''}
                    </Text>
                    <Pressable style={[s.btn, busy && s.dim]} onPress={applyBest} disabled={busy}>
                      <Text style={s.btnText}>ثبّت عليه</Text>
                    </Pressable>
                  </>
                )}
              </View>
            )}
          </GlassCard>
        )}

        {!loading && info && compare && (
          <GlassCard title="قبل وبعد" icon="📊" tint={C.greenSoft} collapsible={false}>
            <Text style={s.hint}>على «{compare.label}» — قياس لسيرفرات {compare.region}</Text>
            <View style={s.cmpRow}>
              {([['بعد', compare.after, compare.aScore, true], ['قبل', compare.before, compare.bScore, false]] as const).map(([t, r, sc, isAfter]) => (
                <View key={t} style={[s.cmpCol, isAfter && { borderColor: C.green }]}>
                  <Text style={[s.cmpHead, isAfter && { color: C.green }]}>{t}</Text>
                  <Text style={s.cmpBig}>{r.median}<Text style={s.cmpUnit}> ms</Text></Text>
                  <Text style={s.cmpSmall}>تذبذب {r.jitter}ms · فقد {r.lossPct}%</Text>
                  <Text style={[s.cmpScore, { color: scoreColor(sc) }]}>{sc}/100</Text>
                </View>
              ))}
            </View>
            <Text style={s.bestTitle}>{cmpVerdict(compare.before, compare.after)}</Text>
            <Pressable
              style={s.btn}
              onPress={() => Share.share({ message: cmpText(compare) }).catch(() => {})}
            >
              <Text style={s.btnText}>شارك النتيجة</Text>
            </Pressable>
          </GlassCard>
        )}

        {!loading && info && <AccelCheckCard info={info} reg={reg} disabled={running || busy} />}

        {!loading && info && (
          <Pressable style={[s.lagLink, { borderColor: C.cyan }]} onPress={() => router.push(`/gameboost/${info.id}` as Href)} disabled={running}>
            <Text style={[s.lagArrow, { color: C.cyan }]}>‹</Text>
            <View style={{ flex: 1 }}>
              <Text style={s.lagTitle}>🚀 تعزيز اللعب</Text>
              <Text style={s.lagSub}>هل التحميل يخرّب لعبك؟ · NAT مفتوح؟ · وضع المباراة</Text>
            </View>
          </Pressable>
        )}

        {!loading && info && (
          <Pressable style={s.lagLink} onPress={() => router.push(`/lag/${info.id}` as Href)} disabled={running}>
            <Text style={s.lagArrow}>‹</Text>
            <View style={{ flex: 1 }}>
              <Text style={s.lagTitle}>🕵️ كاشف اللاق</Text>
              <Text style={s.lagSub}>شغّله وأنت تلعب، ويقولك بعد الجيم متى صار اللاق وليش</Text>
            </View>
          </Pressable>
        )}

        {!loading && !!info && <Section n="٤" title="من الأعضاء حولك" sub="وش نجح عند غيرك على نفس برجك وحيّك" />}

        {!loading && info && (
          <GlassCard title="على برجك" icon="👥" tint={C.cyanSoft} collapsible={false}>
            {consent === null && (
              <>
                <Text style={s.hint}>
                  شارك نتائج فحصك بدون أي بيانات شخصية — رقم البرج والنتيجة بس. وبالمقابل تشوف وش نجح عند غيرك على نفس برجك، وتعرف إذا الانقطاع عند الكل أو عندك بس
                </Text>
                <View style={s.consentRow}>
                  <Pressable style={[s.btnGhost, { flex: 1, borderColor: C.sub }]} onPress={() => answerConsent('off')}>
                    <Text style={[s.btnGhostText, { color: C.sub }]}>لا شكراً</Text>
                  </Pressable>
                  <Pressable style={[s.btn, { flex: 1 }]} onPress={() => answerConsent('on')}>
                    <Text style={s.btnText}>شارك</Text>
                  </Pressable>
                </View>
              </>
            )}
            {consent === 'off' && (
              <Pressable onPress={() => answerConsent('on')}>
                <Text style={s.hint}>المشاركة مقفلة. اضغط هنا لو تبي تشوف نتائج غيرك على نفس برجك وتشارك نتائجك</Text>
              </Pressable>
            )}
            {consent === 'on' && (
              commLoading ? <ActivityIndicator color={C.blue} /> :
              !tower ? <Text style={s.hint}>راوترك ما يعطينا رقم البرج، فما نقدر نربطك بغيرك</Text> :
              <>
                {(community?.outages ?? []).filter(o => o.to > Date.now() - 20 * 60000).map(o => (
                  <View key={o.from} style={s.outage}>
                    <Text style={s.outageText}>⚠️ {o.users} {o.users > 2 ? 'مستخدمين' : 'مستخدم'} على نفس برجك انقطع عندهم النت من الساعة {new Date(o.from).toLocaleTimeString(LOCALE, { hour: 'numeric', minute: '2-digit' })} — غالباً المشكلة من البرج مو من عندك</Text>
                  </View>
                ))}
                {(community?.outages ?? []).filter(o => o.to <= Date.now() - 20 * 60000).length > 0 && (
                  <Text style={s.hint}>صار انقطاع على هالبرج خلال آخر ٦ ساعات عند أكثر من مستخدم</Text>
                )}
                <Text style={s.hint}>برج {tower.tower}{tower.operator ? ` · ${tower.operator}` : ''} · {community?.users ?? 0} مستخدم فحصوا عليه آخر شهر</Text>
                {community?.best.length ? community.best.map((b, i) => (
                  <View key={b.setup} style={[s.row, i === 0 && s.rowBest]}>
                    <View style={s.rowHead}>
                      <Text style={[s.rowScore, { color: scoreColor(b.score), fontSize: 16 }]}>{b.score}<Text style={s.rowScoreOf}>/100</Text></Text>
                      <Text style={s.rowName}>{i === 0 ? '⭐ ' : ''}{b.setup}</Text>
                    </View>
                    <Text style={s.rowVals}>بنق {b.ping}ms · تذبذب {b.jitter}ms · {b.tests} فحص من {b.users} مستخدم</Text>
                  </View>
                )) : (
                  <Text style={s.hint}>ما فيه نتائج على هذا البرج للحين — شغّل مُحسّن اللعبة، ونتيجتك تساعد اللي بعدك</Text>
                )}
              </>
            )}
          </GlassCard>
        )}

        {!loading && info && <AreaCompare consent={consent} region={reg.id} regionName={reg.name} refresh={areaTick} />}

        {!loading && <Section n="٥" title="نصايح ومتابعة" sub="أفضل وقت للعب، ووش يهم في البنق" />}

        {!loading && (
          <View style={s.tiles}>
            {([
              { id: 'time', icon: '🕒', tint: C.violetSoft, title: 'أفضل وقت', sub: bestPeriod ? bestPeriod.name : 'يتعلّم من فحوصاتك' },
              { id: 'tips', icon: '💡', tint: C.amberSoft, title: 'وش يهم', sub: 'البنق والتذبذب والفقد' },
              ...(weekly.length ? [{ id: 'week', icon: '📅', tint: C.mintSoft, title: 'أسبوعك', sub: 'ملخص آخر ٧ أيام' }] : []),
            ] as { id: Panel; icon: string; tint: string; title: string; sub: string }[]).map((t, _, all) => {
              const on = panel === t.id;
              return (
                <Pressable
                  key={t.id}
                  style={[s.tile, { flexBasis: all.length > 3 ? '46%' : '30%' }, on && s.tileOn]}
                  onPress={() => setPanel(p => (p === t.id ? null : t.id))}
                >
                  <View style={[s.tileIcon, { backgroundColor: t.tint }]}><Text style={{ fontSize: 18 }}>{t.icon}</Text></View>
                  <Text style={s.tileTitle} numberOfLines={1}>{t.title}</Text>
                  <Text style={s.tileSub} numberOfLines={2}>{t.sub}</Text>
                  <Text style={[s.tileChev, on && { color: C.blue }]}>{on ? '▲' : '▼'}</Text>
                </Pressable>
              );
            })}
          </View>
        )}

        {!loading && panel === 'week' && weekly.length > 0 && (
          <GlassCard title="أسبوعك" icon="📅" tint={C.mintSoft} collapsible={false}>
            {weekly.map(l => <Text key={l} style={s.weekLine}>• {l}</Text>)}
          </GlassCard>
        )}

        {!loading && panel === 'time' && !!info && <RushCard routerId={info.id} region={region} regionName={reg.name} />}

        {!loading && panel === 'time' && (
          <GlassCard title="أفضل وقت للعب" icon="🕒" tint={C.violetSoft} collapsible={false}>
            {!hasHistory ? (
              <Text style={s.hint}>كل فحص تسويه ينحفظ مع وقته. بعد كم يوم نقولك أي وقت برجك فيه أهدى، وأي إعداد أفضل لكل وقت</Text>
            ) : (
              <>
                {bestPeriod && worstPeriod && bestPeriod.id !== worstPeriod.id && (
                  <Text style={s.bestTitle}>
                    أفضل وقت: {bestPeriod.name} ({bestPeriod.avgScore}/100) · أسوأ وقت: {worstPeriod.name} ({worstPeriod.avgScore}/100)
                  </Text>
                )}
                {periods.map(p => (
                  <View key={p.id} style={s.row}>
                    <View style={s.rowHead}>
                      <Text style={[s.rowScore, { color: p.avgScore !== undefined ? scoreColor(p.avgScore) : C.sub, fontSize: 16 }]}>
                        {p.avgScore !== undefined ? `${p.avgScore}/100` : '—'}
                      </Text>
                      <Text style={s.rowName}>{p.name}</Text>
                    </View>
                    <Text style={s.rowVals}>
                      {p.count ? `${p.count} فحص · بنق ${p.avgPing}ms · تذبذب ${p.avgJitter}ms` : 'ما فيه فحوصات بهالوقت'}
                      {p.bestSetup ? ` · الأفضل: ${p.bestSetup}` : ''}
                    </Text>
                  </View>
                ))}
                <Text style={s.hint}>لسيرفرات {reg.name} — آخر 30 يوم</Text>
              </>
            )}
          </GlassCard>
        )}

        {!loading && panel === 'tips' && (
          <GlassCard title="وش يهم في الألعاب" icon="💡" tint={C.violetSoft} collapsible={false}>
            <Text style={s.hint}>
              التذبذب (jitter) أخطر من البنق نفسه — بنق 80ms ثابت أفضل من 40ms متذبذب، لأن التذبذب يسبب الارتعاش والتقطيع
            </Text>
            <Text style={s.hint}>
              الفقد فوق 1% يسبب انقطاع الحركة داخل اللعبة حتى لو البنق ممتاز
            </Text>
            <Text style={s.hint}>
              أحياناً «4G فقط» أثبت من 4G مع 5G، لأن الراوتر ما يتنقل بين الشبكتين أثناء اللعب
            </Text>
            <Text style={s.hint}>
              تغيير DNS ما يقلل البنق داخل اللعبة — اللي يفرق هو التردد والبرج والواي فاي
            </Text>
          </GlassCard>
        )}
        <Text style={s.note}>
          القياس يمر عبر الواي فاي والراوتر، فالرقم أعلى شوي من اللي داخل اللعبة، لكنه دقيق للمقارنة. ما نرسل أي بيانات شخصية.
        </Text>
      </ScrollView>
      {intro && <GameIntro key={intro} current={gameId} pickOnly={intro === 'pick'} onDone={onIntroDone} />}
    </LinearGradient>
  );
}

function Section({ n, title, sub }: { n: string; title: string; sub?: string }) {
  return (
    <View style={s.secHead}>
      <View style={s.secNum}><Text style={s.secNumTxt}>{n}</Text></View>
      <View style={{ flex: 1 }}>
        <Text style={s.secTitle}>{title}</Text>
        {!!sub && <Text style={s.secSub}>{sub}</Text>}
      </View>
    </View>
  );
}

function GradBtn({ label, icon, onPress, disabled }: { label: string; icon?: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => [s.gradWrap, disabled && s.dim, pressed && { opacity: 0.85 }]}>
      <LinearGradient colors={[C.violetBright, C.blue]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.gradBtn}>
        <Text style={s.btnText}>{label}</Text>
        {!!icon && <Text style={s.gradIcon}>{icon}</Text>}
      </LinearGradient>
    </Pressable>
  );
}

function Stat({ v, u, l, c }: { v: string; u: string; l: string; c: string }) {
  return (
    <View style={s.stat}>
      <Text style={[s.statV, { color: c }]}>{v}</Text>
      <Text style={s.statU}>{u}</Text>
      <Text style={s.statL}>{l}</Text>
    </View>
  );
}

const s = sheet({
  inlineStatus: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, justifyContent: 'center', paddingVertical: 4 },
  inlineStatusTxt: { color: C.blue, fontWeight: '800', fontSize: 13 },
  fallbackNote: { color: tFg('#b45309'), fontSize: 12, textAlign: 'right', lineHeight: 19, backgroundColor: C.amberSoft, borderRadius: 12, padding: 10 },
  weekLine: { color: C.text, fontSize: 13, textAlign: 'right', lineHeight: 21 },
  consentRow: { flexDirection: 'row', gap: 8 },
  outage: { backgroundColor: C.redSoft, borderRadius: 14, padding: 10, borderWidth: 1, borderColor: C.red },
  outageText: { color: C.red, fontWeight: '800', fontSize: 12, textAlign: 'right', lineHeight: 19 },
  lagLink: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.card, borderColor: C.pink, borderWidth: 1.5, borderRadius: 18, padding: 14 },
  lagArrow: { color: C.pink, fontSize: 26, fontWeight: '800' },
  lagTitle: { color: C.text, fontWeight: '900', fontSize: 15, textAlign: 'right' },
  lagSub: { color: C.sub, fontSize: 12, textAlign: 'right', marginTop: 2 },
  note: { color: C.muted, fontSize: 11, textAlign: 'center', paddingHorizontal: 20, marginTop: 4, lineHeight: 17 },
  page: { padding: 16, gap: 14 },
  guide: { flexDirection: 'row-reverse', gap: 8 },
  guideStep: {
    flex: 1, flexDirection: 'row-reverse', alignItems: 'center', gap: 7, paddingVertical: 9, paddingHorizontal: 8,
    backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.cardBorder,
  },
  guideNum: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  guideNumTxt: { color: '#fff', fontWeight: '900', fontSize: 12 },
  guideTxt: { flex: 1, color: C.text, fontWeight: '700', fontSize: 11.5, textAlign: 'right' },
  secHead: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, marginTop: 12, marginBottom: -2, paddingHorizontal: 2 },
  secNum: { width: 30, height: 30, borderRadius: 10, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center' },
  secNumTxt: { color: '#fff', fontWeight: '900', fontSize: 15 },
  secTitle: { color: C.text, fontWeight: '900', fontSize: 17, textAlign: 'right' },
  secSub: { color: C.sub, fontSize: 12, textAlign: 'right', marginTop: 1 },
  intro: { color: C.sub, fontSize: 13.5, fontWeight: '700', textAlign: 'center', marginBottom: -4 },
  center: { alignItems: 'center', paddingVertical: 40 },
  hint: { color: C.muted, fontSize: 12, textAlign: 'right', lineHeight: 19 },
  errBox: { backgroundColor: C.redSoft, borderColor: C.cardBorder, borderWidth: 1.5, borderRadius: 14, padding: 12 },
  err: { color: C.red, fontWeight: '700', textAlign: 'right' },
  statusBox: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 10, backgroundColor: C.blueSoft, borderColor: C.cardBorder, borderWidth: 1.5, borderRadius: 14, padding: 12 },
  statusText: { color: C.blue, fontWeight: '700', textAlign: 'right', flexShrink: 1 },
  regionBar: { backgroundColor: C.card, borderColor: C.cardBorder, borderWidth: 1.5, borderRadius: 18, padding: 12, gap: 8 },
  regionTitle: { color: C.text, fontWeight: '800', fontSize: 14, textAlign: 'right' },
  chips: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, backgroundColor: C.rowBg, borderWidth: 1.5, borderColor: C.cardBorder },
  chipFlag: { fontSize: 15 },
  chipOn: { backgroundColor: C.blue, borderColor: C.blue },
  chipText: { color: C.text, fontWeight: '700', fontSize: 13 },
  verdict: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, borderWidth: 2, borderRadius: 16, padding: 12, backgroundColor: C.card },
  verdictScore: { fontSize: 34, fontWeight: '900', minWidth: 58, textAlign: 'center' },
  verdictTitle: { fontWeight: '900', fontSize: 16, textAlign: 'right' },
  verdictCause: { color: C.text, fontSize: 12, textAlign: 'right', lineHeight: 19, marginTop: 4 },
  verdictLink: { color: C.blue, fontWeight: '800', fontSize: 13, textAlign: 'right', marginTop: 6 },
  verdictFix: { color: C.sub, fontSize: 12, textAlign: 'right', lineHeight: 19, marginTop: 2 },
  statRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 6 },
  stat: { flex: 1, alignItems: 'center', backgroundColor: C.rowBg, borderRadius: 14, paddingVertical: 10, borderWidth: 1.5, borderColor: C.cardBorder },
  statV: { fontWeight: '800', fontSize: 18 },
  statU: { color: C.muted, fontSize: 10 },
  statL: { color: C.sub, fontSize: 11, fontWeight: '700', marginTop: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  band: { flexBasis: '30%', flexGrow: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 14, backgroundColor: C.rowBg, borderWidth: 1.5, borderColor: C.cardBorder },
  bandIcon: { fontSize: 14, marginBottom: 2 },
  bandName: { color: C.text, fontWeight: '800', fontSize: 15 },
  bandFreq: { color: C.sub, fontSize: 10, marginTop: 2 },
  gradWrap: { borderRadius: 14, overflow: 'hidden', shadowColor: C.blue, shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
  gradBtn: { flexDirection: 'row-reverse', justifyContent: 'center', alignItems: 'center', gap: 8, padding: 13 },
  gradIcon: { color: C.onAccent, fontSize: 15, fontWeight: '900' },
  tiles: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 10 },
  tile: { flexGrow: 1, backgroundColor: C.card, borderColor: C.cardBorder, borderWidth: 1.5, borderRadius: 16, padding: 10, gap: 4, alignItems: 'flex-end' },
  tileOn: { borderColor: C.blue, borderWidth: 1.5 },
  tileIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  tileTitle: { color: C.text, fontWeight: '800', fontSize: 13, textAlign: 'right', alignSelf: 'stretch' },
  tileSub: { color: C.muted, fontSize: 11, textAlign: 'right', lineHeight: 16, alignSelf: 'stretch' },
  tileChev: { color: C.sub, fontSize: 10, alignSelf: 'flex-start' },
  btn: { backgroundColor: C.blue, borderRadius: 14, padding: 13, alignItems: 'center' },
  btnText: { color: C.onAccent, fontWeight: '800', fontSize: 14 },
  btnGhost: { borderWidth: 1, borderRadius: 14, padding: 13, alignItems: 'center' },
  btnGhostText: { fontWeight: '800', fontSize: 14 },
  dim: { opacity: 0.45 },
  row: { backgroundColor: C.rowBg, borderRadius: 14, borderWidth: 1.5, borderColor: C.cardBorder, padding: 11, gap: 6 },
  rowBest: { borderColor: C.green, borderWidth: 2 },
  rowHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowState: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  rowNote: { fontWeight: '700', fontSize: 12 },
  rowScore: { fontWeight: '900', fontSize: 18 },
  rowScoreOf: { color: C.sub, fontSize: 11, fontWeight: '700' },
  rowName: { color: C.text, fontWeight: '800', fontSize: 15 },
  rowVals: { color: C.sub, fontSize: 11, textAlign: 'right' },
  barTrack: { height: 6, borderRadius: 3, backgroundColor: C.lineSoft, overflow: 'hidden', flexDirection: 'row-reverse' },
  barFill: { height: 6, borderRadius: 3 },
  cmpRow: { flexDirection: 'row', gap: 10 },
  cmpCol: { flex: 1, borderWidth: 1.5, borderColor: C.cardBorder, borderRadius: 14, padding: 12, alignItems: 'center', gap: 4 },
  cmpHead: { color: C.sub, fontWeight: '800', fontSize: 13 },
  cmpBig: { color: C.text, fontWeight: '900', fontSize: 26 },
  cmpUnit: { color: C.sub, fontWeight: '700', fontSize: 13 },
  cmpSmall: { color: C.sub, fontSize: 12 },
  cmpScore: { fontWeight: '900', fontSize: 15 },
  bestBox: { borderTopWidth: 1, borderTopColor: C.cardBorder, paddingTop: 12, gap: 10 },
  bestTitle: { color: C.green, fontWeight: '800', fontSize: 14, textAlign: 'right', lineHeight: 21 },
});
