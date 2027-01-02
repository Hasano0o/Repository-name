/**
 * 🤖 «الضبط الشامل» — المساعد يدير الراوتر بنفسه: يفحص، يختار أفضل تردد وبرج وقناة، ويقارن قبل وبعد.
 * المحرك في src/assistant/autopilot.ts (كل تغيير بأمان ويرجع لو صار أسوأ).
 */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, ScrollView, Switch, View as RNView } from 'react-native';
import { View, Text, Pressable } from '../../src/i18n/rn';
import { useLocalSearchParams, router, Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useAutoStart } from '../../src/assistant/auto';
import { SavedRouter, getRouter } from '../../src/store/routers';
import { driverById } from '../../src/drivers/registry';
import { runAutopilot, freshSteps, PilotStep, Measure, StepStatus, scanPlan, choiceFromPlan, revertPilot, PilotReport, towerPin, TowerPin } from '../../src/assistant/autopilot';
import { PilotPlan, PlanKey, planDuration } from '../../src/assistant/pilotPlan';
import { setTowerTry } from '../../src/store/towerTry';
import { setConsent } from '../../src/services/community';
import { Icon, IconName } from '../../src/ui/Icon';
import { BigSwitch, CtaButton, FootShield, GainTile, Gauge, GearBox, GlassCard, GlowCard, Goals, Heading, InfoDot, PilotPage, PilotTop, Pill, PK, Sparkles } from '../../src/ui/PilotKit';
import { PilotLive } from '../../src/ui/PilotLive';
import { Spin } from '../../src/ui/Progress';
import { LiveStep, LiveTry, SECS_FINAL } from '../../src/assistant/pilotProgress';
import { isDark } from '../../src/ui/theme';
import { FONT } from '../../src/ui/fonts';
import { SigBars } from '../../src/ui/LockDeck';
import { sheet, LOCALE } from '../../src/i18n';
import { getHealer, setHealerOn, HealerState } from '../../src/store/healer';
import { startMonitor } from '../../src/tasks/monitor';
import { runHealerNow } from '../../src/tasks/healer';

type Tone = 'green' | 'grey' | 'amber' | 'red' | 'blue';
const ST: Record<StepStatus, { word: string; tone: Tone; check?: boolean }> = {
  wait: { word: 'بالدور', tone: 'grey' },
  run: { word: 'شغّال', tone: 'blue' },
  done: { word: 'تم', tone: 'blue', check: true },
  ok: { word: 'تحسّن', tone: 'green', check: true },
  same: { word: 'الحالي أفضل', tone: 'green', check: true },
  skip: { word: 'تخطّيناها', tone: 'grey' },
  fail: { word: 'ما ضبط', tone: 'red' },
};

/** صفوف «نتائج الفحص»: قبل ← بعد (نفس منطق التذبذب الطبيعي القديم: فرق صغير = ما تغيّر شي) */
const ROWS: { k: keyof Measure; label: string; unit: string; icon: IconName; lowerBetter?: boolean; min: number }[] = [
  { k: 'rsrp', label: 'قوة 4G', unit: 'dBm', icon: 'chart', min: 3 },
  { k: 'sinr', label: 'صفاء 4G', unit: 'dB', icon: 'trend', min: 3 },
  { k: 'nrRsrp', label: 'قوة 5G', unit: 'dBm', icon: 'antenna', min: 3 },
  { k: 'ping', label: 'البنق', unit: 'ms', icon: 'clock', lowerBetter: true, min: 8 },
  { k: 'jitter', label: 'التذبذب', unit: 'ms', icon: 'trend', lowerBetter: true, min: 5 },
  { k: 'game', label: 'درجة اللعب', unit: '/100', icon: 'game', min: 8 },
];
function verdictOf(row: typeof ROWS[number], b?: number, a?: number): 'better' | 'worse' | 'same' {
  if (b === undefined || a === undefined) return 'same';
  const th = row.lowerBetter ? Math.max(row.min, Math.abs(b) * 0.15) : row.min;
  const d = a - b;
  if (Math.abs(d) <= th) return 'same';
  return (row.lowerBetter ? d < 0 : d > 0) ? 'better' : 'worse';
}
/** الأرقام السالبة تنقلب بالعربي (72-) — نثبّتها يسار←يمين */
const num = (v?: number) => (v === undefined ? '—' : `\u200E${Math.round(v)}`);

const ROW_ICON: Record<PlanKey, { icon: IconName; fg: string; bg: string; edge: string; to: string }> = isDark
  ? {
      band: { icon: 'chart', fg: '#4af08a', bg: '#0a4a35', edge: '#1c7a55', to: 'bands' },
      tower: { icon: 'antenna', fg: '#e08aff', bg: '#321a70', edge: '#6a3ab8', to: 'towers' },
      wifi: { icon: 'wifi', fg: '#5fe0ff', bg: '#0a3288', edge: '#2a62d0', to: 'wifiboost' },
    }
  : {
      band: { icon: 'chart', fg: '#0a9a42', bg: '#c8f7d8', edge: '#c8f7d8', to: 'bands' },
      tower: { icon: 'antenna', fg: '#8a2be2', bg: '#ecd6fb', edge: '#ecd6fb', to: 'towers' },
      wifi: { icon: 'wifi', fg: '#0a78f0', bg: '#c3e4ff', edge: '#c3e4ff', to: 'wifiboost' },
    };
const ROW_TITLE: Record<PlanKey, string> = { band: 'أفضل تردد', tower: 'أفضل برج', wifi: 'أفضل قناة واي فاي' };
const ROW_DESC: Record<PlanKey, string> = {
  band: 'إعداد التردد الأنسب لشبكتك',
  tower: 'اختيار البرج الأقرب والأفضل',
  wifi: 'القناة الأنسب لشبكة الواي فاي',
};

export default function AutopilotScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [info, setInfo] = useState<SavedRouter | null>(null);
  const [steps, setSteps] = useState<PilotStep[]>(freshSteps());
  const [status, setStatus] = useState('');
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const [before, setBefore] = useState<Measure | undefined>();
  const [after, setAfter] = useState<Measure | undefined>();
  const [changed, setChanged] = useState<string[]>([]);
  /** آخر تقرير — للإرجاع لو الأرقام صارت أسوأ */
  const [lastRep, setLastRep] = useState<PilotReport | null>(null);
  const [reverting, setReverting] = useState(false);
  const [revertMsg, setRevertMsg] = useState('');
  const revert = async () => {
    if (!info || !lastRep || reverting) return;
    setReverting(true); setRevertMsg('');
    activateKeepAwakeAsync('pilot').catch(() => {});
    try {
      const msg = await revertPilot(info, lastRep, t => alive.current && setStatus(t));
      if (alive.current) { setRevertMsg(`✓ ${msg}`); setChanged([]); setLastRep(null); }
    } catch (e: any) {
      if (alive.current) setRevertMsg(`تعذّر الإرجاع: ${String(e?.message ?? e)} — من صفحة الراوتر اضغط «رجّع الإشارة»`);
    } finally {
      deactivateKeepAwake('pilot');
      if (alive.current) { setReverting(false); setStatus(''); }
    }
  };
  const cancel = useRef(false);
  // ═══ بطاقة التقدّم وقت التجارب ═══
  const [live, setLive] = useState<{ steps: LiveStep[]; startedAt: number; curAt: number; cur?: string } | null>(null);
  const [tryNow, setTryNow] = useState<LiveTry | null>(null);
  const [stopping, setStopping] = useState(false);
  const scroll = useRef<ScrollView>(null), bodyY = useRef(0), shown = useRef(false);
  const onSteps = (st: PilotStep[]) => {
    if (!alive.current) return;
    setSteps(st);
    const cur = st.find(x => x.status === 'run')?.key;
    if (cur) setLive(l => (l && l.cur !== cur ? { ...l, cur, curAt: Date.now() } : l));
  };
  const alive = useRef(true);

  useEffect(() => {
    getRouter(id).then(r => { if (alive.current) setInfo(r); });
    return () => { alive.current = false; cancel.current = true; deactivateKeepAwake('pilot'); };
  }, [id]);

  const zte = !!(info && driverById(info.driverId)?.cellLockRisk);

  // ═══ 🛡️ الحارس ═══
  const [healer, setHealer] = useState<HealerState | null>(null);
  const [showLog, setShowLog] = useState(false);
  useEffect(() => { if (id) getHealer(id).then(h => alive.current && setHealer(h)); }, [id]);
  const toggleHealer = async (on: boolean) => {
    if (!id) return;
    if (on) {
      const ok = await new Promise<boolean>(res => Alert.alert('🛡️ الحارس',
        `مراقبة الراوتر بالخلفية. لو صار «بدون خدمة» أو ضعفت الإشارة أو طاح 5G، ينصلح بالتدريج:\n\n١) تنشيط الراديو\n٢) إعادة الاتصال بالبرج\n٣) إرجاع الراوتر للاختيار التلقائي\n٤) إعادة تشغيل (مرة باليوم كحد أقصى)\n\n• ما ينقطع النت وأحد يحمّل\n• يوصلك إشعار بكل إجراء${Platform.OS === 'ios' ? '\n• على الآيفون النظام يصحّي التطبيق أحياناً بس — المراقبة مو كل ١٥ دقيقة' : ''}`,
        [{ text: 'لا', style: 'cancel', onPress: () => res(false) }, { text: 'شغّله', onPress: () => res(true) }]));
      if (!ok) return;
    }
    await setHealerOn(id, on, startMonitor);
    // أول فحص على طول: يحفظ إن عندك 5G الحين (لو طاح بعدين يعرف) ويبان «آخر فحص»
    if (on && info) await runHealerNow(info).catch(() => false);
    const h = await getHealer(id);
    if (alive.current) setHealer(h);
  };

  // ═══ المرحلة ١: فحص صامت (قراءة بس) ← تقرير ═══
  const [plan, setPlan] = useState<PilotPlan | null>(null);
  const [planBefore, setPlanBefore] = useState<Measure | undefined>();
  const [picks, setPicks] = useState<Partial<Record<PlanKey, boolean>>>({});
  const [scanning, setScanning] = useState(false);
  const [scanErr, setScanErr] = useState('');
  /** مشاركة قراءات البرج (نفس موافقة «مجتمع Bandly») — null = ما سألناه */
  const [consent, setConsentS] = useState<'on' | 'off' | null>('on');
  const [hasTower, setHasTower] = useState(false);
  /** راوتر ممكن يرفض فك الخلية (MU5001): مفتاح تجربة الأبراج — null = ما يخصه */
  const [towerAsk, setTowerAsk] = useState<'on' | 'off' | null>(null);
  const answerConsent = (v: 'on' | 'off') => { setConsent(v).catch(() => {}); setConsentS(v); };
  const scan = async () => {
    if (!info || running || scanning) return;
    setScanning(true); setScanErr(''); setDone(false); setPlan(null); setPicks({});
    try {
      const res = await scanPlan(info, t => alive.current && setStatus(t));
      if (!alive.current) return;
      setPlan(res.plan); setPlanBefore(res.before); setBefore(res.before); setAfter(undefined);
      setConsentS(res.consent); setHasTower(!!res.tower); setTowerAsk(res.towerAsk);
    } catch (e: any) {
      if (alive.current) setScanErr(String(e?.message ?? e));
    } finally {
      if (alive.current) { setScanning(false); setStatus(''); }
    }
  };
  const toggleTower = async (on: boolean) => {
    if (!info || running || scanning) return;
    if (on) {
      const ok = await new Promise<boolean>(res => Alert.alert('نفتح تجربة الأبراج؟',
        'نثبّت الراوتر على أقوى الأبراج حولك بالدور، ونفتح تردداتها، ونقيس النقاء والبنق. الأفضل بوضوح يثبت، وغير كذا ترجع خليتك وتردداتك.\n\n⚠️ راوترك ممكن يرفض فك الخلية. وقتها الرجوع يكون تثبيت على نفس خليتك الأصلية، ويبقى مثبّت عليها.\n\n• ممكن يعيد التشغيل مع كل برج (لين ٣ دقائق)\n• لو ما رجعت الخدمة أبد، آخر حل ضبط المصنع — خلّ كلمة الملصق عندك',
        [{ text: 'لا', style: 'cancel', onPress: () => res(false) }, { text: 'افتحها', onPress: () => res(true) }]));
      if (!ok) return;
    }
    try { await setTowerTry(info.id, on); } catch { return; }
    if (!alive.current) return;
    setTowerAsk(on ? 'on' : 'off');
    scan();
  };
  const isOn = (k: PlanKey) => {
    const it = plan?.items.find(i => i.key === k);
    return !!it && (picks[k] ?? it.on);
  };
  const chosen = plan ? plan.items.map(i => ({ ...i, on: isOn(i.key) })) : [];
  const approve = () => {
    if (!plan) return;
    const sel = chosen.filter(i => i.on);
    if (!sel.length) return;
    const cuts = sel.some(i => i.key !== 'wifi');
    Alert.alert('بدء التجارب؟',
      `${sel.map(i => `• ${i.title}`).join('\n')}\n\nالمدة ${planDuration(chosen)}${cuts ? '\n\n• النت بينقطع ثواني مع كل تجربة\n• خلّ جوالك على واي فاي الراوتر وطفّ بيانات الجوال\n• بالآخر نرجّع إعدادك أو نثبّت بس اللي فرق بوضوح' : ''}`,
      [{ text: 'لا', style: 'cancel' }, { text: 'ابدأ', onPress: () => start() }]);
  };

  const start = async () => {
    if (!info || running || !plan) return;
    // التقرير قديم (أكثر من ١٠ دقايق) ← نعيد قياس «قبل» (الاختيارات تبقى)
    const fresh = Date.now() - plan.at < 10 * 60_000;
    const choice = choiceFromPlan(plan, picks);
    cancel.current = false;
    const t0 = Date.now();
    setLive({ steps: [...chosen.filter(i => i.on).map(i => ({ key: i.key, secs: i.secs })), { key: 'final', secs: SECS_FINAL }], startedAt: t0, curAt: t0 });
    setTryNow(null); setStopping(false); shown.current = false;
    setRunning(true); setDone(false); setAfter(undefined); setChanged([]); setSteps(freshSteps());
    if (!fresh) setBefore(undefined);
    activateKeepAwakeAsync('pilot').catch(() => {});
    try {
      const rep = await runAutopilot(info, {
        onSteps,
        onTry: (k, i, n) => alive.current && setTryNow(v => (v && v.key === k && v.i === i && v.n === n ? v : { key: k, i, n, at: Date.now() })),
        onStatus: t => alive.current && setStatus(t),
        onMeasure: (w, m) => { if (!alive.current) return; if (w === 'before') setBefore(m); else setAfter(m); },
        isCancelled: () => cancel.current || !alive.current,
        choice,
        before: fresh ? planBefore : undefined,
      });
      if (alive.current) { setChanged(rep.changed); setLastRep(rep); setRevertMsg(''); setDone(true); setPlan(null); }
    } catch (e: any) {
      if (alive.current) Alert.alert('ما كمّلت', String(e?.message ?? e));
    } finally {
      deactivateKeepAwake('pilot');
      if (alive.current) { setRunning(false); setStatus(''); setLive(null); }
    }
  };

  // المساعد يفتحها بـ auto ← نبدأ بالفحص الصامت بس (ما يغيّر شي) — التجارب تحتاج موافقتك على التقرير
  useAutoStart(!!info && !running && !scanning, scan);

  const proto = info ? driverById(info.driverId) : undefined;
  // تثبيت البرج: نسأل الراوتر المتصل (بعض الأنواع ما ينعرف إلا بعد الدخول) — لين يرد ما نقول «غير متاح»
  const [pin, setPin] = useState<TowerPin | null>(null);
  const [pinAsked, setPinAsked] = useState(false);
  useEffect(() => {
    if (!info) return;
    let on = true;
    towerPin(info).then(p => { if (on) { setPin(p); setPinAsked(true); } });
    return () => { on = false; };
  }, [info, plan]);
  const local = !!info && (info.host === 'demo' || info.host === 'device');
  const cap: Record<PlanKey, boolean> = {
    // قبل ما ينقرا الراوتر ما نقول «غير متاح» (وميض كاذب)
    band: !info || !!(proto?.setBand && proto.readLockState && proto.restoreLockState),
    tower: !info || ((pin ? pin.ok : !pinAsked || !!(proto?.lockCell && proto.readLockState)) && (!proto?.cellLockRisk || towerAsk === 'on')),
    wifi: !info || (!!(proto?.getWifiRadios && proto.setWifiChannel) && !local),
  };
  const [open, setOpen] = useState<PlanKey | null>(null);
  const stepOf = (k: PlanKey) => steps.find(x => x.key === k);
  const showSteps = running || done;
  const phase = running ? 'run' : plan ? 'plan' : 'idle';

  // حبة وحالة كل صف: التجربة الجارية ← اقتراح التقرير ← قدرة الراوتر
  const rowState = (k: PlanKey): { word: string; tone: Tone; check?: boolean; desc: string; note?: string; expandable: boolean } => {
    const st = stepOf(k);
    if (showSteps && st && st.status !== 'wait') {
      const l = ST[st.status];
      return { word: l.word, tone: l.tone, check: l.check, desc: ROW_DESC[k], note: st.status === 'run' ? (live ? undefined : status) : st.note, expandable: false };
    }
    // وقت التجارب: اللي ما جا دورها «بالدور»، مو «ننصح» (كانت تحيّر العضو)
    if (running) return isOn(k) ? { ...ST.wait, desc: ROW_DESC[k], expandable: false } : { word: 'ما اخترتها', tone: 'grey', desc: ROW_DESC[k], expandable: false };
    const it = plan?.items.find(i => i.key === k);
    const sk = plan?.skipped.find(i => i.key === k);
    if (it) return { word: isOn(k) ? 'ننصح' : 'ما ننصح', tone: isOn(k) ? 'green' : 'grey', check: isOn(k), desc: ROW_DESC[k], expandable: true };
    if (sk) return { word: 'غير متاح', tone: 'grey', desc: sk.why, expandable: false };
    if (!cap[k]) return { word: 'غير متاح', tone: 'grey', desc: (k === 'tower' && pin?.note) || 'راوترك ما يدعمها من التطبيق', expandable: false };
    return { word: '', tone: 'grey', desc: ROW_DESC[k], expandable: false };
  };

  const gains: { icon: IconName; tone: 'orange' | 'pink' | 'blue' | 'violet'; title: string; on: boolean }[] = [
    { icon: 'trend', tone: 'orange', title: 'تحليل الاتصال', on: true },
    { icon: 'antenna', tone: 'pink', title: 'أفضل تردد', on: cap.band },
    { icon: 'wifi', tone: 'blue', title: 'شبكة أفضل', on: cap.tower || cap.wifi },
    { icon: 'game', tone: 'violet', title: 'الألعاب', on: true },
  ];

  const showResults = (before || after) && (running || done || !!plan);
  const rows = ROWS.filter(r => before?.[r.k] !== undefined || after?.[r.k] !== undefined);

  return (
    <PilotPage>
      <ScrollView ref={scroll} contentContainerStyle={[s.page, { paddingBottom: insets.bottom + 46 }]} showsVerticalScrollIndicator={false}>
        <PilotTop title="اضبط لي كل شي" sub="ضبط تلقائي لأفضل إعدادات الراوتر" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        <View style={s.body} onLayout={e => { bodyY.current = e.nativeEvent.layout.y; }}>
        <Goals />

        {/* ضبط ذكي وتلقائي = الحارس (مراقبة وإصلاح بالخلفية) */}
        {healer && (
          <GlowCard>
            <View style={s.guardRow}>
              <GearBox />
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
                  <Sparkles size={16} />
                  <Text style={s.guardTitle}>ضبط ذكي وتلقائي</Text>
                </View>
                <Text style={s.guardSub}>{healer.on ? 'شغّال — مراقبة وإصلاح تلقائي بالخلفية، يوصلك إشعار بكل إجراء' : 'تطبيق أفضل الإعدادات بشكل آمن ومتوافق مع جهازك.'}</Text>
              </View>
              <BigSwitch on={healer.on} onPress={() => toggleHealer(!healer.on)} label="ضبط ذكي وتلقائي" />
            </View>
            {healer.on && (
              <Text style={s.logAt}>
                {healer.lastCheckAt
                  ? `آخر فحص: ${new Date(healer.lastCheckAt).toLocaleString(LOCALE, { weekday: 'short', hour: 'numeric', minute: '2-digit' })} · ${healer.lastCheck ?? ''}`
                  : 'ما صار فحص للحين'}
                {Platform.OS === 'ios' ? ' — الآيفون يحدد وقت الفحص بالخلفية، والفحص يصير كل ما تفتح التطبيق' : ''}
              </Text>
            )}
            {!!healer.log?.length && (
              <Pressable onPress={() => setShowLog(v => !v)} style={s.logToggle}>
                <Text style={s.logToggleTxt}>{showLog ? 'اخفِ السجل' : `سجل الإصلاح (${healer.log.length})`}</Text>
              </Pressable>
            )}
            {showLog && [...(healer.log ?? [])].reverse().slice(0, 10).map((l, i) => (
              <View key={l.at + '-' + i} style={s.logRow}>
                <Text style={[s.logTxt, l.ok === true && { color: PK.ok }, l.ok === false && { color: PK.bad }]}>{l.text}</Text>
                <Text style={s.logAt}>{new Date(l.at).toLocaleString(LOCALE, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</Text>
              </View>
            ))}
          </GlowCard>
        )}

        <Heading text="ما الذي سيتم تحسينه؟" />
        <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
          {gains.map(c => <GainTile key={c.title} {...c} />)}
        </View>

        {/* أول شيء: فحص بدون تغيير */}
        {phase === 'idle' && !done && (
          <GlassCard glow={isDark ? '#6a45e0' : '#a8d0f8'} style={{ backgroundColor: isDark ? '#0f1250' : '#e9f2ff' }}>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 9 }}>
              <RNView style={{ alignSelf: 'flex-start', marginTop: 2 }}><InfoDot /></RNView>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.firstT}>أول شيء: فحص بدون تغيير</Text>
                <Text style={s.firstS}>نقرأ إعداداتك الحالية، ونحلل الترددات والأبراج ونقيس الإشارة والبنق، ثم نقترح لك أفضل إعداد. النت ما ينقطع.</Text>
              </View>
              <Gauge />
            </View>
            {scanning && <View style={s.scanRow}><ActivityIndicator color={PK.link} /><Text style={s.note}>{status || 'جاري الفحص…'}</Text></View>}
            {!!scanErr && <Text style={[s.note, { color: PK.bad }]}>{scanErr}</Text>}
          </GlassCard>
        )}

        {/* التقرير */}
        {plan && !running && (
          <GlassCard glow={plan.level === 'good' ? PK.okEdge : plan.level === 'ok' ? PK.warnEdge : PK.badEdge}>
            <Text style={[s.verdict, { color: plan.level === 'good' ? PK.ok : plan.level === 'ok' ? PK.warn : PK.bad }]}>{plan.headline}</Text>
            {plan.facts.map(f => <Text key={f} style={s.fact}>• {f}</Text>)}
            <Text style={s.hint}>✓ هذا كله قراءة — ما غيّرنا شي في الراوتر</Text>
          </GlassCard>
        )}

        {plan && !running && hasTower && consent === null && (
          <GlassCard glow={PK.infoEdge}>
            <Text style={s.planTitle}>تشارك نتايج برجك؟</Text>
            <Text style={s.note}>
              نرسل رقم البرج والترددات المدموجة وقوة الإشارة والبنق بس — بدون موقع ولا رقم جوال ولا اسم.
              كذا نعرف وش أفضل إعداد على كل برج، ونوصي لك ولغيرك من نتايج حقيقية.
            </Text>
            <View style={s.btnRow}>
              <Pressable style={[s.ghost, { borderColor: PK.infoEdge }]} onPress={() => answerConsent('on')}><Text style={[s.ghostTxt, { color: PK.info }]}>شارك</Text></Pressable>
              <Pressable style={[s.ghost, { borderColor: PK.line }]} onPress={() => answerConsent('off')}><Text style={[s.ghostTxt, { color: PK.muted }]}>لا شكراً</Text></Pressable>
            </View>
          </GlassCard>
        )}

        {/* شغّالين الحين — وننزل لها أول ما تبدأ التجارب */}
        {running && live && (
          <View onLayout={e => {
            if (shown.current) return;
            shown.current = true;
            scroll.current?.scrollTo({ y: Math.max(0, bodyY.current + e.nativeEvent.layout.y - insets.top - 12), animated: true });
          }}>
            <PilotLive {...live} tryNow={tryNow} status={status} stopping={stopping}
              title={live.cur === 'final' ? 'المقارنة قبل وبعد' : ROW_TITLE[live.cur as PlanKey] ?? 'قياس اتصالك'} />
          </View>
        )}

        {/* الصفوف الثلاثة */}
          {(['band', 'tower', 'wifi'] as PlanKey[]).map(k => {
            const rs = rowState(k);
            const ic = ROW_ICON[k];
            const it = plan?.items.find(i => i.key === k);
            const isOpen = open === k && rs.expandable && !!it;
            // قبل الفحص الصف يفتح صفحته، وبعد التقرير يفتح تفاصيل الاقتراح
            const now = running && stepOf(k)?.status === 'run';
            const go = phase === 'idle' && !scanning && !rs.word;
            return (
              <View key={k} style={[s.rowBox, now && { borderColor: PK.link, borderWidth: 1.6 }]}>
                <Pressable
                  disabled={!rs.expandable && !go}
                  onPress={() => (go ? router.push(`/${ic.to}/${id}` as Href) : setOpen(isOpen ? null : k))}
                  accessibilityRole="button" accessibilityLabel={ROW_TITLE[k]}
                  style={s.rowTop}>
                  <View style={[s.rowIcon, { backgroundColor: ic.bg, borderColor: ic.edge }]}>{k === 'band' ? <SigBars on={4} size={24} color={ic.fg} /> : <Icon name={ic.icon} size={27} color={ic.fg} stroke={2.3} />}</View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.rowTitle}>{ROW_TITLE[k]}</Text>
                    <Text style={s.rowDesc}>{rs.desc}</Text>
                    {!!rs.note && <Text style={s.rowNote}>{rs.note}</Text>}
                  </View>
                  {now && <Spin size={20} color={PK.link} track={PK.line} />}
                  {rs.word ? <Pill text={rs.word} tone={rs.tone} check={rs.check} /> : go && <View style={[s.chev, s.chevBg]}><Icon name="chevron" size={17} color={PK.chev} stroke={3} /></View>}
                  {rs.expandable && !!rs.word && <View style={[s.chev, isOpen && { transform: [{ rotate: '90deg' }] }]}><Icon name="chevron" size={18} color={PK.sub} stroke={2.6} /></View>}
                </Pressable>
                {k === 'tower' && towerAsk && !running && (
                  <View style={s.rowOpen}>
                    <View style={s.switchRow}>
                      <Switch value={towerAsk === 'on'} disabled={scanning} onValueChange={toggleTower} trackColor={{ true: '#7c5cff', false: PK.track }} thumbColor="#fff" />
                      <Text style={s.fact}>افتح تجربة الأبراج والتوليفات</Text>
                    </View>
                  </View>
                )}
                {isOpen && it && (
                  <View style={s.rowOpen}>
                    <View style={s.switchRow}>
                      <Switch value={isOn(k)} onValueChange={v => setPicks(p => ({ ...p, [k]: v }))} trackColor={{ true: '#7c5cff', false: PK.track }} thumbColor="#fff" />
                      <Text style={s.fact}>جرّبها ضمن الضبط</Text>
                    </View>
                    <Text style={s.fact}>{it.why}</Text>
                    <Text style={[s.fact, { color: PK.warn }]}>⏱ {it.cut}</Text>
                  </View>
                )}
              </View>
            );
          })}
          {running && !live && !!status && !steps.some(x => x.status === 'run') && <Text style={s.note}>{status}</Text>}

        {plan && !running && chosen.some(i => i.on) && plan.tips.length > 0 && (
          <GlassCard glow={PK.warnEdge}>
            <Text style={s.cardTitle}>قبل ما نبدأ</Text>
            {plan.tips.map(t => <Text key={t} style={s.fact}>• {t}</Text>)}
          </GlassCard>
        )}

        {/* نتائج الفحص: بعد الضبط ← قبل الضبط */}
        {showResults && rows.length > 0 && (
          <GlassCard style={{ padding: 14, gap: 12 }}>
            <View style={s.resHead}>
              <Icon name="spark" size={22} color={PK.link} stroke={2.2} />
              <Text style={s.resTitle}>نتائج الفحص</Text>
            </View>
            {done && !changed.length && <Text style={s.hint}>ما تغيّر شي — أي فرق صغير هنا تذبذب طبيعي في الشبكة</Text>}
            <View style={s.resBody}>
              <View style={s.colLabels}>
                {rows.map(r => (
                  <View key={r.k} style={s.cell}>
                    <Text style={s.lblTxt} numberOfLines={1} adjustsFontSizeToFit>{r.label}</Text>
                    <Icon name={r.icon} size={20} color={PK.link} stroke={2.2} />
                  </View>
                ))}
              </View>
              <View style={s.colBefore}>
                <Text style={s.colHead}>قبل الضبط</Text>
                {rows.map(r => (
                  <View key={r.k} style={[s.cell, s.cellBefore]}>
                    <Text style={s.valBefore}>{num(before?.[r.k] as number | undefined)}<Text style={s.unit}> {r.unit}</Text></Text>
                  </View>
                ))}
              </View>
              <View style={s.colArrow}>
                <Text style={s.colHead}> </Text>
                {rows.map(r => <View key={r.k} style={s.cell}><Icon name="back" size={18} color={PK.link} stroke={2.4} /></View>)}
              </View>
              <View style={s.colAfter}>
                <View style={s.colHeadRow}><Text style={s.colHead}>بعد الضبط</Text>{done && <Icon name="check" size={16} color={PK.ok} stroke={3} />}</View>
                {rows.map(r => {
                  const v = done ? verdictOf(r, before?.[r.k] as number | undefined, after?.[r.k] as number | undefined) : 'same';
                  return (
                    <View key={r.k} style={[s.cell, s.cellAfter]}>
                      <Text style={[s.valAfter, v === 'worse' && { color: PK.bad }]}>{num(after?.[r.k] as number | undefined)}<Text style={s.unit}> {r.unit}</Text></Text>
                    </View>
                  );
                })}
              </View>
            </View>
          </GlassCard>
        )}

        {done && lastRep?.worse && changed.length > 0 && (
          <GlassCard glow={PK.badEdge}>
            <Text style={[s.verdict, { color: PK.bad }]}>الأرقام صارت أسوأ بعد التغيير</Text>
            <Text style={s.note}>{lastRep.worse}. تغيّر: {changed.join('، ')}. ممكن تكون زحمة لحظية — تقدر ترجّع كل شي زي ما كان.</Text>
            {reverting && !!status && <Text style={[s.note, { color: PK.info }]}>{status}</Text>}
            <CtaButton text="رجّع إعدادي" icon="refresh" danger busy={reverting} onPress={revert} />
          </GlassCard>
        )}
        {done && !!revertMsg && <Text style={[s.note, { fontWeight: '800' }]}>{revertMsg}</Text>}

        {done && !lastRep?.worse && (
          <GlassCard glow={changed.length ? PK.okEdge : PK.infoEdge}>
            <Text style={[s.verdict, { color: changed.length ? PK.ok : PK.info }]}>
              {changed.length ? `✓ خلصت — حسّنت ${changed.length === 1 ? 'شي واحد' : `${changed.length} أشياء`}` : '✓ خلصت — إعدادك الحالي هو الأفضل'}
            </Text>
            {changed.length > 0 && <Text style={s.note}>تغيّر: {changed.join('، ')}. تلقاها في «سجل التجارب»، وترجّع إعدادك الأصلي من صفحة الراوتر «رجّع الإشارة».</Text>}
            {!changed.length && <Text style={s.note}>لو النت للحين ضعيف، المشكلة غالباً في مكان الراوتر أو اتجاه الأنتنا — جرّب «صيد الإشارة».</Text>}
            {reverting && !!status && <Text style={[s.note, { color: PK.info }]}>{status}</Text>}
            {changed.length > 0 && !!lastRep && <CtaButton text="رجّع كل شي مثل ما كان" icon="refresh" busy={reverting} onPress={revert} />}
            <View style={s.btnRow}>
              <Pressable style={[s.ghost, { borderColor: PK.okEdge }]} onPress={() => router.push(`/speed/${id}` as Href)}><Text style={[s.ghostTxt, { color: PK.ok }]}>اختبر السرعة</Text></Pressable>
              {!changed.length && <Pressable style={[s.ghost, { borderColor: PK.infoEdge }]} onPress={() => router.push(`/hunt/${id}` as Href)}><Text style={[s.ghostTxt, { color: PK.info }]}>وجّه الأنتنا</Text></Pressable>}
            </View>
          </GlassCard>
        )}

        {/* الزر الرئيسي */}
        {running ? (
          <CtaButton text="وقّف ورجّع إعدادي" icon="power" danger busy={stopping} onPress={() => { cancel.current = true; setStopping(true); setStatus('جاري الإيقاف وإرجاع إعدادك…'); }} />
        ) : plan ? (
          <>
            {chosen.some(i => i.on)
              ? <CtaButton text={`موافق — جرّب (${planDuration(chosen)})`} icon="spark" onPress={approve} />
              : <Text style={s.note}>ما اخترت شي نجرّبه — إعدادك يبقى مثل ما هو.</Text>}
            <Pressable style={s.logToggle} onPress={scan} disabled={scanning}>
              <Text style={s.logToggleTxt}>{scanning ? 'جاري الفحص…' : 'افحص من جديد'}</Text>
            </Pressable>
          </>
        ) : (
          <CtaButton text={done ? 'افحص مرة ثانية' : 'افحص بدون تغيير'} icon="star" busy={scanning} disabled={!info} onPress={scan} />
        )}

        {/* تنبيه التوافق */}
        <View style={s.infoBox}>
          <InfoDot />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={s.infoTxt}>قد لا تنطبق بعض الإعدادات على جميع الأجهزة، وذلك حسب نوع وإصدار الراوتر (مثل أجهزة ZTE قد تتطلب وضع مطوّر).</Text>
            {zte && towerAsk !== 'on' && <Text style={s.infoTxt}>راوترك ZTE: نتخطى تثبيت البرج لأنه ممكن يطيّح الراوتر.</Text>}
          </View>
        </View>
        <View style={s.footRow}>
          <FootShield />
          <Text style={s.foot}>ما يتغيّر شيء قبل موافقتك على التقرير. الفحص آمن ولا يغيّر إعدادات الراوتر، وكل تجربة تنقاس ولو صارت أسوأ يرجع إعدادك.</Text>
        </View>
        </View>
      </ScrollView>
    </PilotPage>
  );
}

const s = sheet({
  page: {},
  body: { paddingTop: isDark ? 0 : 6, paddingHorizontal: 16, gap: 11, width: '100%', maxWidth: 620, alignSelf: 'center' },
  guardRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  guardTitle: { color: PK.text, fontSize: 17, lineHeight: 26, fontWeight: '800', textAlign: 'right', flexShrink: 1 },
  guardSub: { color: PK.sub, fontSize: 12, lineHeight: 19, fontWeight: '600', textAlign: 'right' },
  firstT: { color: PK.text, fontSize: 15, lineHeight: 24, fontWeight: '800', textAlign: 'right' },
  firstS: { color: PK.sub, fontSize: 11.5, lineHeight: 18, fontWeight: '600', textAlign: 'right' },
  planTitle: { color: PK.text, fontWeight: '800', fontSize: 16, textAlign: 'center' },
  scanRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 4 },
  verdict: { fontSize: 17, fontWeight: '800', textAlign: 'center' },
  fact: { color: PK.text, fontSize: 13.5, lineHeight: 21, textAlign: 'right' },
  note: { color: PK.sub, fontSize: 13.5, lineHeight: 21, textAlign: 'center' },
  hint: { color: PK.muted, fontSize: 12, textAlign: 'center' },
  cardTitle: { color: PK.sub, fontWeight: '800', fontSize: 14, textAlign: 'center' },
  btnRow: { flexDirection: 'row-reverse', justifyContent: 'center', gap: 10, marginTop: 4 },
  ghost: { borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 8, backgroundColor: PK.inner },
  ghostTxt: { fontWeight: '800', fontSize: 14 },
  rowBox: { backgroundColor: PK.card, borderColor: PK.cardEdge, borderWidth: 1.2, borderRadius: 17, paddingVertical: 5, paddingHorizontal: 7, gap: 7, shadowColor: '#3b62b8', shadowOpacity: isDark ? 0 : 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: isDark ? 0 : 2 },
  rowTop: { flexDirection: 'row-reverse', alignItems: 'center', gap: 11 },
  rowIcon: { width: 48, height: 38, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { color: PK.text, fontSize: 15, lineHeight: 23, fontWeight: '800', textAlign: 'right' },
  rowDesc: { color: PK.sub, fontSize: 11.5, lineHeight: 17, fontWeight: '600', textAlign: 'right' },
  rowNote: { color: PK.link, fontSize: 13, lineHeight: 19, textAlign: 'right', fontWeight: '700', marginTop: 2 },
  chev: { width: 28, alignItems: 'center', justifyContent: 'center', transform: [{ scaleX: -1 }] },
  chevBg: { width: 25, height: 25, borderRadius: 13, marginLeft: 6, backgroundColor: isDark ? 'transparent' : '#e2e9fa' },
  rowOpen: { gap: 6, borderTopWidth: 1, borderColor: PK.line, paddingTop: 8 },
  switchRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  resHead: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8 },
  resTitle: { color: PK.text, fontSize: 19, fontWeight: '800' },
  resBody: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 4 },
  colLabels: { flex: 1.5, paddingTop: 40 },
  colBefore: { flex: 1.3, backgroundColor: PK.before, borderRadius: 16, borderWidth: 1, borderColor: PK.line, paddingBottom: 4, overflow: 'hidden' },
  colAfter: { flex: 1.3, backgroundColor: PK.after, borderRadius: 16, borderWidth: 1.2, borderColor: PK.afterEdge, paddingBottom: 4, overflow: 'hidden' },
  colArrow: { width: 26 },
  colHeadRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 5, height: 40 },
  colHead: { color: PK.text, fontSize: 14, fontWeight: '800', textAlign: 'center', height: 40, lineHeight: 40 },
  cell: { height: 42, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6 },
  cellBefore: { borderTopWidth: 1, borderColor: PK.line },
  cellAfter: { backgroundColor: PK.afterCell, borderRadius: 12, marginHorizontal: 6, marginTop: 3, height: 38 },
  lblTxt: { color: PK.text, fontSize: 13.5, fontWeight: '800', flexShrink: 1, textAlign: 'right' },
  valBefore: { color: PK.text, fontSize: 16, fontFamily: FONT.num, fontWeight: '700' },
  valAfter: { color: PK.afterText, fontSize: 16.5, fontFamily: FONT.num, fontWeight: '700' },
  unit: { fontSize: 12.5, fontFamily: FONT.medium, fontWeight: '500' },
  infoBox: { flexDirection: 'row-reverse', alignItems: 'center', gap: 11, backgroundColor: isDark ? '#0a1a48' : PK.card, borderColor: isDark ? '#2a4f8a' : '#fff', borderWidth: 1.2, borderRadius: 17, padding: 11 },
  infoTxt: { color: isDark ? '#e6ecff' : PK.text, fontSize: 12, lineHeight: 19, fontWeight: '600', textAlign: 'right' },
  footRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 11, paddingHorizontal: 12 },
  foot: { flex: 1, color: PK.sub, fontSize: 11.5, textAlign: 'right', lineHeight: 18.5, fontWeight: '600' },
  logToggle: { alignSelf: 'center', paddingVertical: 4 },
  logToggleTxt: { color: PK.link, fontWeight: '800', fontSize: 13 },
  logRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingVertical: 4, borderTopWidth: 1, borderColor: PK.line },
  logTxt: { flex: 1, color: PK.text, fontSize: 12.5, textAlign: 'right' },
  logAt: { color: PK.muted, fontSize: 11 },
});
