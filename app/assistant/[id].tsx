/**
 * مساعد Bandly — العضو يقول مشكلته (كتابة أو صوت أو زر) والمساعد يشخّص ويرتّب له الخطوات وحدة وحدة.
 * • كل خطوة تقول: ليش، كم ينقطع النت، ووش يصير لو طاحت الإشارة. ما تبدأ إلا بضغطته، ونقيس قبل وبعد.
 * • الخطوات اللي تغيّر الراوتر تمر على محرك «الضبط الشامل» (يحفظ ويقارن ويرجّع لحاله) — src/assistant/guideRun.ts.
 * • الأوامر السريعة القديمة باقية: «كل الأوامر» أو الكتابة مباشرة.
 * • حالته (شغّال / موقف مؤقتاً / موقف بالكامل) محفوظة على الجهاز — «موقف بالكامل» ما يرجع إلا بضغطة المستخدم.
 * • الفهم كله على الجوال — كلام العضو ما يطلع منه، والمايك يظهر بس في النسخ اللي فيها مكتبة السماع.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { ScrollView, View, Text, TextInput, Pressable } from '../../src/i18n/rn';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useFocusEffect, router, Href } from 'expo-router';
import { SavedRouter, getRouter } from '../../src/store/routers';
import { Icon, IconName } from '../../src/ui/Icon';
import { C, R, S, tBg, tBd, tFg } from '../../src/ui/theme';
import { L, sheet } from '../../src/i18n';
import {
  ACTIONS, ActionId, AssistantMode, GRID, MODE_LABEL, pauseFor, pauseLeft,
} from '../../src/assistant/core';
import { useAssistantState } from '../../src/assistant/store';
import { understand, PROBLEMS, PROBLEM_LIST, ProblemId, Reading, Guide, GuideStatus, GuideStep, Row, compare, doResult } from '../../src/assistant/guide';
import { startGuide, runPilotStep, runFreeStep, remeasure, StepOut } from '../../src/assistant/guideRun';
import type { PilotPlan, PlanKey } from '../../src/assistant/pilotPlan';
import { AssistantOrb } from '../../src/ui/AssistantOrb';
import { openPaywall, usePro } from '../../src/ui/proGate';
import { reportStat } from '../../src/services/errors';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { runAction, Reply } from '../../src/assistant/run';
import { voiceAvailable, startListening, stopListening, abortListening, speak, stopSpeaking } from '../../src/assistant/voice';

type Msg =
  | { id: number; from: 'me'; text: string }
  | ({ id: number; from: 'bot' } & Reply & { problems?: ProblemId[] })
  /** قائمة الخطوات كلها (حالتها حيّة) */
  | { id: number; from: 'plan'; gid: number }
  /** خطوة وحدة بأزرارها */
  | { id: number; from: 'step'; gid: number; i: number }
  /** نتيجة خطوة: كلام + قبل/بعد */
  | { id: number; from: 'result'; out: StepOut };

interface Live { gid: number; guide: Guide; plan: PilotPlan | null; last?: Reading; st: GuideStatus[]; at: number; i: number }

const PROBLEM_LOOK: Record<ProblemId, { icon: IconName; color: string }> = {
  weak: { icon: 'antenna', color: '#2f6bff' }, slow: { icon: 'speed', color: '#f97316' }, drops: { icon: 'trend', color: '#e5484d' },
  lag: { icon: 'game', color: '#ec4899' }, wifi: { icon: 'wifi', color: '#0891b2' }, no5g: { icon: 'tower', color: '#7c5cff' },
  hot: { icon: 'sun', color: '#f97316' }, dead: { icon: 'power', color: '#64748b' },
};
const ST_LOOK: Record<GuideStatus, { word: string; color: string }> = {
  wait: { word: 'بالدور', color: '#64748b' }, now: { word: 'الحين', color: '#2f6bff' }, run: { word: 'شغّال', color: '#2f6bff' },
  better: { word: 'تحسّن', color: '#12a07a' }, same: { word: 'ما فرقت', color: '#64748b' }, done: { word: 'تم', color: '#12a07a' },
  skip: { word: 'تخطّيناها', color: '#64748b' }, fail: { word: 'ما ضبطت', color: '#d97706' },
};
const num = (v: number) => `\u200E${Math.round(v)}`;

const MODE_ICON: Record<AssistantMode, IconName> = { enabled: 'check', paused: 'clock', disabled: 'power' };

const PAUSES: { label: string; mins: number | null }[] = [
  { label: '١٥ دقيقة', mins: 15 },
  { label: '٣٠ دقيقة', mins: 30 },
  { label: 'ساعة', mins: 60 },
  { label: 'لين أرجّعه', mins: null },
];

/** لون وأيقونة كل زر — ألوان Bandly: أزرق أساسي، بنفسجي 5G/ذكي، أخضر قياس، وردي ألعاب، برتقالي تحذير */
const LOOK: Partial<Record<ActionId, { icon: IconName; color: string; sub: string }>> = {
  autopilot: { icon: 'spark', color: '#7c5cff', sub: 'فحص واختيار أفضل تردد وبرج وقناة — وأي شي صار أسوأ يرجع' },
  check_signal: { icon: 'antenna', color: '#2f6bff', sub: 'قوة وصفاء' },
  my_band: { icon: 'bands', color: '#7c5cff', sub: 'الأساسي والثانوي' },
  temp: { icon: 'sun', color: '#f97316', sub: 'هل هو حار؟' },
  open_speed: { icon: 'speed', color: '#12b76a', sub: 'تنزيل ورفع' },
  best_band: { icon: 'spark', color: '#7c5cff', sub: 'يجرّب ويختار' },
  best_tower: { icon: 'tower', color: '#12b76a', sub: 'أقل بنق' },
  best_channel: { icon: 'wifi', color: '#0891b2', sub: 'أنظف قناة' },
  open_ping: { icon: 'game', color: '#ec4899', sub: 'أقل بنق للعبتك' },
  reboot: { icon: 'refresh', color: '#d97706', sub: 'يرجع خلال دقيقتين' },
  power_off: { icon: 'power', color: '#e5484d', sub: 'كيف أطفيه؟' },
};
const lookOf = (a: ActionId) => LOOK[a] ?? { icon: 'chevron' as IconName, color: '#2f6bff', sub: '' };

let seq = 0;
const nid = () => ++seq;

export default function AssistantScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { state, mode, now, update } = useAssistantState();
  const [info, setInfo] = useState<SavedRouter | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  /** وش يسوي الحين (لعمليات طويلة مثل إعادة التشغيل) */
  const [progress, setProgress] = useState('');
  /** ننتظر اسمه؟ (أول مرة بس) */
  const [showPause, setShowPause] = useState(false);
  /** المايك: idle / يسمع (ومعه النص المؤقت) */
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [menu, setMenu] = useState(false);
  const [live, setLive] = useState<Live | null>(null);
  const liveRef = useRef<Live | null>(null);
  const setG = (g: Live | null) => { liveRef.current = g; if (alive.current) setLive(g); };
  /** تجربة تغيّر الراوتر شغّالة الحين (لها زر إيقاف) */
  const [piloting, setPiloting] = useState(false);
  const cancel = useRef(false);
  const pro = usePro();
  const hasVoice = voiceAvailable();
  const scroll = useRef<ScrollView>(null);
  const alive = useRef(true);

  useEffect(() => { alive.current = true; return () => { alive.current = false; cancel.current = true; abortListening(); stopSpeaking(); Promise.resolve(deactivateKeepAwake('guide')).catch(() => {}); }; }, []);

  // طلع من الشاشة (فتح أداة) ← نوقف السماع
  // (الكلام نخليه يكمّل — «أفتح لك…» تنقال وهو يفتح الشاشة)
  useFocusEffect(useCallback(() => () => { abortListening(); setListening(false); setHeard(''); }, []));

  // وقف المساعد (مؤقت/كامل) ← المايك يتقفل فوراً
  useEffect(() => {
    if (mode && mode !== 'enabled') { abortListening(); stopSpeaking(); setListening(false); setHeard(''); }
  }, [mode]);

  const bot = useCallback((r: Reply & { problems?: ProblemId[] }) => setMsgs(m => [...m, { id: nid(), from: 'bot', ...r }]), []);

  // ═══ البداية: الراوتر + الترحيب ═══
  useEffect(() => {
    getRouter(id).then(r => { if (alive.current) setInfo(r); });
  }, [id]);

  useEffect(() => {
    const t = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 60);
    return () => clearTimeout(t);
  }, [msgs.length, busy]);

  // ═══ تنفيذ إجراء ═══
  const open = (route: string, auto?: boolean) => {
    if (!info) return;
    if (route === 'router') { router.canGoBack() ? router.back() : router.replace(`/router/${info.id}` as Href); return; }
    router.push(`/${route}/${info.id}${auto ? '?auto=1' : ''}` as Href);
  };

  const run = async (aid: ActionId, said?: string, voice = false) => {
    if (busy || mode !== 'enabled') return;
    setMsgs(m => [...m, { id: nid(), from: 'me', text: said ?? ACTIONS[aid].label }]);
    if (!info) { bot({ text: 'بيانات الراوتر غير موجودة — ارجع واختره من الرئيسية.', tone: 'warn' }); return; }
    setBusy(true);
    try {
      const r = await runAction(aid, info, t => { if (alive.current) setProgress(t); });
      if (!alive.current) return;
      bot(r);
      if (voice) speak(r.card ? `${r.card.title}. ${r.text}` : r.text);
      // يحتاج موافقة (إعادة التشغيل) ← نافذة تأكيد، وما ننفّذ إلا لو ضغط نعم
      if (r.confirm) {
        const c = r.confirm;
        Alert.alert(c.title, c.body, [
          { text: 'لا', style: 'cancel', onPress: () => bot({ text: 'انلغى الأمر — ما تغيّر شي.' }) },
          { text: c.yes, style: 'destructive', onPress: () => { runRef.current(c.action, undefined, voice); } },
        ]);
      }
      // الطلب يفتح شاشة ← نفتحها على طول (والشاشة تبدأ لحالها لو auto)
      if (r.go && r.open) {
        const { route, auto } = r.open;
        setTimeout(() => { if (alive.current) open(route, auto); }, voice ? 900 : 450);
      }
    } catch (e: any) {
      if (alive.current) bot({ text: `صار خطأ وما كمّلت: ${String(e?.message ?? e).slice(0, 120)}`, tone: 'warn' });
    } finally {
      if (alive.current) { setBusy(false); setProgress(''); }
    }
  };
  const runRef = useRef(run);
  runRef.current = run;

  // ═══ دليل المشاكل: فحص ← خطوات مرتّبة ← وحدة وحدة ═══
  const begin = async (p: ProblemId, said?: string, voice = false) => {
    if (busy || mode !== 'enabled') return;
    setMsgs(m => [...m, { id: nid(), from: 'me', text: said ?? PROBLEMS[p].label }]);
    if (!info) { bot({ text: 'بيانات الراوتر غير موجودة — ارجع واختره من الرئيسية.', tone: 'warn' }); return; }
    setG(null);
    bot({ text: 'أبشر. أفحص وضعك أول، قراءة بس والنت ما ينقطع.' });
    setBusy(true);
    try {
      const s1 = await startGuide(info, p, t => { if (alive.current) setProgress(t); });
      if (!alive.current) return;
      if (!s1.ok) {
        bot({
          text: s1.why === 'away' ? 'ما وصلت للراوتر. تأكد إن جوالك على واي فاي الراوتر، وبعدها اضغط المشكلة مرة ثانية.' : s1.msg,
          tone: 'warn', problems: [p],
        });
        return;
      }
      for (const text of s1.guide.say) bot({ text });
      if (voice) speak(s1.guide.say.join(' '));
      if (!s1.guide.steps.length) { bot({ text: 'ما لقيت خطوة تفيدك من التطبيق على راوترك الحين.', chips: ['check_signal', 'open_speed'] }); return; }
      const gid = nid();
      setG({ gid, guide: s1.guide, plan: s1.plan, last: s1.before, at: Date.now(), i: 0, st: s1.guide.steps.map((_, i) => (i === 0 ? 'now' : 'wait')) });
      setMsgs(m => [...m, { id: nid(), from: 'plan', gid }, { id: nid(), from: 'step', gid, i: 0 }]);
    } catch (e: any) {
      if (alive.current) bot({ text: `صار خطأ وما كمّلت: ${String(e?.message ?? e).slice(0, 120)}`, tone: 'warn' });
    } finally {
      if (alive.current) { setBusy(false); setProgress(''); }
    }
  };

  /** نسجّل نتيجة الخطوة وننتقل للي بعدها */
  const settle = (g: Live, status: GuideStatus, last?: Reading) => {
    const st = [...g.st]; st[g.i] = status;
    const n = g.i + 1, more = n < st.length;
    if (more) st[n] = 'now';
    setG({ ...g, st, i: n, last: last ? { ...g.last, ...last, lan: last.lan ?? g.last?.lan } : g.last, at: last ? Date.now() : g.at });
    if (info) reportStat('guide', `${g.guide.problem}:${g.guide.steps[g.i].id}:${status}`, info.driverName).catch(() => {});
    if (more) { setMsgs(m => [...m, { id: nid(), from: 'step', gid: g.gid, i: n }]); return; }
    const won = st.some(x => x === 'better');
    bot(won
      ? { text: 'خلصنا، وفيه تحسّن ✓ لو رجعت المشكلة افتحني ونكمّل.', chips: ['open_speed', 'check_signal'] }
      : { text: 'خلصت الخطوات وما لقينا فرق كبير. جرّب وقت ثاني (الزحمة تفرق)، أو خلّ «الضبط الشامل» يجرّب كل شي مع بعض.', chips: ['autopilot', 'open_aim', 'open_speed'] });
  };

  const doStep = async (gid: number, i: number) => {
    const g = liveRef.current;
    if (!info || !g || g.gid !== gid || g.i !== i || busy || mode !== 'enabled') return;
    const step = g.guide.steps[i];
    if ((step.kind === 'band' || step.kind === 'tower') && !pro.pro) { openPaywall('lock'); return; }
    if (step.kind === 'open') { open(step.route!); settle(g, 'done'); return; }
    const mark = (x: GuideStatus) => { const st = [...g.st]; st[i] = x; setG({ ...g, st }); };
    const say = (t: string) => { if (alive.current) setProgress(t); };
    const push = (out: StepOut) => setMsgs(m => [...m, { id: nid(), from: 'result', out }]);
    mark('run'); setBusy(true); cancel.current = false;
    activateKeepAwakeAsync('guide').catch(() => {});
    try {
      if (step.kind === 'do') {
        say('أقيس الحين…');
        const r = await remeasure(info, step.wifi);
        if (!alive.current) return;
        if (r.link === 'away') { bot({ text: 'ما وصلت للراوتر. تأكد إنه شغّال وجوالك على الواي فاي حقه، واضغط مرة ثانية.', tone: 'warn' }); mark('now'); return; }
        if (r.link === 'down') {
          if (g.guide.problem === 'dead') { bot({ text: 'الراوتر للحين مو ماسك شبكة.', tone: 'warn' }); settle(g, 'same'); }
          else { bot({ text: 'الراوتر مو ماسك شبكة الحين. نرجّعها أول.', tone: 'warn', problems: ['dead'] }); mark('now'); }
          return;
        }
        if (g.guide.problem === 'dead') { push({ status: 'better', text: ['رجعت الشبكة ✓'], rows: [] }); settle(g, 'better', r.m); return; }
        const c = compare(g.last, r.m, step.wifi);
        push({ status: c.verdict === 'better' ? 'better' : 'same', text: [doResult(c.verdict, step.id, i === g.st.length - 1)], rows: c.rows });
        settle(g, c.verdict === 'better' ? 'better' : 'same', r.m);
        return;
      }
      if (step.kind === 'reboot') {
        const r = await runAction('reboot_now', info, say);
        if (!alive.current) return;
        bot({ ...r, chips: undefined });
        settle(g, r.tone === 'ok' ? 'done' : 'fail');
        return;
      }
      let out: StepOut;
      if (step.kind === 'free') out = await runFreeStep(info, say);
      else {
        setPiloting(true);
        // قياس «قبل» نستخدمه لو حديث (١٠ دقايق) — وإلا المحرك يقيس من جديد
        const fresh = Date.now() - g.at < 10 * 60_000 ? g.last : undefined;
        out = await runPilotStep(info, step.kind as PlanKey, g.plan!, fresh, say, () => cancel.current || !alive.current);
      }
      if (!alive.current) return;
      push(out);
      settle(g, out.status, out.after);
    } catch (e: any) {
      if (!alive.current) return;
      bot({ text: `الخطوة ما كمّلت: ${String(e?.message ?? e).slice(0, 120)}`, tone: 'warn' });
      settle(g, 'fail');
    } finally {
      Promise.resolve(deactivateKeepAwake('guide')).catch(() => {});
      if (alive.current) { setBusy(false); setPiloting(false); setProgress(''); }
    }
  };
  const skipStep = (gid: number, i: number) => { const g = liveRef.current; if (g && g.gid === gid && g.i === i && !busy) settle(g, 'skip'); };
  const stopHere = (gid: number) => {
    const g = liveRef.current;
    if (!g || g.gid !== gid || busy) return;
    setG({ ...g, st: g.st.map(x => (x === 'now' || x === 'wait' ? 'skip' : x)), i: g.st.length });
    bot({ text: 'تمام، وقفنا هنا. إعدادك على وضعه الحين، وأنا موجود لو احتجت.' });
  };

  /** نفس المسار للكتابة والصوت */
  const handle = (raw: string, voice = false) => {
    const t = raw.trim();
    if (!t || busy || mode !== 'enabled') return;
    const hit = understand(t);
    if (hit?.kind === 'problem') { begin(hit.id, t, voice); return; }
    if (hit?.kind === 'action') { run(hit.id, t, voice); return; }
    setMsgs(m => [...m, { id: nid(), from: 'me', text: t }]);
    const r: Reply & { problems?: ProblemId[] } = hit
      ? { text: hit.faq.a, chips: hit.faq.chips, problems: hit.faq.problem ? [hit.faq.problem] : undefined }
      : { text: 'ما فهمت عليك زين. وش أقرب شي لمشكلتك؟', problems: PROBLEM_LIST };
    bot(r);
    if (voice) speak(r.text);
  };
  const handleRef = useRef(handle);
  handleRef.current = handle;

  const send = () => { const t = input; setInput(''); handle(t); };

  // ═══ المايك ═══
  const mic = async () => {
    if (mode !== 'enabled' || busy) return;
    if (listening) { stopListening(); return; }
    setHeard('');
    setListening(true);
    const ok = await startListening({
      onPartial: t => alive.current && setHeard(t),
      onFinal: t => { if (!alive.current) return; setHeard(''); setListening(false); handleRef.current(t, true); },
      onError: msg => { if (alive.current) bot({ text: msg, tone: 'warn' }); },
      onEnd: () => { if (alive.current) { setListening(false); setHeard(''); } },
    });
    if (!ok && alive.current) setListening(false);
  };

  // ═══ التحكم بالحالة ═══
  const setMode = async (next: Parameters<typeof update>[0]) => {
    try {
      await update(next);
      setShowPause(false);
      setMenu(false);
    } catch {
      Alert.alert('ما انحفظ', 'تعذّر حفظ الحالة على الجهاز. جرّب مرة ثانية.');
    }
  };
  const stopAll = () => Alert.alert('إيقاف المساعد بالكامل',
    'المساعد يوقف حتى لو قفلت التطبيق أو أعدت تشغيل الجوال — لين تضغط «شغّل المساعد».\n\nباقي Bandly يشتغل عادي، وبيانات الراوتر ما تنلمس.',
    [{ text: 'إلغاء', style: 'cancel' }, { text: 'أوقفه', style: 'destructive', onPress: () => setMode({ mode: 'disabled', pausedUntil: null }) }]);

  if (!state || !mode) {
    return <LinearGradient colors={[C.bgTop, C.bgBottom]} style={{ flex: 1, justifyContent: 'center' }}><ActivityIndicator color={C.blue} /></LinearGradient>;
  }

  const off = mode !== 'enabled';

  const home = msgs.length === 0;
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const problemChips = (list: ProblemId[]) => (
    <View style={s.chips}>
      {list.map(p => (
        <Pressable key={p} style={[s.chip, { borderColor: tBd(PROBLEM_LOOK[p].color + '45') }]} onPress={() => begin(p)} disabled={busy} accessibilityRole="button">
          <Icon name={PROBLEM_LOOK[p].icon} size={14} color={tFg(PROBLEM_LOOK[p].color)} />
          <Text style={[s.chipTxt, { color: tFg(PROBLEM_LOOK[p].color) }]}>{PROBLEMS[p].label}</Text>
        </Pressable>
      ))}
    </View>
  );

  return (
    <LinearGradient colors={[C.bgTop, C.bgBottom]} style={{ flex: 1 }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* ═══ الترويسة: رجوع · الكرة والاسم (بعد ما تبدأ المحادثة) · الحالة والتحكم ═══ */}
        <View style={[s.head, { paddingTop: insets.top + 8 }]}>
          <View style={s.headRow}>
            <Pressable style={s.round} onPress={goBack} hitSlop={8} accessibilityRole="button" accessibilityLabel="رجوع">
              <Icon name="back" size={20} color={C.text} />
            </Pressable>
            {!home || off ? (
              <View style={s.headName}>
                <AssistantOrb size={36} rings={false} busy={busy} />
                <View style={{ flexShrink: 1 }}>
                  <Text style={s.headTitle} numberOfLines={1}>مساعد Bandly</Text>
                  <Text style={s.headSub} numberOfLines={1}>{busy ? 'يشتغل على راوترك…' : mode === 'paused' ? pauseLeft(state, now) : off ? MODE_LABEL[mode] : info?.name ?? ' '}</Text>
                </View>
              </View>
            ) : <View style={{ flex: 1 }} />}
            <Pressable style={s.round} onPress={() => setMenu(v => !v)} hitSlop={8} accessibilityRole="button" accessibilityLabel="خيارات المساعد">
              <Icon name="sliders" size={19} color={C.text} />
            </Pressable>
          </View>

          {menu && (
            <View style={s.menu}>
              {mode === 'enabled' ? (
                <>
                  {!home && !busy && (
                    <Pressable style={s.pill} onPress={() => { setMsgs([]); setG(null); setMenu(false); setShowAll(false); }} accessibilityRole="button">
                      <Icon name="refresh" size={14} color={C.sub} /><Text style={s.pillTxt}>محادثة جديدة</Text>
                    </Pressable>
                  )}
                  <Pressable style={s.pill} onPress={() => setShowPause(v => !v)} disabled={busy} accessibilityRole="button" accessibilityLabel="إيقاف مؤقت">
                    <Icon name="clock" size={14} color={C.sub} /><Text style={s.pillTxt}>إيقاف مؤقت</Text>
                  </Pressable>
                  <Pressable style={[s.pill, { borderColor: tBd('#e5484d40') }]} onPress={stopAll} disabled={busy} accessibilityRole="button" accessibilityLabel="إيقاف كامل">
                    <Icon name="power" size={14} color={C.red} /><Text style={[s.pillTxt, { color: C.red }]}>إيقاف</Text>
                  </Pressable>
                </>
              ) : <Text style={s.pillTxt}>المساعد موقف. شغّله من الزر تحت.</Text>}
            </View>
          )}
          {menu && showPause && mode === 'enabled' && (
            <View style={s.pauseRow}>
              {PAUSES.map(p => (
                <Pressable key={p.label} style={s.chip} onPress={() => setMode(pauseFor(p.mins))}>
                  <Text style={s.chipTxt}>{p.label}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>

        {off ? (
          <View style={s.offBox}>
            <Icon name={MODE_ICON[mode]} size={34} color={C.muted} />
            <Text style={s.offTitle}>{mode === 'paused' ? 'المساعد موقف مؤقتاً' : 'المساعد موقف بالكامل'}</Text>
            <Text style={s.offBody}>
              {mode === 'paused'
                ? 'يرجع لحاله لما يخلص الوقت وأنت داخل التطبيق، أو اضغط «كمّل الحين».'
                : 'ما يرجع إلا لما تضغط «شغّل المساعد». باقي Bandly يشتغل عادي.'}
            </Text>
            <Pressable style={s.cta} onPress={() => setMode({ mode: 'enabled', pausedUntil: null })} accessibilityRole="button">
              <Text style={s.ctaTxt}>{mode === 'paused' ? 'كمّل الحين' : 'شغّل المساعد'}</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <ScrollView ref={scroll} contentContainerStyle={s.list} keyboardShouldPersistTaps="handled">
              {/* ═══ الترحيب ═══ */}
              {home && (
                <>
                  <View style={s.hero}>
                    <AssistantOrb size={120} />
                    <Text style={s.heroTitle}>هلا، أنا مساعد Bandly</Text>
                    <Text style={s.heroSub}>قل لي وش مضايقك بالنت، وأرتّب لك الحل خطوة خطوة.</Text>
                  </View>
                  <View style={s.grid}>
                    {PROBLEM_LIST.map(p => {
                      const l = PROBLEM_LOOK[p];
                      return (
                        <Pressable key={p} onPress={() => begin(p)} disabled={busy} accessibilityRole="button"
                          style={({ pressed }) => [s.prob, { borderColor: tBd(l.color + '38') }, pressed && { opacity: 0.75 }]}>
                          <View style={[s.probIcon, { backgroundColor: tBg(l.color + '1c') }]}><Icon name={l.icon} size={19} color={tFg(l.color)} stroke={2.2} /></View>
                          <View style={{ flex: 1 }}>
                            <Text style={s.probTitle} numberOfLines={2}>{PROBLEMS[p].label}</Text>
                            <Text style={s.probSub} numberOfLines={1}>{PROBLEMS[p].sub}</Text>
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                  <View style={s.calm}>
                    <Icon name="lock" size={16} color={tFg('#12a07a')} />
                    <Text style={s.calmTxt}>لا تخاف تجرّب: أحفظ إعدادك قبل تجربة أي برج أو تردد، ولو طاحت الإشارة أرجّعها بنفسي.</Text>
                  </View>
                  <Pressable style={s.more} onPress={() => setShowAll(v => !v)} accessibilityRole="button">
                    <Text style={s.moreTxt}>{showAll ? 'اخفِ الأوامر' : 'كل الأوامر'}</Text>
                    <Icon name={showAll ? 'up' : 'down'} size={15} color={C.blue} />
                  </Pressable>
                </>
              )}

              {/* ═══ الأزرار: اعرف وضعك ← حسّنه ← الراوتر ═══ */}
              {home && showAll && GRID.map(g => (
                <View key={g.title} style={s.group}>
                  <Text style={s.groupTitle}>{g.title}</Text>
                  <View style={s.grid}>
                    {g.items.map(a => {
                      const l = lookOf(a);
                      return (
                        <Pressable key={a} onPress={() => run(a)} disabled={busy} accessibilityRole="button"
                          style={({ pressed }) => [s.tile, g.items.length === 1 && s.tileWide, { borderColor: tBd(l.color + (g.items.length === 1 ? '77' : '38')) }, g.items.length === 1 && { backgroundColor: tBg(l.color + '10') }, (pressed || busy) && { opacity: pressed ? 0.75 : 0.55 }]}>
                          <View style={[s.tileIcon, { backgroundColor: tBg(l.color + '1c') }]}>
                            <Icon name={l.icon} size={21} color={tFg(l.color)} stroke={2.2} />
                          </View>
                          <Text style={s.tileTitle} numberOfLines={1}>{ACTIONS[a].label}</Text>
                          {!!l.sub && <Text style={[s.tileSub, { color: tFg(l.color) }]} numberOfLines={g.items.length === 1 ? 2 : 1}>{l.sub}</Text>}
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ))}

              {msgs.map(m => m.from === 'me' ? (
                <View key={m.id} style={[s.bubble, s.me]}><Text style={s.meTxt}>{m.text}</Text></View>
              ) : m.from === 'plan' ? (live?.gid === m.gid ? <PlanCard key={m.id} live={live} /> : null
              ) : m.from === 'step' ? (live?.gid === m.gid && live.i === m.i && live.guide.steps[m.i] ? (
                <StepCard key={m.id} step={live.guide.steps[m.i]} i={m.i} n={live.guide.steps.length} busy={busy}
                  locked={!pro.pro && ['band', 'tower'].includes(live.guide.steps[m.i].kind)}
                  onGo={() => doStep(m.gid, m.i)} onSkip={() => skipStep(m.gid, m.i)} onStop={m.i > 0 ? () => stopHere(m.gid) : undefined} />
              ) : null
              ) : m.from === 'result' ? <ResultCard key={m.id} out={m.out} /> : (
                <View key={m.id} style={{ gap: 8 }}>
                  {m.card && (
                    <View style={[s.card, { borderColor: tBd(m.card.color + '55') }]}>
                      <View style={[s.cardHead, { backgroundColor: tBg(m.card.color + '1a') }]}>
                        <Text style={[s.cardTitle, { color: tFg(m.card.color) }]}>{m.card.title}</Text>
                      </View>
                      {m.card.rows.map((row, i) => (
                        <View key={row.label + i} style={[s.cardRow, i > 0 && s.cardRowLine]}>
                          <View style={[s.dot, { backgroundColor: row.color ?? m.card!.color }]} />
                          <Text style={s.cardLabel}>{row.label}</Text>
                          <Text style={[s.cardValue, { color: row.color ? tFg(row.color) : C.text }]}>{row.value}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                  {!!m.text && (
                    <View style={[s.bubble, s.bot, m.tone === 'warn' && s.warn, m.tone === 'danger' && s.danger]}>
                      <Text style={s.botTxt}>{m.text}</Text>
                    </View>
                  )}
                  {m.open && (
                    <Pressable style={s.openBtn} onPress={() => open(m.open!.route, m.open!.auto)} accessibilityRole="button">
                      <Text style={s.openTxt}>افتح «{m.open.screen}»</Text>
                      <Icon name="chevron" size={15} color={C.blue} />
                    </Pressable>
                  )}
                  {!!m.problems?.length && problemChips(m.problems)}
                  {!!m.chips?.length && (
                    <View style={s.chips}>
                      {m.chips.map(c => (
                        <Pressable key={c} style={[s.chip, { borderColor: tBd(lookOf(c).color + '45') }]} onPress={() => run(c)} disabled={busy}>
                          <Icon name={lookOf(c).icon} size={14} color={tFg(lookOf(c).color)} />
                          <Text style={[s.chipTxt, { color: tFg(lookOf(c).color) }]}>{ACTIONS[c].label}</Text>
                        </Pressable>
                      ))}
                    </View>
                  )}
                </View>
              ))}
              {listening && (
                <View style={[s.bubble, s.me, s.heard]}>
                  <Text style={s.meTxt}>{heard || 'تكلّم الحين…'}</Text>
                </View>
              )}
              {busy && (
                <View style={[s.bubble, s.bot, s.typing]}>
                  <ActivityIndicator size="small" color={C.blue} />
                  <Text style={[s.botTxt, { flexShrink: 1 }]}>{progress || 'جاري الفحص…'}</Text>
                </View>
              )}
              {piloting && (
                <View style={s.pilotBox}>
                  <Text style={s.pilotTxt}>خلّ التطبيق مفتوح وجوالك على واي فاي الراوتر. لو انقطع النت شوي، عادي، هذا من التجربة.</Text>
                  <Pressable style={s.stopBtn} onPress={() => { cancel.current = true; setProgress('أوقف وأرجّع إعدادك…'); }} accessibilityRole="button">
                    <Text style={s.stopTxt}>وقّف ورجّع إعدادي</Text>
                  </Pressable>
                </View>
              )}
            </ScrollView>

            <View style={[s.bar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
              <TextInput
                style={s.input}
                value={input}
                onChangeText={setInput}
                placeholder={hasVoice ? 'تكلّم أو اكتب مشكلتك…' : 'اكتب مشكلتك… مثل: الشبكة ضعيفة'}
                placeholderTextColor={C.muted}
                onSubmitEditing={send}
                returnKeyType="send"
                editable={!busy}
                maxLength={200}
              />
              {hasVoice && !input.trim() ? (
                <Pressable style={[s.send, listening && s.micOn, busy && { opacity: 0.4 }]} onPress={mic} disabled={busy}
                  accessibilityRole="button" accessibilityLabel={listening ? 'وقّف السماع' : 'تكلّم'}>
                  <Icon name={listening ? 'mic-off' : 'mic'} size={20} color={C.onAccent} />
                </Pressable>
              ) : (
                <Pressable style={[s.send, (!input.trim() || busy) && { opacity: 0.4 }]} onPress={send} disabled={!input.trim() || busy}
                  accessibilityRole="button" accessibilityLabel="أرسل">
                  <Icon name="send" size={18} color={C.onAccent} />
                </Pressable>
              )}
            </View>
          </>
        )}
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

/** قائمة الخطوات مرتّبة وحالة كل وحدة */
function PlanCard({ live }: { live: Live }) {
  return (
    <View style={s.plan}>
      <Text style={s.planTitle}>خطتنا بالترتيب</Text>
      {live.guide.steps.map((x, i) => {
        const l = ST_LOOK[live.st[i]], on = live.st[i] === 'now' || live.st[i] === 'run', ok = live.st[i] === 'better' || live.st[i] === 'done';
        return (
          <View key={x.id} style={s.planRow}>
            <View style={[s.planNum, { backgroundColor: on ? C.blue : tBg(l.color + '22') }]}>
              {ok ? <Icon name="check" size={13} color={tFg(l.color)} stroke={3} /> : <Text style={[s.planNumTxt, { color: on ? C.onAccent : tFg(l.color) }]}>{String(i + 1)}</Text>}
            </View>
            <Text style={[s.planName, on && { color: C.text, fontWeight: '800' }]}>{x.title}</Text>
            <Text style={[s.planWord, { color: tFg(l.color) }]}>{l.word}</Text>
          </View>
        );
      })}
      {live.guide.notes.map(x => <Text key={x} style={s.planNote}>{x}</Text>)}
    </View>
  );
}

function StepCard({ step, i, n, busy, locked, onGo, onSkip, onStop }: {
  step: GuideStep; i: number; n: number; busy: boolean; locked: boolean; onGo: () => void; onSkip: () => void; onStop?: () => void;
}) {
  return (
    <View style={s.step}>
      <Text style={s.stepNo}>{`الخطوة ${i + 1} من ${n}`}</Text>
      <Text style={s.stepTitle}>{step.title}</Text>
      <Text style={s.stepWhy}>{step.why}</Text>
      {step.how?.map(x => (
        <View key={x} style={s.howRow}><View style={s.howDot} /><Text style={s.howTxt}>{x}</Text></View>
      ))}
      {!!step.cut && (
        <View style={s.howRow}><Icon name="clock" size={15} color={C.sub} /><Text style={s.howTxt}>{step.cut}</Text></View>
      )}
      {!!step.calm && (
        <View style={s.calm}><Icon name="lock" size={16} color={tFg('#12a07a')} /><Text style={s.calmTxt}>{step.calm}</Text></View>
      )}
      {!busy && (
        <>
          <Pressable style={s.cta} onPress={onGo} accessibilityRole="button">
            <Text style={s.ctaTxt}>{locked ? 'افتحها مع Bandly Pro' : step.btn}</Text>
          </Pressable>
          <View style={s.stepLinks}>
            <Pressable onPress={onSkip} style={s.link} accessibilityRole="button"><Text style={s.linkTxt}>تخطّ هالخطوة</Text></Pressable>
            {onStop && <Pressable onPress={onStop} style={s.link} accessibilityRole="button"><Text style={s.linkTxt}>يكفي، وقّف هنا</Text></Pressable>}
          </View>
        </>
      )}
    </View>
  );
}

function ResultCard({ out }: { out: StepOut }) {
  const good = out.status === 'better';
  const color = good ? '#12a07a' : out.status === 'fail' ? '#d97706' : '#64748b';
  return (
    <View style={[s.plan, { borderColor: tBd(color + '66') }]}>
      {out.text.map((x, i) => <Text key={i} style={i === 0 ? s.resTitle : s.stepWhy}>{x}</Text>)}
      {out.rows.map((r: Row) => (
        <View key={r.label} style={s.planRow}>
          <Text style={s.planName}>{r.label}</Text>
          <Text style={s.resOld}>{num(r.b)}</Text>
          <Text style={s.resOld}>{L('←', '→')}</Text>
          <Text style={[s.resNew, { color: r.v === 'better' ? tFg('#12a07a') : r.v === 'worse' ? tFg('#d97706') : C.text }]}>{`${num(r.a)} ${r.unit}`}</Text>
        </View>
      ))}
    </View>
  );
}

const s = sheet({
  head: { paddingHorizontal: S.md, paddingBottom: 8, gap: 8 },
  headRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  round: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card, borderWidth: 1, borderColor: C.cardBorder },
  headName: { flex: 1, flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  headTitle: { color: C.text, fontSize: 16, fontWeight: '800', textAlign: 'right' },
  headSub: { color: C.sub, fontSize: 12.5, textAlign: 'right' },
  menu: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  prob: { flexBasis: '47%', flexGrow: 1, maxWidth: '49%', flexDirection: 'row-reverse', alignItems: 'center', gap: 9, backgroundColor: C.card, borderWidth: 1, borderRadius: R.md, paddingVertical: 12, paddingHorizontal: 10 },
  probIcon: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  probTitle: { color: C.text, fontWeight: '800', fontSize: 13.5, textAlign: 'right' },
  probSub: { color: C.sub, fontSize: 11.5, textAlign: 'right' },
  calm: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 8, backgroundColor: tBg('#12a07a18'), borderRadius: R.sm, padding: 11 },
  calmTxt: { flex: 1, color: C.text, fontSize: 13, lineHeight: 21, textAlign: 'right' },
  more: { flexDirection: 'row-reverse', alignItems: 'center', alignSelf: 'center', gap: 5, padding: 8 },
  moreTxt: { color: C.blue, fontWeight: '800', fontSize: 13.5 },
  plan: { alignSelf: 'stretch', backgroundColor: C.card, borderWidth: 1, borderColor: C.cardBorder, borderRadius: R.md, padding: 14, gap: 10 },
  planTitle: { color: C.text, fontSize: 15, fontWeight: '800', textAlign: 'right' },
  planRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  planNum: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  planNumTxt: { fontSize: 12.5, fontWeight: '800' },
  planName: { flex: 1, color: C.sub, fontSize: 13.5, textAlign: 'right' },
  planWord: { fontSize: 12, fontWeight: '800' },
  planNote: { color: C.sub, fontSize: 12.5, lineHeight: 20, textAlign: 'right' },
  step: { alignSelf: 'stretch', backgroundColor: C.card, borderWidth: 1.5, borderColor: C.blue, borderRadius: R.md, padding: 15, gap: 10 },
  stepNo: { color: C.blue, fontSize: 12.5, fontWeight: '800', textAlign: 'right' },
  stepTitle: { color: C.text, fontSize: 17, fontWeight: '900', textAlign: 'right' },
  stepWhy: { color: C.sub, fontSize: 13.5, lineHeight: 22, textAlign: 'right' },
  howRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 9 },
  howDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: C.blue, marginHorizontal: 4 },
  howTxt: { flex: 1, color: C.text, fontSize: 13.5, lineHeight: 21, textAlign: 'right' },
  cta: { alignSelf: 'stretch', backgroundColor: C.blue, borderRadius: 999, paddingVertical: 13, paddingHorizontal: 20, alignItems: 'center' },
  ctaTxt: { color: C.onAccent, fontWeight: '800', fontSize: 15 },
  stepLinks: { flexDirection: 'row-reverse', justifyContent: 'center', gap: 18 },
  link: { paddingVertical: 8, paddingHorizontal: 6 },
  linkTxt: { color: C.sub, fontWeight: '700', fontSize: 13 },
  resTitle: { color: C.text, fontSize: 14.5, fontWeight: '700', lineHeight: 23, textAlign: 'right' },
  resOld: { color: C.sub, fontSize: 13.5 },
  resNew: { fontSize: 14.5, fontWeight: '900' },
  pilotBox: { alignSelf: 'stretch', gap: 8 },
  pilotTxt: { color: C.sub, fontSize: 13, lineHeight: 21, textAlign: 'center' },
  stopBtn: { alignSelf: 'center', borderWidth: 1, borderColor: C.red, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 9 },
  stopTxt: { color: C.red, fontWeight: '800', fontSize: 13 },
  pill: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5, borderRadius: 999, borderWidth: 1, borderColor: C.cardBorder, backgroundColor: C.card, paddingHorizontal: 11, paddingVertical: 6 },
  pillTxt: { color: C.sub, fontWeight: '700', fontSize: 12.5 },
  hero: { alignItems: 'center', gap: 4, paddingTop: 4, paddingBottom: 2 },
  heroTitle: { color: C.text, fontSize: 22, fontWeight: '900', textAlign: 'center' },
  heroSub: { color: C.sub, fontSize: 13.5, textAlign: 'center' },
  group: { gap: 8 },
  groupTitle: { color: C.sub, fontSize: 12.5, fontWeight: '800', textAlign: 'center' },
  grid: { flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'center', gap: 10 },
  tile: { flexBasis: '47%', flexGrow: 1, maxWidth: '49%', alignItems: 'center', gap: 5, backgroundColor: C.card, borderWidth: 1.5, borderRadius: R.md, paddingVertical: 14, paddingHorizontal: 8 },
  tileWide: { maxWidth: '100%', flexBasis: '100%', paddingVertical: 16 },
  tileIcon: { width: 46, height: 46, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  tileTitle: { color: C.text, fontWeight: '800', fontSize: 14, textAlign: 'center' },
  tileSub: { fontSize: 11.5, fontWeight: '700', textAlign: 'center' },
  card: { alignSelf: 'stretch', backgroundColor: C.card, borderWidth: 1.5, borderRadius: R.md, overflow: 'hidden' },
  cardHead: { paddingVertical: 10, paddingHorizontal: 14, alignItems: 'center' },
  cardTitle: { fontSize: 16, fontWeight: '900', textAlign: 'center' },
  cardRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 14 },
  cardRowLine: { borderTopWidth: 1, borderColor: C.lineSoft },
  dot: { width: 10, height: 10, borderRadius: 5 },
  cardLabel: { flex: 1, color: C.sub, fontSize: 13.5, fontWeight: '700', textAlign: 'right' },
  cardValue: { fontSize: 15, fontWeight: '900', textAlign: 'left' },
  pauseRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 },
  offBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: S.xl, gap: 10 },
  offTitle: { color: C.text, fontWeight: '800', fontSize: 16, textAlign: 'center' },
  offBody: { color: C.sub, fontSize: 13.5, lineHeight: 22, textAlign: 'center' },
  list: { padding: S.lg, gap: 14, paddingBottom: S.xl },
  bubble: { maxWidth: '88%', borderRadius: R.md, paddingHorizontal: 14, paddingVertical: 10 },
  me: { alignSelf: 'flex-start', backgroundColor: C.blue, borderBottomLeftRadius: 6 },
  meTxt: { color: C.onAccent, fontSize: 14.5, lineHeight: 22, textAlign: 'right' },
  bot: { alignSelf: 'flex-end', backgroundColor: C.card, borderColor: C.cardBorder, borderWidth: 1, borderBottomRightRadius: 6 },
  warn: { borderColor: C.gold, backgroundColor: C.goldSoft },
  danger: { borderColor: C.red, backgroundColor: C.redSoft },
  botTxt: { color: C.text, fontSize: 14.5, lineHeight: 23, textAlign: 'right' },
  typing: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  openBtn: { alignSelf: 'flex-end', flexDirection: 'row-reverse', alignItems: 'center', gap: 6, backgroundColor: C.blueSoft, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  openTxt: { color: C.blue, fontWeight: '800', fontSize: 13 },
  chips: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  chip: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, backgroundColor: C.card, borderColor: C.cardBorder, borderWidth: 1, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 8 },
  chipTxt: { color: C.text, fontWeight: '700', fontSize: 13 },
  bar: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingHorizontal: S.md, paddingTop: 10, borderTopWidth: 1, borderColor: C.lineSoft, backgroundColor: C.card },
  input: { flex: 1, minHeight: 44, borderRadius: 22, paddingHorizontal: 16, backgroundColor: C.rowBg, color: C.text, fontSize: 15, textAlign: 'right' },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center' },
  micOn: { backgroundColor: C.red },
  heard: { opacity: 0.75 },
});
