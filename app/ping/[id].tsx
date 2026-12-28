import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useLeaveGuard } from '../../src/ui/useLeaveGuard';
import { ActivityIndicator, Alert, Image, Share, useWindowDimensions, View as RNView } from 'react-native';
import { View, Text, Pressable } from '../../src/i18n/rn';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLocalSearchParams, useFocusEffect, router, Href } from 'expo-router';
import { useAutoStart } from '../../src/assistant/auto';
import { SavedRouter, getRouter } from '../../src/store/routers';
import { routerWrite, withSession } from '../../src/store/sessions';
import { runRouterOp } from '../../src/utils/routerOp';
import { estimateLoad } from '../../src/utils/congestion';
import { safeApply, trialMessage, readSnapOrStop, restoreOrFree } from '../../src/utils/safeLock';
import { savePending } from '../../src/store/pendingRestore';
import { BandConfig, Carrier, CellTower, RouterDriver } from '../../src/drivers/types';
import {
  LatencyResult, REGIONS, REGION_KEY, regionById, regionUrls, measureUrl, measureWifi,
  gameScore, scoreWord, scoreLight, diagnose, Diagnosis, Light,
} from '../../src/utils/latency';
import { saveProfile } from '../../src/store/profiles';
import { clearGameLock, saveGameLock } from '../../src/store/gameLock';
import { buildWeekly, weeklyLines } from '../../src/utils/weekly';
import { Consent, TowerRef, TowerInfo, getConsent, setConsent, currentTower, currentNet, fetchTower, reportTest } from '../../src/services/community';
import { AreaCompare } from '../../src/ui/AreaCompare';
import { addGameLog, listGameLog, periodStats, PeriodStat } from '../../src/store/gameLog';
import { RushCard } from '../../src/ui/RushCard';
import { bandLabel, freqLabel } from '../../src/utils/bands';
import { C, isDark, tFg } from '../../src/ui/theme';
import { GlassCard } from '../../src/ui/GlassCard';
import { RegionGrid } from '../../src/ui/RegionGrid';
import { PrepResultView, useGamePrep } from '../../src/ui/GamePrepCard';
import { Glyph, L, Panel, SigBars } from '../../src/ui/LockDeck';
import { InfoDot, Sparkles } from '../../src/ui/PilotKit';
import { CardHead, NUM, SceneBtn, ScenePage, SG, SGlyph, Toggle, VBox, VIOLET } from '../../src/ui/SceneKit';
import { Icon, IconName } from '../../src/ui/Icon';
import { ltr } from '../../src/ui/deck';
import { AccelCheckCard } from '../../src/ui/AccelCheckCard';
import { ModeChips } from '../../src/ui/ModeChips';
import { ServerMap, ExtraServer } from '../../src/ui/ServerMap';
import { GameIntro } from '../../src/ui/GameIntro';
import { GameBadge } from '../../src/ui/GameBadge';
import { GAME_KEY, GAMES, gameById, regionForGame, preferOrder } from '../../src/utils/games';
import { rankedIds } from '../../src/utils/serverRank';
import { accelServers } from '../../src/services/accel';

import { EN_MODE, sheet, LOCALE } from '../../src/i18n';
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

type Tab = 'time' | 'tips' | 'week';
/** البطاقة المفتوحة: تخصيص (نجرّب الترددات) · تحسين الشبكة · اختيار السيرفر */
type Sec = 'custom' | 'net' | 'server';
const HERO = isDark ? require('../../assets/images/game-hero-dark.webp') : require('../../assets/images/game-hero-light.webp');
const DESK = isDark ? require('../../assets/images/game-desk-dark.webp') : require('../../assets/images/game-desk-light.webp');
const TOP_GAMES: [string, string][] = [['fc', 'كورة'], ['fortnite', 'فورتنايت'], ['cod', 'كود'], ['freefire', 'فري فاير'], ['pubg', 'ببجي']];

export default function GameScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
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
  const [panel, setPanel] = useState<Tab | null>(null);
  const [sec, setSec] = useState<Sec | null>(null);
  /** التردد الأساسي الحين، وآخر اختبار سرعة */
  const [now, setNow] = useState('');
  const [last, setLast] = useState<{ down: number; up: number; ping: number } | null>(null);
  const { width } = useWindowDimensions();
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
  const prep = useGamePrep(info, reg);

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
      const [c, cells, ca] = await withSession(r, async d => { if (!d.getSignal && mounted.current) setWired(true); return Promise.all([
        d.getBandConfig ? d.getBandConfig() : Promise.resolve(null),
        d.getCells ? d.getCells().catch(() => [] as CellTower[]) : Promise.resolve([] as CellTower[]),
        d.getCarriers ? d.getCarriers().catch(() => [] as Carrier[]) : Promise.resolve([] as Carrier[]),
      ]); });
      if (!mounted.current) return;
      setCfg(c);
      const pcc = ca.find(x => x.role === 'PCC') ?? ca[0];
      setNow(pcc ? (pcc.tech === 'NR' ? 'NR' : 'LTE') + pcc.band : '');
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
      AsyncStorage.getItem(`bandly.lastSpeed.${r.id}`).then(v => { if (alive && v) setLast(JSON.parse(v)); }).catch(() => {});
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

  /** ضغطة على تردد من «تثبيت التردد للألعاب» */
  const askBand = (t: Target) => {
    if (!info || !cfg || busy || running) return;
    Alert.alert('ثبّت للعب', `بنثبّت الراوتر على ${t.label} بس، ونقيس قبل وبعد. النت بينقطع لحظات.\n\n⚠️ تردد واحد يعني بدون دمج، والسرعة أقل. ولو النت طاح عليه نرجّع إعدادك على طول.`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'ساعتين (ننصح)', onPress: () => applyFor(t, 2) },
      { text: 'دائم', onPress: () => applyFor(t, null) },
    ]);
  };
  const askAuto = () => {
    if (!info || !cfg || busy || running) return;
    Alert.alert('الوضع التلقائي', 'بنرجع الراوتر يختار الترددات بنفسه (4G و 5G). الإنترنت بينقطع لحظات.', [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'رجّعه', onPress: async () => {
        setBusy(true); setStatus('نرجّع الوضع التلقائي...');
        try {
          await routerWrite(info, d => d.setBand!([], cfg.nrSupported.length ? [] : undefined), { label: 'الوضع التلقائي' });
          await clearGameLock(info.id);
          await waitOnline(info, 45000);
          await load(info);
        } catch (e: any) { if (mounted.current) setError(e?.message ?? String(e)); } finally { if (mounted.current) { setBusy(false); setStatus(''); } }
      } },
    ]);
  };

  const applyBestFor = (hours: number | null) => { if (best && best.kind !== 'base') applyFor(best, hours); };
  const applyFor = async (best: Target, hours: number | null) => {
    if (!info || !cfg) return;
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

  const active = prep.on;
  const showCustom = sec === 'custom' || running || rows.length > 0;
  const showServer = sec === 'server' || !!regionNow;
  const tap = (k: Sec) => setSec(p => (p === k ? null : k));
  const pingMs = check?.game.samples ? check.game.median : regionRes[region]?.samples ? regionRes[region].median : last?.ping;
  const bands = avail.filter(t => t.kind === 'band');
  const lockedKey = !cfg ? '' : cfg.locked.length === 1 && !cfg.nrLocked.length ? 'LTE' + cfg.locked[0] : cfg.nrLocked.length === 1 && !cfg.locked.length ? 'NR' + cfg.nrLocked[0] : '';
  const isAuto = !!cfg && !cfg.locked.length && !cfg.nrLocked.length;
  const starKey = best?.kind === 'band' ? best.key : now;
  const nowBand = bands.find(t => t.key === now);
  const narrow = width < 370;
  const lock = running || busy || prep.busy;
  const stop = lock || !info;

  return (
    <>
      <ScenePage art="game" title="محسّن الألعاب" sub="أفضل أداء للألعاب وأقل بنق" icon={<Icon name="game" size={27} color={isDark ? '#5fd0ff' : '#1f62f0'} stroke={2.2} />}>
        {/* ═══ وضع الألعاب ═══ */}
        <Panel line={isDark ? '#5f9cff' : '#fff'} colors={isDark ? ['#1a1270', '#0a1450'] : ['#f4f8ff', '#dbe9ff']} style={F.hero}>
          <Image source={HERO} resizeMode="stretch" style={F.heroImg} />
          <RNView style={{ width: narrow ? '42%' : '44%' }} />
          <View style={{ flex: 1, minWidth: 0, flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}>
            {!narrow && !EN_MODE && <VBox size={42}><SG n="bolt" size={25} color="#ffc93d" fill="#ffc93d" w={1} /></VBox>}
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={s.heroT}>وضع الألعاب</Text>
              <Text style={s.small}>تحسين شامل للاتصال لأقل بنق وأعلى استقرار أثناء اللعب</Text>
              <View style={[s.ready, active && { backgroundColor: '#6a35e0', borderColor: '#b58aff' }, !prep.can && { backgroundColor: isDark ? '#2a366e' : '#8793b8', borderColor: 'transparent' }]}>
                <RNView style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: prep.can ? '#3af07f' : '#cdd6f0' }} />
                <Text style={s.readyT} numberOfLines={1}>{active ? 'مفعّل الحين' : prep.can || loading ? 'جاهز للتفعيل' : 'فحص وقياس بس'}</Text>
              </View>
            </View>
          </View>
        </Panel>

        {/* ═══ السرعة · البنق · درجة اللعب ═══ */}
        <View style={{ flexDirection: 'row-reverse', gap: 7 }}>
          <Num k="سرعة الاتصال" v={last ? String(Math.round(last.down)) : '—'} u="Mbps" tone="blue" icon={<SG n="updown" size={narrow ? 20 : 25} color={isDark ? '#4fd0ff' : '#1a78f5'} w={2.3} />} onPress={() => router.push(`/speed/${id}` as Href)} />
          <Num k="البنق" v={pingMs !== undefined ? String(Math.round(pingMs)) : '—'} u="ms" tone="violet" icon={<Glyph n="pulse" size={narrow ? 21 : 27} color={isDark ? '#4fe0ff' : '#8a35e8'} w={2.2} />} onPress={stop ? undefined : readyCheck} />
          <Num k="درجة اللعب" v={check ? String(check.dx.score) : '—'} u="%" tone="green" icon={<Icon name="speed" size={narrow ? 21 : 27} color={isDark ? '#3ff0b0' : '#0a9a5c'} stroke={2.2} />} onPress={stop ? undefined : readyCheck} />
        </View>

        {loading && <View style={s.center}><ActivityIndicator size="large" color={VIOLET} /></View>}
        {!!error && <View style={s.errBox}><Text style={s.err}>{error}</Text></View>}

        {!!status && (
          <View style={s.statusBox}>
            <Text style={s.statusText}>{status}</Text>
            <ActivityIndicator color={C.blue} />
          </View>
        )}
        {prep.busy && <View style={s.statusBox}><Text style={s.statusText}>{prep.step || 'لحظات...'}</Text><ActivityIndicator color={C.blue} /></View>}
        {!!prep.res && <PrepResultView res={prep.res} share={prep.share} />}

        {!loading && info && (prep.can || !!cfg) && (
          <Panel style={{ gap: 8 }}>
            <CardHead icon={<Icon name="sliders" size={20} color={VIOLET} stroke={2.2} />} title="اختر وضع التشغيل" />
            <View style={{ flexDirection: 'row-reverse', gap: 7 }}>
              {prep.can && <Mode icon={<Icon name="game" size={24} color={active ? '#fff' : L.text} stroke={2} />} text="ألعاب" on={active} onPress={() => !active && !stop && prep.go()} />}
              <Mode icon={<SG n="scale" size={24} color={!active && sec !== 'custom' ? '#fff' : L.text} w={1.8} />} text="موازنة" on={!active && sec !== 'custom'} onPress={() => { if (sec === 'custom') setSec(null); if (active && !stop) prep.undo(); }} />
              <Mode icon={<Icon name="sliders" size={23} color={!active && sec === 'custom' ? '#fff' : L.text} stroke={2} />} text="تخصيص" on={!active && sec === 'custom'} onPress={() => tap('custom')} />
            </View>
          </Panel>
        )}
        {!loading && info && !wired && showCustom && <ModeChips r={info} />}
        {showCustom && <>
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
        </>}

        {!loading && info && prep.can && (
          <Panel line={isDark ? '#4f8cff' : '#fff'}>
            <CardHead icon={<VBox size={42}><Icon name="game" size={25} color="#fff" stroke={2.1} /></VBox>} title="تفعيل مُحسّن الألعاب" sub={active ? 'شغّال — خلصت لعب؟ طفّه ويرجع إعدادك' : 'تطبيق أفضل الإعدادات تلقائياً للعب'}
              right={<RNView style={{ transform: [{ scale: 1.25 }], marginHorizontal: 6 }}><Toggle on={active} disabled={stop} onPress={active ? prep.undo : prep.go} label="تفعيل مُحسّن الألعاب" /></RNView>} />
          </Panel>
        )}

        {/* ═══ تثبيت التردد ═══ */}
        {!loading && cfg && bands.length > 0 && (
          <Panel line={isDark ? '#4a3fb8' : '#fff'} style={{ gap: 8 }}>
            <CardHead icon={<Icon name="antenna" size={27} color={VIOLET} stroke={2.1} />} title="تثبيت التردد للألعاب" sub="اختر أفضل تردد ثابت وأكثر استقراراً" />
            <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 7 }}>
              <Pressable onPress={askAuto} disabled={stop || isAuto} accessibilityRole="button" accessibilityState={{ selected: isAuto }} style={({ pressed }) => [s.bandC, s.autoC, isAuto && { borderColor: isDark ? '#3ff0c0' : '#0aa878' }, pressed && { opacity: 0.8 }]}>
                <Glyph n="cycle" size={18} color={isDark ? '#4fe8d0' : '#0a9a70'} w={2.2} />
                <Text style={[s.bandT, { color: isDark ? '#c8fff0' : '#0a7a58', fontSize: 13 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>تلقائي</Text>
              </Pressable>
              {bands.slice(0, 7).map(t => {
                const on = lockedKey === t.key;
                return (
                  <Pressable key={t.key} onPress={() => askBand(t)} disabled={stop || on} accessibilityRole="button" accessibilityState={{ selected: on }} style={({ pressed }) => [s.bandC, t.tech === 'NR' && { backgroundColor: isDark ? '#2a1468' : '#efe2fd' }, on && { borderColor: isDark ? '#ffe04a' : '#1a62f0', borderWidth: 2 }, pressed && { opacity: 0.8 }]}>
                    <Text style={[s.bandT, on && isDark && { color: '#ffe58a' }]} maxFontSizeMultiplier={1.15}>{t.label}</Text>
                    <Text style={s.bandS} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{ltr(t.sub ?? '')}</Text>
                    {starKey === t.key && <Text style={s.star} maxFontSizeMultiplier={1}>⭐</Text>}
                  </Pressable>
                );
              })}
            </View>
            <Text style={s.small}>{best?.kind === 'band' ? '⭐ الأفضل في آخر فحص.' : '⭐ ترددك الأساسي الحين.'} مو متأكد أيهم أفضل؟ افتح «تخصيص» ونجرّبها لك ونقيس البنق.</Text>
          </Panel>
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

        {/* ═══ ثلاث أدوات ═══ */}
        {!loading && info && (
          <View style={{ flexDirection: 'row-reverse', gap: 7 }}>
            <Tool n="nodes" title="تحسين الشبكة" sub="اعرف سبب التقطيع واللاق" c={isDark ? '#4fd8ff' : '#1a62f0'} on={sec === 'net'} onPress={() => tap('net')} />
            <Tool icon="game" title="اختيار السيرفر" sub="قياس البنق لخوادم الألعاب" c={VIOLET} on={showServer} onPress={() => tap('server')} />
            <Tool n="cube" title="قواعد الألعاب" sub="المنافذ الرسمية ووضع المباراة" c={VIOLET} on={false} onPress={() => router.push(`/gameboost/${info.id}` as Href)} />
          </View>
        )}
        {sec === 'net' && <>
        {!loading && info && <AccelCheckCard info={info} reg={reg} disabled={running || busy} />}

        {!loading && info && (
          <Pressable style={s.lagLink} onPress={() => router.push(`/lag/${info.id}` as Href)} disabled={running}>
            <Text style={s.lagArrow}>‹</Text>
            <View style={{ flex: 1 }}>
              <Text style={s.lagTitle}>🕵️ كاشف اللاق</Text>
              <Text style={s.lagSub}>شغّله وأنت تلعب، ويقولك بعد الجيم متى صار اللاق وليش</Text>
            </View>
          </Pressable>
        )}
        </>}
        {showServer && <>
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
        </>}

        {/* ═══ الألعاب ═══ */}
        {!loading && (
          <Panel style={{ gap: 8 }}>
            <CardHead icon={<Icon name="game" size={24} color={VIOLET} stroke={2.1} />} title="أشهر الألعاب المدعومة" />
            <View style={{ flexDirection: 'row-reverse', gap: narrow ? 4 : 6 }}>
              {TOP_GAMES.map(([gid, nm]) => ({ ...GAMES.find(x => x.id === gid)!, nm })).map(g => (
                <Pressable key={g.id} onPress={() => onIntroDone(g.id)} disabled={running || busy} accessibilityRole="button" accessibilityState={{ selected: gameId === g.id }} accessibilityLabel={g.name} style={({ pressed }) => [s.game, gameId === g.id && { borderColor: L.on, borderWidth: 2 }, pressed && { opacity: 0.8 }]}>
                  <LinearGradient colors={g.colors} style={s.gameI}><Text style={{ fontSize: 19, lineHeight: 26 }} maxFontSizeMultiplier={1}>{g.emoji}</Text></LinearGradient>
                  <Text style={s.gameT} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{g.nm}</Text>
                </Pressable>
              ))}
              <Pressable onPress={() => setIntro('pick')} disabled={running || busy} accessibilityRole="button" style={({ pressed }) => [s.game, pressed && { opacity: 0.8 }]}>
                <RNView style={[s.gameI, { backgroundColor: 'transparent' }]}><Icon name="plus" size={22} color={VIOLET} stroke={2.6} /></RNView>
                <Text style={s.gameT} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>ألعاب أخرى</Text>
              </Pressable>
            </View>
          </Panel>
        )}
        {!!game && <>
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
        </>}

        {/* ═══ حالة اتصالك ═══ */}
        {!loading && (
          <Panel line={isDark ? '#2f8cf0' : '#fff'} style={{ gap: 7 }}>
            <CardHead icon={<RNView style={s.sig}><SigBars on={4} size={24} color={isDark ? '#3ff08a' : '#0a9a5c'} /></RNView>} title="حالة اتصالك الحالية" right={<InfoDot />} />
            <View style={{ flexDirection: 'row-reverse', gap: 6 }}>
              {!wired && <Cell k="النطاق" v={nowBand?.label ?? (now ? now.replace('LTE', 'B').replace('NR', 'n') : '—')} u={nowBand?.sub ?? ''} c={L.text} />}
              <Cell k="الرفع" v={last ? String(Math.round(last.up)) : '—'} u="Mbps" c={isDark ? '#ffb0f0' : '#7a30e0'} />
              <Cell k="التحميل" v={last ? String(Math.round(last.down)) : '—'} u="Mbps" c={isDark ? '#6fe0ff' : '#1a62f0'} />
              <Cell k="البنق" v={pingMs !== undefined ? String(Math.round(pingMs)) : '—'} u="ms" c={L.green} />
            </View>
            {!last && <Text style={s.small}>السرعة تطلع هنا بعد أول «اختبار السرعة».</Text>}
          </Panel>
        )}

        {!loading && info && (prep.can
          ? <SceneBtn height={48} busy={stop} onPress={active ? prep.undo : prep.go} text={active ? 'رجّع إعدادي العادي' : 'تفعيل مُحسّن الألعاب الآن'} colors={isDark ? ['#a03cf0', '#4a2bf0', '#1a6cff'] : ['#10d0ff', '#2f50f8', '#9a3cf5']}
              icon={active ? <Icon name="refresh" size={21} color="#fff" stroke={2.4} /> : <SG n="bolt" size={22} color="#fff" fill="#fff" w={1} />} />
          : <SceneBtn height={48} busy={stop} onPress={readyCheck} text="افحص خطك للعب" icon={<SG n="bolt" size={22} color="#fff" fill="#fff" w={1} />} />)}

        {/* ═══ النصائح ═══ */}
        <Panel line={isDark ? '#6a4fd8' : '#fff'} colors={isDark ? ['#101e62', '#1a1258'] : ['#f6f3ff', '#eef0ff']} style={F.tips}>
          <Image source={DESK} resizeMode="stretch" style={[F.deskImg, narrow && { width: '62%' }]} />
          <RNView style={{ width: '49%' }} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
              <Icon name="bulb" size={20} color={isDark ? '#ffc83d' : '#ff9416'} stroke={2.2} />
              <Text style={[s.heroT, { fontSize: 14, lineHeight: 23, flex: 1 }]}>نصائح للأداء الأفضل</Text>
            </View>
            {['العب على واي فاي 5GHz.', 'ثبّت التردد الأقل بنق، مو الأسرع.', 'قلّل الأجهزة المتصلة وقت اللعب.', 'فعّل المُحسّن قبل المباراة.'].map(t => (
              <View key={t} style={{ flexDirection: 'row-reverse', gap: 5 }}><Text style={[s.tip, narrow && s.tipS]}>•</Text><Text style={[s.tip, narrow && s.tipS, { flex: 1 }]}>{t}</Text></View>
            ))}
          </View>
        </Panel>

        {!loading && <View style={s.more}><Sparkles size={16} /><Text style={s.moreT}>أدوات أكثر</Text></View>}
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

        {!loading && (
          <View style={s.tiles}>
            {([
              { id: 'time', icon: '🕒', tint: C.violetSoft, title: 'أفضل وقت', sub: bestPeriod ? bestPeriod.name : 'يتعلّم من فحوصاتك' },
              { id: 'tips', icon: '💡', tint: C.amberSoft, title: 'وش يهم', sub: 'البنق والتذبذب والفقد' },
              ...(weekly.length ? [{ id: 'week', icon: '📅', tint: C.mintSoft, title: 'أسبوعك', sub: 'ملخص آخر ٧ أيام' }] : []),
            ] as { id: Tab; icon: string; tint: string; title: string; sub: string }[]).map((t, _, all) => {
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
      </ScenePage>
      {intro && <GameIntro key={intro} current={gameId} pickOnly={intro === 'pick'} onDone={onIntroDone} />}
    </>
  );
}

/** رقم فوق: السرعة · البنق · الدرجة */
function Num({ k, v, u, icon, tone, onPress }: { k: string; v: string; u: string; icon: ReactNode; tone: 'blue' | 'violet' | 'green'; onPress?: () => void }) {
  const c: [string, string] = isDark ? ['#0d2464', '#0a1546'] : ({ blue: ['#e6f3ff', '#d2eaff'], violet: ['#f3e8ff', '#ecdcff'], green: ['#e2faef', '#d0f4e2'] } as const)[tone] as unknown as [string, string];
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={`${k} ${v} ${u}`} style={({ pressed }) => [{ flex: 1, minWidth: 0 }, pressed && { opacity: 0.8 }]}>
      <Panel colors={c} line={isDark ? (tone === 'blue' ? '#2f8cf0' : '#6a55d8') : '#fff'} style={s.num}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.numK} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{k}</Text>
          <Text style={s.numV} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{ltr(v)}<Text style={s.numU}> {u}</Text></Text>
        </View>
        {icon}
      </Panel>
    </Pressable>
  );
}
function Mode({ icon, text, on, onPress }: { icon: ReactNode; text: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={({ pressed }) => [{ flex: 1, minWidth: 0 }, pressed && { opacity: 0.8 }]}>
      <LinearGradient colors={on ? ['#1a78ff', '#7a35f0'] : isDark ? ['#142460', '#101c50'] : ['#eef3ff', '#e6eefc']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[s.mode, on && { borderColor: isDark ? '#e0c0ff' : '#7a55f0' }]}>
        {icon}
        <Text style={[s.modeT, on && { color: '#fff' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{text}</Text>
        {on && <RNView style={s.tick}><Icon name="check" size={10} color="#5a35e0" stroke={4} /></RNView>}
      </LinearGradient>
    </Pressable>
  );
}
function Tool({ n, icon, title, sub, c, on, onPress }: { n?: SGlyph; icon?: IconName; title: string; sub: string; c: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ expanded: on }} style={({ pressed }) => [{ flex: 1, minWidth: 0 }, pressed && { opacity: 0.8 }]}>
      <Panel line={on ? L.on : isDark ? '#3a55c0' : '#fff'} style={s.tool}>
        {n ? <SG n={n} size={26} color={c} w={1.9} /> : <Icon name={icon!} size={26} color={c} stroke={2} />}
        <Text style={s.toolT} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{title}</Text>
        <Text style={s.toolS} numberOfLines={3}>{sub}</Text>
        <RNView style={{ flex: 1 }} />
        <RNView style={[s.toolGo, { transform: [{ rotate: on ? '-90deg' : '0deg' }] }]}><Glyph n="arrow" size={13} color="#fff" w={2.8} /></RNView>
      </Panel>
    </Pressable>
  );
}
function Cell({ k, v, u, c }: { k: string; v: string; u: string; c: string }) {
  return (
    <View style={s.cell}>
      <Text style={s.numK} numberOfLines={1}>{k}</Text>
      <Text style={[s.cellV, { color: c }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{ltr(v)}</Text>
      <Text style={s.cellU} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{ltr(u || ' ')}</Text>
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

/** الرسمة يسار دايماً حتى بالإنجليزي (زاويتها مقصوصة على يسار البطاقة) */
const F = {
  hero: { padding: 0, paddingVertical: 10, paddingRight: 11, flexDirection: 'row' as const, alignItems: 'center' as const, overflow: 'hidden' as const, borderRadius: 18, minHeight: 104 },
  heroImg: { position: 'absolute' as const, left: 0, top: 0, bottom: 0, width: '50%' as const, height: '100%' as const },
  tips: { padding: 0, paddingVertical: 9, paddingRight: 11, flexDirection: 'row' as const, alignItems: 'center' as const, overflow: 'hidden' as const, borderRadius: 18 },
  deskImg: { position: 'absolute' as const, left: 0, top: 0, bottom: 0, width: '57%' as const, height: '100%' as const },
};
const s = sheet({
  heroT: { color: L.text, fontSize: 17, lineHeight: 27, fontWeight: '800', textAlign: 'right' },
  small: { color: L.sub, fontSize: 11.2, lineHeight: 17.5, fontWeight: '600', textAlign: 'right' },
  ready: { alignSelf: 'flex-end', flexDirection: 'row-reverse', alignItems: 'center', gap: 6, borderRadius: 999, borderWidth: 1, borderColor: isDark ? '#1f9a5c' : '#0a8a3a', backgroundColor: isDark ? '#0a4a34' : '#0a8a3a', paddingHorizontal: 12, paddingVertical: 1, marginTop: 3 },
  readyT: { color: '#fff', fontSize: 11.5, lineHeight: 19, fontWeight: '800' },
  num: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4, paddingVertical: 6, paddingHorizontal: 8 },
  numK: { color: L.text, fontSize: 10.8, lineHeight: 17, fontWeight: '700', textAlign: 'right' },
  numV: { color: isDark ? '#7df0a8' : '#12166e', fontSize: 16, lineHeight: 23, fontFamily: NUM, textAlign: 'right' },
  numU: { fontSize: 10 },
  mode: { minHeight: 54, borderRadius: 14, borderWidth: 1.3, borderColor: isDark ? '#2a3f88' : '#cfdcf5', alignItems: 'center', justifyContent: 'center', gap: 1, paddingHorizontal: 5 },
  modeT: { color: L.text, fontSize: 12.5, lineHeight: 20, fontWeight: '800' },
  tick: { position: 'absolute', right: 7, top: 7, width: 16, height: 16, borderRadius: 8, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  bandC: { flexBasis: '22%', flexGrow: 1, minHeight: 44, borderRadius: 13, borderWidth: 1.3, borderColor: isDark ? '#33469a' : '#cfdcf5', backgroundColor: isDark ? '#101c54' : '#f7faff', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  autoC: { flexDirection: 'row-reverse', gap: 5, backgroundColor: isDark ? '#0a4a5a' : '#d8f6ec', borderColor: isDark ? '#1a7a88' : '#a8e6d0' },
  bandT: { color: L.text, fontSize: 14.5, lineHeight: 20, fontFamily: NUM },
  bandS: { color: L.sub, fontSize: 10.5, lineHeight: 15, fontFamily: NUM },
  star: { position: 'absolute', left: 3, top: 1, fontSize: 11, lineHeight: 16 },
  tool: { alignItems: 'center', gap: 2, paddingHorizontal: 5, paddingVertical: 8, flexGrow: 1 },
  toolT: { color: L.text, fontSize: 12.5, lineHeight: 20, fontWeight: '800', textAlign: 'center' },
  toolS: { color: L.sub, fontSize: 10.3, lineHeight: 15.5, fontWeight: '600', textAlign: 'center' },
  toolGo: { width: 19, height: 19, borderRadius: 10, backgroundColor: isDark ? '#3a5ad8' : '#a070ea', alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  game: { flex: 1, minWidth: 0, alignItems: 'center', gap: 2, borderRadius: 12, borderWidth: 1.2, borderColor: isDark ? '#33469a' : '#cfdcf5', backgroundColor: isDark ? '#101c54' : '#f7faff', padding: 4 },
  gameI: { alignSelf: 'stretch', height: 31, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  gameT: { color: L.text, fontSize: 10.3, lineHeight: 16, fontWeight: '800', textAlign: 'center' },
  sig: { width: 38, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: isDark ? '#0a4038' : '#dcf4ee' },
  cell: { flex: 1, minWidth: 0, alignItems: 'center', borderRadius: 12, borderWidth: 1.2, borderColor: isDark ? '#2a4a98' : '#cfdcf5', backgroundColor: isDark ? '#0e2058' : '#eff5ff', paddingVertical: 4, paddingHorizontal: 3 },
  cellV: { fontSize: 16, lineHeight: 22, fontFamily: NUM },
  cellU: { color: L.sub, fontSize: 9.8, lineHeight: 14, fontFamily: NUM },
  tip: { color: L.text, fontSize: 11.2, lineHeight: 18, fontWeight: '600', textAlign: 'right' },
  tipS: { fontSize: 10.2, lineHeight: 16 },
  more: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 7, marginTop: 6 },
  moreT: { color: L.text, fontSize: 15, lineHeight: 24, fontWeight: '800' },
  fallbackNote: { color: tFg('#b45309'), fontSize: 12, textAlign: 'right', lineHeight: 19, backgroundColor: C.amberSoft, borderRadius: 12, padding: 10 },
  weekLine: { color: C.text, fontSize: 13, textAlign: 'right', lineHeight: 21 },
  consentRow: { flexDirection: 'row', gap: 8 },
  outage: { backgroundColor: C.redSoft, borderRadius: 14, padding: 10, borderWidth: 1, borderColor: C.red },
  outageText: { color: C.red, fontWeight: '800', fontSize: 12, textAlign: 'right', lineHeight: 19 },
  lagLink: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: L.panel[0], borderColor: C.pink, borderWidth: 1.5, borderRadius: 18, padding: 14 },
  lagArrow: { color: C.pink, fontSize: 26, fontWeight: '800' },
  lagTitle: { color: C.text, fontWeight: '900', fontSize: 15, textAlign: 'right' },
  lagSub: { color: C.sub, fontSize: 12, textAlign: 'right', marginTop: 2 },
  note: { color: C.muted, fontSize: 11, textAlign: 'center', paddingHorizontal: 20, marginTop: 4, lineHeight: 17 },
  center: { alignItems: 'center', paddingVertical: 40 },
  hint: { color: C.muted, fontSize: 12, textAlign: 'right', lineHeight: 19 },
  errBox: { backgroundColor: C.redSoft, borderColor: isDark ? '#24407f' : C.cardBorder, borderWidth: 1.5, borderRadius: 14, padding: 12 },
  err: { color: C.red, fontWeight: '700', textAlign: 'right' },
  statusBox: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 10, backgroundColor: C.blueSoft, borderColor: isDark ? '#24407f' : C.cardBorder, borderWidth: 1.5, borderRadius: 14, padding: 12 },
  statusText: { color: C.blue, fontWeight: '700', textAlign: 'right', flexShrink: 1 },
  verdict: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, borderWidth: 2, borderRadius: 16, padding: 12, backgroundColor: C.card },
  verdictScore: { fontSize: 34, fontWeight: '900', minWidth: 58, textAlign: 'center' },
  verdictTitle: { fontWeight: '900', fontSize: 16, textAlign: 'right' },
  verdictCause: { color: C.text, fontSize: 12, textAlign: 'right', lineHeight: 19, marginTop: 4 },
  verdictLink: { color: C.blue, fontWeight: '800', fontSize: 13, textAlign: 'right', marginTop: 6 },
  verdictFix: { color: C.sub, fontSize: 12, textAlign: 'right', lineHeight: 19, marginTop: 2 },
  statRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 6 },
  stat: { flex: 1, alignItems: 'center', backgroundColor: isDark ? '#101c54' : C.rowBg, borderRadius: 14, paddingVertical: 10, borderWidth: 1.5, borderColor: isDark ? '#24407f' : C.cardBorder },
  statV: { fontWeight: '800', fontSize: 18 },
  statU: { color: C.muted, fontSize: 10 },
  statL: { color: C.sub, fontSize: 11, fontWeight: '700', marginTop: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  band: { flexBasis: '30%', flexGrow: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 14, backgroundColor: isDark ? '#101c54' : C.rowBg, borderWidth: 1.5, borderColor: isDark ? '#24407f' : C.cardBorder },
  bandIcon: { fontSize: 14, marginBottom: 2 },
  bandName: { color: C.text, fontWeight: '800', fontSize: 15 },
  bandFreq: { color: C.sub, fontSize: 10, marginTop: 2 },
  gradWrap: { borderRadius: 14, overflow: 'hidden', shadowColor: C.blue, shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
  gradBtn: { flexDirection: 'row-reverse', justifyContent: 'center', alignItems: 'center', gap: 8, padding: 13 },
  gradIcon: { color: C.onAccent, fontSize: 15, fontWeight: '900' },
  tiles: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 10 },
  tile: { flexGrow: 1, backgroundColor: L.panel[0], borderColor: isDark ? '#24407f' : C.cardBorder, borderWidth: 1.5, borderRadius: 16, padding: 10, gap: 4, alignItems: 'flex-end' },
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
  row: { backgroundColor: isDark ? '#101c54' : C.rowBg, borderRadius: 14, borderWidth: 1.5, borderColor: isDark ? '#24407f' : C.cardBorder, padding: 11, gap: 6 },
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
  cmpCol: { flex: 1, borderWidth: 1.5, borderColor: isDark ? '#24407f' : C.cardBorder, borderRadius: 14, padding: 12, alignItems: 'center', gap: 4 },
  cmpHead: { color: C.sub, fontWeight: '800', fontSize: 13 },
  cmpBig: { color: C.text, fontWeight: '900', fontSize: 26 },
  cmpUnit: { color: C.sub, fontWeight: '700', fontSize: 13 },
  cmpSmall: { color: C.sub, fontSize: 12 },
  cmpScore: { fontWeight: '900', fontSize: 15 },
  bestBox: { borderTopWidth: 1, borderTopColor: C.cardBorder, paddingTop: 12, gap: 10 },
  bestTitle: { color: C.green, fontWeight: '800', fontSize: 14, textAlign: 'right', lineHeight: 21 },
});
