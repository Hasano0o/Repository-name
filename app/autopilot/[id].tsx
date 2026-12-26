/**
 * 🤖 «الضبط الشامل» — المساعد يدير الراوتر بنفسه: يفحص، يختار أفضل تردد وبرج وقناة، ويقارن قبل وبعد.
 * المحرك في src/assistant/autopilot.ts (كل تغيير بأمان ويرجع لو صار أسوأ).
 */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, ScrollView, Switch, View as RNView } from 'react-native';
import { View, Text, Pressable } from '../../src/i18n/rn';
import { useLocalSearchParams, router, Href } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path } from 'react-native-svg';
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
import { PK, PilotPage, Robot, ShieldCheck, GlassCard, Pill, CtaButton, BackCircle } from '../../src/ui/PilotKit';
import { FONT } from '../../src/ui/fonts';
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

const ROW_ICON: Record<PlanKey, { icon: IconName; fg: string; bg: string }> = {
  band: { icon: 'chart', fg: '#34d399', bg: '#0d3b3a' },
  tower: { icon: 'tower', fg: '#a78bfa', bg: '#2a1d6b' },
  wifi: { icon: 'wifi', fg: '#5aa5ff', bg: '#10307a' },
};
const ROW_TITLE: Record<PlanKey, string> = { band: 'أفضل تردد', tower: 'أفضل برج', wifi: 'أفضل قناة واي فاي' };
const ROW_DESC: Record<PlanKey, string> = {
  band: 'إعداد التردد الأنسب لشبكتك',
  tower: 'اختيار البرج الأقرب والأفضل',
  wifi: 'القناة الأنسب لشبكة الواي فاي',
};

function InfoDot() {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24">
      <Circle cx={12} cy={12} r={9.500} stroke="#5a8bff" strokeWidth={1.8} fill="none" />
      <Path d="M12 11v5.500" stroke="#5a8bff" strokeWidth={2} strokeLinecap="round" />
      <Circle cx={12} cy={7.800} r={1.200} fill="#5a8bff" />
    </Svg>
  );
}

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
    setRunning(true); setDone(false); setAfter(undefined); setChanged([]); setSteps(freshSteps());
    if (!fresh) setBefore(undefined);
    activateKeepAwakeAsync('pilot').catch(() => {});
    try {
      const rep = await runAutopilot(info, {
        onSteps: st => alive.current && setSteps(st),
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
      if (alive.current) { setRunning(false); setStatus(''); }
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
      return { word: l.word, tone: l.tone, check: l.check, desc: ROW_DESC[k], note: st.status === 'run' && status ? status : st.note, expandable: false };
    }
    const it = plan?.items.find(i => i.key === k);
    const sk = plan?.skipped.find(i => i.key === k);
    if (it) return { word: isOn(k) ? 'ننصح' : 'ما ننصح', tone: isOn(k) ? 'green' : 'grey', check: isOn(k), desc: ROW_DESC[k], expandable: true };
    if (sk) return { word: 'غير متاح', tone: 'grey', desc: sk.why, expandable: false };
    if (!cap[k]) return { word: 'غير متاح', tone: 'grey', desc: (k === 'tower' && pin?.note) || 'راوترك ما يدعمها من التطبيق', expandable: false };
    return { word: '', tone: 'grey', desc: ROW_DESC[k], expandable: false };
  };

  const chips: { icon: IconName; fg: string; title: string; on: boolean }[] = [
    { icon: 'chart', fg: '#4f9bff', title: 'تحليل الاتصال', on: true },
    { icon: 'antenna', fg: '#8b7bff', title: 'أفضل تردد', on: cap.band },
    { icon: 'wifi', fg: '#4fb2ff', title: 'شبكة أفضل', on: cap.tower || cap.wifi },
    { icon: 'game', fg: '#a78bfa', title: 'الألعاب', on: true },
  ];

  const showResults = (before || after) && (running || done || !!plan);
  const rows = ROWS.filter(r => before?.[r.k] !== undefined || after?.[r.k] !== undefined);

  return (
    <PilotPage>
      <ScrollView contentContainerStyle={[s.page, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 40 }]} showsVerticalScrollIndicator={false}>
        {/* الترويسة: رجوع يسار، العنوان بالنص */}
        <RNView style={s.bar}>
          <RNView style={s.barBack}><BackCircle onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} /></RNView>
          <Text style={s.title}>اضبط لي كل شي</Text>
        </RNView>

        <View style={s.hero}>
          <Robot />
          <Text style={s.heroTitle}>ضبط تلقائي لأفضل إعدادات الراوتر</Text>
          <Text style={s.heroSub}>فحص جهازك وتطبيق أفضل الإعدادات لتحسين السرعة والثبات والألعاب.</Text>
        </View>

        {/* ضبط ذكي وتلقائي = الحارس (مراقبة وإصلاح بالخلفية) */}
        {healer && (
          <GlassCard glow="#3b7bff" style={s.guard}>
            <LinearGradient colors={['#3a2bd0', '#14246b', '#0d1a47']} start={{ x: 0, y: 1 }} end={{ x: 0.7, y: 0 }} style={s.guardBg} pointerEvents="none" />
            <View style={s.guardRow}>
              <ShieldCheck size={44} />
              <View style={{ flex: 1 }}>
                <Text style={s.guardTitle}>ضبط ذكي وتلقائي</Text>
                <Text style={s.guardSub}>{healer.on ? 'شغّال — مراقبة وإصلاح تلقائي بالخلفية، يوصلك إشعار بكل إجراء' : 'تطبيق أفضل الإعدادات بشكل آمن ومتوافق مع جهازك.'}</Text>
              </View>
              <Switch value={healer.on} onValueChange={toggleHealer} trackColor={{ true: '#2f6bff', false: '#2a3a7a' }} thumbColor="#fff" />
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
                <Text style={[s.logTxt, l.ok === true && { color: '#7df0a8' }, l.ok === false && { color: '#ff9aa5' }]}>{l.text}</Text>
                <Text style={s.logAt}>{new Date(l.at).toLocaleString(LOCALE, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</Text>
              </View>
            ))}
          </GlassCard>
        )}

        {/* الأربع خانات */}
        <View style={s.chips}>
          {chips.map(c => (
            <View key={c.title} style={s.chip}>
              <Icon name={c.icon} size={30} color={c.on ? c.fg : PK.muted} stroke={2.1} />
              <Text style={s.chipTitle} numberOfLines={1}>{c.title}</Text>
              <Pill text={c.on ? 'مفعّل' : 'غير متاح'} tone={c.on ? 'green' : 'grey'} check={c.on} />
            </View>
          ))}
        </View>

        {/* أول شي: فحص بدون تغيير */}
        {phase === 'idle' && !done && (
          <GlassCard>
            <Text style={s.planTitle}>أول شي: فحص بدون ما نغيّر شي</Text>
            <Text style={s.note}>نقرأ إشارتك والترددات والأبراج حولك ونقيس البنق — النت ما ينقطع أبداً. بعدها يطلع تقرير مبسط، وأنت تختار وش نجرّب.</Text>
            {scanning && <View style={s.scanRow}><ActivityIndicator color="#8aa8ff" /><Text style={s.note}>{status || 'جاري الفحص…'}</Text></View>}
            {!!scanErr && <Text style={[s.note, { color: '#ff9aa5' }]}>{scanErr}</Text>}
          </GlassCard>
        )}

        {/* التقرير */}
        {plan && !running && (
          <GlassCard glow={plan.level === 'good' ? '#1b7a4b' : plan.level === 'ok' ? '#8a6118' : '#8a2634'}>
            <Text style={[s.verdict, { color: plan.level === 'good' ? '#7df0a8' : plan.level === 'ok' ? '#ffcf70' : '#ff9aa5' }]}>{plan.headline}</Text>
            {plan.facts.map(f => <Text key={f} style={s.fact}>• {f}</Text>)}
            <Text style={s.hint}>✓ هذا كله قراءة — ما غيّرنا شي في الراوتر</Text>
          </GlassCard>
        )}

        {plan && !running && hasTower && consent === null && (
          <GlassCard glow="#2c4fb8">
            <Text style={s.planTitle}>تشارك نتايج برجك؟</Text>
            <Text style={s.note}>
              نرسل رقم البرج والترددات المدموجة وقوة الإشارة والبنق بس — بدون موقع ولا رقم جوال ولا اسم.
              كذا نعرف وش أفضل إعداد على كل برج، ونوصي لك ولغيرك من نتايج حقيقية.
            </Text>
            <View style={s.btnRow}>
              <Pressable style={[s.ghost, { borderColor: '#2c4fb8' }]} onPress={() => answerConsent('on')}><Text style={[s.ghostTxt, { color: '#9bbcff' }]}>شارك</Text></Pressable>
              <Pressable style={[s.ghost, { borderColor: PK.line }]} onPress={() => answerConsent('off')}><Text style={[s.ghostTxt, { color: PK.muted }]}>لا شكراً</Text></Pressable>
            </View>
          </GlassCard>
        )}

        {/* الصفوف الثلاثة */}
        <GlassCard style={{ padding: 10, gap: 10 }}>
          {(['band', 'tower', 'wifi'] as PlanKey[]).map(k => {
            const rs = rowState(k);
            const ic = ROW_ICON[k];
            const it = plan?.items.find(i => i.key === k);
            const isOpen = open === k && rs.expandable && !!it;
            return (
              <View key={k} style={s.rowBox}>
                <Pressable
                  disabled={!rs.expandable}
                  onPress={() => setOpen(isOpen ? null : k)}
                  accessibilityRole="button" accessibilityLabel={ROW_TITLE[k]}
                  style={s.rowTop}>
                  <View style={[s.rowIcon, { backgroundColor: ic.bg }]}><Icon name={ic.icon} size={26} color={ic.fg} stroke={2.2} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.rowTitle}>{ROW_TITLE[k]}</Text>
                    <Text style={s.rowDesc}>{rs.desc}</Text>
                    {!!rs.note && <Text style={s.rowNote}>{rs.note}</Text>}
                  </View>
                  {rs.word ? <Pill text={rs.word} tone={rs.tone} check={rs.check} /> : <View style={s.chev}><Icon name="chevron" size={18} color={PK.sub} stroke={2.6} /></View>}
                  {rs.expandable && !!rs.word && <View style={[s.chev, isOpen && { transform: [{ rotate: '90deg' }] }]}><Icon name="chevron" size={18} color={PK.sub} stroke={2.6} /></View>}
                </Pressable>
                {k === 'tower' && towerAsk && !running && (
                  <View style={s.rowOpen}>
                    <View style={s.switchRow}>
                      <Switch value={towerAsk === 'on'} disabled={scanning} onValueChange={toggleTower} trackColor={{ true: '#7c5cff', false: '#2a3a7a' }} thumbColor="#fff" />
                      <Text style={s.fact}>افتح تجربة الأبراج والتوليفات</Text>
                    </View>
                  </View>
                )}
                {isOpen && it && (
                  <View style={s.rowOpen}>
                    <View style={s.switchRow}>
                      <Switch value={isOn(k)} onValueChange={v => setPicks(p => ({ ...p, [k]: v }))} trackColor={{ true: '#7c5cff', false: '#2a3a7a' }} thumbColor="#fff" />
                      <Text style={s.fact}>جرّبها ضمن الضبط</Text>
                    </View>
                    <Text style={s.fact}>{it.why}</Text>
                    <Text style={[s.fact, { color: '#ffcf70' }]}>⏱ {it.cut}</Text>
                  </View>
                )}
              </View>
            );
          })}
          {running && !!status && !steps.some(x => x.status === 'run') && <Text style={s.note}>{status}</Text>}
        </GlassCard>

        {plan && !running && chosen.some(i => i.on) && plan.tips.length > 0 && (
          <GlassCard glow="#8a6118">
            <Text style={s.cardTitle}>قبل ما نبدأ</Text>
            {plan.tips.map(t => <Text key={t} style={s.fact}>• {t}</Text>)}
          </GlassCard>
        )}

        {/* نتائج الفحص: بعد الضبط ← قبل الضبط */}
        {showResults && rows.length > 0 && (
          <GlassCard style={{ padding: 14, gap: 12 }}>
            <View style={s.resHead}>
              <Icon name="spark" size={22} color="#7c8cff" stroke={2.2} />
              <Text style={s.resTitle}>نتائج الفحص</Text>
            </View>
            {done && !changed.length && <Text style={s.hint}>ما تغيّر شي — أي فرق صغير هنا تذبذب طبيعي في الشبكة</Text>}
            <View style={s.resBody}>
              <View style={s.colLabels}>
                {rows.map(r => (
                  <View key={r.k} style={s.cell}>
                    <Text style={s.lblTxt} numberOfLines={1} adjustsFontSizeToFit>{r.label}</Text>
                    <Icon name={r.icon} size={20} color="#8b7bff" stroke={2.2} />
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
                {rows.map(r => <View key={r.k} style={s.cell}><Icon name="back" size={18} color="#6f8cff" stroke={2.4} /></View>)}
              </View>
              <View style={s.colAfter}>
                <View style={s.colHeadRow}><Text style={s.colHead}>بعد الضبط</Text>{done && <Icon name="check" size={16} color="#4ade80" stroke={3} />}</View>
                {rows.map(r => {
                  const v = done ? verdictOf(r, before?.[r.k] as number | undefined, after?.[r.k] as number | undefined) : 'same';
                  return (
                    <View key={r.k} style={[s.cell, s.cellAfter]}>
                      <Text style={[s.valAfter, v === 'worse' && { color: '#ff9aa5' }]}>{num(after?.[r.k] as number | undefined)}<Text style={s.unit}> {r.unit}</Text></Text>
                    </View>
                  );
                })}
              </View>
            </View>
          </GlassCard>
        )}

        {done && lastRep?.worse && changed.length > 0 && (
          <GlassCard glow="#8a2634">
            <Text style={[s.verdict, { color: '#ff9aa5' }]}>الأرقام صارت أسوأ بعد التغيير</Text>
            <Text style={s.note}>{lastRep.worse}. تغيّر: {changed.join('، ')}. ممكن تكون زحمة لحظية — تقدر ترجّع كل شي زي ما كان.</Text>
            {reverting && !!status && <Text style={[s.note, { color: '#9bbcff' }]}>{status}</Text>}
            <CtaButton text="رجّع إعدادي" icon="refresh" danger busy={reverting} onPress={revert} />
          </GlassCard>
        )}
        {done && !!revertMsg && <Text style={[s.note, { fontWeight: '800' }]}>{revertMsg}</Text>}

        {done && !lastRep?.worse && (
          <GlassCard glow={changed.length ? '#1b7a4b' : '#2c4fb8'}>
            <Text style={[s.verdict, { color: changed.length ? '#7df0a8' : '#9bbcff' }]}>
              {changed.length ? `✓ خلصت — حسّنت ${changed.length === 1 ? 'شي واحد' : `${changed.length} أشياء`}` : '✓ خلصت — إعدادك الحالي هو الأفضل'}
            </Text>
            {changed.length > 0 && <Text style={s.note}>تغيّر: {changed.join('، ')}. تلقاها في «سجل التجارب»، وترجّع إعدادك الأصلي من صفحة الراوتر «رجّع الإشارة».</Text>}
            {!changed.length && <Text style={s.note}>لو النت للحين ضعيف، المشكلة غالباً في مكان الراوتر أو اتجاه الأنتنا — جرّب «صيد الإشارة».</Text>}
            {reverting && !!status && <Text style={[s.note, { color: '#9bbcff' }]}>{status}</Text>}
            {changed.length > 0 && !!lastRep && <CtaButton text="رجّع كل شي مثل ما كان" icon="refresh" busy={reverting} onPress={revert} />}
            <View style={s.btnRow}>
              <Pressable style={[s.ghost, { borderColor: '#1b7a4b' }]} onPress={() => router.push(`/speed/${id}` as Href)}><Text style={[s.ghostTxt, { color: '#7df0a8' }]}>اختبر السرعة</Text></Pressable>
              {!changed.length && <Pressable style={[s.ghost, { borderColor: '#2c4fb8' }]} onPress={() => router.push(`/hunt/${id}` as Href)}><Text style={[s.ghostTxt, { color: '#9bbcff' }]}>وجّه الأنتنا</Text></Pressable>}
            </View>
          </GlassCard>
        )}

        {/* الزر الرئيسي */}
        {running ? (
          <CtaButton text="وقّف ورجّع إعدادي" icon="power" danger onPress={() => { cancel.current = true; setStatus('جاري الإيقاف وإرجاع إعدادك…'); }} />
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
          <CtaButton text={done ? 'افحص مرة ثانية' : 'افحص بدون تغيير'} icon="spark" busy={scanning} disabled={!info} onPress={scan} />
        )}

        {/* تنبيه التوافق */}
        <View style={s.infoBox}>
          <InfoDot />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={s.infoTxt}>قد لا تنطبق بعض الإعدادات على جميع الأجهزة، وذلك حسب نوع وإصدار الراوتر (مثل أجهزة ZTE قد تتطلب وضع مطوّر).</Text>
            {zte && towerAsk !== 'on' && <Text style={s.infoTxt}>راوترك ZTE: نتخطى تثبيت البرج لأنه ممكن يطيّح الراوتر.</Text>}
          </View>
        </View>
        <Text style={s.foot}>🛡️ ما يتغيّر شي قبل ما توافق على التقرير. بدون ضبط مصنع ولا تغيير كلمات المرور. كل تثبيت ينقاس قبله وبعده، ولو صار أسوأ يرجع.</Text>
      </ScrollView>
    </PilotPage>
  );
}

const s = sheet({
  page: { paddingHorizontal: 14, gap: 12 },
  bar: { height: 48, alignItems: 'center', justifyContent: 'center' },
  barBack: { position: 'absolute', left: 0, top: 1 },
  title: { color: PK.text, fontSize: 25, fontWeight: '800', textAlign: 'center' },
  hero: { alignItems: 'center', gap: 4 },
  heroTitle: { color: PK.text, fontSize: 20, fontWeight: '800', textAlign: 'center', marginTop: -2 },
  heroSub: { color: PK.sub, fontSize: 14, lineHeight: 21, textAlign: 'center', paddingHorizontal: 8 },
  guard: { overflow: 'hidden', borderWidth: 1.5, borderRadius: 24 },
  guardBg: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.55 },
  guardRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, paddingVertical: 4 },
  guardTitle: { color: PK.text, fontSize: 21, fontWeight: '800', textAlign: 'right' },
  guardSub: { color: PK.sub, fontSize: 13.5, lineHeight: 20, textAlign: 'right', marginTop: 2 },
  chips: { flexDirection: 'row-reverse', gap: 8 },
  chip: { flex: 1, backgroundColor: PK.card, borderColor: PK.cardEdge, borderWidth: 1, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 4, alignItems: 'center', gap: 8 },
  chipTitle: { color: PK.text, fontSize: 13, lineHeight: 17, fontWeight: '800', textAlign: 'center' },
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
  rowBox: { backgroundColor: PK.inner, borderColor: PK.line, borderWidth: 1, borderRadius: 18, padding: 10, gap: 8 },
  rowTop: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  rowIcon: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { color: PK.text, fontSize: 19, fontWeight: '800', textAlign: 'right' },
  rowDesc: { color: PK.sub, fontSize: 13, lineHeight: 19, textAlign: 'right', marginTop: 1 },
  rowNote: { color: '#5aa5ff', fontSize: 13, lineHeight: 19, textAlign: 'right', fontWeight: '700', marginTop: 2 },
  chev: { width: 28, alignItems: 'center', justifyContent: 'center', transform: [{ scaleX: -1 }] },
  rowOpen: { gap: 6, borderTopWidth: 1, borderColor: PK.line, paddingTop: 8 },
  switchRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  resHead: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8 },
  resTitle: { color: PK.text, fontSize: 19, fontWeight: '800' },
  resBody: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 4 },
  colLabels: { flex: 1.5, paddingTop: 40 },
  colBefore: { flex: 1.3, backgroundColor: '#12205a', borderRadius: 16, borderWidth: 1, borderColor: PK.line, paddingBottom: 4, overflow: 'hidden' },
  colAfter: { flex: 1.3, backgroundColor: PK.greenDeep, borderRadius: 16, borderWidth: 1.2, borderColor: PK.greenEdge, paddingBottom: 4, overflow: 'hidden' },
  colArrow: { width: 26 },
  colHeadRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 5, height: 40 },
  colHead: { color: PK.text, fontSize: 14, fontWeight: '800', textAlign: 'center', height: 40, lineHeight: 40 },
  cell: { height: 42, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6 },
  cellBefore: { borderTopWidth: 1, borderColor: PK.line },
  cellAfter: { backgroundColor: '#15613f', borderRadius: 12, marginHorizontal: 6, marginTop: 3, height: 38 },
  lblTxt: { color: PK.text, fontSize: 13.5, fontWeight: '800', flexShrink: 1, textAlign: 'right' },
  valBefore: { color: PK.text, fontSize: 16, fontFamily: FONT.num, fontWeight: '700' },
  valAfter: { color: '#d8ffe8', fontSize: 16.5, fontFamily: FONT.num, fontWeight: '700' },
  unit: { fontSize: 12.5, fontFamily: FONT.medium, fontWeight: '500' },
  infoBox: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, backgroundColor: '#0d1a47', borderColor: PK.line, borderWidth: 1, borderRadius: 16, padding: 12 },
  infoTxt: { color: PK.sub, fontSize: 12.5, lineHeight: 19, textAlign: 'right' },
  foot: { color: PK.muted, fontSize: 11.5, textAlign: 'center', lineHeight: 18 },
  logToggle: { alignSelf: 'center', paddingVertical: 4 },
  logToggleTxt: { color: '#8aa8ff', fontWeight: '800', fontSize: 13 },
  logRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingVertical: 4, borderTopWidth: 1, borderColor: PK.line },
  logTxt: { flex: 1, color: PK.text, fontSize: 12.5, textAlign: 'right' },
  logAt: { color: PK.muted, fontSize: 11 },
});
