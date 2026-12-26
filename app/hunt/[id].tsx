/**
 * 🎯 صيد الإشارة — بوصلة توجيه الأنتنا الخارجية.
 * المستخدم يحط الجوال على الأنتنا (أو بنفس اتجاهها) ويلفّها ببطء:
 * نربط كل قراءة إشارة باتجاه البوصلة، نلوّن الحلقة (بارد ← حار)، والسهم يأشر لأقوى اتجاه.
 * البوصلة من expo-sensors — نحمّلها بـ require داخل try عشان النسخ القديمة (بدون المكتبة)
 * توصلها هالشاشة بالتحديث عن بُعد وتعرض «حدّث التطبيق» بدل ما يطيح.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, Easing, Platform, Vibration, useWindowDimensions } from 'react-native';
import { ScrollView, View, Text, Pressable } from '../../src/i18n/rn';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useFocusEffect, useRouter } from 'expo-router';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Circle, Defs, G, Line, LinearGradient as SvgLinear, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { towersNear } from '../../src/services/towerDb';
import { SweepSound } from '../../src/utils/scanBlip';
import { notePeaks, coverage, sweepArrows, CellPeak, SweepArrow, ARROW_COLORS } from '../../src/utils/towerSweepCore';
import { fmtKm, RealTower } from '../../src/utils/towerDbCore';
import { enbOf } from '../../src/utils/towerMap';
import { SavedRouter, getRouter } from '../../src/store/routers';
import { withSession } from '../../src/store/sessions';
import { CellTower, Signal } from '../../src/drivers/types';
import { BAND_FREQ, NR_FREQ } from '../../src/utils/bands';
import { Icon, IconName } from '../../src/ui/Icon';
import { P, shadow } from '../../src/ui/Pro';
import { isDark, tBg, tBd, tFg } from '../../src/ui/theme';
import { sheet, L } from '../../src/i18n';
import { towerDistance, hasLocation, WHY_TEXT } from '../../src/services/towerLoc';
import { carrierOf } from '../../src/utils/recharge';
import { haptic } from '../../src/utils/haptic';
import type { SaCarrier } from '../../src/utils/towerMap';

// ═══ البوصلة (اختيارية) ═══
let Magnetometer: any = null;
try { Magnetometer = require('expo-sensors/build/Magnetometer').default; } catch { Magnetometer = null; }

type Tech = 'LTE' | 'NR';
type Phase = 'loading' | 'nomod' | 'nosensor' | 'scan' | 'found';

const BINS = 24; // كل خانة ١٥°
const STEP = 360 / BINS;
const R = 120;
const CIRC = 2 * Math.PI * R;
const SEG = (CIRC / BINS) * 0.87;
/** لون السهم: كل ما قرّب من اتجاه البرج يخضرّ */
const arrowColor = (delta: number) => {
  const a = Math.abs(delta);
  return a <= 12 ? '#47e08a' : a <= 30 ? '#9df0b4' : a <= 60 ? '#ffd166' : '#ffffff';
};
const HEAT = ['#8cc4ff', '#5fc3f5', '#4fd1e8', '#5be0b0', '#7ce98f', '#c9e86a', '#ffc54d', '#ffa63d'];
const UNSCANNED = 'rgba(170,205,255,0.38)';
const DIRS = ['شمال', 'شمال شرق', 'شرق', 'جنوب شرق', 'جنوب', 'جنوب غرب', 'غرب', 'شمال غرب'];
const HERO: [string, string] = isDark ? [P.heroA, P.heroB] : ['#4a95ff', '#1f47c9'];
const KEY = (id: string) => `bandly.hunt.${id}`;
/** حكم الراوتر على المكان (١–٤) — من صفحة «الموقع المقترح» في ZTE */
const PLACE_Q: Record<number, { t: string; bg: string; fg: string }> = {
  4: { t: 'مثالي — حط الراوتر هنا', bg: P.greenSoft, fg: tFg('#1d8f58') },
  3: { t: 'ممتاز — مكان مناسب للراوتر', bg: P.greenSoft, fg: tFg('#1d8f58') },
  2: { t: 'جيد، بس ممكن يتأثر بالجو أو اللي حوله — جرّب مكان ثاني', bg: P.amberSoft, fg: tFg('#8a5a00') },
  1: { t: 'ضعيف — غيّر مكان الراوتر', bg: P.redSoft, fg: tFg('#b3261e') },
};

const norm = (d: number) => ((d % 360) + 360) % 360;
/** الفرق من -180 لـ 180 (موجب = يمين / مع عقارب الساعة) */
const diff = (to: number, from: number) => ((to - from + 540) % 360) - 180;
const dirName = (deg: number) => DIRS[Math.round(norm(deg) / 45) % 8];
/** متوسط اتجاهين (يتعامل مع ٣٥٩° ↔ ١°) — اتجاه الجوال بين بداية ونهاية قراءة الخلايا */
const midDeg = (a: number, b: number) => norm((Math.atan2(Math.sin(a * Math.PI / 180) + Math.sin(b * Math.PI / 180), Math.cos(a * Math.PI / 180) + Math.cos(b * Math.PI / 180)) * 180) / Math.PI);
const scoreOf = (rsrp?: number, sinr?: number) => (rsrp === undefined ? undefined : rsrp + 0.5 * (sinr ?? 0));

function readOf(sig: Signal | null, tech: Tech): { rsrp?: number; sinr?: number } | null {
  if (!sig) return null;
  if (tech === 'NR') return sig.nrRsrp === undefined ? null : { rsrp: sig.nrRsrp, sinr: sig.nrSinr };
  return sig.rsrp === undefined ? null : { rsrp: sig.rsrp, sinr: sig.sinr };
}

interface Saved { deg: number; at: number; rsrp?: number }

export default function HuntScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const nav = useRouter();
  const { width: winW } = useWindowDimensions();

  const [info, setInfo] = useState<SavedRouter | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [tech, setTech] = useState<Tech>('LTE');
  const [heading, setHeading] = useState(0);
  const [bins, setBins] = useState<(number | null)[]>(() => Array(BINS).fill(null));
  const [cur, setCur] = useState<{ rsrp?: number; sinr?: number } | null>(null);
  const [start, setStart] = useState<{ rsrp?: number; sinr?: number } | null>(null);
  const [cells, setCells] = useState<CellTower[]>([]);
  const [showCells, setShowCells] = useState(true);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  // فحص المكان من الراوتر نفسه (ZTE) — null = غير مدعوم
  const [placeSup, setPlaceSup] = useState(false);
  const [placeStep, setPlaceStep] = useState<number | null>(null);
  const [placeQ, setPlaceQ] = useState<number | null>(null);
  const [placeErr, setPlaceErr] = useState('');
  const placeAlive = useRef(true);
  // 📍 اتجاه البرج الحقيقي (GPS + موقع البرج من الرسيفر) — البناء ١.١.٣ (expo-location)
  const [geo, setGeo] = useState<{ bearing: number; km: number } | null>(null);
  const [geoNote, setGeoNote] = useState<'perm' | 'busy' | ''>('');
  const geoTried = useRef(false);
  const lastSig = useRef<Signal | null>(null);
  /** آخر قراءة كاملة (للقراءات المباشرة: RSRQ و PCI) — null = ما رد الراوتر */
  const [sigNow, setSigNow] = useState<Signal | null>(null);

  const headRef = useRef(0);
  const vec = useRef({ x: 0, y: 1, init: false });
  const techRef = useRef<Tech>('LTE');
  techRef.current = tech;
  const foundBuzzed = useRef(false);

  /** ask=false أول مرة (لو الإذن معطى من قبل نطلع السهم على طول) — غيره زر «📍 اتجاه برجك الحقيقي» */
  const findGeo = async (ask: boolean) => {
    if (!info || !hasLocation()) return;
    setGeoNote('busy');
    const net = await withSession(info, d => (d.getNetworkInfo ? d.getNetworkInfo() : Promise.resolve(null as any))).catch(() => null);
    const carrier = carrierOf(net?.operator) as SaCarrier | null;
    const r = await towerDistance(lastSig.current, carrier, ask);
    if (r.ok) { setGeo({ bearing: r.bearing, km: r.km }); setGeoNote(''); return; }
    setGeoNote(r.why === 'perm' && !ask ? 'perm' : '');
    if (ask) Alert.alert('اتجاه برجك', WHY_TEXT[r.why]);
  };

  // ═══ 🛰️ اكتشف الأبراج تلقائياً — شعاع يلف + صوت خفيف + سهم لكل برج ═══
  const SWEEP_MS = 20_000;
  const [sweep, setSweep] = useState<'idle' | 'run' | 'done'>('idle');
  const [sweepPct, setSweepPct] = useState(0);
  const [sweepRes, setSweepRes] = useState<{ real: RealTower[]; mine: { bearing: number; km: number } | null; turned: number; why: string }>(
    { real: [], mine: null, turned: 0, why: '' });
  const [peakVer, setPeakVer] = useState(0);
  const [pick, setPick] = useState<string | null>(null);
  const peaks = useRef(new Map<string, CellPeak>());
  const heads = useRef<number[]>([]);
  const sweepAlive = useRef(false);
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (sweep !== 'run') { spin.stopAnimation(); return; }
    spin.setValue(0);
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 2600, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [sweep, spin]);
  useEffect(() => () => { sweepAlive.current = false; }, []);

  const runSweep = async () => {
    if (!info || sweepAlive.current) return;
    sweepAlive.current = true;
    peaks.current = new Map(); heads.current = [];
    setPick(null); setSweepPct(0); setPeakVer(v => v + 1);
    setSweepRes({ real: [], mine: geo, turned: 0, why: '' });
    setSweep('run');
    const snd = new SweepSound();
    await snd.start();
    // الأبراج المعروف موقعها (خريطة Bandly) — بالتوازي مع اللف
    (async () => {
      if (!hasLocation()) { setSweepRes(r => ({ ...r, why: 'old' })); return; }
      const net = await withSession(info, d => (d.getNetworkInfo ? d.getNetworkInfo() : Promise.resolve(null as any))).catch(() => null);
      const carrier = carrierOf(net?.operator) as SaCarrier | null;
      const near = await towersNear(carrier ? [carrier] : [], 10);
      const mine = geo ?? await towerDistance(lastSig.current, carrier, false).then(r => (r.ok ? { bearing: r.bearing, km: r.km } : null)).catch(() => null);
      if (mine && !geo) setGeo(mine);
      setSweepRes(r => ({ ...r, real: near.ok ? near.towers : [], mine, why: near.ok ? '' : near.why }));
      if (near.ok && near.towers.some(t => t.located)) snd.hit();
    })().catch(() => setSweepRes(r => ({ ...r, why: 'net' })));

    const t0 = Date.now();
    let n = 0;
    try {
      while (sweepAlive.current && Date.now() - t0 < SWEEP_MS) {
        const h = headRef.current;
        heads.current.push(h);
        const cs = await withSession(info, d => (d.getCells ? d.getCells() : Promise.resolve([] as CellTower[]))).catch(() => [] as CellTower[]);
        if (!sweepAlive.current) break;
        if (cs?.length) {
          notePeaks(peaks.current, cs, midDeg(h, headRef.current));
          setCells(cs);
        }
        heads.current.push(headRef.current);
        const size = peaks.current.size;
        if (size > n) { n = size; snd.hit(); } else snd.tick();
        setPeakVer(v => v + 1);
        setSweepRes(r => ({ ...r, turned: coverage(heads.current) }));
        setSweepPct(Math.min(1, (Date.now() - t0) / SWEEP_MS));
        await new Promise(res => setTimeout(res, 900));
      }
    } finally {
      snd.stop();
      const done = sweepAlive.current;
      sweepAlive.current = false;
      setSweep('done');
      setSweepPct(1);
      if (done) haptic.success();
    }
  };
  const stopSweep = () => { sweepAlive.current = false; };

  const arrows: SweepArrow[] = useMemo(() => (sweep === 'idle' ? [] : sweepArrows({
    real: sweepRes.real, peaks: peaks.current, cells, turned: sweepRes.turned,
    servingGeo: sweepRes.mine, servingEnb: enbOf(lastSig.current), tech,
  })), [sweep, sweepRes, peakVer, cells, tech]); // eslint-disable-line react-hooks/exhaustive-deps
  const picked = pick ? arrows.find(a => a.key === pick) ?? null : null;
  const sweepNotes = useMemo(() => {
    const out: string[] = [];
    if (sweepRes.why === 'old') out.push('أسهم الخريطة (مواقع الأبراج الحقيقية) تحتاج آخر نسخة من المتجر.');
    else if (sweepRes.why === 'perm') out.push('ما انعطى إذن الموقع، فالأسهم من لفّتك بس. أعطه الإذن وتطلع لك الأبراج المسجّلة حولك.');
    else if (sweepRes.why === 'gps') out.push('ما قدرنا نجيب موقعك — شغّل الموقع (GPS) ودوّر مرة ثانية.');
    else if (sweepRes.why === 'net') out.push('ما قدرنا نوصل لخريطة الأبراج — تأكد من النت.');
    else if (!sweepRes.real.some(t => t.located)) out.push('ما فيه أبراج مسجّلة بخريطة Bandly قريب منك للحين.');
    if (sweepRes.turned < 8) out.push(`لفّيت ${sweepRes.turned * 15}° بس — لف الأنتينا دورة كاملة وقت البحث عشان نعرف جهة الخلايا اللي يسمعها راوترك.`);
    return out;
  }, [sweepRes]);
  const aligned = useRef(false);

  // ═══ تحميل الراوتر والاتجاه المحفوظ ═══
  useEffect(() => {
    (async () => {
      setInfo(await getRouter(id));
      try {
        const raw = await AsyncStorage.getItem(KEY(id));
        if (raw) setSaved(JSON.parse(raw));
      } catch {}
    })();
  }, [id]);

  useEffect(() => {
    if (!info) return;
    placeAlive.current = true;
    // ZTE: فحص الراوتر نفسه — غيره (هواوي…): نقيس من التطبيق بنفس الأحكام الأربعة
    withSession(info, async d => [!!d.placeCheckStart, !!d.getSignal] as const)
      .then(([own, sig]) => { placeOwn.current = own; setPlaceSup(own || sig); }).catch(() => {});
    return () => {
      placeAlive.current = false;
      // لو طلع وهو يفحص نلغي الفحص في الراوتر
      if (placeRunning.current) withSession(info, d => (d.placeCheckCancel ? d.placeCheckCancel() : Promise.resolve())).catch(() => {});
    };
  }, [info]);
  const placeRunning = useRef(false);
  const placeOwn = useRef(false);

  /** فحص من التطبيق: ٤ مراحل × ٥ ثواني، نجمع القوة والصفاء ونحكم بالمتوسط */
  const appPlaceCheck = async (): Promise<number | null> => {
    const rs: number[] = [], ss: number[] = [];
    for (let stage = 0; stage < 4; stage++) {
      setPlaceStep(stage);
      for (let k = 0; k < 4 && placeAlive.current; k++) {
        const sig = await withSession(info!, d => d.getSignal!()).catch(() => null);
        const r = readOf(sig, techRef.current);
        if (r?.rsrp !== undefined) rs.push(r.rsrp);
        if (r?.sinr !== undefined) ss.push(r.sinr);
        await new Promise(res => setTimeout(res, 1250));
      }
      if (!placeAlive.current) return null;
    }
    if (!rs.length) throw new Error('ما قدرنا نقرأ الإشارة من الراوتر');
    const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    const rsrp = avg(rs);
    const sinr = ss.length ? avg(ss) : 10;
    if (rsrp >= -85 && sinr >= 15) return 4;
    if (rsrp >= -95 && sinr >= 8) return 3;
    if (rsrp >= -105 && sinr >= 0) return 2;
    return 1;
  };

  const runPlaceCheck = async () => {
    if (!info || placeRunning.current) return;
    placeRunning.current = true;
    setPlaceErr(''); setPlaceQ(null); setPlaceStep(0);
    try {
      if (!placeOwn.current) {
        const q = await appPlaceCheck();
        if (q && placeAlive.current) {
          setPlaceStep(4); setPlaceQ(q);
          Vibration.vibrate(Platform.OS === 'android' ? 60 : 300);
        }
        return;
      }
      const started = await withSession(info, d => d.placeCheckStart!(), false).then(() => true).catch(() => false);
      if (!started) {
        // الراوتر رفض فحصه (حتى بعد الإلغاء والإعادة) ← نقيس من التطبيق بنفس الأحكام بدل ما نوقف بخطأ
        const q = await appPlaceCheck();
        if (q && placeAlive.current) {
          setPlaceStep(4); setPlaceQ(q);
          Vibration.vibrate(Platform.OS === 'android' ? 60 : 300);
        }
        return;
      }
      const t0 = Date.now();
      let sawRunning = false;
      while (placeAlive.current && Date.now() - t0 < 150_000) {
        await new Promise(r => setTimeout(r, 1500));
        const st = await withSession(info, d => d.placeCheckStatus!()).catch(() => null);
        if (!st || !placeAlive.current) continue;
        if (st.step < 4) { sawRunning = true; setPlaceStep(st.step); continue; }
        // «٤» من فحص قديم: ما نصدّقها إلا بعد ما شفناه يشتغل أو مرّت ٨ ثواني
        if ((sawRunning || Date.now() - t0 > 8000) && st.quality) {
          setPlaceStep(4); setPlaceQ(st.quality);
          Vibration.vibrate(Platform.OS === 'android' ? 60 : 300);
          return;
        }
      }
      if (placeAlive.current) setPlaceErr('الراوتر ما رجّع نتيجة — جرّب مرة ثانية');
    } catch (e: any) {
      if (placeAlive.current) setPlaceErr(e?.message ?? 'ما قدرنا نبدأ الفحص');
    } finally {
      placeRunning.current = false;
      if (placeAlive.current) setPlaceStep(st => (st === 4 ? 4 : null));
    }
  };

  // ═══ البوصلة ═══
  useFocusEffect(useCallback(() => {
    let sub: any = null;
    let alive = true;
    activateKeepAwakeAsync('hunt').catch(() => {});
    (async () => {
      if (!Magnetometer) { setPhase('nomod'); return; }
      let ok = false;
      try { ok = await Magnetometer.isAvailableAsync(); } catch { ok = false; }
      if (!alive) return;
      if (!ok) { setPhase('nosensor'); return; }
      setPhase(p => (p === 'loading' ? 'scan' : p));
      try { Magnetometer.setUpdateInterval(100); } catch {}
      sub = Magnetometer.addListener(({ x, y }: { x: number; y: number }) => {
        // الجوال مسطّح وأعلاه باتجاه الأنتنا: الشمال = 0°، الشرق = 90°
        const a = Math.atan2(-x, y);
        const v = vec.current;
        if (!v.init) { v.x = Math.cos(a); v.y = Math.sin(a); v.init = true; }
        else { v.x = v.x * 0.82 + Math.cos(a) * 0.18; v.y = v.y * 0.82 + Math.sin(a) * 0.18; }
        const deg = norm((Math.atan2(v.y, v.x) * 180) / Math.PI);
        if (Math.abs(diff(deg, headRef.current)) >= 1) { headRef.current = deg; setHeading(Math.round(deg)); }
      });
    })();
    return () => { alive = false; sub?.remove?.(); deactivateKeepAwake('hunt'); };
  }, []));

  // ═══ قراءة الإشارة كل ثانيتين وربطها بالاتجاه ═══
  useFocusEffect(useCallback(() => {
    let alive = true;
    let busy = false;
    let n = 0;
    const tick = async () => {
      if (busy || !info) return;
      busy = true;
      try {
        const sig = await withSession(info, d => (d.getSignal ? d.getSignal() : Promise.resolve(null as any)));
        if (!alive) return;
        if (sig) lastSig.current = sig;
        setSigNow(sig ?? null);
        if (sig && !geoTried.current) { geoTried.current = true; findGeo(false).catch(() => {}); }
        const r = readOf(sig, techRef.current);
        setCur(r);
        if (r) {
          setStart(s => s ?? r);
          const sc = scoreOf(r.rsrp, r.sinr);
          if (sc !== undefined) {
            const i = Math.round(norm(headRef.current) / STEP) % BINS;
            setBins(b => {
              const nb = b.slice();
              nb[i] = nb[i] === null ? sc : Math.max(nb[i] as number, sc * 0.6 + (nb[i] as number) * 0.4);
              return nb;
            });
          }
        }
        if (n++ % 3 === 0 && info) {
          const cs = await withSession(info, d => (d.getCells ? d.getCells() : Promise.resolve([] as CellTower[])));
          if (alive) setCells(cs ?? []);
        }
      } catch {} finally { busy = false; }
    };
    tick();
    const iv = setInterval(tick, 2000);
    return () => { alive = false; clearInterval(iv); };
  }, [info]));

  // ═══ الحساب ═══
  const calc = useMemo(() => {
    const vals = bins.filter((v): v is number => v !== null);
    const scanned = vals.length;
    const min = scanned ? Math.min(...vals) : 0;
    const max = scanned ? Math.max(...vals) : 0;
    let best = -1;
    bins.forEach((v, i) => { if (v !== null && (best < 0 || v > (bins[best] as number))) best = i; });
    const bestDeg = best >= 0 ? best * STEP : undefined;
    const ready = scanned >= 4 && max - min >= 2;
    // برج اخترته من «اكتشف الأبراج» يغلب على أقوى اتجاه
    const target = picked ? picked.bearing : ready ? bestDeg : saved?.deg ?? geo?.bearing;
    const delta = target === undefined ? undefined : Math.round(diff(target, heading));
    const sc = scoreOf(cur?.rsrp, cur?.sinr);
    const warm = sc === undefined || !ready ? 0 : Math.max(0, Math.min(1, (sc - min) / Math.max(1, max - min)));
    return { scanned, min, max, bestDeg, ready, target, delta, warm, sc };
  }, [bins, heading, cur, saved, picked, geo]);

  // ═══ لقينا الاتجاه / ابتعدنا عنه ═══
  useEffect(() => {
    if (phase !== 'scan' && phase !== 'found') return;
    const { ready, delta, sc, max } = calc;
    if (phase === 'scan' && !picked && ready && delta !== undefined && Math.abs(delta) <= 12 && sc !== undefined && sc >= max - 1.5) {
      setPhase('found');
      if (!foundBuzzed.current) {
        foundBuzzed.current = true;
        haptic.success();
      }
    } else if (phase === 'found' && delta !== undefined && Math.abs(delta) > 30) {
      setPhase('scan');
      foundBuzzed.current = false;
    }
  }, [calc, phase, picked]);

  // ═══ حامي / بارد بالاهتزاز ═══
  useEffect(() => {
    if (phase !== 'scan' || !calc.ready) return;
    if (calc.warm >= 0.85) haptic.warm(true);
    else if (calc.warm >= 0.65) haptic.warm(false);
  }, [cur]); // eslint-disable-line react-hooks/exhaustive-deps

  // ═══ وصلت للبرج اللي اخترته ← اهتزاز مرة ═══
  useEffect(() => {
    if (!picked || calc.delta === undefined) { aligned.current = false; return; }
    const ok = Math.abs(calc.delta) <= 10;
    if (ok && !aligned.current) haptic.success();
    if (ok) aligned.current = true; else if (Math.abs(calc.delta) > 25) aligned.current = false;
  }, [calc.delta, picked]);

  // ═══ برج مجاور أقوى من البرج الحالي؟ (في الاتجاه الحالي) ═══
  const betterCell = useMemo(() => {
    const serving = cells.find(c => c.kind === 'serving' && c.tech === tech);
    if (!serving || serving.rsrp === undefined) return null;
    const nb = cells
      .filter(c => c.kind === 'neighbor' && c.tech === tech && c.rsrp !== undefined && c.pci !== serving.pci)
      .sort((a, b) => (b.rsrp as number) - (a.rsrp as number))[0];
    if (!nb) return null;
    const gain = Math.round((nb.rsrp as number) - serving.rsrp);
    return gain >= 4 ? { cell: nb, gain } : null;
  }, [cells, tech]);

  const reset = () => {
    setBins(Array(BINS).fill(null));
    setStart(cur);
    setPhase(p => (p === 'found' ? 'scan' : p));
    foundBuzzed.current = false;
    setJustSaved(false);
  };
  const switchTech = (t: Tech) => { if (t === tech) return; setTech(t); setBins(Array(BINS).fill(null)); setStart(null); setCur(null); setPhase(p => (p === 'found' ? 'scan' : p)); };

  const saveDir = async () => {
    const deg = Math.round(calc.bestDeg ?? heading);
    const s: Saved = { deg, at: Date.now(), rsrp: cur?.rsrp };
    setSaved(s); setJustSaved(true);
    try { await AsyncStorage.setItem(KEY(id), JSON.stringify(s)); } catch {}
    haptic.tick();
  };

  // ═══ الواجهة (تصميم حسن ١٢ ديسمبر — كحلي متوهّج، نفس الشكل بالفاتح والداكن) ═══
  const found = phase === 'found';
  const aligned2 = calc.delta !== undefined && Math.abs(calc.delta) <= 12 && (calc.ready || !!picked);
  const badge = found || aligned2
    ? { t: 'التوجيه دقيق', sub: 'استمر على هذا الاتجاه', c: G_GREEN, icon: 'check' as IconName }
    : calc.target !== undefined && calc.delta !== undefined
      ? { t: `لف ${calc.delta > 0 ? 'يمين' : 'يسار'} ${Math.abs(calc.delta)}°`, sub: calc.ready || picked ? 'السهم الأخضر = الاتجاه' : 'لين تقابل البرج', c: G_AMBER, icon: 'refresh' as IconName }
      : { t: 'يمسح الجهات', sub: 'لف الأنتينا ببطء', c: G_BLUE, icon: 'compass' as IconName };

  const instruction = picked && calc.delta !== undefined
    ? (Math.abs(calc.delta) <= 10 ? `الأنتينا مقابل ${picked.title} — ثبّتها` : `لف ${calc.delta > 0 ? 'يمين' : 'يسار'} لين تقابل ${picked.title}`)
    : !calc.ready
    ? (calc.scanned === 0 && saved ? 'ارجع لاتجاهك المحفوظ' : 'لف الأنتينا ببطء دورة كاملة')
    : calc.delta === undefined ? '' : Math.abs(calc.delta) <= 12
      ? 'قرّبت — ثبّت يدك شوي'
      : `لف الأنتينا ${calc.delta > 0 ? 'يمين' : 'يسار'}${Math.abs(calc.delta) < 45 ? ' شوي' : ''}`;

  // البرج الأفضل للخريطة والمسافة: اللي اخترته ← اللي متصل عليه ← برجك بالـ GPS
  const bestTower = picked?.km !== undefined ? { bearing: picked.bearing, km: picked.km }
    : (() => { const sv = arrows.find(a => a.serving && a.km !== undefined); return sv ? { bearing: sv.bearing, km: sv.km as number } : geo; })();
  const distKm = bestTower?.km;
  const mapTowers = useMemo(() => {
    const list = arrows.filter(a => a.km !== undefined).map(a => ({ key: a.key, bearing: a.bearing, km: a.km as number }));
    if (!list.length && geo) list.push({ key: 'geo', bearing: geo.bearing, km: geo.km });
    return list.slice(0, 6);
  }, [arrows, geo]);

  const T = tech === 'NR';
  const live = {
    rsrp: T ? sigNow?.nrRsrp : sigNow?.rsrp,
    sinr: T ? sigNow?.nrSinr : sigNow?.sinr,
    rsrq: T ? sigNow?.nrRsrq : sigNow?.rsrq,
    pci: T ? sigNow?.nrPci : sigNow?.pci,
  };
  const connected = !!sigNow;
  const tips = [
    calc.target !== undefined ? `ثبّت الأنتينا باتجاه ${Math.round(norm(calc.target))}° (${dirName(calc.target)}).` : 'لف الأنتينا دورة كاملة عشان نعرف أقوى اتجاه.',
    'ارفع الأنتينا عن سطح الأرض قدر الإمكان.',
    'تجنب العوائق مثل الجدران والأشجار.',
    'جرّب تغيير الارتفاع عدة سنتيمترات لتحسين القراءة.',
  ];

  const help = () => Alert.alert('توجيه الأنتنا',
    'خلّ الجوال مسطّح على الأنتنا وأعلاه بنفس اتجاهها، ولفّها ببطء دورة كاملة. الحلقة تتلوّن بقوة كل جهة، والسهم الأخضر يأشر لأقوى اتجاه. أبعد الجوال عن الحديد والمغناطيس.');
  const options = () => Alert.alert('خيارات التوجيه', saved ? `اتجاهك المحفوظ: ${dirName(saved.deg)} ${saved.deg}°` : undefined, [
    { text: 'احفظ أفضل اتجاه', onPress: saveDir },
    { text: 'امسح من جديد', onPress: reset },
    { text: 'إلغاء', style: 'cancel' },
  ]);

  if (phase === 'nomod' || phase === 'nosensor') {
    return (
      <LinearGradient colors={BG} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={[s.page, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 40 }]}>
          <Header connected={connected} onHelp={help} />
          <View style={[s.card, { alignItems: 'center', gap: 12, paddingVertical: 28 }]}>
            <View style={[s.bubble, { width: 64, height: 64, backgroundColor: 'rgba(47,107,255,0.18)' }]}>
              <Icon name="compass" size={30} color={G_BLUE} />
            </View>
            <Text style={s.h2}>{phase === 'nomod' ? 'تحتاج آخر نسخة من التطبيق' : 'جوالك ما فيه بوصلة'}</Text>
            <Text style={[s.sub2, { textAlign: 'center', lineHeight: 22 }]}>
              {phase === 'nomod'
                ? 'صيد الإشارة يستخدم بوصلة الجوال، وهي موجودة بس في النسخة الجديدة. حدّث Bandly من المتجر أو حمّل آخر APK وارجع هنا.'
                : 'هالميزة تحتاج حسّاس البوصلة. تقدر تستخدم «توجيه الأنتنا» العادي بالصوت والاهتزاز.'}
            </Text>
            <Pressable onPress={() => nav.back()} style={s.ghostBtn}>
              <Text style={s.ghostTxt}>رجوع لتوجيه الأنتنا</Text>
            </Pressable>
          </View>
        </ScrollView>
      </LinearGradient>
    );
  }

  const dial = Math.min(330, winW - 24);
  const wide = winW >= 380;
  return (
    <LinearGradient colors={BG} style={{ flex: 1 }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[s.page, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 110 }]}>
        <Header connected={connected} onHelp={help} />

        {/* ═══ التبويبات ═══ */}
        <View style={s.tabs}>
          <Pressable style={[s.tab, s.tabOn]} accessibilityRole="button">
            {wide && <Icon name="send" size={15} color="#ffffff" stroke={2.2} />}
            <Text style={[s.tabTxt, { color: '#ffffff' }, !wide && { fontSize: 12 }]} numberOfLines={1}>توجيه الانتينا</Text>
          </Pressable>
          <Pressable style={s.tab} onPress={() => nav.push(`/towers/${id}` as any)} accessibilityRole="button">
            {wide && <Icon name="tower" size={15} color={TXT2} stroke={2} />}
            <Text style={[s.tabTxt, !wide && { fontSize: 12 }]} numberOfLines={1}>أماكن الأبراج</Text>
          </Pressable>
          <Pressable style={s.tab} onPress={() => nav.push(`/details/${id}` as any)} accessibilityRole="button">
            {wide && <Icon name="chart" size={15} color={TXT2} stroke={2} />}
            <Text style={[s.tabTxt, !wide && { fontSize: 12 }]} numberOfLines={1}>تفاصيل الشبكة</Text>
          </Pressable>
        </View>

        {/* ═══ 4G / 5G ═══ */}
        <View style={s.seg}>
          {(['LTE', 'NR'] as Tech[]).map(t => {
            const on = tech === t;
            return (
              <Pressable key={t} onPress={() => switchTech(t)} style={{ borderRadius: 999, overflow: 'hidden' }}>
                {on ? (
                  <LinearGradient colors={['#3d86ff', '#1f55e0']} style={s.segBtn}>
                    <Text style={[s.segTxt, { color: '#ffffff' }]}>{t === 'LTE' ? '4G' : '5G'}</Text>
                  </LinearGradient>
                ) : (
                  <View style={s.segBtn}><Text style={s.segTxt}>{t === 'LTE' ? '4G' : '5G'}</Text></View>
                )}
              </Pressable>
            );
          })}
        </View>

        {/* ═══ البوصلة ═══ */}
        <View style={{ alignItems: 'center' }}>
          {phase === 'loading' ? (
            <ActivityIndicator color="#fff" style={{ marginVertical: 120 }} />
          ) : (
            <View style={{ width: dial, height: dial }}>
              <Compass size={dial} heading={heading} bins={bins} calc={calc} found={found}
                saved={saved} geo={geo} arrows={arrows} picked={picked} />
              {sweep === 'run' && (
                <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: dial, height: dial, transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }}>
                  <Svg width={dial} height={dial} viewBox="0 0 340 340">
                    {[[0, 14, 0.32], [14, 30, 0.18], [30, 50, 0.08]].map(([a0, a1, op]) => {
                      const p = (d: number) => `${170 + Math.sin((d * Math.PI) / 180) * 124},${170 - Math.cos((d * Math.PI) / 180) * 124}`;
                      return <Path key={a0} d={`M170,170 L${p(-a0)} A124,124 0 0,0 ${p(-a1)} Z`} fill="#5dffa8" opacity={op} />;
                    })}
                    <Path d="M170 170 L170 46" stroke="#b8ffd6" strokeWidth={2.5} strokeLinecap="round" opacity={0.9} />
                  </Svg>
                </Animated.View>
              )}
              <CenterInfo size={dial} calc={calc} found={found} picked={picked} saved={saved} geo={geo} distKm={distKm} />
              <View style={[s.badge, { borderColor: badge.c }]} pointerEvents="none">
                <View style={[s.badgeDot, { backgroundColor: badge.c }]}>
                  <Icon name={badge.icon} size={13} color="#04122e" stroke={3} />
                </View>
                <View style={{ gap: 1 }}>
                  <Text style={s.badgeTxt}>{badge.t}</Text>
                  <Text style={s.badgeSub}>{badge.sub}</Text>
                </View>
              </View>
            </View>
          )}
        </View>

        {/* ═══ المربعات الثلاث ═══ */}
        <View style={s.row3}>
          <Stat label="جودة الإشارة" icon="layers" tone="#5aa2ff" value={cur?.sinr} unit="dB"
            lvl={cur?.sinr === undefined ? undefined : cur.sinr >= 20 ? 3 : cur.sinr >= 13 ? 2 : cur.sinr >= 3 ? 1 : 0} />
          <Stat label="قوة الإشارة" icon="chart" tone={G_GREEN} value={cur?.rsrp} unit="dBm"
            lvl={cur?.rsrp === undefined ? undefined : cur.rsrp >= -80 ? 3 : cur.rsrp >= -90 ? 2 : cur.rsrp >= -105 ? 1 : 0} />
          <View style={s.stat}>
            <Icon name="pin" size={20} color="#3aa0ff" stroke={2.2} />
            <Text style={s.statLbl}>المسافة للبرج</Text>
            <Text style={s.statVal} numberOfLines={1}>{distKm === undefined ? '—' : fmtKm(distKm)}</Text>
            {distKm === undefined && geoNote === 'perm' ? (
              <Pressable onPress={() => findGeo(true)} hitSlop={6}><Text style={[s.statChipTxt, { color: '#7fb4ff', textDecorationLine: 'underline' }]}>فعّل الموقع</Text></Pressable>
            ) : <View style={s.statLine} />}
          </View>
        </View>

        {/* ═══ حرّك الأنتنا ═══ */}
        {found ? (
          <FoundCard cur={cur} start={start} deg={calc.bestDeg ?? heading} onSave={saveDir} onReset={reset} saved={justSaved} />
        ) : (
          <View style={[s.card, s.guide]}>
            <View style={[s.targetRing]}>
              <Icon name="target" size={24} color={G_GREEN} stroke={2.2} />
            </View>
            <View style={{ flex: 1, gap: 6 }}>
              {sweep === 'run' ? (
                <>
                  <View style={s.rowBetween}>
                    <Text style={s.guideTitle}>{`يدوّر على الأبراج…${arrows.length ? ` لقينا ${arrows.length}` : ''}`}</Text>
                    <Pressable onPress={stopSweep} hitSlop={8} accessibilityRole="button">
                      <Text style={[s.guideSub, { color: '#ff8a8a', fontWeight: '800' }]}>وقّف</Text>
                    </Pressable>
                  </View>
                  <View style={s.track}>
                    <LinearGradient colors={['#20d98a', '#3aa0ff']} start={{ x: 1, y: 0 }} end={{ x: 0, y: 0 }}
                      style={{ width: `${Math.max(4, Math.round(sweepPct * 100))}%`, height: '100%', borderRadius: 999 }} />
                  </View>
                  <Text style={s.guideSub}>لف الأنتينا والجوال عليها ببطء دورة كاملة — كذا نعرف جهة كل خلية</Text>
                </>
              ) : (
                <>
                  <Text style={s.guideTitle}>{calc.ready || picked ? instruction : 'حرك الانتينا ببطء'}</Text>
                  <Text style={s.guideSub}>{calc.ready || picked ? 'في اتجاه السهم الأخضر حتى تصل لأفضل قراءة للإشارة' : 'لف الأنتينا والجوال عليها دورة كاملة، بعدها نوجّهك لأفضل اتجاه'}</Text>
                  <Steps n={!calc.ready ? Math.min(3, Math.floor(calc.scanned / 6)) : calc.warm >= 0.85 ? 4 : calc.warm >= 0.6 ? 3 : calc.warm >= 0.3 ? 2 : 1} />
                </>
              )}
            </View>
            <RouterArt w={wide ? 118 : 88} />
          </View>
        )}

        {/* ═══ أماكن الأبراج القريبة ═══ */}
        <View style={s.card}>
          <View style={s.rowBetween}>
            <View style={s.titleRow}>
              <Icon name="tower" size={20} color={G_GREEN} stroke={2.2} />
              <Text style={s.h2}>أماكن الأبراج القريبة</Text>
            </View>
            <Pressable onPress={() => nav.push(`/towers/${id}` as any)} style={s.mapBtn} accessibilityRole="button">
              <Text style={s.mapBtnTxt}>فتح بالخريطة</Text>
              <Icon name="share" size={13} color={TXT} stroke={2} />
            </Pressable>
          </View>
          <TowerMap towers={mapTowers} bestKey={picked?.key ?? arrows.find(a => a.serving)?.key ?? (mapTowers[0]?.key)} heading={heading} />
          {!mapTowers.length && (
            <Text style={[s.sub2, { textAlign: 'center' }]}>
              {geoNote === 'perm' ? 'أعطِ إذن الموقع أو اضغط «بدء المسح التلقائي» ونطلّع لك الأبراج حولك' : 'اضغط «بدء المسح التلقائي» ونطلّع لك الأبراج حولك'}
            </Text>
          )}
          {sweep !== 'idle' && arrows.map((ar, i) => {
            const on = picked?.key === ar.key;
            const c = ARROW_COLORS[i % ARROW_COLORS.length];
            return (
              <Pressable key={ar.key} onPress={() => { setPick(on ? null : ar.key); haptic.tick(); }}
                style={[s.cellRow, on && { borderColor: G_GREEN }]} accessibilityRole="button">
                <View style={[s.bubble, { width: 34, height: 34, backgroundColor: c }]}>
                  <Text style={{ fontSize: 14, fontWeight: '800', color: '#0d2350' }}>{String(i + 1)}</Text>
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={s.cellTitle}>{ar.serving ? `${ar.title} · متصل عليه` : ar.title}</Text>
                  <Text style={s.cellSub}>
                    {[`${dirName(ar.bearing)} ${Math.round(ar.bearing)}°`, ar.km !== undefined ? fmtKm(ar.km) : '', ar.src === 'sweep' ? (ar.sure ? 'من لفّتك' : 'من لفّتك · تقريبي') : 'من الخريطة'].filter(Boolean).join(' · ')}
                  </Text>
                  <Text style={s.cellSub}>{ar.heard ? `✅ يوصل راوترك (${ar.heard.rsrp ?? '—'} dBm)` : '📡 ما يوصل راوترك الحين'}</Text>
                </View>
                <View style={[s.pill, { backgroundColor: on ? G_GREEN : 'rgba(47,107,255,0.22)' }]}>
                  <Text style={[s.pillTxt, { color: on ? '#04122e' : '#9cc2ff' }]}>{on ? 'إلغاء' : 'وجّهني'}</Text>
                </View>
              </Pressable>
            );
          })}
          {sweep === 'done' && sweepNotes.map(t => <Text key={t} style={s.cellSub}>{t}</Text>)}
        </View>

        {betterCell && (
          <View style={[s.card, { borderColor: G_GREEN }]}>
            <Text style={s.h2}>فيه برج أقوى من برجك</Text>
            <Text style={s.cellSub}>
              {`في هالاتجاه، برج رقم ${betterCell.cell.pci} أقوى من البرج اللي متصل عليه بـ ${betterCell.gain} — تقدر تثبّت الراوتر عليه.`}
            </Text>
            <Pressable onPress={() => nav.push(`/towers/${id}` as any)} style={s.ghostBtn}>
              <Icon name="tower" size={18} color="#9cc2ff" stroke={2.2} />
              <Text style={s.ghostTxt}>افتح الأبراج وثبّت عليه</Text>
            </Pressable>
          </View>
        )}

        {/* ═══ قراءات الشبكة المباشرة ═══ */}
        <View style={s.card}>
          <View style={s.titleRow}>
            <Icon name="trend" size={20} color="#3aa0ff" stroke={2.2} />
            <Text style={s.h2}>قراءات الشبكة المباشرة</Text>
          </View>
          <View style={s.row4}>
            <Live label="PCI" icon="layers" color="#7fb4ff" v={live.pci} />
            <Live label="RSRQ" icon="chart" color="#ffb648" v={live.rsrq} unit="dB" />
            <Live label="SINR" icon="chart" color={G_GREEN} v={live.sinr} unit="dB" />
            <Live label="RSRP" icon="wifi" color="#3aa0ff" v={live.rsrp} unit={wide ? 'dBm' : undefined} />
          </View>
        </View>

        {placeSup && (
          <View style={s.card}>
            <View style={s.titleRow}>
              <Icon name="pin" size={20} color="#3aa0ff" stroke={2.2} />
              <Text style={s.h2}>افحص مكان الراوتر</Text>
            </View>
            <Text style={s.cellSub}>{placeOwn.current
              ? 'الراوتر نفسه يقيس الإشارة في مكانه الحالي ويعطيك حكمه. حطه في المكان اللي تبيه واتركه ثابت لين يخلص.'
              : 'نقيس إشارة الراوتر ٢٠ ثانية في مكانه الحالي ونعطيك حكم. حطه في المكان اللي تبيه واتركه ثابت لين يخلص.'}</Text>
            {placeStep !== null && placeStep < 4 && (
              <Text style={[s.cellTitle, { textAlign: 'center' }]}>{`جاري الفحص... ${placeStep * 25}%`}</Text>
            )}
            {placeQ !== null && (() => {
              const r = PLACE_DARK[placeQ];
              return (
                <View style={[s.pill, { alignSelf: 'stretch', backgroundColor: r.bg, paddingVertical: 10 }]}>
                  <Text style={[s.pillTxt, { color: r.fg, textAlign: 'center' }]}>{PLACE_Q[placeQ].t}</Text>
                </View>
              );
            })()}
            {!!placeErr && <Text style={[s.cellSub, { color: '#ff8a8a' }]}>{placeErr}</Text>}
            {(placeStep === null || placeStep === 4) && (
              <Pressable onPress={runPlaceCheck} style={s.ghostBtn}>
                <Icon name="pin" size={18} color="#9cc2ff" stroke={2.2} />
                <Text style={s.ghostTxt}>{placeQ !== null ? 'افحص مكان ثاني' : 'افحص هالمكان'}</Text>
              </Pressable>
            )}
          </View>
        )}

        {/* ═══ نصائح ═══ */}
        <View style={[s.card, { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }]}>
          <View style={{ flex: 1, gap: 8 }}>
            <View style={s.titleRow}>
              <Icon name="bulb" size={20} color="#3aa0ff" stroke={2.2} />
              <Text style={s.h2}>نصائح لتحسين الإشارة</Text>
            </View>
            {tips.map(t => (
              <View key={t} style={s.tip}>
                <View style={s.tipDot}><Icon name="check" size={11} color="#04122e" stroke={3.4} /></View>
                <Text style={s.tipTxt}>{t}</Text>
              </View>
            ))}
          </View>
          {winW >= 370 && <AntennaArt />}
        </View>

        {cells.length > 0 && (
          <View style={s.card}>
            <Pressable onPress={() => setShowCells(v => !v)} style={s.rowBetween}>
              <Text style={s.h2}>الأبراج اللي يشوفها الراوتر</Text>
              <Icon name={showCells ? 'up' : 'down'} size={18} color="#9cc2ff" stroke={2.4} />
            </Pressable>
            {showCells && cells
              .slice()
              .sort((a, b) => (a.kind === 'serving' ? -1 : b.kind === 'serving' ? 1 : (b.rsrp ?? -200) - (a.rsrp ?? -200)))
              .slice(0, 4)
              .map((c, i) => <CellRow key={`${c.tech}${c.pci}${c.arfcn}${i}`} c={c} />)}
          </View>
        )}

        {/* ═══ أدوات إضافية ═══ */}
        <View style={s.card}>
          <Text style={s.h2}>أدوات إضافية</Text>
          <View style={s.row4}>
            {([
              { t: 'قفل البرج', i: 'tower', go: `/towers/${id}` },
              { t: 'قفل التردد', i: 'bands', go: `/bands/${id}` },
              { t: 'مقارنة الأبراج', i: 'chart', go: `/places/${id}` },
              { t: 'اختبار السرعة', i: 'speed', go: `/speed/${id}` },
            ] as { t: string; i: IconName; go: string }[]).map(x => (
              <Pressable key={x.t} onPress={() => nav.push(x.go as any)} style={({ pressed }) => [s.tool, pressed && { opacity: 0.8 }]} accessibilityRole="button">
                <Icon name={x.i} size={26} color="#5aa2ff" stroke={1.9} />
                <Text style={s.toolTxt} numberOfLines={2}>{x.t}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        {saved && (
          <Text style={[s.sub2, { textAlign: 'center' }]}>{`اتجاهك المحفوظ: ${dirName(saved.deg)} ${saved.deg}° — النقطة البيضاء على الحلقة`}</Text>
        )}
      </ScrollView>

      {/* ═══ الشريط السفلي ═══ */}
      <View style={[s.footer, { paddingBottom: insets.bottom + 10 }]}>
        <Pressable onPress={sweep === 'run' ? stopSweep : runSweep} accessibilityRole="button"
          style={({ pressed }) => [{ flex: 1, borderRadius: 22, overflow: 'hidden' }, pressed && { opacity: 0.88 }]}>
          <LinearGradient colors={sweep === 'run' ? ['#1c8a5c', '#0f6a45'] : ['#2fe08f', '#0fa864']} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={s.goBtn}>
            <View style={s.playRing}>
              {sweep === 'run' ? <ActivityIndicator color="#ffffff" size="small" /> : <Svg width={16} height={16} viewBox="0 0 16 16"><Path d="M5 3 L13 8 L5 13 Z" fill="#ffffff" /></Svg>}
            </View>
            <View style={{ alignItems: 'center', flexShrink: 1 }}>
              <Text style={s.goTxt} numberOfLines={1} adjustsFontSizeToFit>{sweep === 'run' ? 'وقّف المسح التلقائي' : sweep === 'done' ? 'المسح التلقائي مرة ثانية' : 'بدء المسح التلقائي'}</Text>
              <Text style={s.goSub} numberOfLines={1} adjustsFontSizeToFit>توجيه صوتي واهتزاز للوصول لأفضل إشارة</Text>
            </View>
          </LinearGradient>
        </Pressable>
        <Pressable onPress={options} style={s.gear} accessibilityLabel="خيارات التوجيه" accessibilityRole="button">
          <Icon name="settings" size={24} color="#9cc2ff" stroke={2} />
        </Pressable>
      </View>
    </LinearGradient>
  );
}

// ═══ الألوان (ثابتة — الشاشة كحلية بالوضعين مثل تصميم حسن) ═══
const BG: [string, string, string] = ['#040b1f', '#071737', '#040a1c'];
const G_GREEN = '#20d98a';
const G_AMBER = '#ffb648';
const G_BLUE = '#3d86ff';
const TXT = '#ffffff';
const TXT2 = '#a9bddf';
const CARD = 'rgba(16,32,68,0.78)';
const EDGE = 'rgba(78,130,230,0.34)';
const PLACE_DARK: Record<number, { bg: string; fg: string }> = {
  4: { bg: 'rgba(32,217,138,0.18)', fg: '#6cf0b4' }, 3: { bg: 'rgba(32,217,138,0.18)', fg: '#6cf0b4' },
  2: { bg: 'rgba(255,182,72,0.18)', fg: '#ffcf85' }, 1: { bg: 'rgba(255,107,107,0.18)', fg: '#ff9d9d' },
};

// ═══ البوصلة ═══
function Compass({ size, heading, bins, calc, found, saved, geo, arrows, picked }: {
  size: number; heading: number; bins: (number | null)[];
  calc: { ready: boolean; min: number; max: number; target?: number; delta?: number; bestDeg?: number };
  found: boolean; saved: Saved | null; geo: { bearing: number; km: number } | null; arrows: SweepArrow[]; picked: SweepArrow | null;
}) {
  const C0 = 170;
  const at = (deg: number, r: number) => {
    const a = ((deg - heading - 90) * Math.PI) / 180;
    return { x: C0 + Math.cos(a) * r, y: C0 + Math.sin(a) * r };
  };
  const ok = found || (calc.delta !== undefined && Math.abs(calc.delta) <= 12);
  const tColor = calc.delta === undefined ? G_GREEN : ok ? G_GREEN : Math.abs(calc.delta) <= 45 ? '#9df0b4' : G_GREEN;
  const wedge = (deg: number, half: number, r: number) => {
    const a = at(deg - half, r), b = at(deg + half, r);
    return `M${C0},${C0} L${a.x},${a.y} A${r},${r} 0 0,1 ${b.x},${b.y} Z`;
  };
  const cards = [
    { d: 0, ar: L('شمال', 'North'), en: 'N' }, { d: 90, ar: L('شرق', 'East'), en: 'E' },
    { d: 180, ar: L('جنوب', 'South'), en: 'S' }, { d: 270, ar: L('غرب', 'West'), en: 'W' },
  ];
  return (
    <Svg width={size} height={size} viewBox="0 0 340 340">
      <Defs>
        <RadialGradient id="face" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor="#0d2a66" />
          <Stop offset="0.7" stopColor="#081b45" />
          <Stop offset="1" stopColor="#050f2b" />
        </RadialGradient>
        <RadialGradient id="beam" cx="50%" cy="50%" r="50%">
          <Stop offset="0.35" stopColor={G_GREEN} stopOpacity="0.05" />
          <Stop offset="1" stopColor={G_GREEN} stopOpacity="0.75" />
        </RadialGradient>
        <RadialGradient id="core" cx="50%" cy="40%" r="60%">
          <Stop offset="0" stopColor="#0c2457" />
          <Stop offset="1" stopColor="#050f28" />
        </RadialGradient>
      </Defs>
      {/* توهّج خارجي */}
      <Circle cx={C0} cy={C0} r={140} fill="none" stroke="#2f6bff" strokeOpacity={0.12} strokeWidth={16} />
      <Circle cx={C0} cy={C0} r={140} fill="none" stroke="#2f6bff" strokeOpacity={0.25} strokeWidth={7} />
      <Circle cx={C0} cy={C0} r={137} fill="url(#face)" stroke="#4d8dff" strokeWidth={2.5} />
      {/* حرارة كل جهة (٢٤) */}
      {bins.map((v, i) => {
        const t = v === null || !calc.ready ? -1 : (v - calc.min) / Math.max(1, calc.max - calc.min);
        const color = v === null ? 'rgba(120,160,230,0.16)' : t < 0 ? HEAT[2] : HEAT[Math.round(t * (HEAT.length - 1))];
        const a = at(i * STEP - 6.2, 128), b = at(i * STEP + 6.2, 128);
        return <Path key={i} d={`M${a.x},${a.y} A128,128 0 0,1 ${b.x},${b.y}`} stroke={color} strokeWidth={6} fill="none" strokeLinecap="round" />;
      })}
      {/* شعاع الاتجاه الأخضر */}
      {calc.target !== undefined && <Path d={wedge(calc.target, 17, 121)} fill="url(#beam)" />}
      {/* التدريج */}
      {Array.from({ length: 72 }, (_, i) => {
        const major = i % 6 === 0;
        const a = at(i * 5, 120), b = at(i * 5, major ? 105 : 112);
        return <Line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#cfe0ff" strokeOpacity={major ? 0.85 : 0.35} strokeWidth={major ? 2.4 : 1.3} strokeLinecap="round" />;
      })}
      {/* الجهات */}
      {cards.map(c => {
        const p = at(c.d, 154);
        const n = c.d === 0;
        return (
          <G key={c.d}>
            <SvgText x={p.x} y={p.y - 4} fontSize={11} fontWeight="700" fill={n ? '#ffffff' : '#a9bddf'} textAnchor="middle">{c.ar}</SvgText>
            <SvgText x={p.x} y={p.y + 10} fontSize={13} fontWeight="800" fill={n ? '#ffffff' : '#a9bddf'} textAnchor="middle">{c.en}</SvgText>
          </G>
        );
      })}
      {/* مؤشر الجوال (فوق ثابت) */}
      <Path d="M170 30 L180 50 L170 45 L160 50 Z" fill="#ffffff" />
      {/* اتجاهك المحفوظ */}
      {saved && (() => { const p = at(saved.deg, 128); return <Circle cx={p.x} cy={p.y} r={5} fill="#ffffff" stroke="#1f47c9" strokeWidth={2} />; })()}
      {/* برجك الحقيقي بالـ GPS */}
      {geo && (() => {
        const p = at(geo.bearing, 96);
        return (
          <G>
            <Circle cx={p.x} cy={p.y} r={9} fill={G_AMBER} stroke="#ffffff" strokeWidth={2} />
            <Circle cx={p.x} cy={p.y} r={3} fill="#0d2350" />
          </G>
        );
      })()}
      {/* أسهم الأبراج من «المسح التلقائي» */}
      {arrows.map((ar, i) => {
        const c = ARROW_COLORS[i % ARROW_COLORS.length];
        const on = !picked || picked.key === ar.key;
        const p = at(ar.bearing, 146);
        return (
          <G key={ar.key} opacity={on ? 1 : 0.35}>
            <Circle cx={p.x} cy={p.y} r={9} fill={c} stroke="#ffffff" strokeWidth={1.5} strokeDasharray={ar.sure ? undefined : '3 2'} />
            <SvgText x={p.x} y={p.y + 4} fontSize={10.5} fontWeight="800" fill="#0d2350" textAnchor="middle">{String(i + 1)}</SvgText>
          </G>
        );
      })}
      {/* القلب */}
      <Circle cx={C0} cy={C0} r={82} fill="none" stroke={ok ? G_GREEN : '#2f6bff'} strokeOpacity={0.25} strokeWidth={8} />
      <Circle cx={C0} cy={C0} r={80} fill="url(#core)" stroke={ok ? G_GREEN : '#3d7bff'} strokeOpacity={0.8} strokeWidth={1.8} />
      {/* سهم الاتجاه على الحافة */}
      {calc.target !== undefined && (() => {
        const tip = at(calc.target, 132), l = at(calc.target - 7, 106), r = at(calc.target + 7, 106), m = at(calc.target, 112);
        return <Path d={`M${tip.x},${tip.y} L${l.x},${l.y} L${m.x},${m.y} L${r.x},${r.y} Z`} fill={tColor} stroke="#eafff3" strokeWidth={1.4} strokeLinejoin="round" />;
      })()}
    </Svg>
  );
}

/** النص داخل البوصلة */
function CenterInfo({ size, calc, found, picked, saved, geo, distKm }: {
  size: number; calc: { ready: boolean; scanned: number; target?: number }; found: boolean;
  picked: SweepArrow | null; saved: Saved | null; geo: { bearing: number; km: number } | null; distKm?: number;
}) {
  const k = size / 340;
  const has = calc.target !== undefined;
  const label = picked ? `اتجاه ${picked.title}` : calc.ready ? 'اتجاه البرج الأفضل' : saved ? 'اتجاهك المحفوظ' : geo ? 'اتجاه برجك' : 'لف الأنتينا';
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: (170 - 78) * k, height: 156 * k, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
        <Svg width={24 * k} height={24 * k} viewBox="0 0 30 30">
          <Path d="M15 8 L9 28 M15 8 L21 28 M11 21 L19 21 M12.5 15 L17.5 15" stroke="#ffffff" strokeWidth={2} strokeLinecap="round" fill="none" />
          <Path d="M9 4 Q6 8 9 12 M21 4 Q24 8 21 12 M5.5 2 Q1 8 5.5 14 M24.5 2 Q29 8 24.5 14" stroke="#ffffff" strokeWidth={1.6} strokeLinecap="round" fill="none" />
        </Svg>
        {(found || has) && (
          <View style={{ width: 14 * k, height: 14 * k, borderRadius: 999, backgroundColor: G_GREEN, alignItems: 'center', justifyContent: 'center', marginLeft: -6 * k }}>
            <Icon name="check" size={9 * k} color="#04122e" stroke={3.6} />
          </View>
        )}
      </View>
      <Text style={{ color: TXT, fontSize: 12.5 * k, fontWeight: '700', lineHeight: 18 * k, marginTop: 2 * k }} numberOfLines={1}>{found ? 'هنا أفضل اتجاه، ثبّتها' : label}</Text>
      {has ? (
        <>
          <Text style={{ color: G_GREEN, fontSize: 36 * k, fontWeight: '900', writingDirection: 'ltr', lineHeight: 40 * k }}>{`${Math.round(norm(calc.target as number))}°`}</Text>
          <Text style={{ color: G_GREEN, fontSize: 13 * k, fontWeight: '800', lineHeight: 18 * k }}>{`(${dirName(calc.target as number)})`}</Text>
        </>
      ) : (
        <>
          <Text style={{ color: TXT, fontSize: 34 * k, fontWeight: '900', writingDirection: 'ltr', lineHeight: 42 * k }}>{`${calc.scanned}/${BINS}`}</Text>
          <Text style={{ color: TXT2, fontSize: 12 * k, fontWeight: '700' }}>جهات ممسوحة</Text>
        </>
      )}
      {distKm !== undefined && (
        <View style={{ marginTop: 4 * k, paddingHorizontal: 12 * k, paddingVertical: 2 * k, borderRadius: 999, backgroundColor: 'rgba(80,130,230,0.16)', borderWidth: 1, borderColor: 'rgba(120,160,240,0.3)', alignItems: 'center' }}>
          <Text style={{ color: TXT2, fontSize: 9.5 * k, fontWeight: '700', lineHeight: 14 * k }}>المسافة التقريبية</Text>
          <Text style={{ color: TXT, fontSize: 14 * k, fontWeight: '800', lineHeight: 18 * k }}>{fmtKm(distKm)}</Text>
        </View>
      )}
    </View>
  );
}

// ═══ الترويسة ═══
function Header({ connected, onHelp }: { connected: boolean; onHelp: () => void }) {
  const nav = useRouter();
  return (
    <View style={s.header}>
      <Pressable onPress={() => nav.back()} style={s.roundBtn} accessibilityLabel="رجوع" hitSlop={6}>
        <Icon name="chevron" size={20} color={TXT} stroke={2.2} />
      </Pressable>
      <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
          <Text style={s.title} numberOfLines={1} adjustsFontSizeToFit>توجيه الانتينا</Text>
          <Icon name="target" size={22} color={G_BLUE} stroke={2.4} />
        </View>
        <Text style={s.sub} numberOfLines={1} adjustsFontSizeToFit>تحديد افضل برج ورفع قوة الإشارة</Text>
      </View>
      <View style={[s.conn, !connected && { borderColor: 'rgba(169,189,223,0.4)', backgroundColor: 'rgba(169,189,223,0.08)' }]}>
        <Text style={[s.connTxt, !connected && { color: TXT2 }]}>{connected ? 'متصل' : 'يتصل…'}</Text>
        <Icon name="wifi" size={15} color={connected ? G_GREEN : TXT2} stroke={2.4} />
      </View>
      <Pressable onPress={onHelp} style={s.roundBtn} accessibilityLabel="شرح" hitSlop={6}>
        <Text style={{ color: TXT, fontSize: 18, fontWeight: '800' }}>?</Text>
      </Pressable>
    </View>
  );
}

// ═══ مربع قياس ═══
const LVL = [
  { t: 'ضعيفة', bg: 'rgba(255,107,107,0.85)', fg: '#ffffff' },
  { t: 'مقبولة', bg: '#f5a623', fg: '#2a1600' },
  { t: 'جيدة', bg: '#22c97c', fg: '#04122e' },
  { t: 'ممتازة', bg: '#20d98a', fg: '#04122e' },
];
function Stat({ label, icon, tone, value, unit, lvl }: { label: string; icon: IconName; tone: string; value?: number; unit: string; lvl?: number }) {
  const c = lvl === undefined ? null : LVL[lvl];
  return (
    <View style={s.stat}>
      <Icon name={icon} size={20} color={tone} stroke={2.2} />
      <Text style={s.statLbl}>{label}</Text>
      <Text style={s.statVal} numberOfLines={1} adjustsFontSizeToFit>
        {value === undefined ? '—' : `${Math.round(value)}`}<Text style={s.statUnit}>{` ${unit}`}</Text>
      </Text>
      {c ? <View style={[s.statChip, { backgroundColor: c.bg }]}><Text style={[s.statChipTxt, { color: c.fg }]}>{c.t}</Text></View> : <View style={s.statLine} />}
    </View>
  );
}

function Live({ label, icon, color, v, unit }: { label: string; icon: IconName; color: string; v?: number | string; unit?: string }) {
  return (
    <View style={s.live}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={s.liveLbl}>{label}</Text>
        <Icon name={icon} size={15} color={color} stroke={2.2} />
      </View>
      <Text style={s.liveVal} numberOfLines={1} adjustsFontSizeToFit>
        {v === undefined || v === '' ? '—' : typeof v === 'number' ? `${Math.round(v)}` : v}
        {v !== undefined && v !== '' && unit ? <Text style={s.liveUnit}>{` ${unit}`}</Text> : null}
      </Text>
    </View>
  );
}

function Steps({ n }: { n: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
      {[1, 2, 3, 4].map(i => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center' }}>
          {i > 1 && <View style={{ width: 22, height: 2, backgroundColor: i <= n ? G_GREEN : 'rgba(169,189,223,0.35)' }} />}
          <View style={{ width: i === n ? 13 : 10, height: i === n ? 13 : 10, borderRadius: 999, backgroundColor: i <= n ? G_GREEN : 'rgba(169,189,223,0.45)' }} />
        </View>
      ))}
    </View>
  );
}

/** الراوتر والأسهم الخضر حوله */
function RouterArt({ w }: { w: number }) {
  return (
    <Svg width={w} height={(w * 78) / 118} viewBox="0 0 118 78">
      <Defs>
        <SvgLinear id="rb" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#ffffff" />
          <Stop offset="1" stopColor="#c9d6ea" />
        </SvgLinear>
      </Defs>
      <Path d="M14 52 A45 14 0 0 0 104 52" stroke={G_GREEN} strokeWidth={4} fill="none" strokeLinecap="round" />
      <Path d="M100 44 L106 53 L95 55 Z" fill={G_GREEN} />
      <Path d="M104 38 A45 14 0 0 0 14 38" stroke={G_GREEN} strokeWidth={4} fill="none" strokeLinecap="round" strokeOpacity={0.9} />
      <Path d="M18 46 L12 37 L23 35 Z" fill={G_GREEN} />
      <Rect x={41} y={4} width={4} height={34} rx={2} fill="#e9f0fa" />
      <Rect x={73} y={4} width={4} height={34} rx={2} fill="#e9f0fa" />
      <Path d="M30 36 L88 36 L94 50 L24 50 Z" fill="url(#rb)" />
      <Rect x={24} y={50} width={70} height={6} rx={2} fill="#9fb3d1" />
      <Rect x={40} y={45} width={38} height={2} rx={1} fill="#3d86ff" />
      {[46, 52, 58, 64, 70].map(x => <Circle key={x} cx={x} cy={41} r={1.2} fill="#3d86ff" />)}
    </Svg>
  );
}

/** أنتينا لوحية على عمود + موجات */
function AntennaArt() {
  return (
    <Svg width={96} height={130} viewBox="0 0 96 130">
      <Defs>
        <SvgLinear id="pn" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#ffffff" />
          <Stop offset="1" stopColor="#b9c9e2" />
        </SvgLinear>
        <SvgLinear id="hill" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#123170" />
          <Stop offset="1" stopColor="#071637" />
        </SvgLinear>
      </Defs>
      <Path d="M0 118 Q30 100 60 112 T96 106 L96 130 L0 130 Z" fill="url(#hill)" />
      <Rect x={31} y={62} width={5} height={58} rx={2} fill="#8ea3c4" />
      <Path d="M14 20 L44 12 L48 66 L18 74 Z" fill="url(#pn)" />
      <Path d="M44 12 L50 14 L54 64 L48 66 Z" fill="#8fa5c6" />
      {[0, 1, 2].map(i => (
        <Path key={i} d={`M${60 + i * 9} ${28 - i * 6} Q${70 + i * 11} 42 ${60 + i * 9} ${56 + i * 6}`} stroke={G_GREEN} strokeWidth={3.4} strokeOpacity={1 - i * 0.22} fill="none" strokeLinecap="round" />
      ))}
    </Svg>
  );
}

/** خريطة مبسّطة: بيتك بالنص والأبراج حسب اتجاهها ومسافتها (الشمال فوق) */
function TowerMap({ towers, bestKey }: { towers: { key: string; bearing: number; km: number }[]; bestKey?: string; heading: number }) {
  const [w, setW] = useState(300);
  const H = 170;
  const cx = w / 2, cy = H / 2;
  const maxKm = Math.max(1, ...towers.map(t => t.km));
  const Rm = Math.min(cx, cy) - 22;
  const pos = (t: { bearing: number; km: number }) => {
    const r = (0.5 + 0.5 * (t.km / maxKm)) * Rm;
    const a = (t.bearing * Math.PI) / 180;
    return { x: cx + Math.sin(a) * r * 1.55, y: cy - Math.cos(a) * r };
  };
  const best = towers.find(t => t.key === bestKey);
  return (
    <View onLayout={e => setW(Math.round(e.nativeEvent.layout.width))} style={{ height: H, borderRadius: 16, overflow: 'hidden', backgroundColor: '#0a1a3f', borderWidth: 1, borderColor: EDGE }}>
      <Svg width={w} height={H}>
        {/* شوارع */}
        {[0.12, 0.33, 0.58, 0.81].map(f => <Line key={`v${f}`} x1={w * f} y1={0} x2={w * f + 30} y2={H} stroke="#1a3266" strokeWidth={f === 0.58 ? 5 : 2.5} />)}
        {[0.22, 0.52, 0.8].map(f => <Line key={`h${f}`} x1={0} y1={H * f} x2={w} y2={H * f - 18} stroke="#1a3266" strokeWidth={f === 0.52 ? 5 : 2.5} />)}
        <Line x1={0} y1={H * 0.95} x2={w * 0.6} y2={0} stroke="#16295a" strokeWidth={2} />
        {/* دوائر حول بيتك */}
        <Circle cx={cx} cy={cy} r={46} fill="#2f6bff" fillOpacity={0.12} stroke="#3d86ff" strokeOpacity={0.4} />
        <Circle cx={cx} cy={cy} r={28} fill="#2f6bff" fillOpacity={0.18} />
        {best && (() => { const p = pos(best); return <Line x1={cx} y1={cy} x2={p.x} y2={p.y} stroke={G_GREEN} strokeWidth={2} strokeDasharray="5 4" />; })()}
        {towers.map(t => {
          const p = pos(t);
          const on = t.key === bestKey;
          const c = on ? G_GREEN : '#c9d6ea';
          return (
            <G key={t.key}>
              <Circle cx={p.x} cy={p.y} r={on ? 14 : 11} fill="#0b1c44" stroke={c} strokeWidth={2.2} />
              <Path d={`M${p.x} ${p.y - 6} L${p.x - 4} ${p.y + 6} M${p.x} ${p.y - 6} L${p.x + 4} ${p.y + 6} M${p.x - 2.4} ${p.y + 1.5} L${p.x + 2.4} ${p.y + 1.5}`} stroke={c} strokeWidth={1.6} strokeLinecap="round" />
            </G>
          );
        })}
        {/* بيتك */}
        <Circle cx={cx} cy={cy} r={15} fill="#2f6bff" stroke="#ffffff" strokeWidth={2.5} />
        <Path d={`M${cx - 6} ${cy + 1} L${cx} ${cy - 6} L${cx + 6} ${cy + 1} M${cx - 4} ${cy} L${cx - 4} ${cy + 6} L${cx + 4} ${cy + 6} L${cx + 4} ${cy}`} stroke="#ffffff" strokeWidth={2} fill="none" strokeLinejoin="round" />
        {/* الشمال */}
        <Circle cx={w - 22} cy={22} r={14} fill="#0b1c44" stroke="rgba(169,189,223,0.5)" />
        <SvgText x={w - 22} y={27} fontSize={12} fontWeight="800" fill="#ffffff" textAnchor="middle">N</SvgText>
      </Svg>
      {towers.map(t => {
        const p = pos(t);
        const on = t.key === bestKey;
        // الفقاعة بالجهة البعيدة عن بيتك (عشان ما تغطيه)، ولو ما فيه مكان تحت تروح جنب البرج
        const bw = on ? 112 : 58, bh = on ? 38 : 22, gap = on ? 17 : 14;
        let left = p.x - bw / 2;
        let top = p.y < cy ? p.y - gap - bh : p.y + gap;
        if (top < 2 || top + bh > H - 2) {
          top = p.y - bh / 2;
          left = p.x < cx ? p.x - gap - bw : p.x + gap;
        }
        left = Math.max(4, Math.min(w - bw - 4, left));
        return (
          <View key={`l${t.key}`} pointerEvents="none" style={[s.mapTag, { left, top: Math.max(2, Math.min(H - bh - 2, top)), width: bw, height: bh },
            on && { borderColor: G_GREEN, backgroundColor: 'rgba(8,42,40,0.95)' }]}>
            {on && <Text style={s.mapTagT}>البرج الأفضل</Text>}
            <Text style={[s.mapTagV, on && { color: G_GREEN }]}>{on ? `${fmtKm(t.km)} | ${Math.round(t.bearing)}°` : fmtKm(t.km)}</Text>
          </View>
        );
      })}
    </View>
  );
}

// ═══ لقينا الاتجاه ═══
function FoundCard({ cur, start, deg, onSave, onReset, saved }: {
  cur: { rsrp?: number; sinr?: number } | null; start: { rsrp?: number; sinr?: number } | null; deg: number;
  onSave: () => void; onReset: () => void; saved: boolean;
}) {
  const dR = cur?.rsrp !== undefined && start?.rsrp !== undefined ? Math.round(cur.rsrp - start.rsrp) : undefined;
  const dS = cur?.sinr !== undefined && start?.sinr !== undefined ? Math.round(cur.sinr - start.sinr) : undefined;
  const fmt = (v?: number) => (v === undefined ? '—' : v > 0 ? `+${v}` : `${v}`);
  const col = (v?: number) => (v === undefined || v === 0 ? TXT : v > 0 ? G_GREEN : '#ff8a8a');
  const good = (dR ?? 0) + (dS ?? 0) > 2;
  return (
    <View style={[s.card, { borderColor: G_GREEN }]}>
      <View style={s.titleRow}>
        <Icon name="check" size={20} color={G_GREEN} stroke={2.6} />
        <Text style={s.h2}>هنا أفضل اتجاه، ثبّتها</Text>
      </View>
      <Text style={s.cellSub}>الجوال اهتز مرتين · لا تحرّكها بعد</Text>
      <View style={s.row3}>
        {[
          { l: 'القوة', v: fmt(dR), u: 'dB', c: col(dR) },
          { l: 'الصفاء', v: fmt(dS), u: 'dB', c: col(dS) },
          { l: 'الاتجاه', v: `${Math.round(norm(deg))}°`, u: dirName(deg), c: TXT },
        ].map(x => (
          <View key={x.l} style={s.live}>
            <Text style={s.liveLbl}>{x.l}</Text>
            <Text style={[s.liveVal, { color: x.c }]} numberOfLines={1} adjustsFontSizeToFit>{x.v}<Text style={s.liveUnit}>{` ${x.u}`}</Text></Text>
          </View>
        ))}
      </View>
      <Text style={[s.cellSub, { color: good ? G_GREEN : TXT2 }]}>
        {good ? 'الإشارة تحسّنت بشكل واضح · السرعة المتوقعة أعلى' : 'هذا أقوى اتجاه لقيناه من الجهات اللي مسحتها'}
      </Text>
      <View style={{ flexDirection: 'row-reverse', gap: 10 }}>
        <Pressable onPress={onSave} style={[s.ghostBtn, { flex: 1, backgroundColor: 'rgba(32,217,138,0.16)', borderColor: G_GREEN }]}>
          <Icon name={saved ? 'check' : 'pin'} size={18} color={G_GREEN} stroke={2.2} />
          <Text style={[s.ghostTxt, { color: G_GREEN }]}>{saved ? 'انحفظ الاتجاه' : 'احفظ الاتجاه'}</Text>
        </Pressable>
        <Pressable onPress={onReset} style={[s.ghostBtn, { flex: 1 }]}>
          <Icon name="refresh" size={18} color="#9cc2ff" stroke={2.2} />
          <Text style={s.ghostTxt}>دوّر من جديد</Text>
        </Pressable>
      </View>
    </View>
  );
}

// ═══ صف برج بأسماء مفهومة ═══
function CellRow({ c }: { c: CellTower }) {
  const mhz = c.band ? (c.tech === 'NR' ? NR_FREQ : BAND_FREQ)[c.band] : undefined;
  const n = mhz ? parseInt(mhz, 10) : 0;
  const hint = !n ? '' : n < 1000 ? 'يوصل بعيد' : n < 2300 ? 'توازن بين السرعة والمدى' : 'سريع لو البرج قريب';
  const title = c.kind === 'serving' ? 'البرج اللي متصل عليه' : c.kind === 'secondary' ? 'برج مدموج معه' : 'برج احتياطي';
  const lv = c.rsrp === undefined ? undefined : c.rsrp >= -90 ? 2 : c.rsrp >= -105 ? 1 : 0;
  const chip = lv === undefined ? null : [
    { t: 'ضعيف', bg: 'rgba(255,107,107,0.2)', fg: '#ff9d9d' },
    { t: 'متوسط', bg: 'rgba(255,182,72,0.2)', fg: '#ffcf85' },
    { t: 'قوي', bg: 'rgba(32,217,138,0.2)', fg: '#6cf0b4' },
  ][lv];
  const nr = c.tech === 'NR';
  return (
    <View style={s.cellRow}>
      <View style={[s.bubble, { width: 38, height: 38, backgroundColor: nr ? 'rgba(124,92,255,0.22)' : 'rgba(58,160,255,0.2)' }]}>
        <Icon name={nr ? 'spark' : 'tower'} size={18} color={nr ? '#a993ff' : '#5ab4ff'} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.cellTitle}>{nr ? `5G · ${title}` : title}</Text>
        <Text style={s.cellSub}>{[mhz, hint].filter(Boolean).join(' · ') || L('تردد غير معروف', 'Unknown band')}</Text>
      </View>
      {chip && <View style={[s.pill, { backgroundColor: chip.bg }]}><Text style={[s.pillTxt, { color: chip.fg }]}>{chip.t}</Text></View>}
    </View>
  );
}

const s = sheet({
  page: { padding: 14, gap: 14 },
  header: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  roundBtn: { width: 42, height: 42, borderRadius: 999, backgroundColor: 'rgba(20,40,84,0.9)', borderWidth: 1, borderColor: EDGE, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: '900', color: TXT, textAlign: 'center' },
  sub: { fontSize: 12, color: TXT2, textAlign: 'center' },
  conn: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5, paddingVertical: 7, paddingHorizontal: 10, borderRadius: 999, borderWidth: 1.5, borderColor: G_GREEN, backgroundColor: 'rgba(32,217,138,0.1)' },
  connTxt: { fontSize: 13, fontWeight: '800', color: G_GREEN },
  tabs: { flexDirection: 'row-reverse', gap: 6 },
  tab: { flex: 1, height: 44, borderRadius: 16, borderWidth: 1, borderColor: EDGE, backgroundColor: 'rgba(14,28,60,0.85)', flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 6 },
  tabOn: { backgroundColor: '#1f55e0', borderColor: '#6aa2ff', borderWidth: 1.5, shadowColor: '#2f6bff', shadowOpacity: 0.7, shadowRadius: 12, shadowOffset: { width: 0, height: 0 }, elevation: 8 },
  tabTxt: { fontSize: 13, fontWeight: '800', color: TXT2, flexShrink: 1 },
  seg: { flexDirection: 'row-reverse', alignSelf: 'center', backgroundColor: 'rgba(14,28,60,0.9)', borderWidth: 1, borderColor: EDGE, borderRadius: 999, padding: 3, gap: 3 },
  segBtn: { paddingVertical: 7, paddingHorizontal: 34, borderRadius: 999 },
  segTxt: { fontSize: 16, fontWeight: '900', color: TXT2 },
  badge: { position: 'absolute', top: 0, right: 0, flexDirection: 'row-reverse', alignItems: 'center', gap: 7, paddingVertical: 7, paddingHorizontal: 10, borderRadius: 14, borderWidth: 1.5, backgroundColor: '#061a2c', zIndex: 5, elevation: 6 },
  badgeDot: { width: 20, height: 20, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  badgeTxt: { fontSize: 13, fontWeight: '900', color: TXT, textAlign: 'right' },
  badgeSub: { fontSize: 10.5, color: TXT2, textAlign: 'right' },
  row3: { flexDirection: 'row-reverse', gap: 8 },
  row4: { flexDirection: 'row-reverse', gap: 7 },
  stat: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 12, paddingHorizontal: 6, borderRadius: 18, backgroundColor: CARD, borderWidth: 1, borderColor: EDGE },
  statLbl: { fontSize: 12.5, fontWeight: '700', color: TXT, textAlign: 'center' },
  statVal: { fontSize: 22, fontWeight: '900', color: TXT, writingDirection: 'ltr', textAlign: 'center' },
  statUnit: { fontSize: 12, fontWeight: '700', color: TXT2 },
  statChip: { paddingVertical: 2, paddingHorizontal: 14, borderRadius: 999 },
  statChipTxt: { fontSize: 12, fontWeight: '800' },
  statLine: { width: 44, height: 4, borderRadius: 999, backgroundColor: 'rgba(169,189,223,0.25)', marginTop: 6 },
  card: { backgroundColor: CARD, borderRadius: 20, padding: 14, gap: 10, borderWidth: 1, borderColor: EDGE },
  guide: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, padding: 12 },
  targetRing: { width: 50, height: 50, borderRadius: 999, borderWidth: 1.5, borderColor: 'rgba(32,217,138,0.5)', backgroundColor: 'rgba(32,217,138,0.1)', alignItems: 'center', justifyContent: 'center' },
  guideTitle: { fontSize: 17, fontWeight: '900', color: TXT, textAlign: 'right' },
  guideSub: { fontSize: 12.5, lineHeight: 19, color: TXT2, textAlign: 'right' },
  track: { height: 8, borderRadius: 999, backgroundColor: 'rgba(169,189,223,0.2)', flexDirection: 'row-reverse', overflow: 'hidden' },
  rowBetween: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  titleRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  h2: { fontSize: 16.5, fontWeight: '900', color: TXT, textAlign: 'right' },
  sub2: { fontSize: 12.5, color: TXT2, textAlign: 'right' },
  mapTag: { position: 'absolute', borderRadius: 10, borderWidth: 1, borderColor: 'rgba(169,189,223,0.45)', backgroundColor: 'rgba(11,28,68,0.95)', alignItems: 'center', justifyContent: 'center' },
  mapTagT: { fontSize: 11, fontWeight: '800', color: TXT, lineHeight: 15 },
  mapTagV: { fontSize: 11.5, fontWeight: '800', color: TXT, lineHeight: 15 },
  mapBtn: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(169,189,223,0.45)' },
  mapBtnTxt: { fontSize: 12, fontWeight: '800', color: TXT },
  bubble: { width: 42, height: 42, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  cellRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, padding: 10, borderRadius: 16, backgroundColor: 'rgba(8,20,48,0.7)', borderWidth: 1.5, borderColor: 'transparent' },
  cellTitle: { fontSize: 14, fontWeight: '800', color: TXT, textAlign: 'right' },
  cellSub: { fontSize: 12, lineHeight: 18, color: TXT2, textAlign: 'right' },
  pill: { paddingVertical: 5, paddingHorizontal: 12, borderRadius: 999, alignSelf: 'center' },
  pillTxt: { fontSize: 12, fontWeight: '800' },
  live: { flex: 1, gap: 6, paddingVertical: 10, paddingHorizontal: 6, borderRadius: 14, backgroundColor: 'rgba(8,20,48,0.75)', borderWidth: 1, borderColor: EDGE },
  liveLbl: { fontSize: 12, fontWeight: '800', color: TXT2 },
  liveVal: { fontSize: 16, fontWeight: '900', color: TXT, writingDirection: 'ltr', textAlign: 'center' },
  liveUnit: { fontSize: 9.5, fontWeight: '700', color: TXT2 },
  tip: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 999, backgroundColor: 'rgba(8,20,48,0.75)', borderWidth: 1, borderColor: EDGE },
  tipDot: { width: 18, height: 18, borderRadius: 999, backgroundColor: G_GREEN, alignItems: 'center', justifyContent: 'center' },
  tipTxt: { flex: 1, fontSize: 12, color: TXT, textAlign: 'right' },
  tool: { flex: 1, alignItems: 'center', gap: 8, paddingVertical: 14, paddingHorizontal: 4, borderRadius: 16, backgroundColor: 'rgba(8,20,48,0.75)', borderWidth: 1, borderColor: EDGE },
  toolTxt: { fontSize: 11.5, lineHeight: 15, fontWeight: '800', color: TXT, textAlign: 'center' },
  ghostBtn: {
    height: 48, borderRadius: 999, borderWidth: 1.5, borderColor: EDGE, backgroundColor: 'rgba(20,40,84,0.9)',
    flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8, alignSelf: 'stretch', paddingHorizontal: 16,
  },
  ghostTxt: { fontSize: 15, fontWeight: '800', color: '#9cc2ff' },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row-reverse', gap: 10, paddingHorizontal: 14, paddingTop: 10, backgroundColor: 'rgba(4,10,28,0.94)' },
  goBtn: { height: 64, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 14, borderWidth: 1.5, borderColor: '#7dffc0', borderRadius: 22 },
  playRing: { width: 38, height: 38, borderRadius: 999, borderWidth: 2.5, borderColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  goTxt: { fontSize: 19, fontWeight: '900', color: '#ffffff', textAlign: 'center' },
  goSub: { fontSize: 11.5, fontWeight: '600', color: 'rgba(255,255,255,0.9)', textAlign: 'center' },
  gear: { width: 64, height: 64, borderRadius: 20, backgroundColor: 'rgba(20,40,84,0.95)', borderWidth: 1, borderColor: EDGE, alignItems: 'center', justifyContent: 'center' },
});
