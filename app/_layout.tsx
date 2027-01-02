import '../src/desktop/install'; // نسخة الويندوز: توجيه الطلبات عبر البرنامج (ما يأثر على الجوال)
import '../src/desktop/scrollbar'; // نسخة الويندوز: شريط تمرير ظاهر تسحبه بالماوس
import { recoverPauses } from '../src/services/netPause';
import { patchAlert, tr } from '../src/i18n';
import { useEffect } from 'react';
import { Alert, AppState } from 'react-native';
import { pingDaily, markScreen } from '../src/services/stats';
import { installCrashCatcher, flushCrash, setCrashScreen } from '../src/services/crashCatch';
import { Stack, usePathname, router as nav, Href } from 'expo-router';
import { loadLagLive } from '../src/store/lagLive';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';

SplashScreen.preventAutoHideAsync().catch(() => {});
import {
  useFonts,
  IBMPlexSansArabic_400Regular,
  IBMPlexSansArabic_500Medium,
  IBMPlexSansArabic_600SemiBold,
  IBMPlexSansArabic_700Bold,
} from '@expo-google-fonts/ibm-plex-sans-arabic';
// كل وزن من مساره — الاستيراد من الجذر يضم كل الأوزان (~٣ ميقا) في الحزمة
import { Rubik_600SemiBold } from '@expo-google-fonts/rubik/600SemiBold';
import { Rubik_700Bold } from '@expo-google-fonts/rubik/700Bold';
import { Rubik_800ExtraBold } from '@expo-google-fonts/rubik/800ExtraBold';
import { applyGlobalFont, FONT } from '../src/ui/fonts';
import { C, isDark } from '../src/ui/theme';
import { UpdateBanner } from '../src/ui/UpdateBanner';
import { NavBarScrim } from '../src/ui/NavBarScrim';
import { SaudiIntro } from '../src/ui/SaudiIntro';
import { initNotificationHandler } from '../src/utils/notify';
import '../src/tasks/monitor'; // يسجّل تعريف مهمة المراقبة الخلفية عند الإقلاع
import { setLanTlsFlag } from '../src/drivers/http';
import { lanTlsAvailable } from '../modules/bandly-tls/src';
// راوترات https بشهادة ذاتية: النسخة فيها القبول؟ (بناء نوفمبر ٢٠٢٦) — يحدد رسالة الخطأ (حدّث / فشل التشفير)
setLanTlsFlag(lanTlsAvailable);
import { ProgressHost } from '../src/ui/Progress';
import { OpPill } from '../src/ui/OpPill';
import { runPendingRecovery } from '../src/services/pendingRecovery';
import { initPro } from '../src/services/pro';
import { assertPro, openPaywall, usePro } from '../src/ui/proGate';
import { setLockGate } from '../src/utils/safeLock';
import { setCellReporter, cellLine } from '../src/drivers/zte/cellLog';
import { reportError, reportStat } from '../src/services/errors';
import { routeFeature } from '../src/utils/proCore';

// Bandly Pro: التثبيت يمر من بوابة الاشتراك (الإرجاع والفك مجانية)
setLockGate(() => assertPro('lock'));
// تثبيت/فك الخلية على ZTE: النجاح سطر إحصائية، والفشل تقرير كامل (الموديل، الفيرموير، رد الراوتر، وين وقف)
setCellReporter(e => {
  const r = { driverName: `ZTE ${e.model}` };
  if (e.ok) void reportStat(`zte-cell-${e.op}:ok`, `${e.tech} · ${e.model} · ${e.fw}`, r.driverName);
  else void reportError(`zte-cell-${e.op}:${e.stage}`, cellLine(e), r);
});

initNotificationHandler();
patchAlert(); // بالإنجليزي: نوافذ التنبيه تنترجم
import('../src/services/errors').then(m => setTimeout(m.flushErrors, 8000)).catch(() => {}); // تقارير ما وصلت وقت انقطاع النت
// ماسك الانهيارات: يحفظ الخطأ القاتل لحظتها، ويرسله أول ما يفتح التطبيق المرة الجاية
installCrashCatcher();
setTimeout(() => { flushCrash(); }, 6000);

const SCREENS: [string, string][] = [
  ['index', 'راوتراتي'],
  ['add-router', 'إضافة راوتر'],
  ['router/[id]', 'الراوتر'],
  ['bands/[id]', 'تثبيت الترددات'],
  ['towers/[id]', 'الأبراج'],
  ['celllock/[id]', 'قفل الخلية'],
  ['history/[id]', 'السجل'],
  ['sms/[id]', 'الرسائل'],
  ['recharge/[id]', 'اشحن رصيدك'],
  ['esim/[id]', 'الشريحة الإلكترونية'],
  ['settings', 'الإعدادات'],
  ['plan/[id]', 'باقتي'],
  ['features/[id]', 'كل المزايا'],
  ['arrange/[id]', 'رتّب صفحتي'],
  ['hwtools/[id]', 'الأنتنا والباقة'],
  ['labs/[id]', 'مزايا تجريبية'],
  ['aim/[id]', 'توجيه الأنتنا'],
  ['hunt/[id]', 'صيد الإشارة'],
  ['ping/[id]', 'مُحسّن الألعاب'],
  ['gameboost/[id]', 'تعزيز اللعب'],
  ['heavy/[id]', 'ضغط الشبكة'],
  ['carriers', 'أفضل شركة في منطقتك'],
  ['lag/[id]', 'كاشف اللاق'],
  ['auto/[id]', 'التبديل حسب الوقت'],
  ['combo/[id]', 'تغيير الترددات'],
  ['details/[id]', 'التفاصيل التقنية'],
  ['probe', 'استكشاف جهاز'],
  ['newdevice', 'نضيف راوترك'],
  ['record', 'سجّل صفحة راوترك'],
  ['profiles/[id]', 'ملفاتي'],
  ['optimize/[id]', 'المُحسِّن التلقائي'],
  ['report/[id]', 'تقرير الاتصال'],
  ['wifi/[id]', 'مشاركة الواي فاي'],
  ['nsacombo/[id]', 'دمج 4G + 5G'],
  ['nrdual/[id]', 'دمج 5G المزدوج'],
  ['nrprimary/[id]', '5G الأساسي'],
  ['newip/[id]', 'آي بي جديد'],
  ['wifich/[id]', 'قناة الواي فاي'],
  ['control/[id]', 'مركز التحكم'],
  ['family/[id]', 'العائلة'],
  ['devmode/[id]', 'خيارات المطوّر'],
  ['best/[id]', 'إعداداتي الممتازة'],
  ['techhub', 'قسم الفنيين'],
  ['techs', 'الفنيون والتقييمات'],
  ['technician', 'ملف الفني'],
  ['signalpro/[id]', 'وزن الإشارة المتقدم'],
  ['device/[id]', 'الجهاز'],
  ['speed/[id]', 'اختبار السرعة'],
  ['planspeed/[id]', 'سرعتك مقابل باقتك'],
  ['fup/[id]', 'كاشف تقييد السرعة'],
  ['rooms/[id]', 'الواي فاي بالغرف'],
  ['fiberkit', 'بدون دخول الراوتر'],
  ['simcheck', 'فحص شريحتي'],
  ['wifiboost/[id]', 'سرّع واي فايك'],
  ['network/[id]', 'إعدادات الشبكة'],
  ['carriers/[id]', 'النطاقات النشطة'],
  ['places/[id]', 'مقارنة الأماكن'],
  ['antenna/[id]', 'حالة الأنتنا'],
  ['fiber/[id]', 'حالة الفايبر'],
  ['finder/[id]', 'ولّف على كيفك'],
  ['advisor/[id]', 'تحليل الترددات والأبراج'],
  ['calab/[id]', 'مختبر الدمج'],
  ['anchor/[id]', 'مرساة 5G'],
  ['trials/[id]', 'سجل التجارب'],
  ['assistant/[id]', 'مساعد Bandly'],
  ['setup', 'إعداد الراوتر'],
  ['autopilot/[id]', 'الضبط الشامل'],
  ['monitor', 'المراقبة والتنبيهات'],
  ['moments', 'مختبر الحركات'],
  ['tech', 'وضع الفني'],
  ['pro', 'Bandly Pro'],
];

// اسم الشاشة بالعربي من أول جزء في المسار (/towers/abc ← الأبراج) — للإحصائيات
const SCREEN_NAME: Record<string, string> = { ...Object.fromEntries(SCREENS.map(([k, t]) => [k.split('/')[0], t])), details: 'التفاصيل' };

// شاشات فيها عنوان كبير داخل الصفحة — ما نكرره في الشريط العلوي
const OWN_TITLE = new Set(['aim/[id]', 'antenna/[id]']);
// شاشات لها ترويسة كاملة خاصة (فيها زر الرجوع) — نخفي الشريط العلوي
const NO_HEADER = new Set(['pro', 'simcheck', 'control/[id]', 'newip/[id]', 'fiber/[id]', 'add-router', 'towers/[id]', 'celllock/[id]', 'device/[id]', 'network/[id]', 'plan/[id]', 'profiles/[id]', 'wifi/[id]', 'finder/[id]', 'nsacombo/[id]', 'nrdual/[id]', 'nrprimary/[id]', 'calab/[id]', 'optimize/[id]', 'advisor/[id]', 'speed/[id]', 'ping/[id]', 'details/[id]', 'bands/[id]', 'carriers/[id]', 'combo/[id]', 'hunt/[id]', 'features/[id]', 'router/[id]', 'techhub', 'techs', 'technician', 'signalpro/[id]', 'family/[id]', 'autopilot/[id]', 'assistant/[id]']);

export default function RootLayout() {
  const [loaded, error] = useFonts({
    IBMPlexSansArabic_400Regular,
    IBMPlexSansArabic_500Medium,
    IBMPlexSansArabic_600SemiBold,
    IBMPlexSansArabic_700Bold,
    // أرقام البطاقات (قوة الإشارة، الترددات) — أوضح من خط العربي في الأرقام الكبيرة
    Rubik_600SemiBold,
    Rubik_700Bold,
    Rubik_800ExtraBold,
  });

  const path = usePathname();
  const pro = usePro();
  useEffect(() => { void initPro(); }, []);
  // شاشات Pro (مُحسّن الألعاب) ← شاشة الاشتراك بدالها
  useEffect(() => {
    const f = routeFeature(path || '');
    if (f && !pro.pro) { try { if (nav.canGoBack()) nav.back(); else nav.replace('/' as Href); } catch {} openPaywall(f); }
  }, [path, pro.pro]);
  useEffect(() => {
    const seg = (path || '/').split('/').filter(Boolean)[0] ?? 'index';
    setCrashScreen(SCREEN_NAME[seg] ?? seg);
    if (seg !== 'index') markScreen(SCREEN_NAME[seg] ?? seg);
  }, [path]);

  // كاشف اللاق كان شغال وأندرويد قفل التطبيق وقت اللعب (عضو ١٢ ديسمبر) ← نرجّعه لشاشة الكاشف وتكمّل الجلسة
  useEffect(() => {
    const t = setTimeout(() => {
      loadLagLive().then(l => { if (l) nav.push(`/lag/${l.routerId}` as Href); }).catch(() => {});
    }, 1500);
    return () => clearTimeout(t);
  }, []);

  // «تجربة ما خلصت»: لو انقطعت تجربة (التطبيق طلع / الجوال طلع من شبكة الراوتر) نرجّع إعداد الراوتر اللي كان قبلها
  useEffect(() => {
    const go = () => {
      // استيراد ثابت (٢٩ نوفمبر): كان import() ← قطعة لحالها في نسخة الويندوز، ولما البرنامج يتحدّث وهو شغال
      // ويرجع للواجهة (active) ينحمّل ملف القطعة من النسخة الجديدة بأرقام وحدات مختلفة ← «Requiring unknown module» (١٨ كراش)
      runPendingRecovery().catch(() => {})
        // «وضع المباراة» خلص وقته ← نرجّع النت للأجهزة اللي وقّفناها
        .then(() => import('../src/services/gameBoost')).then(m => m?.recoverMatches())
        .then(msg => { if (msg) Alert.alert('✓ رجّعنا النت', msg); })
        // «إيقاف النت» في العائلة خلص وقته ← يرجع النت
        .then(() => recoverPauses())
        .then(msg => { if (msg) Alert.alert('✓ رجع النت', msg); })
        // «ثبّت للعب» خلص وقته أو النت طاح عليه ← نرجّع إعداد العضو
        .then(() => import('../src/services/gameLockGuard')).then(m => m?.runGameLockRecovery())
        .then(msg => { if (msg) Alert.alert('🎮 رجّعنا إعدادك', msg); })
        // «حارس التثبيت»: الإعداد المثبّت صار أضعف من وقت الضبط ← نرجّعه (أو نسأل)
        // «الحارس»: على الآيفون الخلفية نادرة — نشيّك كل ما ينفتح التطبيق (tasks/healer runHealerAll)
        .then(() => import('../src/tasks/healer')).then(m => m?.runHealerAll())
        .then(() => import('../src/services/lockWatch')).then(m => m?.runLockWatchAll())
        .then(list => {
          for (const o of list ?? []) {
            if (o.ask) {
              const ask = o.ask;
              Alert.alert('🛡️ حارس التثبيت', `${o.msg}\n\nنرجّع إعدادك اللي كان قبل التثبيت؟`, [
                { text: 'خله', style: 'cancel' },
                { text: 'رجّعه', onPress: () => { ask().then(m => Alert.alert('✓', m)).catch(e => Alert.alert('ما قدرنا', String(e?.message ?? e))); } },
              ]);
            } else Alert.alert('🛡️ حارس التثبيت', o.msg);
          }
        }).catch(() => {});
    };
    // «حارس الدمج»: مهمة الخلفية لازم تكون مسجّلة حتى لو تنبيهات المراقبة طافية
    import('../src/utils/devLab').then(m => m?.loadDevLab()).catch(() => {});
    import('../src/services/caGuard').then(m => m?.ensureCaGuardTask()).catch(() => {});
    const t = setTimeout(go, 6000);
    const sub = AppState.addEventListener('change', st => { if (st === 'active') setTimeout(go, 3000); });
    return () => { clearTimeout(t); sub.remove(); };
  }, []);

  useEffect(() => {
    if (loaded || error) {
      try { applyGlobalFont(); } catch {}
      SplashScreen.hideAsync().catch(() => {});
      pingDaily();
    }
  }, [loaded, error]);

  if (!loaded && !error) return null;

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        key={loaded ? 'f' : 'n'}
        screenOptions={{
          headerTitleAlign: 'center',
          headerStyle: { backgroundColor: C.bgTop },
          headerTintColor: C.text,
          headerTitleStyle: loaded
            ? { fontWeight: '700', fontFamily: FONT.bold }
            : { fontWeight: '700' },
          headerShadowVisible: false,
          // iOS يكتب «Back» بالإنجليزي لما الشاشة اللي قبل ما لها عنوان (الرئيسية) — ٣٠ نوفمبر
          headerBackTitle: tr('رجوع'),
          contentStyle: { backgroundColor: C.bg },
        }}
      >
        {SCREENS.map(([name, ar]) => {
          const title = tr(ar); // بالإنجليزي: عنوان الشريط العلوي
          return (
          <Stack.Screen
            key={name}
            name={name}
            options={
              name === 'index' || NO_HEADER.has(name)
                ? { title, headerShown: false } // الرئيسية لها عنوانها الخاص داخل الصفحة
                : OWN_TITLE.has(name)
                  ? { title, headerTitle: '' } // الصفحة تعرض عنوانها بنفسها — نخلي زر الرجوع بس
                  : { title }
            }
          />
          );
        })}
      </Stack>
      <NavBarScrim />
      <UpdateBanner />
      <OpPill />
      <ProgressHost />
      <SaudiIntro />
    </>
  );
}
