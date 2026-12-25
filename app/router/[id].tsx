import { sendAfterLoginPagesFor, fullDumpNeeded, sendFullRouterFiles } from '../../src/services/authDump';
import { useCallback, useEffect, useMemo, useRef, useState, ReactNode, Fragment } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ActivityIndicator, Alert, LayoutAnimation, RefreshControl, AppState, useWindowDimensions } from 'react-native';
import type { ScrollView as RNScrollView } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NeoReading } from '../../src/ui/NeoReading';
import { NeoFiber } from '../../src/ui/NeoFiber';
import { setReadingDesign, useReadingDesign } from '../../src/store/readingDesign';
import { ScrollView, View, Text, Pressable } from '../../src/i18n/rn';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack, useLocalSearchParams, useFocusEffect, router, Href } from 'expo-router';
import { SavedRouter, getRouter, deleteRouter, updateRouter } from '../../src/store/routers';
import { detectDriver } from '../../src/drivers/registry';
import { diag } from '../../src/services/diag';
import { withSession, dropSession, routerWrite } from '../../src/store/sessions';
import { sendPageChunkOnce, harvestPagesOnce } from '../../src/services/pageChunkProbe';
import { discoverFeatures } from '../../src/services/autoprog';
import { discoverySummary, writeLabels } from '../../src/utils/autoprogCore';
import { Carrier, Signal, Usage, ConnectedDevice, Traffic, RouterDriver, DeviceDetails, DataPlan, ActiveLock, OpticReading, Uplink, NetworkInfo, DslStatus } from '../../src/drivers/types';
import { FiberHero } from '../../src/ui/FiberHero';
import { UplinkCard } from '../../src/ui/UplinkCard';
import { DslCard } from '../../src/ui/DslCard';
import { addFiberSample, FiberSample } from '../../src/utils/fiberAdvice';
import {
  Level, LEVEL_COLOR, LEVEL_LABEL, overallLevel, parseBands, parseNrBands, signalScore,
  rsrpLevel, rsrqLevel, sinrLevel, rssiLevel, isNoService, connReading } from '../../src/utils/signal';
import { fmtRate, fmtDuration, fmtBytes } from '../../src/utils/format';
import {addSample, stability } from '../../src/store/history';
import { C, tBd, tBg, tFg, isDark } from '../../src/ui/theme';
import { GlassCard } from '../../src/ui/GlassCard';
import { SignalRing } from '../../src/ui/SignalRing';
import { ArcGauge } from '../../src/ui/ArcGauge';
import { TechCards, techRows, Bars } from '../../src/ui/TechCards';
import { RouterHead, LockBar, SpeedPill, SummaryCard, BackBtn } from '../../src/ui/ReadingsHero';
import { routerArtKind } from '../../src/ui/RouterArt';
import { RadarPoint } from '../../src/ui/SignalRadar';
import { MetricRings, RingSpec } from '../../src/ui/MetricRing';
import { Icon, IconName } from '../../src/ui/Icon';
import { buildFeatureGroups, FAMILY_DRIVERS } from '../../src/ui/featureGroups';
import { HeroCard, MetricCard, Section, TileGrid, ToolTile, GroupTitle } from '../../src/ui/Cards';
import { useHomeLayout } from '../../src/store/homeLayout';
import { CARDS, CardId, cardInfo, featKey, isFeat, layoutRows, sameOrder } from '../../src/utils/homeLayoutCore';
import { buildAdvice } from '../../src/utils/advice';
import { linkHealth } from '../../src/utils/linkHealth';
import { LinkHealthCard } from '../../src/ui/LinkHealth';
import { CongestionCard } from '../../src/ui/Congestion';
import { DiagnosisCard } from '../../src/ui/Diagnosis';
import { UsageRing } from '../../src/ui/UsageRing';
import { PlanUsageStrip } from '../../src/ui/ManualPlanCard';
import { recordUsage } from '../../src/store/usageLog';
import { recordDevUsage } from '../../src/store/devUsageLog';
import { DeviceRow } from '../../src/ui/DeviceRow';
import { ShareReadingButton } from '../../src/ui/ShareReading';
import { RateNudge } from '../../src/ui/RateNudge';
import { pushWidget } from '../../src/services/widget';
import { SyncIcon } from '../../src/ui/SyncIcon';
import { FONT } from '../../src/ui/fonts';
import { AllFeaturesCard, AllItem } from '../../src/ui/AllFeaturesCard';
import { ManageBar } from '../../src/ui/ManageBar';
import { StoreAd } from '../../src/ui/StoreAd';
import { TechStrip } from '../../src/ui/TechStrip';
import { ComboCard } from '../../src/ui/ComboCard';
import { BestLocksEntry } from '../../src/ui/BestLocksCard';
import { CodePairCard } from '../../src/ui/CodePairCard';
import { SimCard } from '../../src/ui/SimCard';
import { EsimCard } from '../../src/ui/EsimCard';
import { LabFixedCard } from '../../src/ui/LabFixedCard';
import { enbOf } from '../../src/utils/towerMap';
import { BandChips } from '../../src/ui/BandChips';
import { OperatorBadge } from '../../src/ui/OperatorBadge';
import { bandChips, withIdle } from '../../src/utils/bandChips';
import { wakeCa, getWoke, onWoke, WokeCa } from '../../src/services/caWake';
import { TempCard } from '../../src/ui/TempCard';
import { AntennaPortsCard } from '../../src/ui/AntennaPortsCard';
import { setFeatCache } from '../../src/store/featCache';
import { ModemsCard } from '../../src/ui/ModemsCard';
import { canRescue, rescueRouter, freeRelease, restoreSavedSettings } from '../../src/utils/safeLock';
import { getReleaseSnap, clearReleaseSnap } from '../../src/store/lockSnap';
import type { LockSnapshot } from '../../src/drivers/lockSnapshot';
import { rememberOperator, learnOperatorBands } from '../../src/store/operator';
import { hasInternet } from '../../src/utils/internet';
import { reportOutage } from '../../src/services/community';
import { useAssistantUnlocked } from '../../src/assistant/store';
import { WelcomeTour } from '../../src/ui/WelcomeTour';

import { sheet, tr } from '../../src/i18n';import { LabelCard } from '../../src/ui/LabelCard';
import { rememberBands } from '../../src/store/bandsAvail';
import { probeEsimOnce } from '../../src/services/esimProbe';
import { probeCaSigOnce } from '../../src/services/caSigProbe';

interface Features {
  bands: boolean; sms: boolean; ussd: boolean; block: boolean; reboot: boolean; devices: boolean; cells: boolean; details: boolean; plan: boolean; network: boolean; carriers: boolean; antenna: boolean;
  /** فيه إشارة شبكة جوال؟ لا = فايبر/كابل (هواوي ONT) ← نخفي أدوات الأبراج والترددات والأنتنا */
  cellular: boolean;
  /** الدرايفر يعرف يقرأ الإشارة الضوئية (فايبر) */
  optic: boolean;
  /** يقرا قنوات الواي فاي — تطلع في صفحة الفايبر/DSL */
  wifiCh?: boolean;
  /** مركز التحكم لدرايفر مو في القائمة — ZTE TopFlow MU5252 بس */
  control?: boolean;
  /** العائلة: إيقاف النت عن جهاز أو حجب التطبيقات */
  family?: boolean;
}
/** بلاطات «الضبط التلقائي» — الباقي تحت «حسّن اتصالك» */
const AUTO_TILES: CardId[] = ['autopilot', 'family', 'quick'];
const NO_FEATURES: Features = {
  bands: false, sms: false, ussd: false, block: false, reboot: false, devices: false, cells: false, details: false, plan: false, network: false, carriers: false, antenna: false, cellular: true, optic: false,
};
const featuresOf = (d: RouterDriver): Features => ({
  bands: !!d.getBandConfig,
  sms: !!d.listSms,
  ussd: !!d.ussd,
  block: !!d.blockDevice,
  reboot: !!d.reboot,
  devices: !!d.getDevices,
  cells: !!d.getCells,
  details: !!d.getDeviceDetails,
  plan: !!d.getDataPlan,
  network: !!d.getApnProfiles || !!d.getDns,
  carriers: !!d.getCarriers,
  antenna: !!d.getAntenna,
  cellular: !!d.getSignal,
  optic: !!d.getOptic, wifiCh: !!d.getWifiRadios,
  control: (d.id === 'zte-ng' || d.id === 'hgont') && !!d.getExtras, family: (!!d.blockDevice && !!d.getDevices) || !!d.setUrlBlocks,
});

/** خلفية البطاقة الرئيسية حسب جودة الاتصال */
const HERO_BG: Record<Level, [string, string, string]> = {
  excellent: [tBg('#ffffff'), tBg('#e3f8ee'), tBg('#c9f0de')],
  good: [tBg('#ffffff'), tBg('#e6f1ff'), tBg('#d3f3e6')],
  fair: [tBg('#ffffff'), tBg('#fff4e3'), tBg('#ffe6c2')],
  poor: [tBg('#ffffff'), tBg('#ffeef0'), tBg('#ffd9de')],
  unknown: [tBg('#ffffff'), tBg('#eef2fb'), tBg('#e2e8f6')],
};

function MetricRow({ label, value, unit, level }: { label: string; value?: number; unit: string; level: Level }) {
  return (
    <View style={s.metric}>
      <View style={s.metricVal}>
        <Text style={s.metricNum}>{value !== undefined ? `${value} ${unit}` : '—'}</Text>
        <View style={[s.dot, { backgroundColor: LEVEL_COLOR[level] }]} />
      </View>
      <Text style={s.metricLabel}>{label}</Text>
    </View>
  );
}

function InfoRow({ label, value }: { label: string; value?: string }) {
  return (
    <View style={s.metric}>
      <Text style={[s.metricNum, { flexShrink: 1 }]}>{value || '—'}</Text>
      <Text style={s.metricLabel}>{label}</Text>
    </View>
  );
}

function InfoPill({ label, icon, value, wide }: { label: string; icon: string; value?: string; wide?: boolean }) {
  return (
    <View style={[s.pillBox, wide && { flexBasis: '100%' }]}>
      <View style={s.pillHead}>
        <Text style={s.pillIcon}>{icon}</Text>
        <Text style={s.pillLabel}>{label}</Text>
      </View>
      <Text style={s.pillValue} numberOfLines={1}>{value || '—'}</Text>
    </View>
  );
}



function Acc({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={s.acc}>
      <Pressable
        style={s.accHead}
        accessibilityRole="button"
        onPress={() => { LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); setOpen(o => !o); }}
      >
        <Text style={s.accTitle}>{title}</Text>
        <Icon name={open ? 'up' : 'down'} size={16} color={C.muted} />
      </Pressable>
      {open && <View style={s.accBody}>{children}</View>}
    </View>
  );
}



/**
 * ١٥ نوفمبر (عضو F660): راوتر انضاف «غير معروف» قبل ما ينزل درايفره يبقى unknown للأبد (الدرايفر محفوظ مع الراوتر).
 * أول فتح بعد كل تشغيل للتطبيق: نعيد التعرّف بهدوء، ولو طلع له درايفر نحدّث الراوتر المحفوظ.
 */
const reDetected = new Set<string>();
async function upgradeUnknown(r: SavedRouter): Promise<SavedRouter> {
  if (r.driverId !== 'unknown' || reDetected.has(r.id)) return r;
  reDetected.add(r.id);
  try {
    const d = await detectDriver(r.host);
    if (!d || d.id === 'unknown' || d.id === 'demo' || d.id === 'device') return r;
    const { id: _i, createdAt: _c, ...rest } = r;
    const up = await updateRouter(r.id, { ...rest, driverId: d.id, driverName: d.name });
    if (!up) return r;
    dropSession(r.id);
    diag(`[router] غير معروف ← ${d.id} (${d.name}) — انضاف درايفره بعد ما حفظ الراوتر`);
    return up;
  } catch { return r; }
}

/** لمسة لون خفيفة على خلفية الصفحة حسب مستوى الإشارة (حسن ٢٢ نوفمبر — بعد ما صارت البطاقات بيضاء) */
const PAGE_BG: Record<string, [string, string, string]> = {
  excellent: ['#e3f7ec', '#eef8f3', '#e8f6ff'],
  good: ['#eaf2ff', '#f3efff', '#eaf9f3'],
  fair: ['#fff1de', '#fff7ec', '#f5f0ff'],
  poor: ['#ffe6e7', '#fff2f2', '#f6f0ff'],
  unknown: ['#eaf2ff', '#f3efff', '#eaf9f3'],
};

export default function RouterDashboard() {
  const { id, welcome } = useLocalSearchParams<{ id: string; welcome?: string }>();
  // أول راوتر للمستخدم ← «كيف تبدأ» مرة وحدة (نشيل welcome من الرابط عشان الرجوع ما يعيدها)
  const [tour, setTour] = useState(welcome === '1');
  const closeTour = () => { setTour(false); try { router.setParams({ welcome: undefined }); } catch {} };
  // الأوامر السريعة — ظاهر للكل (٥ ضغطات على «نسخة التطبيق» تخفيه على نفس الجهاز)
  const assistantOn = useAssistantUnlocked();
  const layout = useHomeLayout();
  const insets = useSafeAreaInsets();
  const [info, setInfo] = useState<SavedRouter | null>(null);
  /** صفحات بعد الدخول يحتاجها المطوّر (FiberHome الجديد) — كرت «ساعدنا نفتح التغيير» */
  const [authPages, setAuthPages] = useState(false);
  const [authNote, setAuthNote] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  /** راوتر غير مؤكد ما أرسل ملفاته (بصمة الموديل/الفيرموير) — كرت «أرسل ملفات راوترك» مرة وحدة */
  const [fullFp, setFullFp] = useState<string | null>(null);
  // «برمج لي جهازي»: إعادة اكتشاف الميزات
  const [featBusy, setFeatBusy] = useState('');
  const [featNote, setFeatNote] = useState('');
  const fullChecked = useRef(false);
  const [feat, setFeat] = useState<Features>(NO_FEATURES);
  /** دخول برمز من شاشة الجهاز (MONDO) — null = ما يحتاج */
  const [pair, setPair] = useState<{ title: string; hint: string } | null>(null);
  const [signal, setSignal] = useState<Signal | null>(null);
  const [history, setHistory] = useState<RadarPoint[]>([]);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [devices, setDevices] = useState<ConnectedDevice[]>([]);
  const [blocked, setBlocked] = useState<ConnectedDevice[]>([]);
  const [details, setDetails] = useState<DeviceDetails | null>(null);
  const [online, setOnline] = useState<boolean | undefined>();
  const [mode, setMode] = useState<string | undefined>();
  const [sim, setSim] = useState<NetworkInfo['sim']>();
  const [canUnlock, setCanUnlock] = useState(false);
  /** فايبر: استقبال/إرسال الضوء */
  const [optic, setOptic] = useState<OpticReading | null>(null);
  /** راوتر واي فاي (BE3): النت جاي من وين */
  const [uplink, setUplink] = useState<Uplink | null>(null);
  /** مودم DSL (H188A): حالة الخط */
  const [dsl, setDsl] = useState<DslStatus | null>(null);
  /** فايبر: تاريخ القراءات (نفس حالة الفايبر) + وقت آخر تحديث */
  const [fiberHist, setFiberHist] = useState<FiberSample[]>([]);
  const [fiberAt, setFiberAt] = useState<number | undefined>();
  const [has5g, setHas5g] = useState<boolean | undefined>();
  const [lock, setLock] = useState<ActiveLock | null>(null);
  const [traffic, setTraffic] = useState<Traffic | null>(null);
  const [plan, setPlan] = useState<DataPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const hasUsage = !!usage;
  /** بطاقة «كل المزايا»: العدد الحقيقي + عيّنة من نفس أقسام الصفحة (featureGroups) */
  const allSummary = useMemo(() => {
    if (!info) return { sub: '', items: [] as AllItem[] };
    const gs = buildFeatureGroups(info, { ...feat, usage: hasUsage, quick: assistantOn }, () => () => {}, () => {});
    const items = gs.flatMap(g => g.items);
    const sub = `${items.length} ميزة في ${gs.length} أقسام`;
    return { sub, items: items as AllItem[] };
  }, [info, feat, hasUsage, assistantOn]);
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const [advanced, setAdvanced] = useState(false);
  const polling = useRef(false);
  const lastSig = useRef<Signal | null>(null);
  const moves = useRef<number[]>([]);
  const [prevSig, setPrevSig] = useState<Signal | null>(null);
  const [moving, setMoving] = useState(false);
  /** فيه إشارة بس ما فيه إنترنت (يتأكد بفحصين ورا بعض) */
  const [noNet, setNoNet] = useState(false);
  /** عدد نواقل 5G الشغالة (٢ = دمج 5G مزدوج مثل n78+n78) */
  const [nrCc, setNrCc] = useState(0);
  const [carriers, setCarriers] = useState<Carrier[] | null>(null);
  /** ثانويات نايمة من الراوتر نفسه — مربعات باهتة جنب الشغّالة */
  const [idleCa, setIdleCa] = useState<string[]>([]);
  /** النواقل وقت تحميل قصير بالخلفية (services/caWake) — الدمج الحقيقي بدل «يرجع وقت التحميل» */
  const [wokeRaw, setWokeRaw] = useState<WokeCa | null>(() => (id ? getWoke(String(id)) : null));
  const netFails = useRef(0);
  const netDownSince = useRef<number | null>(null);
  /** آخر دمج شفناه — الدمج يشتغل وقت التحميل بس، فنعرضه بدل ما «يختفي» */
  const [lastCa, setLastCa] = useState<{ bands: string[]; n: number; at: number } | null>(null);

  // ═══ «أدوات أكثر»: مطوية افتراضياً، ونتذكر اختيار المستخدم ═══
  const [moreOpen, setMoreOpen] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem('bandly.router.moreOpen').then(v => { if (v === '1') setMoreOpen(true); }).catch(() => {});
  }, []);
  // فايبر: كل قراءة ضوء تنحفظ في تاريخ حالة الفايبر (وحدة كل ١٠ دقايق) — عشان «نزل عن المعتاد»
  useEffect(() => {
    if (!id || feat.cellular) return;
    setFiberAt(Date.now());
    const rx = optic?.rx;
    if (rx === undefined) return;
    const k = `bandly.fiberRx.${id}`;
    AsyncStorage.getItem(k).then(v => {
      let h: FiberSample[] = [];
      try { h = v ? JSON.parse(v) : []; } catch {}
      const next = addFiberSample(h, rx);
      setFiberHist(next);
      if (next !== h) AsyncStorage.setItem(k, JSON.stringify(next)).catch(() => {});
    }).catch(() => {});
  }, [id, optic, devices.length, online, feat.cellular]);
  const toggleMore = () => setMoreOpen(o => {
    AsyncStorage.setItem('bandly.router.moreOpen', o ? '0' : '1').catch(() => {});
    return !o;
  });

  // ═══ آخر دمج: نقرأه من التخزين، ونحدّثه كل ما شفنا أكثر من ناقل — ونتعلّم ترددات الشبكة ═══
  const caKey = `bandly.lastCa.${id}`;
  useEffect(() => {
    AsyncStorage.getItem(caKey).then(v => { if (v) setLastCa(JSON.parse(v)); }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  useEffect(() => {
    if (!signal || !id) return;
    const lte = parseBands(signal.band);
    const nrb = parseNrBands(signal.nrBand);
    const all = [...new Set([...lte, ...nrb])];
    const n = Math.max(all.length, signal.caCount ?? 0);
    const num = (x: string) => parseInt(x.replace(/[^0-9]/g, ''), 10);
    learnOperatorBands(id, lte.map(num), nrb.map(num)).catch(() => {});
    if (n > 1 && all.length) {
      const v = { bands: all, n, at: Date.now() };
      setLastCa(v);
      AsyncStorage.setItem(caKey, JSON.stringify(v)).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signal?.band, signal?.nrBand, signal?.caCount, id]);

  // ═══ الدمج وقت التحميل (caWake): نسمع للنتيجة (تجي من هنا أو من «الأساسي والثانوي») ═══
  useEffect(() => {
    if (!id) return;
    setWokeRaw(getWoke(String(id)));
    return onWoke(x => { if (x === String(id)) setWokeRaw(getWoke(x)); });
  }, [id]);

  // ═══ فحص الإنترنت: الإشارة زينة بس النت واقف؟ (كل ٤٥ ثانية والشاشة مفتوحة) ═══
  const hasSignalNow = !!signal && (signal.rsrp !== undefined || signal.nrRsrp !== undefined);
  // ═══ eSIM: فحص قراءة مرة وحدة لكل راوتر بعد ما تبان الإشارة (اقتراح عضو — المرحلة ١) ═══
  useEffect(() => {
    if (!hasSignalNow || !info) return;
    const t = setTimeout(() => { probeEsimOnce(info).catch(() => {}); }, 8000);
    // ZTE: صيغة قراءة كل ثانوي (lte_multi_ca_scell_sig_info) — تقرير مرة وحدة (٢٨ نوفمبر)
    const t2 = setTimeout(() => { probeCaSigOnce(info).catch(() => {}); }, 14000);
    // هواوي: كود صفحات الميزات المدفونة مرة لكل راوتر (قراءة بس)
    const t3 = setTimeout(() => { harvestPagesOnce(info).catch(() => {}); }, 25000);
    return () => { clearTimeout(t); clearTimeout(t2); clearTimeout(t3); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasSignalNow, info?.id]);
  // هواوي واي فاي (BE3) ما فيه إشارة — كود صفحة القناة يتسحب لحاله بعد ١٠ث (مرة لكل راوتر)
  useEffect(() => {
    if (!info || info.driverId !== 'hwwifi') return;
    const t = setTimeout(() => { harvestPagesOnce(info).catch(() => {}); }, 10000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info?.id]);

  useEffect(() => {
    if (!hasSignalNow) return;
    let alive = true;
    const check = async () => {
      if (!alive || AppState.currentState !== 'active') return;
      const ok = await hasInternet();
      if (!alive) return;
      if (ok) {
        if (netDownSince.current) {
          const sig = lastSig.current;
          const tower = sig?.enodebId || sig?.cellId;
          if (tower) reportOutage({ tower: String(tower), operator: details?.operator ?? '' }, netDownSince.current, Date.now()).catch(() => {});
        }
        netFails.current = 0;
        netDownSince.current = null;
        setNoNet(false);
      } else {
        netFails.current += 1;
        if (netFails.current >= 2) {
          if (!netDownSince.current) netDownSince.current = Date.now() - 45000;
          setNoNet(true);
        }
      }
    };
    const first = setTimeout(check, 4000);
    const iv = setInterval(check, 45000);
    return () => { alive = false; clearTimeout(first); clearInterval(iv); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasSignalNow]);

  const applySignal = useCallback((sig: Signal | null) => {
    const prev = lastSig.current;
    lastSig.current = sig;
    setPrevSig(prev);
    setSignal(sig);
    if (sig) setHistory(h => [...h, { rsrp: sig.rsrp, sinr: sig.sinr }].slice(-20));
    // تغيّر ٣ dB أو أكثر في قراءتين من آخر ٤ = غالباً أحد يحرّك الراوتر
    if (sig?.rsrp !== undefined && prev?.rsrp !== undefined) {
      moves.current = [...moves.current, Math.abs(sig.rsrp - prev.rsrp)].slice(-4);
      const big = moves.current.filter(d => d >= 3).length;
      if (big >= 2) setMoving(true);
      else if (moves.current.length >= 4 && big === 0) setMoving(false);
    }
  }, []);

  const loadAll = useCallback(async (r: SavedRouter) => {
    setError('');
    try {
      await withSession(r, async d => {
        setFeat(featuresOf(d));
        setFeatCache(r.id, {
          bands: !!d.getBandConfig, sms: !!d.listSms, ussd: !!d.ussd, reboot: !!d.reboot, devices: !!d.getDevices,
          usage: !!d.getUsage, network: !!d.getApnProfiles || !!d.getDns, antenna: !!d.getAntenna,
          cellular: !!d.getSignal, optic: !!d.getOptic, control: (d.id === 'zte-ng' || d.id === 'hgont') && !!d.getExtras, family: (!!d.blockDevice && !!d.getDevices) || !!d.setUrlBlocks,
        });
        rememberBands(r.id, !!d.getBandConfig);
        if (d.codePair) { const cp = d.codePair; cp.needed().then(n => setPair(n ? { title: cp.title, hint: cp.hint } : null)).catch(() => {}); } else setPair(null);
        setAuthPages(!!d.afterLoginPages?.().length && !d.settingsKnown);
        if (d.getUplink) d.getUplink().then(setUplink).catch(() => {});
        // استهلاك كل جهاز: كل فتحة للصفحة قراءة ← تقرير اليوم/الأسبوع أدق
        if (d.id === 'hwwifi') d.getDeviceUsage?.().then(x => recordDevUsage(r.id, x)).catch(() => {});
        if (d.getDsl) d.getDsl().then(setDsl).catch(() => {});
        // بعد القراءة الأساسية — طلب أو طلبين (الموديل والفيرموير) بنفس الجلسة
        if (!fullChecked.current) {
          fullChecked.current = true;
          setTimeout(() => { fullDumpNeeded(r, d).then(fp => setFullFp(fp)).catch(() => {}); }, 1500);
        }
        const [sig, use, dev, blk, net, trf, det, dp, lk] = await Promise.all([
          d.getSignal ? d.getSignal() : Promise.resolve(null),
          d.getUsage ? d.getUsage().catch(() => null) : Promise.resolve(null),
          d.getDevices ? d.getDevices().catch(() => [] as ConnectedDevice[]) : Promise.resolve([] as ConnectedDevice[]),
          d.getBlockedDevices ? d.getBlockedDevices().catch(() => [] as ConnectedDevice[]) : Promise.resolve([] as ConnectedDevice[]),
          d.getNetworkInfo ? d.getNetworkInfo().catch(() => null) : Promise.resolve(null),
          d.getTraffic ? d.getTraffic().catch(() => null) : Promise.resolve(null),
          d.getDeviceDetails ? d.getDeviceDetails().catch(() => null) : Promise.resolve(null),
          d.getDataPlan ? d.getDataPlan().catch(() => null) : Promise.resolve(null),
          d.getActiveLock ? d.getActiveLock().catch(() => null) : Promise.resolve(null),
        ]);
        if (d.getOptic) setOptic(await d.getOptic().catch(() => null));
        const blockedMacs = new Set(blk.map(b => b.mac));
        applySignal(sig);
        setUsage(use);
        recordUsage(r.id, use).catch(() => {});
        setDevices(dev.filter(x => !blockedMacs.has(x.mac)));
        setBlocked(blk);
        setOnline(net?.connected);
        setMode(net?.mode);
        setSim(net?.sim);
        setCanUnlock(!!d.unlockNetwork);
        setHas5g(net?.supports5g);
        setTraffic(trf);
        setPlan(dp);
        setLock(lk);
        setDetails(det ? { ...det, operator: det.operator || net?.operator } : net ? { operator: net.operator } : null);
        rememberOperator(r.id, det?.operator || net?.operator).catch(() => {});
      });
    } catch (e: any) {
      setError(e?.message ?? String(e));
    }
  }, [applySignal]);

  /** وقت «رجّع الإشارة» / الإنقاذ نوقف التحديث الدوري — كل طلب زيادة ممكن يقفل تسجيل الدخول */
  const paused = useRef(false);
  const poll = useCallback(async (r: SavedRouter) => {
    if (polling.current || paused.current) return;
    if (AppState.currentState !== 'active') return; // ما نستهلك بطارية/باقة والتطبيق بالخلفية
    polling.current = true;
    setSyncing(true);
    try {
      const [sig, trf, car, idl] = await withSession(r, async d => {
        const [s1, t1] = await Promise.all([
          d.getSignal ? d.getSignal() : Promise.resolve(null),
          d.getTraffic ? d.getTraffic().catch(() => null) : Promise.resolve(null),
        ]);
        if (d.getOptic) { const o = await d.getOptic().catch(() => null); if (o) setOptic(o); }
        // نواقل 5G (عشان «5G ×2») — بس لما يكون فيه 5G، ما نزيد طلبات على غيره
        const on5g = !!s1 && (s1.nrRsrp !== undefined || !!s1.nrBand);
        const c1 = on5g && d.getCarriers ? await d.getCarriers().catch(() => null) : on5g ? null : [];
        return [s1, t1, c1, d.idleCarriers?.() ?? []] as const;
      });
      if (car) { setNrCc(car.filter(c => c.tech === 'NR').length); setCarriers(car); setIdleCa(car.length ? idl.map(c => (c.tech === 'NR' ? 'n' : 'B') + c.band) : []); }
      applySignal(sig);
      setTraffic(trf);
      setError('');
      addSample(r.id, {
        rsrp: sig?.rsrp,
        sinr: sig?.sinr,
        band: sig?.band ? parseBands(sig.band).join(' + ') : undefined,
        down: trf?.downBytesPerSec,
        up: trf?.upBytesPerSec,
      });
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      polling.current = false;
      setSyncing(false);
    }
  }, [applySignal]);

  useFocusEffect(useCallback(() => {
    let alive = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    (async () => {
      const r0 = await getRouter(id);
      if (!alive) return;
      if (!r0) { setError('الراوتر غير موجود'); setLoading(false); return; }
      const r = await upgradeUnknown(r0);
      if (!alive) return;
      setInfo(r);
      await loadAll(r);
      if (!alive) return;
      setLoading(false);
      timer = setInterval(() => poll(r), 5000);
    })();
    return () => { alive = false; if (timer) clearInterval(timer); };
  }, [id, loadAll, poll]));

  const onRefresh = async () => {
    if (!info) return;
    setBusy(true);
    await loadAll(info);
    setBusy(false);
  };

  const toggleAdvanced = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setAdvanced(v => !v);
  };


  const onReboot = () => {
    if (!info) return;
    Alert.alert(
      'إعادة تشغيل الراوتر',
      'سيُقطع الاتصال مؤقتاً أثناء إعادة التشغيل — دقيقتين تقريباً حتى يرجع الإنترنت.\n\nكل الأجهزة المتصلة بالواي فاي بينقطع عنها النت خلال هالفترة.',
      [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'إعادة تشغيل', style: 'destructive', onPress: async () => {
          setBusy(true);
          try {
            await routerWrite(info, d => (d.reboot ? d.reboot() : Promise.resolve()), { label: 'إعادة تشغيل' });
            dropSession(info.id);
            Alert.alert('تم', 'الراوتر يعيد التشغيل الحين');
            router.back();
          } catch (e: any) {
            setError(e?.message ?? String(e));
          } finally {
            setBusy(false);
          }
        },
      },
      ],
    );
  };

  const onBlock = (dev: ConnectedDevice) => {
    if (!info) return;
    if (!feat.block) { Alert.alert('غير مدعوم', 'حظر الأجهزة غير مدعوم لهذا الراوتر'); return; }
    Alert.alert('حظر الجهاز', `تبي تحظر "${dev.name || dev.mac}"؟\nتنبيه: إذا حظرت جوالك نفسه بينقطع اتصالك بالراوتر.`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حظر', style: 'destructive', onPress: async () => {
          setBusy(true);
          try {
            await withSession(info, d => d.blockDevice!(dev.mac, true, dev.name), false);
            await loadAll(info);
          } catch (e: any) {
            Alert.alert('ما تم الحظر', e?.message ?? String(e));
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  const onUnblock = async (dev: ConnectedDevice) => {
    if (!info) return;
    setBusy(true);
    try {
      await withSession(info, d => d.blockDevice!(dev.mac, false), false);
      await loadAll(info);
    } catch (e: any) {
      Alert.alert('خطأ', e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  const onClearLock = () => {
    if (!info) return;
    Alert.alert('رجوع للتلقائي', 'بنشيل قفل التردد والبرج، ونخلي الراوتر يختار بنفسه. الإنترنت بينقطع لحظات.', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'ارجع', onPress: async () => {
          setBusy(true);
          try {
            await routerWrite(info, async d => {
              if (d.unlockCell) await d.unlockCell();
              if (d.setBand) await d.setBand([], []);
            }, { label: 'رجوع للتلقائي' });
            await loadAll(info);
          } catch (e: any) {
            Alert.alert('ما تم', e?.message ?? String(e));
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  // إنقاذ: الراوتر علق بدون خدمة بعد تثبيت برج/تردد — نرجّع إعداداته الأصلية بدون إعادة ضبط مصنع
  const [rescueStep, setRescueStep] = useState('');
  /** بلا شبكة: نفك كل التثبيتات ويلقط أقوى برج (ولو ما رجع: الإعدادات الأصلية/إعادة تشغيل) */
  const onFree = () => {
    if (!info) return;
    Alert.alert('رجّع الإشارة', `بنفك تثبيت الأبراج والترددات ونخلي الراوتر يلقط أقوى برج بنفسه. ${canRescue(info) ? 'إعدادك الحالي ينحفظ وتقدر ترجّعه من هنا.' : 'لو ما رجعت، نعيد تشغيله.'}\n\nاسم الواي فاي وكلمة المرور ما يتغيرون.`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'رجّعها', onPress: async () => {
          setBusy(true);
          paused.current = true;
          setRescueStep('نبدأ...');
          let back = false;
          try { back = await freeRelease(info, st => setRescueStep(st)); } catch {}
          paused.current = false;
          setRescueStep('');
          setBusy(false);
          await loadAll(info).catch(() => {});
          Alert.alert(
            back ? '✅ رجعت الإشارة' : 'ما رجعت الشبكة للحين',
            back
              ? 'فكّينا التثبيتات والراوتر لقط أقوى برج. تقدر الحين تجرّب الأبراج والترددات براحتك.'
              : `فكّينا التثبيتات بس الشبكة ما رجعت. انتظر دقيقة، وتأكد من الشريحة والتغطية.${canRescue(info) ? '\n\nلو بقت بدون خدمة: «رجّع الإعدادات الأصلية» يرجّع الإعدادات الأصلية ويعيد التشغيل.' : ''}`,
          );
        },
      },
    ]);
  };
  // الإعداد اللي كان قبل «فك كل التثبيتات» (محفوظ) — نعرضه عشان يرجّعه بضغطة
  const [relSnap, setRelSnap] = useState<LockSnapshot | null>(null);
  useEffect(() => {
    if (!info) return;
    getReleaseSnap(info.id).then(s => setRelSnap(s && s.driver === info.driverId ? s : null)).catch(() => {});
  }, [info, rescueStep]);
  const onRestoreSaved = () => {
    if (!info || !relSnap) return;
    Alert.alert('رجّع إعدادك السابق', `بنرجّع الراوتر على الإعداد اللي كان قبل فك التثبيتات:\n${relSnap.summary}\n\nونتأكد منه من الراوتر نفسه. ممكن النت ينقطع دقيقة${info.driverId === 'zte' || info.driverId === 'zte-ng' ? ' (وZTE ممكن يعيد التشغيل)' : ''}.`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'رجّعه', onPress: async () => {
          setBusy(true);
          paused.current = true;
          setRescueStep('نبدأ...');
          try {
            const r = await restoreSavedSettings(info, st => setRescueStep(st));
            Alert.alert(
              r.exact ? (r.online ? '✅ رجع إعدادك' : 'رجع إعدادك — بس النت ما رجع للحين') : '⚠️ رجع جزء من إعدادك',
              r.exact
                ? (r.online
                  ? 'رجّعنا إعدادك السابق وتأكدنا منه من الراوتر، والنت شغال.'
                  : 'رجّعنا إعدادك السابق وتأكدنا منه، بس الراوتر ما اتصل عليه. لو بقى بدون نت اضغط «رجّع الإشارة».')
                : `هذي ما رجعت كما كانت: ${(r.items ?? []).join('، ')}.`,
            );
          } catch (e: any) {
            Alert.alert('ما تم', e?.message ?? String(e));
          } finally {
            paused.current = false;
            setRescueStep('');
            setBusy(false);
            await loadAll(info).catch(() => {});
          }
        },
      },
    ]);
  };
  const onForgetSaved = () => {
    if (!info) return;
    clearReleaseSnap(info.id).then(() => setRelSnap(null)).catch(() => {});
  };
  const onRescue = () => {
    if (!info) return;
    Alert.alert(
      'رجّع الإعدادات الأصلية',
      'بنفك كل التثبيتات (الأبراج، الترددات، وضع الشبكة) ونرجّع الراوتر لإعداداته الأصلية ونعيد تشغيله — بدون إعادة ضبط مصنع.\n\nاسم الواي فاي وكلمة المرور ما يتغيرون. النت بينقطع دقيقتين تقريباً.',
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'رجّعها', onPress: async () => {
            setBusy(true);
            paused.current = true;
            setRescueStep('نبدأ...');
            try {
              const back = await rescueRouter(info, st => setRescueStep(st));
              setError('');
              await loadAll(info).catch(() => {});
              Alert.alert(
                back ? '✅ رجع الراوتر' : 'خلصنا — بس ما رجعت الخدمة للحين',
                back
                  ? 'فكّينا كل التثبيتات ورجّعنا الإعدادات الأصلية، والراوتر متصل الحين.'
                  : 'رجّعنا الإعدادات الأصلية والراوتر أعاد التشغيل، بس الشبكة ما رجعت للحين. انتظر دقيقة وتأكد من الشريحة والتغطية. لو بقي «No Service» جرّب تطفيه وتشغّله من الزر.',
              );
            } catch (e: any) {
              Alert.alert('ما قدرنا نوصل للراوتر', `${e?.message ?? String(e)}\n\nتأكد إن جوالك متصل بواي فاي الراوتر نفسه وجرّب مرة ثانية.`);
            } finally {
              paused.current = false;
              setRescueStep('');
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  const onEnableAuto = () => {
    if (!info) return;
    Alert.alert('تفعيل الوضع التلقائي', 'بنخلي الراوتر يختار بين 4G و5G بنفسه. الإنترنت بينقطع لحظات.', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'فعّل', onPress: async () => {
          setBusy(true);
          try {
            await routerWrite(info, d => d.setNetworkMode!('00'), { label: 'الوضع التلقائي' });
            await loadAll(info);
          } catch (e: any) {
            Alert.alert('ما تم', e?.message ?? String(e));
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  const onSetPlan = (gb: number) => {
    if (!info) return;
    const bytes = gb * 1e9;
    Alert.alert(
      gb === 0 ? 'إلغاء حد الباقة' : `ضبط الباقة على ${gb >= 1000 ? '1 تيرا' : gb + ' جيجا'}`,
      gb === 0
        ? 'بنشيل الحد، والتطبيق بيعرض الاستهلاك بدون نسبة.'
        : 'بيتحفظ في الراوتر نفسه، فيشتغل حتى لو فتحت التطبيق من جوال ثاني.',
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'حفظ', onPress: async () => {
            setBusy(true);
            try {
              await withSession(info, d => d.setDataPlan!({
                startDay: plan?.startDay ?? 1,
                limitBytes: bytes,
                monthThreshold: plan?.monthThreshold ?? 90,
              }), false);
              await loadAll(info);
            } catch (e: any) {
              Alert.alert('ما انحفظ', e?.message ?? String(e));
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  const onLimit = () => {
    Alert.alert('قريباً', 'تحديد السرعة غير مدعوم لهذا الراوتر حالياً');
    // هواوي: نرسل كود صفحة «إدارة الأجهزة» من راوترك مرة وحدة — نتأكد هل فيها تحديد سرعة (قراءة بس)
    if (info) sendPageChunkOnce(info, 'devicemanagement', 'تحديد السرعة').catch(() => {});
  };

  const onDelete = () => {
    if (!info) return;
    Alert.alert('حذف الراوتر', `تبي تحذف "${info.name}" من التطبيق؟`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حذف', style: 'destructive', onPress: async () => {
          dropSession(info.id);
          await deleteRouter(info.id);
          router.back();
        },
      },
    ]);
  };

  const bands = parseBands(signal?.band);
  const hasNr = !!signal && (signal.nrRsrp !== undefined || !!signal.nrBand);
  const nrList = parseNrBands(signal?.nrBand);
  const allBands = [...new Set([...bands, ...nrList])];
  // نفس مربعات «الأساسي والثانوي» (النواقل لو انقرت، وإلا من الإشارة)
  const liveChips = signal ? bandChips(carriers, signal) : [];
  // الدمج وقت التحميل (caWake) — نعرضه بألوانه لو الأساسي نفسه والحين ناقل واحد بس
  const wokeChips = wokeRaw && Date.now() - wokeRaw.at < 10 * 60_000 ? bandChips(wokeRaw.carriers, wokeRaw.signal) : [];
  const useWoke = wokeChips.length > liveChips.length && (!liveChips[0] || wokeChips[0]?.label === liveChips[0].label);
  // بعض الأجهزة تدمج نواقل بدون ما تكشف أرقام باندات النواقل الثانوية —
  // نعتمد عدد النواقل (caCount) كبديل عشان مؤشر الدمج يطلع صح
  const caCount = Math.max(allBands.length, liveChips.length, useWoke ? wokeChips.length : 0, signal?.caCount ?? 0);
  const caBw = signal?.caBandwidthMhz;
  // الدمج يشتغل وقت التحميل بس: لو شفناه خلال آخر ساعتين على نفس الأساسي، نقول «جاهز» بدل «تردد واحد»
  const caRecent = !!lastCa && Date.now() - lastCa.at < 2 * 3600_000 && (!bands[0] || lastCa.bands.includes(bands[0]));
  const caIdle = caCount <= 1 && caRecent;
  // الدمج الحالي أقل من آخر دمج شفناه (مثلاً 4 قنوات وقت التحميل ← 2 بعده): نوضّح إنه يرجع وقت التحميل
  const caShrunk = caCount > 1 && caRecent && !!lastCa && lastCa.n > caCount;
  // خانة الترددات بألوان الأساسي والثانوي: الدمج وقت التحميل لو قريناه، وإلا آخر دمج شفناه، وإلا الحالي
  // (حسن ٩ نوفمبر: البانر «مثبّت على B1+B3+B20» والخانة B3 بس — «لا تخليه باهت»)
  const lastChips = !useWoke && caIdle && lastCa && liveChips[0]
    ? bandChips(null, {
      band: [liveChips[0].label, ...lastCa.bands].filter(x => /^B/i.test(x)).join('+'),
      nrBand: lastCa.bands.filter(x => /^n/i.test(x)).join('+'),
    })
    : [];
  const heroChips = useWoke ? wokeChips : lastChips.length > liveChips.length ? lastChips : withIdle(liveChips, idleCa);
  const chipsNote = useWoke ? 'الدمج وقت التحميل' : lastChips.length > liveChips.length ? 'آخر دمج (وقت التحميل)' : '';
  // ناقل واحد والراوتر مثبّت على أكثر (أو دمج قبل) ← نقرأ الدمج بتحميل قصير بالخلفية
  const wantWake = !!info && !!signal && liveChips.length <= 1 && !useWoke
    && ((lock?.bands.length ?? 0) + (lock?.nrBands?.length ?? 0) > 1 || caRecent);
  useEffect(() => {
    if (!wantWake || !info) return;
    const t = setTimeout(() => { wakeCa(info).catch(() => {}); }, 2500);
    return () => clearTimeout(t);
  }, [wantWake, info]);
  // نفس قراءة «اتصالك» في الرئيسية (utils/signal connReading)
  const primary = connReading(signal) ?? { rsrp: undefined, sinr: undefined };
  const level = overallLevel(signal ? primary : null);
  const nrIdle = !hasNr && !!signal?.nrAvailable;
  const netLabel = hasNr
    ? (bands.length ? '5G NSA' : '5G')
    : (bands.length > 1 ? '4G+' : signal?.network ?? '4G LTE') + (nrIdle ? ' · 5G متاح' : '');
  // «منقطع» بس لو ما فيه قراءة برج — بعض الرواترات تقول disconnected والأبراج شغالة
  const disconnected = online === false && signal?.rsrp === undefined && signal?.nrRsrp === undefined;
  // الأبراج طايحة (خدمة محدودة/لا خدمة) — نعرض زر «رجّع الإشارة» الأحمر بدل النصيحة
  const noService = feat.cellular && !error && isNoService(signal, online, mode);
  // ويدجت الشاشة الرئيسية (بناء ١.١.٣): آخر قراءة — النسخ القديمة ما يصير فيها شي
  useEffect(() => {
    if (info && signal && info.driverId !== 'demo') pushWidget(signal, { id: info.id, name: info.name, carrier: details?.operator, carriers, connected: !noService });
  }, [signal, info, details?.operator, carriers, noService]);
  // الراوتر متصل بس ما عطانا أي قراءة إشارة ← نقولها بدل «0 من 100 · غير معروف · تردد واحد»
  const noReading = !!signal && !noService && !disconnected && !liveChips.length && signal.rsrp === undefined && signal.nrRsrp === undefined && signal.sinr === undefined && signal.rssi === undefined;
  const showCards = !noService && techRows(signal).some(r => r.rsrp !== undefined);
  // التنبيه يطلع بس لراوتر يدعم 5G ومقفول على 4G — راوتر 4G فقط ما نزعجه
  const fourGOnly = mode === '03' && has5g !== false;

  // ═══ «رتّب صفحتي»: البطاقات اللي يدعمها هالراوتر، وكل بطاقة بلون العضو لو اختار ═══
  const familyOn = !!info && (!!feat.family || FAMILY_DRIVERS.includes(info.driverId));
  // ميزات ضافها العضو من «كل المزايا» — نفس شروط ظهورها هناك
  const rebootRef = useRef(onReboot); rebootRef.current = onReboot;
  const featItems = useMemo(() => new Map(!info ? [] : buildFeatureGroups(info, { ...feat, usage: hasUsage, quick: assistantOn },
    p => () => router.push(p as Href), () => rebootRef.current()).flatMap(g => g.items).map(i => [i.key, i] as const)), [info, feat, hasUsage, assistantOn]);
  const haveCards = useMemo<CardId[]>(() => CARDS.map(c => c.id).filter(c => {
    switch (c) {
      case 'combo': return feat.bands;
      case 'autopilot': return feat.cellular && feat.bands;
      case 'family': return feat.cellular && familyOn;
      case 'quick': return feat.cellular && !familyOn && assistantOn;
      case 'best': case 'ports': case 'esim': case 'hunt': case 'towers': case 'finder': return feat.cellular;
      case 'usage': return !!usage;
      default: return true;
    }
  }), [feat.bands, feat.cellular, familyOn, assistantOn, usage]);
  const titled = sameOrder(layout);
  /** «العائلة/الأوامر السريعة» ممكن تكون بطاقة أصلية هنا ← ما نكررها */
  const canShow = (c: CardId) => !layout.hidden.includes(c) && (isFeat(c) ? featItems.has(featKey(c)) && !haveCards.includes(featKey(c) as CardId) : haveCards.includes(c));
  const homeCard = (c: CardId, r: SavedRouter): ReactNode => {
    const tint = layout.colors[c];
    if (isFeat(c)) {
      const it = featItems.get(featKey(c));
      return it ? <ToolTile key={c} wide icon={it.icon} color={tint ?? it.color} title={it.title} onPress={it.onPress} /> : null;
    }
    const go = (path: string) => () => router.push(`/${path}/${r.id}` as Href);
    switch (c) {
      case 'combo': return <ComboCard r={r} tint={tint} />;
      case 'best': return <BestLocksEntry r={r} onApplied={() => loadAll(r)} tint={tint} />;
      case 'modems': return <ModemsCard r={r} tint={tint} />;
      case 'temp': return <TempCard r={r} tint={tint} />;
      case 'ports': return <AntennaPortsCard r={r} tint={tint} />;
      case 'esim': return <EsimCard r={r} model={details?.model} tint={tint} />;
      case 'autopilot': return <ToolTile key={c} wide icon="spark" color={tint ?? tFg('#7c5cff')} title="الضبط الشامل" sub="تردد · برج · قناة" onPress={go('autopilot')} />;
      case 'family': return <ToolTile key={c} wide icon="clock" color={tint ?? tFg('#db2777')} title="العائلة" sub="وقت النت والحجب" onPress={go('family')} />;
      case 'quick': return <ToolTile key={c} wide icon="mic" color={tint ?? tFg('#0e7d93')} title="الأوامر السريعة" sub="بالصوت أو بالأزرار" onPress={go('assistant')} />;
      case 'hunt': return <ToolTile key={c} wide icon="aim" color={tint ?? tFg('#2f6bff')} title="صيد الإشارة" sub="البوصلة تدلك على أقوى اتجاه" onPress={go('hunt')} />;
      case 'towers': return <ToolTile key={c} wide icon="tower" color={tint ?? tFg('#12b76a')} title="الأبراج" sub="النواقل والدمج" onPress={go('towers')} />;
      case 'finder': return <ToolTile key={c} wide icon="spark" color={tint ?? tFg('#f97316')} title="أفضل إعداد" sub="سرعة · ألعاب · ثبات" onPress={go('finder')} />;
      case 'games': return <ToolTile key={c} wide icon="game" color={tint ?? tFg('#ec4899')} title="مُحسّن الألعاب" sub="أقل بنق للعبتك" onPress={go('ping')} />;
      // اقتراح عضو ٢٢ نوفمبر: «باقتي» انتقلت لكل المزايا — هنا الاستهلاك بس (لو فيه باقة)
      case 'usage': return <PlanUsageStrip routerId={r.id} refresh={usage} tint={tint} />;
      // «كل المزايا» (١٦ نوفمبر — طلب حسن): باقي الأدوات بأيقونات في صفحة لحالها
      case 'all': return <AllFeaturesCard items={allSummary.items} sub={allSummary.sub} tint={tint} onPress={go('features')} />;
    }
  };

  // ═══ تصميم القراءة: الجديد (NeoReading) أو القديم — زر التبديل جنب «رتّب صفحتي» ═══
  /** راوتر ألياف (مو واي فاي ولا مودم DSL) ← لوحة الضوء (NeoFiber) */
  const isFiber = !feat.cellular && (feat.optic || info?.driverId === 'ztont');
  const design = useReadingDesign(isFiber);
  const neoFiber = design === 'neo' && !loading && !!info && isFiber;
  const neo = design === 'neo' && !loading && !!info && feat.cellular;
  const { width: winW } = useWindowDimensions();
  const pageScroll = useRef<RNScrollView>(null);
  const panelH = useRef(0);
  /** شريط الجوال فوق اللوحة الكحلية ← أيقوناته بيضاء، وأول ما ننزل عنها ترجع */
  const [overPanel, setOverPanel] = useState(true);
  const [focused, setFocused] = useState(true);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  const lockInfo = !loading && lock && (lock.bands.length > 0 || (lock.nrBands?.length ?? 0) > 0 || lock.pci) ? {
    text: lock.pci ? `مثبّت على برج PCI ${lock.pci}` : `مثبّت على ${[...lock.bands.map(b => 'B' + b), ...(lock.nrBands ?? []).map(b => 'n' + b)].join(' + ')}`,
    note: lock.pci
              ? 'لو ضعفت الإشارة رجّع للتلقائي'
              : (lock.nrBands?.length ?? 0) > 0 && !hasNr
                ? `5G (${(lock.nrBands ?? []).map(b => 'n' + b).join('+')}) ما شبك عليه الراوتر الحين`
                : lock.bands.length === 1 && !(lock.nrBands?.length)
                  ? 'تردد واحد يحد السرعة'
                  : caIdle ? 'الدمج يرجع وقت التحميل' : undefined,
  } : null;
  const noNetBanner = !loading && noNet && !noService && (
          <View style={[s.warnBanner, { backgroundColor: tBg('#e5484d14'), borderColor: tBd('#e5484d55') }]}>
            {lock && (lock.bands.length > 0 || !!lock.pci) ? (
              <Pressable style={[s.warnBtn, { backgroundColor: '#e5484d' }, busy && { opacity: 0.5 }]} onPress={onClearLock} disabled={busy}>
                <Text style={s.warnBtnText}>رجوع للتلقائي</Text>
              </Pressable>
            ) : feat.reboot ? (
              <Pressable style={[s.warnBtn, { backgroundColor: '#e5484d' }, busy && { opacity: 0.5 }]} onPress={onReboot} disabled={busy}>
                <Text style={s.warnBtnText}>أعد التشغيل</Text>
              </Pressable>
            ) : null}
            <Text style={s.warnText}>
              ⚠️ الإشارة موجودة لكن ما فيه إنترنت{'\n'}
              <Text style={{ fontWeight: '500', fontSize: 12 }}>
                {lock && (lock.bands.length > 0 || !!lock.pci)
                  ? 'غالباً من التثبيت — رجّع للتلقائي. ولو ما رجع: أعد تشغيل الراوتر أو شيّك على الباقة'
                  : 'غالباً الباقة خلصت أو جلسة البيانات علقت — أعد تشغيل الراوتر، ولو ما رجع شيّك على الباقة'}
              </Text>
            </Text>
          </View>
        );
  const fourGBanner = !loading && fourGOnly && (
          <View style={s.warnBanner}>
            <Pressable
              style={[s.warnBtn, busy && { opacity: 0.5 }]}
              onPress={onEnableAuto}
              disabled={busy}
            >
              <Text style={s.warnBtnText}>فعّل التلقائي</Text>
            </Pressable>
            <Text style={s.warnText}>
              الراوتر مضبوط على 4G فقط — ما بيلتقط 5G وهو كذا
            </Text>
          </View>
        );

  return (
    <LinearGradient
      colors={error || disconnected ? [C.dangerTop, C.dangerBottom] : PAGE_BG[noService ? 'poor' : level].map(tBg) as [string, string, string]}
      style={{ flex: 1 }}
    >
      <Stack.Screen options={{ title: tr(info?.name ?? 'الراوتر') }} />

      {(neo || neoFiber) && focused && overPanel && <StatusBar style="light" />}
      <ScrollView
        ref={pageScroll as any} scrollEventThrottle={64}
        onScroll={e => { const o = e.nativeEvent.contentOffset.y < panelH.current - insets.top; if (o !== overPanel) setOverPanel(o); }}
        contentContainerStyle={[s.page, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 110 }]}
        refreshControl={<RefreshControl refreshing={busy} onRefresh={onRefresh} tintColor={C.blue} colors={[C.blue]} />}
      >
        {neo && info && (
          <View style={{ marginHorizontal: -13, marginTop: -(insets.top + 8) }} onLayout={e => { panelH.current = e.nativeEvent.layout.height; }}>
            <NeoReading
              topInset={insets.top} width={winW} name={info.name} art={routerArtKind(info.driverId)}
              ok={!noService && !disconnected && !noNet}
              statusText={disconnected ? 'منقطع' : noService ? 'بلا شبكة' : noNet ? 'بدون إنترنت' : 'متصل'}
              statusColor={noNet && !noService && !disconnected ? '#ffb020' : '#ff6b78'}
              badge={<OperatorBadge name={details?.operator} small />}
              onSettings={() => router.push(`/add-router?id=${info.id}` as Href)}
              onBack={() => (router.canGoBack() ? router.back() : router.replace('/' as Href))}
              lock={lockInfo && { ...lockInfo, busy, onAuto: onClearLock }}
              alerts={noNetBanner || fourGBanner ? <>{noNetBanner}{fourGBanner}</> : null}
              signal={signal ?? null}
              state={showCards ? null : disconnected ? { title: 'الراوتر غير متصل' }
                : noService ? { title: 'الراوتر بلا شبكة', sub: sim ? 'المشكلة في الشريحة — شوف التفاصيل تحت' : 'الأبراج طايحة — اضغط «رجّع الإشارة» تحت' }
                : { title: 'الراوتر متصل، بس ما عطانا قراءة الإشارة' }}
              pending={showCards && !hasNr && ((lock?.nrBands?.length ?? 0) > 0 || nrIdle) ? {
                title: `5G${lock?.nrBands?.length ? ` · ${lock.nrBands.map(b => 'n' + b).join('+')}` : ''} — ما شبك الحين`,
                sub: nrIdle ? 'البرج فيه 5G — الراوتر يشبك عليه وقت التحميل'
                  : 'الراوتر ما يقرأ 5G الحين. شغّل اختبار السرعة؛ لو ما ظهر، البرج غالباً ما يعطيك 5G مع هالتثبيت — رجّع 5G للتلقائي',
              } : null}
              level={level} levelLabel={LEVEL_LABEL[level]}
              ca={{
                on: caCount > 1 || nrCc >= 2, linked: caCount > 1 && nrCc < 2,
                text: nrCc >= 2 ? '⚡ 5G ×2' : caCount === 2 ? 'ترددين' : caCount > 1 ? `${caCount} ترددات` : caIdle ? '💤 جاهز' : 'تردد واحد',
                sub: nrCc >= 2 ? 'دمج 5G مزدوج' : caCount > 1 && caShrunk && lastCa ? `وقت التحميل ${lastCa.n}` : caCount > 1 && caBw ? `${caBw}MHz` : undefined,
              }}
              chips={heroChips.length ? <BandChips chips={heroChips} max={5} center neo /> : <Text style={{ color: '#fff' }}>—</Text>}
              chipsSub={chipsNote || undefined}
              share={<ShareReadingButton signal={signal} carrier={details?.operator} neo />}
              extra={[
                ...(traffic ? [{ icon: 'speed' as const, label: 'السرعة الحين', value: `\u2066↓${fmtRate(traffic.downBytesPerSec)} ↑${fmtRate(traffic.upBytesPerSec)}\u2069` }] : []),
                ...(traffic && traffic.connectedSecs > 0 ? [{ icon: 'clock' as const, label: 'متصل منذ', value: fmtDuration(traffic.connectedSecs) }] : []),
                ...(details?.wanIp ? [{ icon: 'globe' as const, label: 'الآي بي', value: details.wanIp }] : []),
              ]}
              onDetails={() => router.push(`/details/${info.id}` as Href)} onTowers={() => router.push(`/towers/${info.id}` as Href)}
              onSpeed={() => router.push(`/speed/${info.id}` as Href)} onGames={() => router.push(`/ping/${info.id}` as Href)}
              onTop={() => pageScroll.current?.scrollTo({ y: 0, animated: true })}
            />
          </View>
        )}

        {neoFiber && info && (
          <View style={{ marginHorizontal: -13, marginTop: -(insets.top + 8) }} onLayout={e => { panelH.current = e.nativeEvent.layout.height; }}>
            <NeoFiber
              topInset={insets.top} width={winW} art={routerArtKind(info.driverId)}
              name={details?.model && !/^hgont-|^ztont-/.test(details.model) ? details.model : info.name}
              ok={online !== false} optic={optic} supported={feat.optic} hist={fiberHist} updatedAt={fiberAt}
              onSettings={() => router.push(`/add-router?id=${info.id}` as Href)}
              onBack={() => (router.canGoBack() ? router.back() : router.replace('/' as Href))}
              onStatus={() => router.push(`/fiber/${info.id}` as Href)} onSpeed={() => router.push(`/speed/${info.id}` as Href)}
              onBoost={() => router.push(`/wifiboost/${info.id}` as Href)}
              onRooms={() => router.push(`/rooms/${info.id}` as Href)} onTop={() => pageScroll.current?.scrollTo({ y: 0, animated: true })}
            />
          </View>
        )}

        {/* بدون الشريط العلوي: لو الترويسة ما طلعت (تحميل/فايبر) زر رجوع لحاله */}
        {!neoFiber && !(!loading && info && feat.cellular) && (
          <View style={{ alignSelf: 'flex-start' }}>
            <BackBtn onPress={() => (router.canGoBack() ? router.back() : router.replace('/' as Href))} />
          </View>
        )}
        {info?.driverId === 'demo' && (
          <View style={s.demoBar}>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}>
              <Text style={{ fontSize: 18 }}>🧪</Text>
              <View style={{ flex: 1 }}>
                <Text style={s.demoTitle}>هذا راوتر تجريبي — مو جهازك</Text>
                <Text style={s.demoSub}>القراءات والأبراج وهمية عشان تشوف المزايا. عشان تشوف راوترك الحقيقي أضفه من هنا</Text>
              </View>
            </View>
            <Pressable style={s.demoBtn} onPress={() => router.replace('/add-router' as Href)}>
              <Text style={s.demoBtnTxt}>أضف راوترك الحقيقي</Text>
            </Pressable>
          </View>
        )}

        {info?.driverId === 'unknown' && (
          <View style={s.demoBar}>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}>
              <Text style={{ fontSize: 18 }}>🔎</Text>
              <View style={{ flex: 1 }}>
                <Text style={s.demoTitle}>وصلنا لراوترك بس ما نعرف نقرأه للحين</Text>
                <Text style={s.demoSub}>الأرقام تحت مو قراءة حقيقية (صفر = ما نعرف، مو إشارتك). أرسل ملفات راوترك ونضيف دعمه</Text>
              </View>
            </View>
            <Pressable style={s.demoBtn} onPress={() => router.push('/newdevice' as Href)}>
              <Text style={s.demoBtnTxt}>أرسل ملفات راوتري</Text>
            </Pressable>
          </View>
        )}

        {loading && (
          <View style={s.center}>
            <ActivityIndicator size="large" color={C.blue} />
            <Text style={s.muted}>نتصل بالراوتر...</Text>
          </View>
        )}

        {!!error && (
          <View style={s.errorCard}>
            <Text style={s.errorText}>{error}</Text>
            <Pressable style={s.retryBtn} onPress={onRefresh} disabled={busy}>
              <Text style={s.retryText}>إعادة المحاولة</Text>
            </Pressable>
          </View>
        )}

        {!loading && !!error && !rescueStep && canRescue(info) && (
          <View style={s.rescueCard}>
            <Text style={s.rescueTitle}>الراوتر بدون خدمة؟</Text>
            <Text style={s.rescueText}>
              لو ثبّت برج أو تردد وانقطع النت، نرجّع الراوتر لإعداداته الأصلية — بدون إعادة ضبط مصنع.
            </Text>
            {rescueStep ? (
              <View style={s.rescueBusy}>
                <ActivityIndicator color={C.red} />
                <Text style={s.rescueText}>{rescueStep}</Text>
              </View>
            ) : (
              <Pressable style={[s.rescueBtn, busy && { opacity: 0.5 }]} onPress={onRescue} disabled={busy}>
                <Text style={s.rescueBtnText}>رجّع الإعدادات الأصلية</Text>
              </Pressable>
            )}
          </View>
        )}

        {!loading && !!relSnap && (
          <View style={[s.rescueCard, { borderColor: C.blue }]}>
            <Text style={[s.rescueTitle, { color: C.blue }]}>إعدادك قبل فك التثبيتات محفوظ</Text>
            <Text style={s.rescueText}>{relSnap.summary}</Text>
            {rescueStep ? (
              <View style={s.rescueBusy}>
                <ActivityIndicator color={C.blue} />
                <Text style={s.rescueText}>{rescueStep}</Text>
              </View>
            ) : (
              <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
                <Pressable
                  style={[s.rescueBtn, { flex: 1, backgroundColor: C.blue }, busy && { opacity: 0.5 }]}
                  onPress={onRestoreSaved} disabled={busy}
                  accessibilityRole="button" accessibilityLabel="رجّع إعدادي السابق"
                >
                  <Text style={s.rescueBtnText}>رجّع إعدادي السابق</Text>
                </Pressable>
                <Pressable
                  style={[s.rescueBtn, { backgroundColor: C.rowBg, paddingHorizontal: 14 }, busy && { opacity: 0.5 }]}
                  onPress={onForgetSaved} disabled={busy}
                  accessibilityRole="button" accessibilityLabel="تجاهل الإعداد المحفوظ"
                >
                  <Text style={[s.rescueBtnText, { color: C.sub }]}>تجاهل</Text>
                </Pressable>
              </View>
            )}
          </View>
        )}

        {/* ترويسة الراوتر (تصميم حسن ٢٢ نوفمبر) — الفايبر له كرت هوية في FiberHero */}
        {!neo && !loading && info && feat.cellular && (
          <RouterHead
            name={info.name}
            ok={!noService && !disconnected}
            statusText={disconnected ? 'منقطع' : noService ? 'بلا شبكة' : 'متصل'}
            statusColor={noService || disconnected ? '#e5484d' : '#16a34a'}
            art={routerArtKind(info.driverId)}
            onSettings={() => router.push(`/add-router?id=${info.id}` as Href)}
            onBack={() => (router.canGoBack() ? router.back() : router.replace('/' as Href))}
            extra={<OperatorBadge name={details?.operator} small />}
          />
        )}

        {!neo && noNetBanner}

        {!neo && lockInfo && (
          // شريط التثبيت (تصميم حسن ٢٢ نوفمبر). ٢ نوفمبر: نقول اللي نشوفه فعلاً — ما نوعد بـ 5G وهو ما ظهر
          <LockBar
            onAuto={onClearLock} busy={busy} text={lockInfo.text} note={lockInfo.note}
          />
        )}

        {!neo && fourGBanner}

        {!loading && info && !feat.cellular && (
          // فايبر/كابل (ما فيه إشارة جوال): صفحة الفايبر (تصميم حسن ١٥ نوفمبر) بدل عداد الإشارة والبرج والترددات
          <FiberHero bare={neoFiber}
            routerId={info.id} name={details?.model && !/^hgont-|^ztont-|^ztlua-/.test(details.model) ? details.model : info.name}
            mode={mode} online={online ?? null} optic={optic} opticSupported={feat.optic}
            devices={feat.devices ? devices.length : undefined} updatedAt={fiberAt} hist={fiberHist}
            onAdvisor={() => router.push(`/fiber/${info.id}` as Href)}
            onSpeed={() => router.push(`/speed/${info.id}` as Href)}
            onDevices={feat.devices ? () => router.push(`/device/${info.id}` as Href) : undefined}
            onWifiCh={feat.wifiCh ? () => router.push(`/wifich/${info.id}` as Href) : undefined}
            wifiOnly={info.driverId === 'hwwifi' || info.driverId === 'tplink-mr' || info.driverId === 'tplink-su' || info.driverId === 'ztlua'}
            uplink={dsl ? <DslCard dsl={dsl} /> : uplink ? <UplinkCard selfId={info.id} uplink={uplink} /> : undefined}
          />
        )}

        {!neo && !loading && info && feat.cellular && (
          <LinearGradient colors={HERO_BG[noService ? 'poor' : level]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[s.heroX, showCards && s.heroCards]}>
            {showCards
              ? <>
                <TechCards signal={signal} onDetails={() => router.push(`/details/${info.id}` as Href)} />
                <ShareReadingButton signal={signal} carrier={details?.operator} />
                {/* 5G مثبّت (أو الراوتر يقول متاح) بس ما فيه قراءات 5G ← نبيّنه بدل ما يختفي ونخلي البانر فوق يناقضه */}
                {!hasNr && ((lock?.nrBands?.length ?? 0) > 0 || nrIdle) && (
                  <View style={s.nrPending}>
                    <Text style={s.nrPendingTitle}>5G{lock?.nrBands?.length ? ` · ${lock.nrBands.map(b => 'n' + b).join('+')}` : ''} — ما شبك الحين</Text>
                    <Text style={s.nrPendingSub}>
                      {nrIdle
                        ? 'البرج فيه 5G — الراوتر يشبك عليه وقت التحميل'
                        : 'الراوتر ما يقرأ 5G الحين. شغّل اختبار السرعة؛ لو ما ظهر، البرج غالباً ما يعطيك 5G مع هالتثبيت — رجّع 5G للتلقائي'}
                    </Text>
                  </View>
                )}
              </>
              : noReading ? null : <ArcGauge score={signalScore(primary)} label={LEVEL_LABEL[level]} color={LEVEL_COLOR[level]} size={172} />}
            {showCards && !noNet ? (
              // «اتصالك جيد» + السرعة الحالية (تصميم حسن ٢٢ نوفمبر)
              <>
                <SummaryCard
                  title={`اتصالك ${LEVEL_LABEL[level]}`} color={LEVEL_COLOR[level]}
                  bars={<Bars color={LEVEL_COLOR[level]} size={22} on={level === 'excellent' ? 4 : level === 'good' ? 3 : level === 'fair' ? 2 : 1} />}
                  tower={String(signal?.pci ?? signal?.nrPci ?? '—')}
                  tower5g={signal?.pci && signal?.nrPci ? String(signal.nrPci) : undefined}
                  site={signal?.pci ? enbOf(signal) : undefined}
                  ca={{
                    text: nrCc >= 2 ? '⚡ 5G ×2' : caCount > 1 ? 'مدموج' : caIdle ? '💤 جاهز' : '◻️ تردد واحد',
                    color: caCount > 1 || nrCc >= 2 ? '#16a34a' : C.sub,
                    linked: caCount > 1 && nrCc < 2,
                    sub: nrCc >= 2 ? 'دمج 5G مزدوج'
                    : caCount > 1 && !caShrunk ? `${caCount} نواقل${caBw ? ` · ${caBw}MHz` : ''}`
                    : caCount > 1 && caShrunk && lastCa ? `${caCount} الحين · وقت التحميل ${lastCa.n}`
                    : caCount <= 1 && caIdle && lastCa ? `آخر دمج ${lastCa.bands.join('+')}` : undefined,
                  }}
                  chips={heroChips.length ? <BandChips chips={heroChips} max={5} center /> : <Text style={s.heroCellVal}>—</Text>}
                  chipsSub={chipsNote ? chipsNote : caShrunk && lastCa ? `وقت التحميل: ${lastCa.bands.join('+')}` : bands.length ? `الأساسي ${bands[0]}` : netLabel}
                  onPress={() => router.push(`/towers/${info.id}` as Href)}
                />
                {!!traffic && <SpeedPill down={fmtRate(traffic.downBytesPerSec)} up={fmtRate(traffic.upBytesPerSec)} />}
              </>
            ) : (<>
            {showCards && !noNet ? (
              <View style={s.heroLineRow}>
                <View style={s.heroLineRule} />
                <Text style={s.heroLine}>اتصالك {LEVEL_LABEL[level]}</Text>
                <Bars color={LEVEL_COLOR[level]} size={20} on={level === 'excellent' ? 4 : level === 'good' ? 3 : level === 'fair' ? 2 : 1} />
                <View style={s.heroLineRule} />
              </View>
            ) : <Text style={s.heroLine}>{disconnected ? 'الراوتر غير متصل' : noService ? 'الراوتر بلا شبكة' : noReading ? 'الراوتر متصل، بس ما عطانا قراءة الإشارة' : noNet ? `إشارتك ${LEVEL_LABEL[level]} · بدون إنترنت` : `اتصالك ${LEVEL_LABEL[level]}`}</Text>}
            {noService ? (
              <Text style={s.heroSub}>{sim ? 'المشكلة في الشريحة — شوف التفاصيل تحت' : 'الأبراج طايحة — اضغط «رجّع الإشارة» تحت'}</Text>
            ) : (
              <>
                <Pressable style={s.heroBox} onPress={() => router.push(`/towers/${info.id}` as Href)}>
                  <View style={s.heroCell}>
                    <Text style={s.heroCellLbl}>الخلية</Text>
                    <Text style={s.heroCellVal} numberOfLines={1}>{signal?.pci ?? signal?.nrPci ?? '—'}</Text>
                    {!!signal?.pci && !!enbOf(signal) && <Text style={s.heroCellSub} numberOfLines={1}>البرج {enbOf(signal)}</Text>}
                    {!!signal?.pci && !!signal?.nrPci && <Text style={s.heroCellSub}>5G: {signal.nrPci}</Text>}
                  </View>
                  <View style={s.heroDiv} />
                  <View style={s.heroCell}>
                    <Text style={s.heroCellLbl}>الدمج</Text>
                    <Text style={[s.heroCellVal, { color: caCount > 1 || nrCc >= 2 ? C.green : C.sub }]} numberOfLines={1}>
                      {noReading ? '—' : nrCc >= 2 ? '⚡ 5G ×2' : caCount > 1 ? '🔗 مدموج' : caIdle ? '💤 جاهز' : '◻️ تردد واحد'}
                    </Text>
                    {nrCc >= 2 && <Text style={s.heroCellSub}>دمج 5G مزدوج</Text>}
                    {nrCc < 2 && caCount > 1 && !caShrunk && <Text style={s.heroCellSub}>{caCount} نواقل{caBw ? ` · ${caBw}MHz` : ''}</Text>}
                    {nrCc < 2 && caShrunk && lastCa && (
                      <Text style={s.heroCellSub} numberOfLines={2} adjustsFontSizeToFit>{caCount} الحين · وقت التحميل {lastCa.n}</Text>
                    )}
                    {caCount <= 1 && caIdle && lastCa && (
                      <Text style={s.heroCellSub} numberOfLines={1} adjustsFontSizeToFit>آخر دمج {lastCa.bands.join('+')}</Text>
                    )}
                  </View>
                  <View style={s.heroDiv} />
                  <View style={s.heroCell}>
                    <Text style={s.heroCellLbl}>الترددات</Text>
                    {heroChips.length
                      ? <View style={s.heroChips}><BandChips chips={heroChips} max={5} center /></View>
                      : <Text style={s.heroCellVal} numberOfLines={1}>—</Text>}
                    <Text style={s.heroCellSub} numberOfLines={1} adjustsFontSizeToFit>
                      {chipsNote ? chipsNote : caShrunk && lastCa ? `وقت التحميل: ${lastCa.bands.join('+')}` : bands.length ? `الأساسي ${bands[0]}` : netLabel}
                    </Text>
                  </View>
                </Pressable>
                {!!traffic && <Text style={s.heroSub}>{`السرعة الحين ↓ ${fmtRate(traffic.downBytesPerSec)} · ↑ ${fmtRate(traffic.upBytesPerSec)}`}</Text>}
              </>
            )}
            </>)}
            {!!traffic && traffic.connectedSecs > 0 && (
              // إطار «مدة الاتصال · الآي بي» — تفاصيل يهتم فيها البعض (الآي بي يتغيّر مع «آي بي جديد»)، فتبان لحالها
              <View style={s.sinceBox}>
                <View style={s.sinceCell}>
                  <View style={s.sinceIcon}><Icon name="clock" size={14} color={C.blue} stroke={2.2} /></View>
                  <View style={s.sinceTxt}>
                    <Text style={s.sinceLbl}>متصل منذ</Text>
                    <Text style={s.sinceVal} numberOfLines={1} adjustsFontSizeToFit>{fmtDuration(traffic.connectedSecs)}</Text>
                  </View>
                </View>
                {!!details?.wanIp && (
                  <>
                    <View style={s.sinceDiv} />
                    <View style={s.sinceCell}>
                      <View style={[s.sinceIcon, s.sinceIconV]}><Icon name="globe" size={14} color={C.violet} stroke={2.2} /></View>
                      <View style={s.sinceTxt}>
                        <Text style={s.sinceLbl}>الآي بي</Text>
                        <Text style={s.sinceIp} numberOfLines={1} adjustsFontSizeToFit selectable>{details.wanIp}</Text>
                      </View>
                    </View>
                  </>
                )}
                <View style={s.sinceSync}><SyncIcon active={syncing} /></View>
              </View>
            )}
          </LinearGradient>
        )}

        {!loading && info && feat.cellular && !noService && <RateNudge />}

        {/* ٦ ديسمبر: الشريحة فيها مشكلة (ما انقرت / PIN / مقفول على شبكة) ← نقول له السبب بدل «الأبراج طايحة — رجّع الإشارة» */}
        {!loading && info && !!sim && !rescueStep && <SimCard r={info} sim={sim} canUnlock={canUnlock} onDone={() => loadAll(info)} />}

        {!loading && info && !sim && (noService || !!rescueStep) && (
          rescueStep ? (
            <View style={[s.cta, s.freeBusy]}>
              <ActivityIndicator color={tFg('#fff')} />
              <Text style={[s.ctaText, { color: tFg('#fff') }]} numberOfLines={2}>{rescueStep}</Text>
            </View>
          ) : (
            <View style={{ gap: 8 }}>
              <Pressable style={[s.cta, s.freeBtn, busy && { opacity: 0.6 }]} onPress={onFree} disabled={busy}>
                <Icon name="refresh" size={17} color={tFg('#fff')} />
                <Text style={[s.ctaText, { color: tFg('#fff') }]}>الأبراج طايحة — رجّع الإشارة</Text>
              </Pressable>
              {/* الإرجاع الكامل (إعدادات أصلية + إعادة تشغيل) صار يدوي بس — نعرضه هنا لما الراوتر بلا شبكة */}
              {canRescue(info) && (
                <Pressable
                  style={[s.rescueBtn, busy && { opacity: 0.5 }]} onPress={onRescue} disabled={busy}
                  accessibilityRole="button" accessibilityLabel="رجّع الإعدادات الأصلية"
                >
                  <Text style={s.rescueBtnText}>ما رجعت؟ رجّع الإعدادات الأصلية (يعيد التشغيل)</Text>
                </Pressable>
              )}
            </View>
          )
        )}

        {!loading && signal && info && !noService && !rescueStep && (() => {
          const adv = buildAdvice(signal, [], { no5g: has5g === false, canBands: feat.bands });
          if (!adv.action) return null;
          const soft = level === 'excellent';
          return (
            <Pressable
              style={[s.cta, soft ? s.ctaSoft : s.ctaSolid]}
              onPress={() => router.push(`/${adv.action!.route}/${info.id}` as Href)}
            >
              <Icon name="spark" size={17} color={soft ? C.blue : C.onAccent} />
              <Text style={[s.ctaText, { color: soft ? C.blue : C.onAccent }]}>{adv.action.label}</Text>
            </Pressable>
          );
        })()}

        {!loading && info && (
          <>
            {pair && info && <CodePairCard r={info} title={pair.title} hint={pair.hint} onDone={() => { setPair(null); loadAll(info); }} />}
            {/* تنبيه للعضو ← فوق دايماً مع التنبيهات */}
            <LabFixedCard r={info} />
            {/* البطاقات حسب ترتيب العضو — «رتّب صفحتي» (app/arrange). العناوين تبقى لين يغيّر الترتيب */}
            {layoutRows(layout.order.filter(canShow)).map(row => {
              if (!cardInfo(row[0]).tile) return <Fragment key={row[0]}>{homeCard(row[0], info)}</Fragment>;
              const auto = row.filter(c => AUTO_TILES.includes(c)), rest = row.filter(c => !AUTO_TILES.includes(c));
              return titled ? (
                <Fragment key={row[0]}>
                  {!!auto.length && <><GroupTitle title="الضبط التلقائي" color={tFg('#7c5cff')} /><TileGrid>{auto.map(c => homeCard(c, info))}</TileGrid></>}
                  {!!rest.length && <><GroupTitle title="حسّن اتصالك" color={tFg('#2f6bff')} /><TileGrid>{rest.map(c => homeCard(c, info))}</TileGrid></>}
                </Fragment>
              ) : <TileGrid key={row[0]}>{row.map(c => homeCard(c, info))}</TileGrid>;
            })}
            <View style={s.arrangeRow}>
            <Pressable onPress={() => router.push(`/arrange/${info.id}?have=${haveCards.join(',')}` as Href)} accessibilityRole="button" accessibilityLabel="رتّب صفحتي" hitSlop={6}
              style={({ pressed }) => [s.arrange, pressed && { opacity: 0.7 }]}>
              <Icon name="sliders" size={15} color={C.blue} />
              <Text style={s.arrangeTxt}>رتّب صفحتي</Text>
            </Pressable>
            {(feat.cellular || isFiber) && (
              <Pressable onPress={() => { setReadingDesign(neo || neoFiber ? 'old' : 'neo'); pageScroll.current?.scrollTo({ y: 0, animated: true }); }} accessibilityRole="button" hitSlop={6}
                style={({ pressed }) => [s.arrange, pressed && { opacity: 0.7 }]}>
                <Icon name="refresh" size={15} color={C.blue} />
                <Text style={s.arrangeTxt}>{neo || neoFiber ? 'التصميم القديم' : 'التصميم الجديد'}</Text>
              </Pressable>
            )}
            </View>
          </>
        )}

        {!loading && info?.readOnly && (() => {
          // انضاف بـ«برمج لي جهازي» (درايفر عائلة من الرسيفر): نوضّح وش انفتح له، ونخليه يعيد اكتشاف الميزات
          const w = writeLabels(info.auto?.writes);
          const sum = discoverySummary(info.auto?.reads ?? {});
          return (
            <View style={[s.moreCard, { gap: 6, borderColor: tBd('#2a9fd855') }]}>
              <Text style={[s.moreBtnTitle, { textAlign: 'right' }]}>تبرمج تلقائي{w.length ? '' : ' — قراءة بس'}</Text>
              <Text style={[s.moreBtnSub, { textAlign: 'right' }]}>
                {w.length
                  ? `انفتح لك من صفحة راوترك: ${w.join(' · ')}. الباقي ينفتح بعد ما نتأكد منه على موديلك. تثبيت البرج مقفول.`
                  : 'الإشارة والقراءات شغّالة. التغيير (الترددات، وضع الشبكة…) ينفتح بعد ما نتأكد منه على موديلك — ونعلن في القروب.'}
                {sum.missing.length ? `\nمو موجودة في راوترك: ${sum.missing.join(' · ')}.` : ''}
              </Text>
              {!!featNote && <Text style={[s.moreBtnSub, { textAlign: 'right', color: featNote.startsWith('✓') ? tFg('#12b76a') : tFg('#b45309') }]}>{featNote}</Text>}
              <Pressable disabled={!!featBusy} style={[s.moreTile, { flexDirection: 'row', justifyContent: 'center', gap: 8, paddingVertical: 11, backgroundColor: tBg('#2a9fd814'), borderColor: tBd('#2a9fd855') }, !!featBusy && { opacity: 0.6 }]}
                onPress={async () => {
                  setFeatBusy('أكتشف…'); setFeatNote('');
                  try {
                    const rep = await discoverFeatures(info, (d, t) => setFeatBusy(`أكتشف… ${d}/${t}`));
                    setInfo(rep.router);
                    setFeatNote(rep.aborted ? 'الاتصال بالراوتر انقطع وقت الاكتشاف — جرّب مرة ثانية.' : `✓ لقينا: الإشارة${rep.found.length ? ' · ' + rep.found.join(' · ') : ''}`);
                  } catch (e: any) { setFeatNote(`ما كمل الاكتشاف: ${String(e?.message ?? e).slice(0, 80)}`); }
                  finally { setFeatBusy(''); }
                }}>
                {featBusy ? <ActivityIndicator size="small" color={tFg('#0e7d93')} /> : <Icon name="refresh" size={16} color={tFg('#0e7d93')} />}
                <Text style={[s.moreLbl, { color: tFg('#0e7d93') }]}>{featBusy || (info.auto?.discoveredAt ? 'أعد اكتشاف الميزات' : 'اكتشف ميزات راوترك')}</Text>
              </Pressable>
            </View>
          );
        })()}

        {!loading && info && (authPages || !!fullFp || authNote.startsWith('✓')) && (
          // راوتر غير مؤكد (أو صفحاته تحتاج دخول): ملفات صفحته للمطوّر — مرة وحدة، بموافقة المستخدم
          <View style={[s.moreCard, { gap: 8, borderColor: tBd('#f59e0b55') }]}>
            <Text style={[s.moreBtnTitle, { textAlign: 'right' }]}>{authPages ? 'ساعدنا نفتح لك تغيير الإعدادات' : 'ساعدنا ندعم راوترك بالكامل'}</Text>
            <Text style={[s.moreBtnSub, { textAlign: 'right' }]}>
              {authPages
                ? 'راوترك بفيرموير جديد: القراءة شغّالة، والتغيير نفتحه بعد ما نشوف صفحة إعداداته. اضغط ونرسلها للمطوّر (ملفات الصفحة بس — بدون كلمات مرور ولا بياناتك).'
                : 'اضغط مرة وحدة ونرسل ملفات صفحة راوترك للمطوّر — منها نصلّح المشاكل ونضيف الميزات اللي ناقصة لموديلك. (ملفات الصفحة بس — بدون كلمات مرور ولا بياناتك)'}
            </Text>
            {!!authNote && <Text style={[s.moreBtnSub, { textAlign: 'right', color: authNote.startsWith('✓') ? tFg('#12b76a') : C.sub }]}>{authNote}</Text>}
            {!authNote.startsWith('✓') && (
              <Pressable disabled={authBusy} style={[s.moreTile, { flexDirection: 'row', justifyContent: 'center', gap: 8, paddingVertical: 12, backgroundColor: tBg('#f59e0b18'), borderColor: tBd('#f59e0b55') }, authBusy && { opacity: 0.6 }]}
                onPress={async () => {
                  setAuthBusy(true); setAuthNote('');
                  try {
                    const note = fullFp ? await sendFullRouterFiles(info, fullFp, m => setAuthNote(m)) : await sendAfterLoginPagesFor(info, m => setAuthNote(m));
                    setAuthNote(note ?? '');
                    if (note?.startsWith('✓')) { setFullFp(null); setAuthPages(false); }
                  }
                  catch (e: any) { setAuthNote(`ما قدرنا نسحبها: ${String(e?.message ?? e).slice(0, 80)}`); }
                  finally { setAuthBusy(false); }
                }}>
                {authBusy ? <ActivityIndicator size="small" color={tFg('#b45309')} /> : <Icon name="send" size={16} color={tFg('#b45309')} />}
                <Text style={[s.moreLbl, { color: tFg('#b45309') }]}>{authPages ? 'أرسل صفحة الإعدادات للمطوّر' : 'أرسل ملفات راوتري للمطوّر'}</Text>
              </Pressable>
            )}
          </View>
        )}

        {/* تعديل وحذف الراوتر — تصميم حسن ٢٥ ديسمبر (src/ui/ManageBar) */}
        {!loading && info && <ManageBar onEdit={() => router.push(`/add-router?id=${info.id}` as Href)} onDelete={onDelete} />}

        <StoreAd />
        <TechStrip rid={feat.cellular ? info?.id : undefined} />
      </ScrollView>

      {!!id && <WelcomeTour visible={tour} routerId={id} onClose={closeTour} />}
    </LinearGradient>
  );
}

const s = sheet({
  arrange: { flexDirection: 'row-reverse', alignSelf: 'center', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 9, borderRadius: 999, borderWidth: 1, borderColor: C.line, backgroundColor: C.card },
  arrangeRow: { flexDirection: 'row-reverse', justifyContent: 'center', flexWrap: 'wrap', gap: 8 },
  arrangeTxt: { color: C.blue, fontFamily: FONT.semibold, fontSize: 13 },
  moveBar: { backgroundColor: C.blueSoft, borderColor: C.blue, borderWidth: 1, borderRadius: 14, padding: 12 },
  moveText: { color: C.blue, fontWeight: '800', fontSize: 13, textAlign: 'right', lineHeight: 20 },
  page: { padding: 13, gap: 10 },
  center: { alignItems: 'center', gap: 10, paddingVertical: 24 },
  muted: { color: C.sub, textAlign: 'center' },
  hint: { color: C.muted, fontSize: 12, textAlign: 'center', lineHeight: 18 },
  rescueCard: { backgroundColor: C.card, borderColor: C.red, borderWidth: 1.5, borderRadius: 16, padding: 14, gap: 8 },
  rescueTitle: { color: C.red, fontWeight: '900', fontSize: 15, textAlign: 'right' },
  rescueText: { color: C.text, fontWeight: '600', fontSize: 13, lineHeight: 20, textAlign: 'right' },
  rescueBusy: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  rescueBtn: { backgroundColor: C.red, borderRadius: 12, paddingVertical: 11, alignItems: 'center' },
  rescueBtnText: { color: '#fff', fontWeight: '900', fontSize: 14 },
  errorCard: { backgroundColor: C.redSoft, borderColor: C.cardBorder, borderWidth: 1.5, borderRadius: 16, padding: 14, gap: 10 },
  errorText: { color: C.red, fontWeight: '700', textAlign: 'right' },
  retryBtn: { alignSelf: 'flex-end', backgroundColor: C.red, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 8 },
  retryText: { color: tFg('#fff'), fontWeight: '700' },
  topBar: {
    flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 16, paddingVertical: 8, paddingHorizontal: 10,
    shadowColor: '#2f6bff', shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 5,
  },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1 },
  statusOn: { backgroundColor: C.greenSoft, borderColor: C.cardBorder },
  statusOff: { backgroundColor: C.redSoft, borderColor: C.cardBorder },
  statusText: { fontWeight: '800', fontSize: 12 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  topLine: { flex: 1, flexDirection: 'row-reverse', alignItems: 'center', gap: 8, minWidth: 0 },
  topName: { color: tFg('#fff'), fontSize: 15, fontWeight: '800', textAlign: 'right', flexShrink: 1 },
  topSub: { color: tFg('rgba(255,255,255,0.85)'), fontSize: 12.5, fontWeight: '600', textAlign: 'right' },
  heroHead: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  netBadge: { backgroundColor: C.blueSoft, borderRadius: 999, paddingVertical: 4, paddingHorizontal: 11 },
  netBadgeText: { color: C.blue, fontWeight: '800', fontSize: 12 },
  heroCenter: { alignItems: 'center', marginTop: 2, marginBottom: 4 },
  heroStats: { flexDirection: 'row-reverse', gap: 8 },
  stat: { flex: 1, backgroundColor: C.rowBg, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 6, alignItems: 'center', gap: 1 },
  statLabel: { color: C.muted, fontSize: 11, fontWeight: '600' },
  statVal: { color: C.text, fontSize: 19, fontWeight: '800' },
  statUnit: { color: C.muted, fontSize: 10.5, fontWeight: '600' },
  rateLabel: { color: C.muted, fontSize: 10.5, fontWeight: '600' },
  heroSinceC: { color: C.muted, fontSize: 11, textAlign: 'center', marginTop: 8 },
  sideRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  sideTxt: { flex: 1, alignItems: 'flex-end' },
  sideHead: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', alignSelf: 'stretch' },
  sideIcon: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  sideIconSm: { width: 24, height: 24, borderRadius: 12 },
  bandChips: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 4, marginVertical: 5, alignSelf: 'stretch' },
  bandChip: { backgroundColor: C.blueSoft, borderRadius: 14, paddingHorizontal: 6, paddingVertical: 2 },
  bandChipText: { color: C.blue, fontWeight: '800', fontSize: 12.5 },
  // الإطار الملوّن حسب المستوى رجع ورا البطاقات (حسن ٢٢ نوفمبر: «ما تتلون الخلفية مثل أول»)
  heroCards: { padding: 10, gap: 10, alignItems: 'stretch' },
  heroX: { borderRadius: 26, padding: 18, gap: 6, borderWidth: 1, borderColor: tBd('#ffffff'), alignItems: 'center', shadowColor: C.shadow, shadowOpacity: 0.08, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 2 },
  heroMain: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  heroSide: { flex: 1, gap: 8, alignItems: 'stretch' },
  heroGauge: { alignItems: 'center', justifyContent: 'center' },
  sideCard: { backgroundColor: tBg('rgba(255,255,255,0.85)'), borderRadius: 16, paddingVertical: 9, paddingHorizontal: 10, alignItems: 'flex-end' },
  sideLabel: { color: C.sub, fontSize: 11, fontWeight: '600' },
  sideVal: { fontSize: 22, fontWeight: '800', marginTop: 1 },
  sideUnit: { color: C.muted, fontSize: 10.5, fontWeight: '600' },
  bandsVal: { color: C.text, fontSize: 14, fontWeight: '800', marginTop: 2, textAlign: 'right' },
  netBig: { borderRadius: 18, paddingVertical: 9, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6 },
  netBigText: { color: tFg('#fff'), fontSize: 22, fontWeight: '800' },
  netCaption: { color: C.sub, fontSize: 11, fontWeight: '600', textAlign: 'center', marginTop: -4 },
  statsRow: { flexDirection: 'row-reverse', gap: 8, backgroundColor: tBg('rgba(255,255,255,0.9)'), borderRadius: 18, padding: 8 },
  statItem: { flex: 1, flexDirection: 'row-reverse', alignItems: 'center', gap: 7 },
  statIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  statText: { flex: 1, alignItems: 'flex-end' },
  statLbl: { color: C.muted, fontSize: 10.5, fontWeight: '600' },
  statNum: { fontSize: 14, fontWeight: '800' },
  // نفس لغة heroBox (البرج/الدمج/الترددات) بس أصغر · زوايا ١٤ (أقل من ١٦ ← بدون لمعة الداكن التلقائية)
  sinceBox: {
    flexDirection: 'row-reverse', alignItems: 'center', alignSelf: 'stretch', gap: 8, marginTop: 2,
    backgroundColor: tBg('#ffffff8c'), borderRadius: 14, borderWidth: 1, borderColor: isDark ? '#304868' : tBd('#ffffff'),
    paddingVertical: 8, paddingHorizontal: 10,
  },
  sinceCell: { flex: 1, flexDirection: 'row-reverse', alignItems: 'center', gap: 7, minWidth: 0 },
  sinceIcon: { width: 26, height: 26, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: isDark ? '#2f6bff26' : '#2f6bff14' },
  sinceIconV: { backgroundColor: isDark ? '#8448f529' : '#7a51e014' },
  sinceTxt: { flex: 1, alignItems: 'flex-end', minWidth: 0 },
  sinceLbl: { color: C.muted, fontSize: 10.5, fontWeight: '600', textAlign: 'right' },
  sinceVal: { color: C.text, fontSize: 12.5, fontWeight: '800', textAlign: 'right' },
  sinceIp: { color: C.text, fontSize: 13, fontFamily: FONT.numSemi, letterSpacing: 0.3, textAlign: 'right', fontVariant: ['tabular-nums'] },
  sinceDiv: { width: 1, alignSelf: 'stretch', backgroundColor: C.line, marginVertical: 2 },
  sinceSync: { width: 22, alignItems: 'center', transform: [{ scale: 0.85 }] },
  heroRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12 },
  heroInfo: { flex: 1, alignItems: 'flex-end', gap: 7 },
  heroTop: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, alignSelf: 'stretch', justifyContent: 'flex-start' },
  heroCaption: { color: C.sub, fontWeight: '700', fontSize: 12.5, flex: 1, textAlign: 'right' },
  heroMetric: { color: C.text, fontWeight: '800', fontSize: 19, textAlign: 'right' },
  heroUnit: { color: C.muted, fontWeight: '600', fontSize: 11 },
  heroSince: { color: C.muted, fontSize: 10.5, textAlign: 'right' },
  gaugeHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  caption: { color: C.sub, fontWeight: '700', textAlign: 'right', flex: 1 },
  chips: { flexDirection: 'row-reverse', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-start' },
  chip: { backgroundColor: C.blueSoft, borderRadius: 9, paddingHorizontal: 9, paddingVertical: 3 },
  chipText: { color: C.blue, fontWeight: '800' },
  chipNr: { backgroundColor: C.violetSoft, borderColor: C.cardBorder },
  nrBlock: { borderTopWidth: 1, borderTopColor: C.cardBorder, paddingTop: 10, gap: 10, marginTop: 2 },
  nrTitle: { color: C.violet, fontWeight: '800', textAlign: 'right' },
  demoBar: { backgroundColor: tBg('#f3edff'), borderColor: tBd('#cdbcff'), borderWidth: 1.5, borderRadius: 18, padding: 12, gap: 10 },
  demoTitle: { color: tFg('#4b2aa8'), fontWeight: '800', fontSize: 14, textAlign: 'right' },
  demoSub: { color: tFg('#5d4a8f'), fontWeight: '600', fontSize: 12, textAlign: 'right', lineHeight: 18, marginTop: 2 },
  demoBtn: { backgroundColor: tFg('#7a51e0'), borderRadius: 12, paddingVertical: 10, alignItems: 'center' },
  demoBtnTxt: { color: '#fff', fontWeight: '800', fontSize: 13.5 },
  // ألوان فاتحة (tBg ياخذ لون الخلفية نفسه — كان '#7c5cff' ← كرت بنفسجي غامق والكلام ما يبان، حسن ٢ نوفمبر)
  nrPending: { marginTop: 8, borderWidth: 1.5, borderStyle: 'dashed', borderColor: tBd('#c4b5fd'), backgroundColor: tBg('#f3efff'), borderRadius: 14, paddingVertical: 8, paddingHorizontal: 12, gap: 2 },
  nrPendingTitle: { color: tFg('#5b3fd6'), fontWeight: '800', fontSize: 14, textAlign: 'right' },
  nrPendingSub: { color: C.muted, fontSize: 12, textAlign: 'right', lineHeight: 17 },
  warnBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.goldSoft, borderColor: C.cardBorder, borderWidth: 1.5, borderRadius: 16, padding: 12 },
  warnText: { flex: 1, color: C.text, fontWeight: '700', textAlign: 'right', fontSize: 13 },
  // زر واضح إنه ينضغط: برتقالي غامق + ظل (الذهبي الفاتح كان يوحي إنه معطّل)
  warnBtn: { backgroundColor: '#f08c00', borderRadius: 14, paddingHorizontal: 16, paddingVertical: 10, shadowColor: '#f08c00', shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  warnBtnText: { color: '#ffffff', fontWeight: '900', fontSize: 13 },
  rates: { flexDirection: 'row-reverse', gap: 8, marginTop: 10 },
  rate: { flex: 1, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 12, paddingVertical: 9 },
  rateArrow: { fontSize: 18, fontWeight: '800' },
  rateVal: { color: C.text, fontWeight: '800', fontSize: 14 },
  freeBtn: { backgroundColor: tBg('#e5484d') },
  freeBusy: { backgroundColor: tBg('#e5484d'), opacity: 0.85 },
  adviceCard: {
    backgroundColor: C.card, borderRadius: 18, borderWidth: 1.5, borderColor: C.cardBorder,
    padding: 14, gap: 11,
  },
  adviceHead: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 9 },
  adviceIcon: {
    width: 26, height: 26, borderRadius: 9, backgroundColor: C.blueSoft,
    alignItems: 'center', justifyContent: 'center',
  },
  adviceLabel: { color: C.muted, fontSize: 11, fontWeight: '700', textAlign: 'right' },
  adviceText: { color: C.text, fontSize: 12.5, lineHeight: 21, textAlign: 'right', marginTop: 2 },
  adviceBtn: {
    backgroundColor: C.blue, borderRadius: 13, paddingVertical: 11, paddingHorizontal: 14,
    flexDirection: 'row-reverse', alignItems: 'center', gap: 9,
  },
  adviceBtnText: { flex: 1, color: C.onAccent, fontWeight: '800', fontSize: 13.5, textAlign: 'right' },
  adviceHint: { color: tFg('#cfe0ff'), fontSize: 11, fontWeight: '700' },
  tiles: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 },
  tile: {
    flexBasis: '31%', flexGrow: 1, backgroundColor: C.card, borderColor: C.cardBorder, borderWidth: 1.5,
    borderRadius: 15, paddingVertical: 11, paddingHorizontal: 7, alignItems: 'center', gap: 3,
  },
  tileIconBox: { width: 30, height: 30, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
  tileIcon: { fontSize: 16 },
  tileTitle: { color: C.text, fontWeight: '700', fontSize: 11.5, textAlign: 'center' },
  tileSub: { color: C.muted, fontSize: 9.5, textAlign: 'center' },
  pillGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  pillBox: {
    flexBasis: '47%', flexGrow: 1, backgroundColor: C.rowBg, borderRadius: 14,
    borderWidth: 1.5, borderColor: C.cardBorder, padding: 10, gap: 6,
  },
  pillHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6 },
  pillIcon: { fontSize: 13 },
  pillLabel: { color: C.muted, fontSize: 10, fontWeight: '800' },
  pillValue: { color: C.text, fontWeight: '700', fontSize: 13, textAlign: 'right' },
  pill: { borderRadius: 999, borderWidth: 1.5, borderColor: C.cardBorder, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: C.rowBg },
  pillOn: { backgroundColor: C.blue, borderColor: C.blue },
  pillText: { color: C.sub, fontSize: 12, fontWeight: '800' },
  advanced: { gap: 10, borderTopWidth: 1, borderTopColor: C.cardBorder, paddingTop: 12 },
  metric: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  metricVal: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  metricNum: { color: C.text, fontWeight: '700' },
  metricLabel: { color: C.sub, textAlign: 'right' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  speedRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  speedBox: { flex: 1, alignItems: 'center', borderRadius: 16, paddingVertical: 12 },
  speedVal: { fontSize: 24, fontWeight: '800' },
  speedUnit: { color: C.sub, fontSize: 11 },
  speedLabel: { color: C.muted, fontWeight: '800', fontSize: 10, marginTop: 4 },
  planWrap: { borderTopWidth: 1, borderTopColor: C.cardBorder, paddingTop: 12, gap: 8 },
  planHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  planTitle: { color: C.text, fontWeight: '800', textAlign: 'right' },
  planPct: { fontWeight: '800', fontSize: 16 },
  barBg: { height: 10, borderRadius: 5, backgroundColor: C.track, overflow: 'hidden' },
  bar: { height: 10, borderRadius: 5 },
  planRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'flex-end' },
  planChip: { borderWidth: 1.5, borderColor: C.cardBorder, backgroundColor: C.rowBg, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 7 },
  planChipOn: { backgroundColor: C.blue, borderColor: C.blue },
  planChipText: { color: C.text, fontWeight: '700', fontSize: 12 },
  blockedWrap: { borderTopWidth: 1, borderTopColor: C.cardBorder, paddingTop: 12, gap: 8 },
  blockedTitle: { color: C.red, fontWeight: '800', textAlign: 'right' },
  blockedRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.redSoft, borderRadius: 14, padding: 10 },
  blockedName: { color: C.text, fontWeight: '800', textAlign: 'right' },
  blockedMac: { color: C.sub, fontSize: 11, textAlign: 'right' },
  unblockBtn: { borderColor: C.green, borderWidth: 1, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6 },
  unblockText: { color: C.green, fontWeight: '800', fontSize: 12 },
  editBtn: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.blueSoft,
    backgroundColor: tBg('rgba(255,255,255,0.8)'),
    marginTop: 6,
  },
  editBtnText: { color: C.blue, fontWeight: '800', fontSize: 14 },
  groupTitle: { color: C.sub, fontSize: 13, fontWeight: '800', textAlign: 'right', marginTop: 6, marginBottom: -4, paddingHorizontal: 4 },
  moreCard: {
    backgroundColor: tBg('rgba(255,255,255,0.75)'), borderRadius: 22, padding: 12,
    borderWidth: 1, borderColor: tBd('#ffffff'), gap: 10,
  },
  moreHead: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 8,
    paddingBottom: 6,
    borderBottomWidth: 1, borderBottomColor: C.line,
  },
  moreTitle: { color: C.sub, fontSize: 13, fontWeight: '800' },
  moreToggle: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  moreHint: { color: C.sub, fontSize: 11.5, fontWeight: '700' },
  moreBtnWrap: {
    borderRadius: 18,
    shadowColor: '#ea580c', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 4,
  },
  moreBtn: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 12,
    borderRadius: 18, paddingVertical: 12, paddingHorizontal: 12,
    borderWidth: 1, borderColor: tBd('#fdc68f'),
  },
  moreBtnIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  // بالوضع الليلي البرتقالي الغامق يختفي على الخلفية — نستخدم برتقالي فاتح
  moreBtnTitle: { color: isDark ? '#fdba74' : '#9a3412', fontSize: 15, fontWeight: '900' },
  moreBtnSub: { color: isDark ? '#fed7aa' : '#c2410c', fontSize: 11.5, fontWeight: '700', opacity: 0.9 },
  moreBtnChev: {
    width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center',
    backgroundColor: tBg('#ffffffb3'), borderWidth: 1, borderColor: tBd('#fdc68f'),
  },
  moreGrid: {
    flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8,
  },
  moreTile: {
    flexBasis: '31%', flexGrow: 1,
    alignItems: 'center', gap: 6,
    backgroundColor: C.card,
    borderRadius: 14,
    paddingVertical: 12, paddingHorizontal: 6,
    borderWidth: 1, borderColor: tBd('#DCE6F5'),
  },
  moreIcon: {
    width: 38, height: 38, borderRadius: 19,
    alignItems: 'center', justifyContent: 'center',
  },
  moreLbl: { color: C.text, fontSize: 11, fontWeight: '800', textAlign: 'center' },
  deleteText: { color: C.red, textAlign: 'center', paddingVertical: 10, opacity: 0.85 },
  fabs: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  fab: {
    flexDirection: 'row-reverse', gap: 7,
    flex: 1, alignItems: 'center', paddingVertical: 14, borderRadius: 18,
    backgroundColor: C.card, borderWidth: 1.5, borderColor: C.cardBorder,
    shadowColor: C.shadow, shadowOpacity: 0.12, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 4,
  },
  fabDanger: { borderColor: C.cardBorder },
  fabText: { fontWeight: '800', fontSize: 15 },
  heroLineRow: { flexDirection: 'row-reverse', alignItems: 'center', alignSelf: 'stretch', gap: 8, marginTop: 4 },
  heroLineRule: { flex: 1, height: 1, backgroundColor: tBd('#c7d3ee') },
  heroLine: { color: C.text, fontSize: 18, fontWeight: '800', textAlign: 'center', marginTop: 4 },
  heroBox: { flexDirection: 'row-reverse', alignSelf: 'stretch', backgroundColor: tBg('#ffffffb3'), borderRadius: 18, borderWidth: 1, borderColor: tBd('#ffffff'), paddingVertical: 10, paddingHorizontal: 6, marginTop: 6 },
  heroCell: { flex: 1, alignItems: 'center', gap: 2, minWidth: 0 },
  heroDiv: { width: 1, backgroundColor: C.line, marginVertical: 4 },
  heroCellLbl: { color: C.muted, fontSize: 11, fontWeight: '700' },
  heroCellVal: { color: C.text, fontSize: 15, fontWeight: '900' },
  heroChips: { alignSelf: 'stretch', alignItems: 'center', paddingVertical: 1 },
  heroCellSub: { color: C.sub, fontSize: 10.5, fontWeight: '700' },
  heroSub: { color: C.sub, fontSize: 12.5, fontWeight: '700', textAlign: 'center', marginTop: 1 },
  cta: { height: 54, borderRadius: 16, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 9 },
  ctaSolid: { backgroundColor: C.blue },
  ctaSoft: { backgroundColor: C.blueSoft },
  ctaText: { fontWeight: '800', fontSize: 15.5 },
  acc: { backgroundColor: C.card, borderRadius: 18, borderWidth: 1.5, borderColor: C.cardBorder, overflow: 'hidden' },
  accHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 15 },
  accTitle: { color: C.text, fontWeight: '800', fontSize: 14.5, textAlign: 'right' },
  accBody: { paddingHorizontal: 12, paddingBottom: 14, paddingTop: 2, gap: 10, borderTopWidth: 1, borderTopColor: C.line },
  grp: { color: C.sub, fontSize: 12, fontWeight: '800', textAlign: 'right', marginTop: 6, marginBottom: -2 },
});
