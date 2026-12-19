/**
 * 🤖 «الضبط الشامل» — المساعد يدير الراوتر بنفسه: يفحص، يختار أفضل تردد وبرج وقناة، ويقارن قبل وبعد.
 * المحرك في src/assistant/autopilot.ts (كل تغيير بأمان ويرجع لو صار أسوأ).
 */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, ScrollView, Switch } from 'react-native';
import { View, Text, Pressable } from '../../src/i18n/rn';
import { useLocalSearchParams, router, Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useAutoStart } from '../../src/assistant/auto';
import { SavedRouter, getRouter } from '../../src/store/routers';
import { driverById } from '../../src/drivers/registry';
import { runAutopilot, freshSteps, PilotStep, Measure, StepStatus, scanPlan, choiceFromPlan, revertPilot, PilotReport } from '../../src/assistant/autopilot';
import { PilotPlan, PlanKey, planDuration } from '../../src/assistant/pilotPlan';
import { setConsent } from '../../src/services/community';
import { LEVEL_COLOR, rsrpLevel, sinrLevel } from '../../src/utils/signal';
import { Icon, IconName } from '../../src/ui/Icon';
import { C, R, S, tBg, tBd, tFg } from '../../src/ui/theme';
import { sheet, LOCALE } from '../../src/i18n';
import { getHealer, setHealerOn, HealerState } from '../../src/store/healer';
import { startMonitor } from '../../src/tasks/monitor';
import { runHealerNow } from '../../src/tasks/healer';

const ST: Record<StepStatus, { icon: IconName; color: string; word: string }> = {
  wait: { icon: 'clock', color: '#9aa1bd', word: 'بالدور' },
  run: { icon: 'refresh', color: '#2f6bff', word: 'شغّال' },
  done: { icon: 'check', color: '#2f6bff', word: 'تم' },
  ok: { icon: 'check', color: '#12b76a', word: 'تحسّن' },
  same: { icon: 'check', color: '#5ba644', word: 'الحالي أفضل' },
  skip: { icon: 'chevron', color: '#9aa1bd', word: 'تخطّيناها' },
  fail: { icon: 'power', color: '#e5484d', word: 'ما ضبط' },
};
const STEP_ICON: Record<string, IconName> = { check: 'antenna', band: 'bands', tower: 'tower', wifi: 'wifi', final: 'chart' };

function Cmp({ label, before, after, unit, lowerBetter, level, min = 3 }: {
  label: string; before?: number; after?: number; unit: string; lowerBetter?: boolean; level?: (v?: number) => string;
  /** أقل فرق نعتبره تغيّر حقيقي (غيره تذبذب عادي) */
  min?: number;
}) {
  if (before === undefined && after === undefined) return null;
  // فرق حقيقي: أكبر من «min» ومن ١٥٪ للبنق/التذبذب — وإلا «=» (تذبذب الشبكة الطبيعي)
  const th = lowerBetter && before !== undefined ? Math.max(min, Math.abs(before) * 0.15) : min;
  const better = before !== undefined && after !== undefined && (lowerBetter ? after < before - th : after > before + th);
  const worse = before !== undefined && after !== undefined && (lowerBetter ? after > before + th : after < before - th);
  const col = (v?: number) => (level && v !== undefined ? LEVEL_COLOR[level(v) as keyof typeof LEVEL_COLOR] : C.text);
  return (
    <View style={s.cmpRow}>
      <Text style={s.cmpLabel}>{label}</Text>
      <Text style={[s.cmpVal, { color: tFg(col(before)) }]}>{before === undefined ? '—' : Math.round(before)}</Text>
      <Icon name="chevron" size={14} color={C.muted} />
      <Text style={[s.cmpVal, { color: tFg(col(after)) }, s.bold]}>{after === undefined ? '—' : Math.round(after)}</Text>
      <Text style={s.cmpUnit}>{unit}</Text>
      <Text style={[s.cmpTag, { color: better ? '#12b76a' : worse ? '#e5484d' : C.muted }]}>{better ? '▲' : worse ? '▼' : '='}</Text>
    </View>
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
  const answerConsent = (v: 'on' | 'off') => { setConsent(v).catch(() => {}); setConsentS(v); };
  const scan = async () => {
    if (!info || running || scanning) return;
    setScanning(true); setScanErr(''); setDone(false); setPlan(null); setPicks({});
    try {
      const res = await scanPlan(info, t => alive.current && setStatus(t));
      if (!alive.current) return;
      setPlan(res.plan); setPlanBefore(res.before); setBefore(res.before); setAfter(undefined);
      setConsentS(res.consent); setHasTower(!!res.tower);
    } catch (e: any) {
      if (alive.current) setScanErr(String(e?.message ?? e));
    } finally {
      if (alive.current) { setScanning(false); setStatus(''); }
    }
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

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={[s.page, { paddingBottom: insets.bottom + 40 }]}>
      <View style={s.hero}>
        <View style={s.heroIcon}><Icon name="sliders" size={30} color={tFg('#7c5cff')} stroke={2.2} /></View>
        <Text style={s.heroTitle}>الضبط الشامل للراوتر</Text>
        <Text style={s.heroSub}>فحص بدون تغيير · تقرير · تجربة اللي توافق عليه بس</Text>
      </View>

      {/* ═══ الحارس: مفتاح واحد ═══ */}
      {healer && (
        <View style={[s.card, { borderColor: tBd(healer.on ? '#12b76a77' : C.cardBorder), backgroundColor: healer.on ? tBg('#12b76a0c') : C.card }]}>
          <View style={s.guardRow}>
            <Switch value={healer.on} onValueChange={toggleHealer} trackColor={{ true: '#12b76a', false: C.track }} thumbColor={C.onAccent} />
            <View style={{ flex: 1 }}>
              <Text style={s.guardTitle}>🛡️ المراقبة والإصلاح التلقائي</Text>
              <Text style={s.stepNote}>{healer.on ? 'شغّال — لو صار «بدون خدمة» أو ضعفت الإشارة أو طاح 5G، ينصلح ويوصلك إشعار' : 'الحارس: يراقب بالخلفية ويصلّح بالتدريج بدون ما تفتح التطبيق'}</Text>
            </View>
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
              <Text style={[s.logTxt, l.ok === true && { color: tFg('#12b76a') }, l.ok === false && { color: C.red }]}>{l.text}</Text>
              <Text style={s.logAt}>{new Date(l.at).toLocaleString(LOCALE, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</Text>
            </View>
          ))}
        </View>
      )}

      {/* ═══ التقرير (قبل أي تغيير) ═══ */}
      {!plan && !running && !done && (
        <View style={s.card}>
          <Text style={s.planTitle}>أول شي: فحص بدون ما نغيّر شي</Text>
          <Text style={s.note}>نقرأ إشارتك والترددات والأبراج حولك ونقيس البنق — النت ما ينقطع أبداً. بعدها نعطيك تقرير مبسط، وأنت تختار وش نجرّب.</Text>
          {scanning && <View style={s.scanRow}><ActivityIndicator color={tFg('#7c5cff')} /><Text style={s.stepNote}>{status || 'جاري الفحص…'}</Text></View>}
          {!!scanErr && <Text style={[s.note, { color: C.red }]}>{scanErr}</Text>}
        </View>
      )}

      {plan && !running && (
        <>
          <View style={[s.card, { borderColor: tBd(LEVEL_BD[plan.level]) }]}>
            <Text style={[s.verdict, { color: tFg(LEVEL_FG[plan.level]) }]}>{plan.headline}</Text>
            {plan.facts.map(f => <Text key={f} style={s.fact}>• {f}</Text>)}
            <Text style={s.cmpHint}>✓ هذا كله قراءة — ما غيّرنا شي في الراوتر</Text>
          </View>

          {hasTower && consent === null && (
            <View style={[s.card, { borderColor: tBd('#2f6bff55') }]}>
              <Text style={s.planTitle}>تشارك نتايج برجك؟</Text>
              <Text style={s.note}>
                نرسل رقم البرج والترددات المدموجة وقوة الإشارة والبنق بس — بدون موقع ولا رقم جوال ولا اسم.
                كذا نعرف وش أفضل إعداد على كل برج، ونوصي لك ولغيرك من نتايج حقيقية.
              </Text>
              <View style={s.row}>
                <Pressable style={[s.btn2, { borderColor: tBd('#2f6bff66') }]} onPress={() => answerConsent('on')}><Text style={[s.btn2Txt, { color: tFg('#2f6bff') }]}>شارك</Text></Pressable>
                <Pressable style={[s.btn2, { borderColor: C.cardBorder }]} onPress={() => answerConsent('off')}><Text style={[s.btn2Txt, { color: C.muted }]}>لا شكراً</Text></Pressable>
              </View>
            </View>
          )}

          {plan.items.length > 0 && (
            <View style={s.card}>
              <Text style={s.cardTitle}>وش نقترح نجرّب</Text>
              {plan.items.map((it, i) => (
                <View key={it.key} style={[s.planRow, i > 0 && s.stepLine]}>
                  <Switch value={isOn(it.key)} onValueChange={v => setPicks(p => ({ ...p, [it.key]: v }))} trackColor={{ true: '#7c5cff', false: C.track }} thumbColor={C.onAccent} />
                  <View style={{ flex: 1 }}>
                    <View style={s.planHead}>
                      <Text style={s.stepTitle}>{it.title}</Text>
                      <Text style={[s.tag, it.on ? { color: tFg('#12b76a'), backgroundColor: tBg('#12b76a18') } : { color: C.muted, backgroundColor: tBg('#9aa1bd18') }]}>{it.on ? 'ننصح' : 'ما ننصح'}</Text>
                    </View>
                    <Text style={s.stepNote}>{it.why}</Text>
                    <Text style={[s.stepNote, { color: tFg('#b26b00') }]}>⏱ {it.cut}</Text>
                  </View>
                </View>
              ))}
            </View>
          )}

          {plan.skipped.length > 0 && (
            <View style={s.card}>
              <Text style={s.cardTitle}>ما بنجرّبها</Text>
              {plan.skipped.map(k => <Text key={k.key} style={s.fact}>• {k.title}: {k.why}</Text>)}
            </View>
          )}

          {chosen.some(i => i.on) && plan.tips.length > 0 && (
            <View style={[s.card, { backgroundColor: tBg('#f59e0b0d'), borderColor: tBd('#f59e0b55') }]}>
              <Text style={s.cardTitle}>قبل ما نبدأ</Text>
              {plan.tips.map(t => <Text key={t} style={s.fact}>• {t}</Text>)}
            </View>
          )}
        </>
      )}

      {/* الخطوات */}
      {(running || done) && <View style={s.card}>
        {steps.map((st, i) => {
          const look = ST[st.status];
          return (
            <View key={st.key} style={[s.step, i > 0 && s.stepLine]}>
              <View style={[s.stepIcon, { backgroundColor: tBg(look.color + '1f') }]}>
                {st.status === 'run'
                  ? <ActivityIndicator size="small" color={look.color} />
                  : <Icon name={st.status === 'wait' ? STEP_ICON[st.key] : look.icon} size={18} color={tFg(look.color)} stroke={2.4} />}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[s.stepTitle, st.status === 'wait' && { color: C.muted }]}>{st.title}</Text>
                {st.status === 'run' && !!status
                  ? <Text style={[s.stepNote, { color: tFg('#2f6bff') }]}>{status}</Text>
                  : !!st.note && <Text style={s.stepNote}>{st.note}</Text>}
              </View>
              {st.status !== 'wait' && st.status !== 'run' && (
                <Text style={[s.tag, { color: tFg(look.color), backgroundColor: tBg(look.color + '18') }]}>{look.word}</Text>
              )}
            </View>
          );
        })}
      </View>}

      {/* قبل وبعد */}
      {(running || done) && (before || after) && (
        <View style={s.card}>
          <Text style={s.cardTitle}>قبل ← بعد</Text>
          {done && !changed.length && <Text style={s.cmpHint}>ما تغيّر شي — أي فرق صغير هنا تذبذب طبيعي في الشبكة</Text>}
          <Cmp label="قوة 4G" before={before?.rsrp} after={after?.rsrp} unit="dBm" level={v => rsrpLevel(v)} />
          <Cmp label="صفاء 4G" before={before?.sinr} after={after?.sinr} unit="dB" level={v => sinrLevel(v)} />
          <Cmp label="قوة 5G" before={before?.nrRsrp} after={after?.nrRsrp} unit="dBm" level={v => rsrpLevel(v)} />
          <Cmp label="البنق" before={before?.ping} after={after?.ping} unit="ms" lowerBetter min={8} />
          <Cmp label="التذبذب" before={before?.jitter} after={after?.jitter} unit="ms" lowerBetter min={5} />
          <Cmp label="درجة اللعب" before={before?.game} after={after?.game} unit="/100" min={8} />
        </View>
      )}

      {done && lastRep?.worse && changed.length > 0 && (
        <View style={[s.card, { borderColor: tBd('#e5484d77'), backgroundColor: tBg('#e5484d0e') }]}>
          <Text style={[s.verdict, { color: tFg('#d92d20') }]}>الأرقام صارت أسوأ بعد التغيير</Text>
          <Text style={s.note}>{lastRep.worse}. تغيّر: {changed.join('، ')}. ممكن تكون زحمة لحظية — تقدر ترجّع كل شي زي ما كان.</Text>
          {reverting && !!status && <Text style={[s.stepNote, { textAlign: 'center', color: tFg('#2f6bff') }]}>{status}</Text>}
          <Pressable style={({ pressed }) => [s.btn, { backgroundColor: C.red }, (pressed || reverting) && { opacity: 0.8 }]} onPress={revert} disabled={reverting}>
            {reverting ? <ActivityIndicator color={C.onAccent} /> : <Icon name="refresh" size={17} color={C.onAccent} />}
            <Text style={s.btnTxt}>رجّع إعدادي</Text>
          </Pressable>
        </View>
      )}
      {done && !!revertMsg && <Text style={[s.note, { fontWeight: '800' }]}>{revertMsg}</Text>}

      {done && !lastRep?.worse && (
        <View style={[s.card, { borderColor: tBd(changed.length ? '#12b76a77' : '#2f6bff55'), backgroundColor: tBg(changed.length ? '#12b76a10' : '#2f6bff0c') }]}>
          <Text style={[s.verdict, { color: tFg(changed.length ? '#0f9a5f' : '#2f6bff') }]}>
            {changed.length ? `✓ خلصت — حسّنت ${changed.length === 1 ? 'شي واحد' : `${changed.length} أشياء`}` : '✓ خلصت — إعدادك الحالي هو الأفضل'}
          </Text>
          {changed.length > 0 && <Text style={s.note}>تغيّر: {changed.join('، ')}. تلقاها في «سجل التجارب»، وترجّع إعدادك الأصلي من صفحة الراوتر «رجّع الإشارة».</Text>}
          {!changed.length && <Text style={s.note}>لو النت للحين ضعيف، المشكلة غالباً في مكان الراوتر أو اتجاه الأنتنا — جرّب «توجيه الأنتنا».</Text>}
          <View style={s.row}>
            <Pressable style={[s.btn2, { borderColor: tBd('#12b76a66') }]} onPress={() => router.push(`/speed/${id}` as Href)}><Text style={[s.btn2Txt, { color: tFg('#0f9a5f') }]}>اختبر السرعة</Text></Pressable>
            {!changed.length && <Pressable style={[s.btn2, { borderColor: tBd('#2f6bff55') }]} onPress={() => router.push(`/aim/${id}` as Href)}><Text style={[s.btn2Txt, { color: tFg('#2f6bff') }]}>وجّه الأنتنا</Text></Pressable>}
          </View>
        </View>
      )}

      {running ? (
        <Pressable
          style={({ pressed }) => [s.btn, { backgroundColor: C.red }, pressed && { opacity: 0.8 }]}
          onPress={() => { cancel.current = true; setStatus('جاري الإيقاف وإرجاع إعدادك…'); }}
          accessibilityRole="button"
        >
          <Icon name="power" size={17} color={C.onAccent} />
          <Text style={s.btnTxt}>وقّف ورجّع إعدادي</Text>
        </Pressable>
      ) : plan ? (
        <>
          {chosen.some(i => i.on) ? (
            <Pressable style={({ pressed }) => [s.btn, pressed && { opacity: 0.8 }]} onPress={approve} accessibilityRole="button">
              <Icon name="spark" size={17} color={C.onAccent} />
              <Text style={s.btnTxt}>موافق — جرّب ({planDuration(chosen)})</Text>
            </Pressable>
          ) : (
            <Text style={s.note}>ما اخترت شي نجرّبه — إعدادك يبقى مثل ما هو.</Text>
          )}
          <Pressable style={s.logToggle} onPress={scan} disabled={scanning}>
            <Text style={s.logToggleTxt}>{scanning ? 'جاري الفحص…' : 'افحص من جديد'}</Text>
          </Pressable>
        </>
      ) : (
        <Pressable
          style={({ pressed }) => [s.btn, (!info || scanning) && { opacity: 0.5 }, pressed && { opacity: 0.8 }]}
          disabled={!info || scanning}
          onPress={scan}
          accessibilityRole="button"
        >
          {scanning ? <ActivityIndicator color={C.onAccent} /> : <Icon name="spark" size={17} color={C.onAccent} />}
          <Text style={s.btnTxt}>{done ? 'افحص مرة ثانية' : 'افحص بدون تغيير'}</Text>
        </Pressable>
      )}

      <Text style={s.foot}>
        🛡️ ما يتغيّر شي قبل ما توافق على التقرير. بدون ضبط مصنع ولا تغيير كلمات المرور. كل تثبيت ينقاس قبله وبعده، ولو صار أسوأ يرجع.
        {zte ? '\nراوترك ZTE: نتخطى تثبيت البرج لأنه ممكن يطيّح الراوتر.' : ''}
      </Text>
    </ScrollView>
  );
}

const LEVEL_FG = { good: '#0f9a5f', ok: '#b26b00', weak: '#e5484d' } as const;
const LEVEL_BD = { good: '#12b76a77', ok: '#f59e0b77', weak: '#e5484d77' } as const;

const s = sheet({
  page: { padding: S.lg, gap: S.md },
  planTitle: { color: C.text, fontWeight: '900', fontSize: 15.5, textAlign: 'center' },
  scanRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 4 },
  fact: { color: C.text, fontSize: 13.5, lineHeight: 21, textAlign: 'right' },
  planRow: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 12, paddingVertical: 10 },
  planHead: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  hero: { alignItems: 'center', gap: 6, paddingVertical: 6 },
  heroIcon: { width: 64, height: 64, borderRadius: 22, backgroundColor: tBg('#7c5cff1a'), alignItems: 'center', justifyContent: 'center' },
  heroTitle: { color: C.text, fontSize: 22, fontWeight: '900', textAlign: 'center' },
  heroSub: { color: C.sub, fontSize: 13.5, textAlign: 'center' },
  card: { backgroundColor: C.card, borderColor: C.cardBorder, borderWidth: 1.5, borderRadius: R.lg, padding: 14, gap: 8 },
  guardRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12 },
  guardTitle: { color: C.text, fontWeight: '900', fontSize: 15.5, textAlign: 'right' },
  logToggle: { alignSelf: 'center', paddingVertical: 4 },
  logToggleTxt: { color: tFg('#2f6bff'), fontWeight: '800', fontSize: 13 },
  logRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingVertical: 4, borderTopWidth: 1, borderColor: C.lineSoft },
  logTxt: { flex: 1, color: C.text, fontSize: 12.5, textAlign: 'right' },
  logAt: { color: C.muted, fontSize: 11 },
  cardTitle: { color: C.sub, fontWeight: '800', fontSize: 13, textAlign: 'center' },
  cmpHint: { color: C.muted, fontSize: 11.5, textAlign: 'center' },
  step: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, paddingVertical: 8 },
  stepLine: { borderTopWidth: 1, borderColor: C.lineSoft },
  stepIcon: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  stepTitle: { color: C.text, fontWeight: '800', fontSize: 15, textAlign: 'right' },
  stepNote: { color: C.sub, fontSize: 12.5, lineHeight: 19, textAlign: 'right', marginTop: 2 },
  tag: { fontSize: 11.5, fontWeight: '800', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden' },
  cmpRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingVertical: 4 },
  cmpLabel: { flex: 1, color: C.sub, fontSize: 13.5, fontWeight: '700', textAlign: 'right' },
  cmpVal: { fontSize: 15, fontWeight: '700', minWidth: 40, textAlign: 'center' },
  cmpUnit: { color: C.muted, fontSize: 11, width: 36, textAlign: 'left' },
  cmpTag: { fontSize: 13, fontWeight: '900', width: 16, textAlign: 'center' },
  bold: { fontWeight: '900' },
  verdict: { fontSize: 17, fontWeight: '900', textAlign: 'center' },
  note: { color: C.sub, fontSize: 13, lineHeight: 20, textAlign: 'center' },
  row: { flexDirection: 'row-reverse', justifyContent: 'center', gap: 10, marginTop: 4 },
  btn2: { borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: C.card },
  btn2Txt: { fontWeight: '800', fontSize: 13.5 },
  btn: { alignSelf: 'center', flexDirection: 'row-reverse', alignItems: 'center', gap: 8, backgroundColor: '#7c5cff', borderRadius: 999, paddingVertical: 14, paddingHorizontal: 34 },
  btnTxt: { color: C.onAccent, fontWeight: '900', fontSize: 16 },
  foot: { color: C.muted, fontSize: 11.5, textAlign: 'center', lineHeight: 18 },
});
