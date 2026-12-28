import { useEffect, useRef, useState } from 'react';
import { AppState, Keyboard, Modal } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { usePathname } from 'expo-router';
import { View, Text, Pressable } from '../i18n/rn';
import * as Updates from 'expo-updates';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, isDark, tBg, tFg } from './theme';
import { FONT } from './fonts';
import { progress } from './Progress';
import { activeOps } from '../store/activeOps';
/** عملية شغالة (نافذة تقدّم أو أي عملية لها اسم — تجربة تركيبات، بحث…) ← ما نقاطعها بالتحديث */
const opBusy = () => progress.active() || activeOps.isRunning();
import { sheet } from '../i18n';
import { applyOnReturn, AUTO_SECONDS, canAuto, safeToReload } from '../utils/autoUpdate';

const TRIED_KEY = 'bandly.autoUpdate.tried';

/**
 * تحديث عن بُعد — التطبيق ينزّل التحديث بالخلفية عند الفتح.
 * لما يجهز وهو في الرئيسية أو صفحة الراوتر: نافذة تعدّ ٥ ثواني وتحدّث لحالها (٢٨ ديسمبر — كثير يتجاهلونها).
 * «لاحقاً»: زر صغير فوق، ويتطبّق لحاله أول ما يرجع للتطبيق بعد ٣٠ ث. في شاشات الكتابة والقياس: الزر الصغير بس.
 * ما نقاطع عملية على الراوتر، ونفس التحديث يتطبّق لحاله مرة وحدة (لو انكسر ما ندخل في حلقة).
 */
export function UpdateBanner() {
  const { isUpdatePending, isUpdateAvailable, isDownloading, downloadedUpdate, availableUpdate } = Updates.useUpdates();
  const [later, setLater] = useState(false);
  const [busy, setBusy] = useState(opBusy());
  const path = usePathname();
  /** undefined = لسا ما قرينا التخزين */
  const [tried, setTried] = useState<string | null | undefined>(undefined);
  const [left, setLeft] = useState(AUTO_SECONDS);
  useEffect(() => { AsyncStorage.getItem(TRIED_KEY).catch(() => null).then(setTried); }, []);
  const insets = useSafeAreaInsets();

  // النت يقطع أثناء التحميل (أندرويد يفشّله بعد ١٠ ث وقوف) ← نعيد بعد ٢٠ ث ثم دقيقة، وبعدها مع الفحص الجاي (٢٥ ديسمبر).
  // سلسلة وحدة بس: isDownloading يتبدّل مع كل فشل ويشغّل الـ effect من جديد
  const want = useRef(false);
  want.current = isUpdateAvailable && !isUpdatePending;
  const grabbing = useRef(false);
  const restUntil = useRef(0);
  const grab = useRef(async () => {
    if (grabbing.current || !want.current || Date.now() < restUntil.current) return;
    grabbing.current = true;
    try {
      for (let i = 0; want.current; i++) {
        try { await Updates.fetchUpdateAsync(); return; }
        catch (e: any) {
          if (i >= 2) {
            restUntil.current = Date.now() + 5 * 60_000;
            import('../services/errors').then(m => m.reportError('ota-fetch', `${String(e?.message ?? e)} · قناة ${Updates.channel ?? '؟'} · ${i + 1} محاولات`)).catch(() => {});
            return;
          }
        }
        await new Promise(r => setTimeout(r, i === 0 ? 20_000 : 60_000));
      }
    } finally { grabbing.current = false; }
  }).current;
  useEffect(() => {
    if (!Updates.isEnabled || __DEV__) return;
    if (isUpdateAvailable && !isUpdatePending && !isDownloading) grab();
  }, [isUpdateAvailable, isUpdatePending, isDownloading, grab]);

  // نشيك على تحديث جديد كل ما رجع المستخدم للتطبيق (مو بس عند الفتح من الصفر)،
  // وكل ١٠ دقايق وهو مفتوح — عشان يوصل التحديث بدون ما يقفل ويفتح مرتين.
  const lastCheck = useRef(Date.now());
  const leftAt = useRef(0);
  const autoRef = useRef<(awayMs: number) => boolean>(() => false);
  useEffect(() => {
    if (!Updates.isEnabled || __DEV__) return;
    const check = (minGap: number) => {
      if (Date.now() - lastCheck.current < minGap) return;
      lastCheck.current = Date.now();
      // فشل التحقق (الشبكة/حد Expo/القناة) كان ينبلع — الحين يوصل للمطوّر (reportError يكتم التكرار بنفس اليوم)
      // أول طلب بعد الرجوع للتطبيق يفشل كثير (الواي فاي لسا يصحى) ← نعيد مرة بعد ١٥ ث قبل ما نحسبه خطأ (٢٧ ديسمبر)
      Updates.checkForUpdateAsync().catch(() => new Promise(r => setTimeout(r, 15_000)).then(() => Updates.checkForUpdateAsync()))
        .then(() => { grab(); }).catch((e: any) => {
        import('../services/errors').then(m => m.reportError('ota-auto', `${String(e?.message ?? e)} · قناة ${Updates.channel ?? '؟'} · runtime ${Updates.runtimeVersion ?? '؟'}`)).catch(() => {});
      });
    };
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background') { leftAt.current = Date.now(); return; }
      if (st !== 'active') return;
      const away = leftAt.current ? Date.now() - leftAt.current : 0;
      // تحديث نازل وجاهز والمستخدم كان برا ٣٠ ث+ ← نطبّقه على طول
      if (autoRef.current(away)) return;
      check(45_000);
    });
    const t = setInterval(() => { if (AppState.currentState === 'active') check(9 * 60_000); }, 10 * 60_000);
    return () => { sub.remove(); clearInterval(t); };
  }, [grab]);

  // ما نقاطع عملية شغالة على الراوتر (قفل تردد، تجربة دمج…)
  useEffect(() => {
    if (!isUpdatePending) return;
    const t = setInterval(() => setBusy(opBusy()), 1500);
    return () => clearInterval(t);
  }, [isUpdatePending]);

  // تحديث صامت: ينزل ويتطبّق لحاله أول ما يفتح التطبيق من جديد — بدون نافذة
  const m: any = (downloadedUpdate ?? availableUpdate)?.manifest;
  const silent = !!(m?.extra?.expoClient?.extra?.silentUpdate);
  const id: string | null = m?.id ?? null;
  const now = () => ({ path, busy: opBusy(), typing: Keyboard.isVisible(), triedId: tried ?? null, id });
  const reload = () => Updates.reloadAsync().catch(() => {});
  /** نسجّل المحاولة قبل ما نعيد التشغيل — لو ما انحفظت ما نطبّقه لحاله (حماية من الحلقة) */
  const autoReload = async () => {
    if (!id) return;
    try { await AsyncStorage.setItem(TRIED_KEY, id); } catch { setLater(true); return; }
    setTried(id);
    reload();
  };
  autoRef.current = (away) => {
    if (!isUpdatePending || tried === undefined || !applyOnReturn(now(), away)) return false;
    void autoReload();
    return true;
  };

  const open = Updates.isEnabled && isUpdatePending && !busy && !silent && !later && safeToReload(path);
  const counting = open && tried !== undefined && !!id && tried !== id;
  const tick = useRef(() => {});
  tick.current = () => {
    if (AppState.currentState !== 'active' || !canAuto(now())) return; // مشغول أو يكتب ← نوقف العدّ مكانه
    if (left <= 1) void autoReload(); else setLeft(left - 1);
  };
  useEffect(() => {
    if (!counting) return;
    setLeft(AUTO_SECONDS);
    const t = setInterval(() => tick.current(), 1000);
    return () => clearInterval(t);
  }, [counting]);

  if (!Updates.isEnabled || !isUpdatePending || busy || silent) return null;

  if (!open) {
    return (
      <View style={[s.pillWrap, { top: insets.top + 8 }]} pointerEvents="box-none">
        <Pressable onPress={reload} style={({ pressed }) => [s.pill, pressed && { opacity: 0.85 }]}>
          <Text style={s.pillTxt}>⬆️ تحديث جاهز — اضغط للتحديث</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => setLater(true)}>
      <View style={s.backdrop}>
        <View style={s.card}>
          <LinearGradient colors={['#2f6bff', '#6a45ec']} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={s.head}>
            <View style={s.ring} />
            <Text style={s.emoji}>🚀</Text>
            <Text style={s.title}>تحديث جديد جاهز</Text>
            <Text style={s.sub}>فيه إصلاحات ومزايا جديدة لـ Bandly</Text>
          </LinearGradient>
          <View style={s.body}>
            <Text style={s.note}>التحديث نزل خلاص — ياخذ ثانيتين والتطبيق يرجع مثل ما هو. راوتراتك وإعداداتك ما تتغير.</Text>
            <Pressable onPress={reload} style={({ pressed }) => [s.btn, pressed && { opacity: 0.9, transform: [{ scale: 0.98 }] }]}>
              <Text style={s.btnTxt}>{counting ? `نحدّث لحاله خلال ${left}` : 'حدّث الحين'}</Text>
            </Pressable>
            <Pressable onPress={() => setLater(true)} hitSlop={8} style={s.laterBtn}>
              <Text style={s.laterTxt}>لاحقاً</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = sheet({
  backdrop: { flex: 1, backgroundColor: 'rgba(8,12,30,0.55)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 400, backgroundColor: C.card, borderRadius: 28, overflow: 'hidden' },
  head: { alignItems: 'center', paddingVertical: 26, paddingHorizontal: 20, gap: 4, overflow: 'hidden' },
  ring: { position: 'absolute', width: 200, height: 200, borderRadius: 100, borderWidth: 24, borderColor: 'rgba(255,255,255,0.08)', left: -60, top: -70 },
  emoji: { fontSize: 44, marginBottom: 4 },
  title: { fontFamily: FONT.bold, color: '#ffffff', fontSize: 22, textAlign: 'center' },
  sub: { fontFamily: FONT.medium, color: 'rgba(255,255,255,0.85)', fontSize: 13.5, textAlign: 'center' },
  body: { padding: 18, gap: 12 },
  note: { fontFamily: FONT.regular, color: isDark ? C.sub : '#5b6785', fontSize: 13, lineHeight: 21, textAlign: 'center' },
  btn: { backgroundColor: tBg('#2f6bff'), borderRadius: 16, paddingVertical: 15, alignItems: 'center' },
  btnTxt: { fontFamily: FONT.bold, color: tFg('#ffffff'), fontSize: 17 },
  laterBtn: { alignSelf: 'center', paddingVertical: 4, paddingHorizontal: 12 },
  laterTxt: { fontFamily: FONT.semibold, color: C.sub, fontSize: 13.5 },
  pillWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  pill: {
    backgroundColor: tBg('#2f6bff'), borderRadius: 999, paddingVertical: 9, paddingHorizontal: 16,
    shadowColor: '#1b2b5c', shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 8,
  },
  pillTxt: { fontFamily: FONT.bold, color: tFg('#ffffff'), fontSize: 13 },
});
