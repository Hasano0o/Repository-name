/**
 * «باقتي» (١٦ نوفمبر): العضو يضيف باقته يدوي (الحجم · المدة · يوم الاشتراك) ونحسب استهلاكه الحقيقي
 * من عدّاد الراوتر (سجل الاستهلاك اليومي) — كم استهلك، كم باقي، كم يوم للتجديد، ومتى تخلص بمعدله.
 * المنطق: src/utils/manualPlan.ts · التخزين: src/store/manualPlan.ts · التنبيهات بالخلفية: src/tasks/monitor.ts
 */
import { tintEdge } from './cardTint';
import { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { View, Text, Pressable } from '../i18n/rn';
import { useFocusEffect, router, Href } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Icon } from './Icon';
import { ltr } from './deck';
import { Chip, Chips, Field, Glow, Head, Hint, K, MainBtn, PG, Tile } from './PageKit';
import { C, isDark, tFg } from './theme';
import { FONT } from './fonts';
import { fmtBytes } from '../utils/format';
import { getUsageLog } from '../store/usageLog';
import { getManualPlan, setManualPlan } from '../store/manualPlan';
import { ManualPlan, PlanStatus, planStatus, dayStart, addDays } from '../utils/manualPlan';
import { dayKey } from '../utils/usageDays';
import { EN_MODE, sheet } from '../i18n';

const SIZES = [10, 50, 100, 200, 500];
const DURS: { d: number; label: string }[] = [{ d: 7, label: 'أسبوع' }, { d: 30, label: 'شهر' }, { d: 90, label: '٣ شهور' }];
const AGO: { n: number; label: string }[] = [{ n: 0, label: 'اليوم' }, { n: 1, label: 'أمس' }, { n: 7, label: 'قبل أسبوع' }];

const fmtDate = (t: number) => { const d = new Date(t); return `${d.getDate()}/${d.getMonth() + 1}`; };

/** full = شاشة «باقتي» (كل المزايا ← الأجهزة والباقة، ٢٢ نوفمبر): مفتوحة دايماً، وبدون باقة تفتح الإضافة على طول */
export function ManualPlanCard({ routerId, refresh, full }: { routerId: string; refresh?: unknown; full?: boolean }) {
  const [plan, setPlan] = useState<ManualPlan | null>(null);
  const [st, setSt] = useState<PlanStatus | null>(null);
  const [ready, setReady] = useState(false);
  const [edit, setEdit] = useState(false);
  const [size, setSize] = useState('100');
  const [dur, setDur] = useState(30);
  const [ago, setAgo] = useState('0');
  /** مفتوحة ولا مخفية (سهم في الرأس) — تنحفظ لكل راوتر، والافتراضي مخفية عشان ما تاخذ حيز */
  const [open, setOpen] = useState(false);
  const openKey = `bandly.manualPlan.open.${routerId}`;

  const load = useCallback(async () => {
    const [p, log, o] = await Promise.all([getManualPlan(routerId), getUsageLog(routerId), AsyncStorage.getItem(openKey).catch(() => null)]);
    setOpen(full || o === '1');
    setPlan(p);
    if (full && !p) setEdit(true);
    setSt(p ? planStatus(p, log, Date.now()) : null);
    setReady(true);
  }, [routerId, openKey, full]);

  useFocusEffect(useCallback(() => { load().catch(() => {}); }, [load, refresh]));

  const openEdit = () => {
    if (plan) { setSize(String(plan.sizeGB)); setDur(plan.days); setAgo(String(Math.max(0, Math.round((dayStart(Date.now()) - dayStart(plan.start)) / 86_400_000)))); }
    setEdit(true);
  };

  const save = async () => {
    const gb = parseFloat(size.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(',', '.'));
    const n = Math.max(0, Math.round(Number(ago.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))) || 0));
    if (!(gb > 0 && gb <= 10000)) { Alert.alert('حجم الباقة', 'اكتب حجم الباقة بالجيجا، مثلاً 100.'); return; }
    if (n >= dur) { Alert.alert('يوم الاشتراك', 'يوم الاشتراك أقدم من مدة الباقة — يعني الباقة تجددت. اكتب يوم آخر تجديد.'); return; }
    const start = addDays(dayStart(Date.now()), -n);
    // اشترك اليوم: اللي استهلكه اليوم قبل الباقة ما ينحسب عليها
    let baseBytes: number | undefined;
    if (n === 0) { const log = await getUsageLog(routerId); baseBytes = log.days[dayKey(Date.now())]?.bytes || undefined; }
    // نفس الباقة والدورة (تعديل بسيط) ← نخلي التنبيهات اللي انرسلت
    const same = plan && plan.start === start;
    const p: ManualPlan = { sizeGB: gb, days: dur, start, baseBytes: same ? plan!.baseBytes : baseBytes, alert: same ? plan!.alert : undefined };
    await setManualPlan(routerId, p);
    setEdit(false);
    await load();
  };

  const remove = () => Alert.alert('حذف الباقة', 'نحذف باقتك من التطبيق؟ سجل الاستهلاك يبقى.', [
    { text: 'لا', style: 'cancel' },
    { text: 'احذف', style: 'destructive', onPress: async () => { await setManualPlan(routerId, null); setEdit(false); await load(); } },
  ]);

  if (!ready) return null;

  const box = <PG n="briefcase" size={19} color="#fff" />;
  const gold: [string, string] = isDark ? ['#ff9d2e', '#a34a08'] : ['#ffb638', '#f08a10'];
  if (edit) {
    return (
      <Glow style={{ gap: 11 }}>
        <Head icon={box} tile={gold} title="حجم الباقة (جيجا)" />
        <Chips>{SIZES.map(v => <Chip key={v} tone="green" label={String(v)} on={size === String(v)} onPress={() => setSize(String(v))} />)}</Chips>
        <Field value={size} onChange={setSize} numeric center placeholder="مثلاً 100" />

        <View style={s.div} />
        <Text style={s.lbl}>مدة الباقة</Text>
        <Chips>{DURS.map(x => <Chip key={x.d} tone="green" label={x.label} on={dur === x.d} onPress={() => setDur(x.d)} />)}</Chips>

        <View style={s.div} />
        <Text style={s.lbl}>متى اشتركت (أو آخر تجديد)؟</Text>
        <Chips>{AGO.map(x => <Chip key={x.n} tone="green" label={x.label} on={ago === String(x.n)} onPress={() => setAgo(String(x.n))} />)}</Chips>
        <View style={s.agoRow}>
          <Text style={s.lbl}>قبل</Text>
          <View style={{ width: 84 }}><Field value={ago} onChange={setAgo} numeric center maxLength={2} /></View>
          <Text style={s.lbl}>يوم</Text>
        </View>

        <MainBtn text="احفظ" icon={<Icon name="check" size={20} color="#fff" stroke={3} />} onPress={save} />
        {(!!plan || !full) && (
          <View style={s.linkRow}>
            <Pressable onPress={() => setEdit(false)} hitSlop={10}><Text style={s.link}>إلغاء</Text></Pressable>
            {!!plan && <Pressable onPress={remove} hitSlop={10}><Text style={[s.link, { color: K.red }]}>حذف الباقة</Text></Pressable>}
          </View>
        )}
        <Hint>الاستهلاك يتحسب من عدّاد الراوتر، فممكن يختلف شوي عن رقم شركتك. ولما تخلص المدة تتجدد لحالها.</Hint>
      </Glow>
    );
  }

  if (!plan || !st) {
    return (
      <Pressable onPress={openEdit} accessibilityRole="button" accessibilityLabel="أضف باقتك" style={({ pressed }) => pressed && { opacity: 0.85 }}>
        <LinearGradient colors={isDark ? ['#1a1560', '#062c4c'] : ['#d6f8e4', '#e9fcf1']} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={s.add}>
          <Tile size={42} colors={gold}><PG n="crown" size={25} color="#fff" fill="#ffffff55" /></Tile>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.addTitle}>أضف باقتك</Text>
            <Text style={s.addSub}>اكتب حجمها ومدتها، ونحسب لك كم استهلكت وكم باقي</Text>
          </View>
          <Icon name={EN_MODE ? 'chevron' : 'back'} size={20} color={isDark ? '#fff' : '#0a8a3c'} stroke={2.6} />
        </LinearGradient>
      </Pressable>
    );
  }

  const col = st.pct >= 95 ? tFg('#dc2626') : st.pct >= 80 ? tFg('#ea580c') : tFg('#16a34a');
  const toggle = () => { const o = !open; setOpen(o); AsyncStorage.setItem(openKey, o ? '1' : '0').catch(() => {}); };
  return (
    <Glow>
      <Pressable onPress={full ? openEdit : toggle} accessibilityRole="button">
        <Head icon={box} tile={gold} line={open} title={`باقتي · ${plan.sizeGB} جيجا`}
          right={full ? <PG n="pen" size={19} color={K.violet} /> : <View style={open && { transform: [{ rotate: '180deg' }] }}><PG n="chevD" size={21} color={K.sub} w={2.4} /></View>} />
      </Pressable>
      {!open && <Hint>{`استهلكت ${ltr(fmtBytes(st.used))} · باقي ${ltr(fmtBytes(st.left))} · ${st.daysLeft} يوم`}</Hint>}
      {open && (
      <Pressable onPress={openEdit}>
        <View style={s.topRow}>
          <Text style={[s.big, { color: col }]}>{fmtBytes(st.used)}</Text>
          <Text style={s.of}>من {plan.sizeGB} جيجا</Text>
        </View>
        <View style={s.track}><View style={[s.fill, { width: `${Math.max(2, st.pct)}%`, backgroundColor: col }]} /></View>
        <View style={s.row}>
          <View style={s.box}><Text style={s.val}>{fmtBytes(st.left)}</Text><Text style={s.boxLbl}>باقي</Text></View>
          <View style={s.box}><Text style={s.val}>{st.daysLeft}</Text><Text style={s.boxLbl}>يوم للتجديد ({fmtDate(st.renewAt)})</Text></View>
          {st.avg > 0 && <View style={s.box}><Text style={s.val}>{fmtBytes(st.avg)}</Text><Text style={s.boxLbl}>معدلك باليوم</Text></View>}
        </View>
        {st.pct >= 100 ? (
          <Text style={[s.warn, { color: tFg('#dc2626') }]}>🚨 خلصت الباقة حسب عدّاد الراوتر</Text>
        ) : st.early && st.runOutIn !== undefined ? (
          <Text style={[s.warn, { color: tFg('#ea580c') }]}>⚠️ بهالمعدل تخلص بعد {st.runOutIn} يوم — قبل التجديد بـ {st.daysLeft - st.runOutIn} يوم</Text>
        ) : st.avg > 0 ? (
          <Text style={s.hint}>بهالمعدل تكفيك لين التجديد ✓</Text>
        ) : null}
        {st.partial && <Text style={s.hint}>فيه أيام ما انفتح فيها التطبيق — الرقم تقريبي. شغّل «المراقبة بالخلفية» عشان يصير أدق.</Text>}
        <Text style={s.editHint}>اضغط للتعديل</Text>
      </Pressable>
      )}
    </Glow>
  );
}

const s = sheet({
  add: { flexDirection: 'row-reverse', alignItems: 'center', gap: 11, borderRadius: 20, borderWidth: 1.4, borderColor: isDark ? '#1fb4d8' : '#8fe0b4', padding: 11 },
  addTitle: { color: K.text, fontWeight: '800', fontSize: 16, lineHeight: 25, textAlign: 'right' },
  addSub: { color: K.sub, fontSize: 12, lineHeight: 19, fontWeight: '500', textAlign: 'right' },
  div: { height: 1, backgroundColor: K.div, marginTop: 2 },
  topRow: { flexDirection: 'row-reverse', alignItems: 'baseline', gap: 8 },
  big: { fontSize: 30, fontWeight: '900', fontFamily: FONT.num },
  of: { color: K.sub, fontSize: 14, fontWeight: '700' },
  track: { height: 10, borderRadius: 5, backgroundColor: K.track, overflow: 'hidden', marginTop: 8, flexDirection: 'row-reverse' },
  fill: { height: 10, borderRadius: 5 },
  row: { flexDirection: 'row-reverse', gap: 8, marginTop: 12 },
  box: { flex: 1, backgroundColor: K.inner, borderWidth: 1, borderColor: K.innerLine, borderRadius: 12, paddingVertical: 8, alignItems: 'center' },
  val: { color: K.text, fontSize: 15, fontWeight: '900', fontFamily: FONT.num },
  boxLbl: { color: K.sub, fontSize: 11, marginTop: 2, textAlign: 'center' },
  warn: { fontSize: 13, fontWeight: '800', textAlign: 'right', marginTop: 10 },
  hint: { color: K.sub, fontSize: 12, lineHeight: 18, textAlign: 'right', marginTop: 8 },
  editHint: { color: K.sub, fontSize: 11, textAlign: 'center', marginTop: 8, opacity: 0.8 },
  lbl: { color: K.text, fontSize: 14, lineHeight: 22, fontWeight: '800', textAlign: 'right' },
  agoRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, justifyContent: 'center' },
  linkRow: { flexDirection: 'row-reverse', justifyContent: 'space-between', paddingHorizontal: 4 },
  link: { color: K.blue, fontWeight: '800', fontSize: 13.5 },
});

/**
 * صفحة الراوتر (اقتراح عضو ٢٢ نوفمبر): بدل بطاقة «باقتي» كاملة — سطر الاستهلاك بس، والضغط يفتح «باقتي».
 * بدون باقة ما يطلع شي (الإضافة صارت في كل المزايا ← الأجهزة والباقة).
 */
export function PlanUsageStrip({ routerId, refresh, tint }: { routerId: string; refresh?: unknown; tint?: string }) {
  const [plan, setPlan] = useState<ManualPlan | null>(null);
  const [st, setSt] = useState<PlanStatus | null>(null);
  useFocusEffect(useCallback(() => {
    let alive = true;
    Promise.all([getManualPlan(routerId), getUsageLog(routerId)]).then(([p, log]) => {
      if (!alive) return;
      setPlan(p);
      setSt(p ? planStatus(p, log, Date.now()) : null);
    }).catch(() => {});
    return () => { alive = false; };
  }, [routerId, refresh]));
  if (!plan || !st) return null;
  const col = st.pct >= 95 ? tFg('#dc2626') : st.pct >= 80 ? tFg('#ea580c') : tFg('#16a34a');
  return (
    <Pressable onPress={() => router.push(`/plan/${routerId}` as Href)} accessibilityRole="button" accessibilityLabel="باقتي"
      style={({ pressed }) => [u.card, tintEdge(tint), pressed && { opacity: 0.85 }]}>
      <View style={u.top}>
        <Text style={u.icon}>📦</Text>
        <Text style={u.title}>استهلاك الباقة</Text>
        <Text style={[u.used, { color: col }]}>{fmtBytes(st.used)}</Text>
        <Text style={u.of}>من {plan.sizeGB} جيجا</Text>
      </View>
      <View style={s.track}><View style={[s.fill, { width: `${Math.max(2, Math.min(100, st.pct))}%`, backgroundColor: col }]} /></View>
      <Text style={u.sub}>{st.pct >= 100 ? 'خلصت الباقة حسب عدّاد الراوتر' : `باقي ${fmtBytes(st.left)} · ${st.daysLeft} يوم للتجديد`}</Text>
    </Pressable>
  );
}

const u = sheet({
  card: { backgroundColor: C.card, borderRadius: 18, borderWidth: 1, borderColor: C.cardBorder, paddingHorizontal: 14, paddingVertical: 12 },
  top: { flexDirection: 'row-reverse', alignItems: 'baseline', gap: 6 },
  icon: { fontSize: 16 },
  title: { color: C.text, fontWeight: '900', fontSize: 14, flex: 1, textAlign: 'right' },
  used: { fontSize: 18, fontWeight: '900', fontFamily: FONT.num },
  of: { color: C.sub, fontSize: 12, fontWeight: '700' },
  sub: { color: C.sub, fontSize: 11.5, textAlign: 'right', marginTop: 6 },
});
