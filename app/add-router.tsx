import React, { useEffect, useRef, useState } from 'react';
import { cleanPassword, passwordShape } from '../src/utils/password';
import { ROUTER_HOSTS } from '../src/utils/routerHosts';
import { ActivityIndicator, Alert, AppState, KeyboardAvoidingView, Linking, Platform, } from 'react-native';
import { Pressable, ScrollView, Text, TextInput, View } from '../src/i18n/rn';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Icon, IconName } from '../src/ui/Icon';
import { C, R, S, T, tBd, tBg, tFg } from '../src/ui/theme';
import { isLanHost, cleanHostInput, looksLikeAddress } from '../src/utils/host';
import { detectDriver } from '../src/drivers/registry';
import { markAddStep } from '../src/services/stats';
import { MESH_HOST, MESH_TIP } from '../src/utils/meshHint';
import { huaweiModelNoLogin, huaweiSamePwdNoLogin, confirmLabelMixup, modelLine } from '../src/services/labelHint';
import { addDemoRouter } from '../src/drivers/demo';
import { DesktopNetCard, explainDetectFailure, useDesktopNet } from '../src/ui/DesktopNet';
import { getRouter, saveRouter, updateRouter, deleteRouter, listRouters, SavedRouter, setWifi, SavedWifi, getLabel, setLabel, LabelCreds, getPassword, getDevPassword, setDevPassword } from '../src/store/routers';
import { HwNewPassSheet } from '../src/ui/HwNewPassSheet';
import { changePassAndLogin } from '../src/drivers/huawei/newPass';
import { LabelScannerHost, ensureScanner } from '../src/ui/scanner';
import type { LabelData } from '../src/utils/routerLabel';
import { atsBlockedName, isAtsError } from '../src/drivers/http';
import { dropSession } from '../src/store/sessions';
import { reportError, sendSupportReport, diagText } from '../src/services/errors';
import { collectRouterFiles, sendRouterFiles, DumpFile } from '../src/services/routerDump';
import {
  DEVICE_DRIVER_ID, DEVICE_HOST, ensureCellPermission,
} from '../src/drivers/device';
import { cellModuleAvailable, cellNative } from '../modules/bandly-cell/src';

import { pickScan, ScanHit, FIRST_EXTRA } from '../src/utils/scanPick';
import { sheet } from '../src/i18n';
import { TP_NEW_UI_TEXT, TP_NEW_UI_TITLE, isTpNewUi } from '../src/utils/tplinkWifi';
/** عناوين الراوترات الشائعة — اختصار بضغطة */
const COMMON_HOSTS: { host: string; hint: string; color: string }[] = [
  { host: '192.168.8.1', hint: 'هواوي', color: '#e5484d' },
  { host: '192.168.0.1', hint: 'ZTE', color: '#2f6bff' },
  { host: '192.168.31.1', hint: 'شاومي', color: '#ff7a1a' },
  { host: '192.168.1.1', hint: 'غيره', color: '#7c5cff' },
];

/**
 * يرد أحد على هالعنوان؟ (صفحة الراوتر الرئيسية، بدون دخول)
 * يرجّع العنوان اللي وصلنا له فعلاً — أو null لو ما رد.
 */
async function probePath(h: string, path: string, ms: number, scheme: 'http' | 'https' = 'http'): Promise<string | null> {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(`${scheme}://${h}${path}`, { signal: c.signal });
    let to = h;
    try { to = new URL(r.url).hostname || h; } catch {}
    return to.toLowerCase();
  } catch (e) { return isAtsError(e) ? h.toLowerCase() : null; } finally { clearTimeout(t); }
}
/**
 * الصفحة الرئيسية + صفحة هواوي مع بعض — H112-370 ما يرد على «/» أبداً (٤ ث وينقطع)
 * ويرد على /html/home.html خلال ٣٠ms (تقرير add-login ٣١ أكتوبر). أول واحد يرد يكفي.
 */
async function probeHost(h: string, ms = 1800): Promise<string | null> {
  const a = probePath(h, '/', ms);
  const b = probePath(h, '/html/home.html', ms);
  // راوترات https بس (ZLT X300A نسخة du — http = «تعذر الاتصال»)
  const c = probePath(h, '/', ms, 'https');
  const first = await Promise.race([a, b]);
  if (first) return first;
  return (await a) ?? (await b) ?? (await c);
}
/**
 * رد من نفس العنوان؟ هواوي بدون إنترنت/شريحة يحوّل أي عنوان لصفحته (192.168.1.1 ← 192.168.8.1) —
 * هذا مو راوتر ثاني. التحويل لاسم (router.local) عادي ونقبله.
 */
const sameHost = (asked: string, to: string | null) =>
  !!to && (to === asked.toLowerCase() || !/^\d+\.\d+\.\d+\.\d+$/.test(to));
/** وعد بمهلة: لو طوّل نرجّع القيمة البديلة بدل ما يعلق الزر */
function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([p.catch(() => fallback), new Promise<T>(r => setTimeout(() => r(fallback), ms))]);
}
/** خطأ شبكة (مو رفض كلمة): الراوتر ما رد أو انقطع الطلب */
const NET_ERR = /(تعذر الاتصال بالراوتر|ما رد|Network request failed|timed? ?out|timeout|aborted|canceled|ECONN|ENETUNREACH)/i;

/** الكلمة نفسها كلمة راوتر ثاني محفوظ؟ ← اسمه (المقارنة بالجوال بس) */
async function samePasswordAs(pw: string, skipId?: string): Promise<string | null> {
  if (!pw) return null;
  try {
    for (const r of await listRouters()) {
      if (r.id === skipId) continue;
      if ((await getPassword(r.id).catch(() => null)) === pw) return r.name;
    }
  } catch {}
  return null;
}

export default function AddRouterScreen() {
  const nav = useRouter();
  const params = useLocalSearchParams<{ id?: string; scan?: string; host?: string }>();
  /** جاي من كرت «النت جاي من…» (راوتر واي فاي ← الأنتينا اللي قبله): العنوان معبّى */
  const preHost = typeof params.host === 'string' && /^\d{1,3}(\.\d{1,3}){3}$/.test(params.host) ? params.host : '';
  /** جاي من ترحيب المستخدم الجديد: نفتح الكاميرا على طول، ونسجّل الدخول لحالنا بعد التصوير */
  const welcomeScan = params.scan === '1' && !params.id;
  const editId =
    typeof params.id === 'string' && params.id.length > 0 ? params.id : undefined;

  const [name, setName] = useState('');
  const [host, setHost] = useState(preHost || '192.168.8.1');
  const [username, setUsername] = useState('admin');
  const [passwordState, setPassword] = useState('');
  /** ورقة «كلمة دخول جديدة» (H155 على كلمة المصنع): البيانات اللي ندخل فيها */
  const [newPassFor, setNewPassFor] = useState<{ host: string; username: string; password: string } | null>(null);
  const [passHelp, setPassHelp] = useState(false);
  // الشرح مفتوح من البداية للجدد
  const [guide, setGuide] = useState(true);
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState('');
  const [loading, setLoading] = useState<boolean>(Boolean(editId));
  const [focus, setFocus] = useState<string | null>(null);
  /** تعديل «هذا الجهاز» — ما له عنوان ولا كلمة مرور */
  const [isDevice, setIsDevice] = useState(false);
  /** ماسح ملصق الراوتر + بيانات الواي فاي اللي انقرأت منه (تنحفظ مع الراوتر) */
  const [scanning, setScanning] = useState(false);
  const [wifi, setWifiState] = useState<SavedWifi | null>(null);
  const [scanMsg, setScanMsg] = useState('');
  // هواوي (تعديل راوتر محفوظ): كلمة صفحة المطوّر لو مختلفة — H155-383 STC
  const [isHwEdit, setIsHwEdit] = useState(false);
  const [devPw, setDevPw] = useState('');
  const scannedLabel = useRef<LabelCreds | null>(null);
  // يظهر حتى بالنسخ القديمة (يطلب التحديث) — بس مو بالويندوز
  const canScan = Platform.OS !== 'web';
  // نسخة الويندوز: حالة الشبكة + تعبئة عنوان الراوتر تلقائياً (ما لم يغيّره المستخدم)
  const net = useDesktopNet();
  const hostTouched = useRef(!!preHost);
  // لصق رابط كامل (https://…/html/…#home) ← نخلي العنوان بس. الكتابة العادية ما نلمسها
  const pickHost = (h: string) => { hostTouched.current = true; setHost(/[/\s@]|:\/\//.test(h.trim()) ? cleanHostInput(h) : h); };
  useEffect(() => {
    const gw = net.diag?.gateway;
    if (gw && !editId && !hostTouched.current && !net.diag?.noAddress) setHost(gw);
  }, [net.diag, editId]);

  // ═══ التعرّف على الراوتر وموديله أول ما تنفتح الشاشة (بدون كلمة مرور) ═══
  const [model, setModel] = useState<{ state: 'search' | 'found' | 'none'; label?: string; host?: string; other?: ScanHit; cell?: boolean }>({ state: 'search' });
  // «ما لقينا راوتر» ← دوّر من جديد: بزر، أو تلقائي لما يرجع للتطبيق (بعد ما يتصل بواي فاي الراوتر من الإعدادات)
  const [scanTry, setScanTry] = useState(0);
  const modelState = useRef(model.state);
  modelState.current = model.state;
  useEffect(() => {
    if (editId) return;
    const sub = AppState.addEventListener('change', st => {
      if (st === 'active' && modelState.current === 'none' && !hostTouched.current) setScanTry(n => n + 1);
    });
    return () => sub.remove();
  }, [editId]);
  // الإحصائية: وين يوقف اللي ما يكمّل الإضافة (بدون أي بيانات شخصية)
  useEffect(() => { if (!editId) markAddStep('opened'); }, [editId]);
  useEffect(() => {
    if (editId) return;
    if (model.state === 'found') markAddStep('found');
    else if (model.state === 'none') markAddStep('notfound');
  }, [model.state, editId]);
  const identifyHostFull = async (h: string): Promise<{ label: string; cell: boolean } | null> => {
    const d = await detectDriver(h).catch(() => null);
    if (!d || (d as any).id === 'unknown') return null;
    const p = d.identify ? await d.identify().catch(() => null) : null;
    const label = p?.label ?? (d as any).name ?? null;
    // بدون getSignal = راوتر واي فاي/فايبر (ما فيه شريحة)
    return label ? { label, cell: !!d.getSignal } : null;
  };
  const identifyHost = async (h: string): Promise<string | null> => (await identifyHostFull(h))?.label ?? null;
  /**
   * العنوان اللي كتبه ما رد ← ندوّر على راوتر الجوال متصل فيه فعلاً (كل العناوين المشهورة مع بعض)
   * ونرجّع أول واحد نتعرّف عليه. ما نسجّل دخول عليه — بس نعرضه للمستخدم.
   */
  const findRouterElsewhere = (skip: string): Promise<{ host: string; label: string } | null> => withTimeout((async () => {
    const probes = await Promise.all(ROUTER_HOSTS.filter(x => x !== skip).map(async x => ({ x, to: await probeHost(x) })));
    const real = probes.filter(p => sameHost(p.x, p.to)).map(p => p.x);
    // كثير يردون مع بعض = جهاز واحد يعترض كل الطلبات — مو راوتر ثاني
    if (real.length === 0 || real.length > 3) return null;
    for (const alt of real) {
      const label = await withTimeout(identifyHost(alt), 7000, null);
      if (label) return { host: alt, label };
    }
    return null;
  })(), 15_000, null);
  /** ينقل الخانة لعنوان الراوتر الصح — بدون دخول (كلمة الراوتر الثاني غالباً غير، وZTE يقفل لو غلطنا) */
  const applyFoundHost = (alt: { host: string; label: string }) => {
    pickHost(alt.host);
    setModel({ state: 'found', label: alt.label, host: alt.host });
  };
  // ═══ «أرسل الخطأ للمطوّر» — مع كل رسالة فشل (نفس فكرة FiberHome): سجل الطلبات + ملفات صفحة الراوتر ═══
  /** آخر فشل — يتعبّى من addFail داخل onSave */
  const lastFail = useRef<{ host: string; model: string; what: string; ctx: string } | null>(null);
  /** ملفات الصفحة اللي جمعناها — لو الإرسال فشل (الراوتر بدون نت) نعيد إرسالها بدون ما نجمع من جديد */
  const pendingDump = useRef<{ files: DumpFile[]; skipped: string[]; host: string; model: string; text: string } | null>(null);
  const DEV_BTN = 'أرسل الخطأ للمطوّر';
  const sendFailToDev = async () => {
    const f = lastFail.current;
    if (!f) return;
    setBusy(true);
    try {
      let p = pendingDump.current;
      if (!p || p.host !== f.host) {
        const text = [
          '🧩 فشل إضافة راوتر',
          `• الموديل: ${f.model}`,
          `• العنوان: ${f.host}`,
          `• ${f.ctx}`,
          `• الخطأ: ${f.what}`,
          '',
          diagText(`فشل إضافة راوتر: ${f.what}`, { driverName: f.model }),
        ].join('\n');
        p = { files: [], skipped: [], host: f.host, model: f.model, text };
        // الراوتر يرد؟ نجمع ملفات صفحته (قبل الدخول) — منها نعرف طريقة الدخول بالضبط
        if (await probeHost(f.host, 2500)) {
          setStep('نجمع ملفات صفحة الراوتر — لا تطلع من الشاشة…');
          const got = await withTimeout(
            collectRouterFiles(f.host, n => setStep(`نجمع ملفات صفحة الراوتر… ${n} — لا تطلع من الشاشة`),
              // هواوي: «/» ممكن ما يرد (H112-370) — نبدأ من صفحاته مباشرة
              /huawei|هواوي/i.test(f.model) ? { start: ['/', '/html/home.html', '/html/index.html'] }
                // Inseego: صفحة الدخول فيها كود الدخول الأصلي (الملفات بدونها ما تكفي — ٧ نوفمبر)
                : /inseego|mifi/i.test(f.model) ? { start: ['/login/', '/srv/status', '/'] } : undefined),
            90_000, { files: [] as DumpFile[], skipped: ['جمع الملفات طوّل أكثر من ٩٠ ث'] });
          p.files = got.files;
          p.skipped = got.skipped;
        }
        pendingDump.current = p;
      }
      setStep('نرسل التفاصيل للمطوّر…');
      const ok = await sendSupportReport('add-login', p.text, { driverName: p.model });
      let note = '';
      if (ok && p.files.length) {
        setStep(`نرسل ${p.files.length} ملف من صفحة الراوتر…`);
        const r = await sendRouterFiles([...p.files, { p: '_bandly/add-error.txt', t: p.text }],
          { model: `${p.model}-add-error`, host: p.host, skipped: p.skipped });
        note = r.ok ? ` و${r.sent} ملف من صفحة الراوتر` : '';
      }
      if (ok) {
        pendingDump.current = null;
        Alert.alert('✓ وصلت للمطوّر', `وصلت تفاصيل الخطأ${note}. بنشوفها ونرد عليك في قروب الدعم.`);
      } else {
        Alert.alert('ما وصلت',
          'جوالك متصل بالراوتر وما فيه إنترنت. شغّل بيانات الجوال (أو اتصل بشبكة فيها نت) واضغط «أرسل مرة ثانية» — التفاصيل محفوظة.',
          [{ text: 'رجوع', style: 'cancel' }, { text: 'أرسل مرة ثانية', onPress: () => { sendFailToDev(); } }]);
      }
    } finally {
      setBusy(false);
      setStep('');
    }
  };
  /** رسالة فشل + زر «أرسل الخطأ للمطوّر» */
  const failAlert = (title: string, body: string, extra: { text: string; onPress: () => void }[] = []) =>
    Alert.alert(title, body, [
      { text: extra.length ? 'رجوع' : 'تمام', style: 'cancel' },
      ...extra,
      { text: DEV_BTN, onPress: () => { sendFailToDev(); } },
    ]);
  /** «راوترك على عنوان ثاني» — mid: الراوتر رد أول وبعدين انقطع (الجوال تحوّل لشبكة ثانية) */
  const alertOtherRouter = (h: string, alt: { host: string; label: string } | null, mid: boolean) => {
    const iosTip = Platform.OS === 'ios'
      ? 'ولو طلع لك «لا يوجد اتصال بالإنترنت» اختر «استمرار»'
      : 'ولو قال الجوال «الشبكة بدون إنترنت» اختر «البقاء متصلاً»';
    const switchTip = `غالباً راوترك ما فيه إنترنت، فالجوال يحوّل لحاله لشبكة ثانية فيها إنترنت. ارجع لواي فاي الراوتر من الإعدادات، ${iosTip}، وطفّ «الانضمام التلقائي» للشبكة الثانية مؤقتاً.`;
    if (alt) {
      failAlert(
        mid ? 'جوالك تحوّل لراوتر ثاني' : 'جوالك متصل براوتر ثاني',
        `${mid ? `الراوتر على ${h} رد أول، وبعدها انقطع.` : `ما فيه راوتر يرد على ${h}.`}

جوالك الحين متصل بـ ${alt.label} على ${alt.host}.

• تبي هذا؟ اضغط «استخدم ${alt.host}» واكتب كلمة مروره.
• تبي راوتر ${h}؟ ${switchTip}`,
        [{ text: `استخدم ${alt.host}`, onPress: () => applyFoundHost(alt) }],
      );
    } else {
      failAlert('الراوتر وقف يرد',
        `الراوتر على ${h} رد أول، وبعدها وقف يرد.\n\n• يمكن الراوتر علّق: انتظر دقيقة وجرّب مرة ثانية، ولو ما زبط طفّه وشغّله.\n• أو جوالك طلع من شبكته: ${switchTip}`,
      );
    }
  };
  useEffect(() => {
    if (editId || welcomeScan) { setModel({ state: 'none' }); return; }
    // العنوان جاي معبّى ← التعرّف عليه بالـ effect اللي تحت (ما نمسح الشبكة ونطلع له راوتر ثاني)
    if (preHost && scanTry === 0) return;
    let alive = true;
    if (scanTry > 0) setModel({ state: 'search' });
    (async () => {
      // العناوين المشهورة أول (٤ طلبات بس) — بعض الراوترات (هواوي بدون إنترنت) تعترض كل العناوين،
      // و٢٢ طلب مع بعض ممكن تعلّقها قبل الدخول. الباقي بس لو ما رد ولا واحد
      const scan = async (list: string[]) =>
        (await Promise.all(list.map(async h => (sameHost(h, await probeHost(h)) ? h : null)))).filter(Boolean) as string[];
      const first = [...COMMON_HOSTS.map(c => c.host), ...FIRST_EXTRA];
      let alive2 = await scan(first);
      if (!alive) return;
      if (!alive2.length) alive2 = await scan(ROUTER_HOSTS.filter(h => !first.includes(h)));
      // كل اللي يرد نتعرّف عليه (٤ بالكثير) — أنتينا الشريحة أولى من راوتر الواي فاي اللي وراها (scanPick)
      const hits: ScanHit[] = [];
      for (const h of alive2.slice(0, 4)) {
        const id = await withTimeout(identifyHostFull(h), 8000, null);
        if (!alive) return;
        if (id) hits.push({ host: h, ...id });
      }
      const pick = pickScan(hits);
      if (pick) {
        if (!hostTouched.current) setHost(pick.main.host);
        setModel({ state: 'found', label: pick.main.label, host: pick.main.host, cell: pick.main.cell, other: pick.other });
        return;
      }
      if (alive) setModel({ state: 'none' });
    })();
    return () => { alive = false; };
  }, [editId, welcomeScan, scanTry]);
  // غيّر العنوان بنفسه ← نتعرّف على اللي كتبه (بعد ما يوقف كتابة)
  useEffect(() => {
    if (!hostTouched.current || editId) return;
    const h = cleanHostInput(host);
    if (!isLanHost(h)) return;
    let alive = true;
    const t = setTimeout(async () => {
      setModel({ state: 'search' });
      const label = await identifyHost(h);
      if (alive) setModel(label ? { state: 'found', label, host: h } : { state: 'none' });
    }, 800);
    return () => { alive = false; clearTimeout(t); };
  }, [host, editId]);

  // الترحيب ← الكاميرا تنفتح على طول (مرة وحدة)
  const autoScanned = useRef(false);
  useEffect(() => {
    if (!welcomeScan || autoScanned.current) return;
    autoScanned.current = true;
    const t = setTimeout(() => { if (ensureScanner()) setScanning(true); }, 400);
    return () => clearTimeout(t);
  }, [welcomeScan]);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!editId) return;
      try {
        const r = await getRouter(editId);
        if (!alive || !r) return;
        setName(r.name ?? '');
        setHost(r.host ?? '192.168.8.1');
        setUsername(r.username ?? 'admin');
        setIsDevice(r.driverId === DEVICE_DRIVER_ID);
        // كلمة المرور المحفوظة تتعبّى — ما يحتاج يكتبها كل مرة، يعدّلها بس لو تغيّرت
        const pw = await getPassword(editId).catch(() => null);
        if (alive && pw) setPassword(pw);
        if (/^huawei/.test(r.driverId)) {
          const dp = await getDevPassword(editId);
          if (alive) { setDevPw(dp); setIsHwEdit(true); }
        }
      } catch {
        // نتجاهل: النموذج يبقى فارغاً
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [editId]);

  /** يضيف «هذا الجهاز»: يقرأ الإشارة من شريحة الجهاز نفسه بدون راوتر */
  async function onAddDevice() {
    if (Platform.OS !== 'android') {
      Alert.alert('غير متاح', 'قراءة إشارة الجهاز متاحة على أندرويد فقط');
      return;
    }
    if (!cellModuleAvailable()) {
      Alert.alert('تحتاج تحديث', 'هذي الميزة تحتاج آخر نسخة من Bandly — حمّلها من البوت وثبّتها فوق النسخة الحالية');
      return;
    }
    setBusy(true);
    try {
      setStep('نطلب الصلاحية...');
      const ok = await ensureCellPermission();
      if (!ok) {
        Alert.alert('الصلاحية مطلوبة', 'أندرويد ما يعطي قراءات الأبراج إلا بصلاحية الموقع. اسمح بها وجرّب مرة ثانية.');
        return;
      }
      setStep('نقرأ الإشارة...');
      let found = 0;
      try {
        found = (await cellNative().getCells()).length;
      } catch { /* نحفظ ونخلّي شاشة الراوتر توضح الخطأ */ }
      if (found === 0) {
        const go = await new Promise<boolean>(res => Alert.alert(
          'ما طلعت أبراج',
          'ما قدرنا نقرأ أي برج الحين. تأكد إن فيه شريحة، وشغّل الموقع (GPS) من القائمة اللي فوق، وبعدها جرّب.',
          [
            { text: 'رجوع', style: 'cancel', onPress: () => res(false) },
            { text: 'أضفه على كل حال', onPress: () => res(true) },
          ],
        ));
        if (!go) return;
      }
      setStep('نحفظ...');
      const saved = await saveRouter({
        name: name.trim() || 'هذا الجهاز',
        host: DEVICE_HOST,
        username: '',
        driverId: DEVICE_DRIVER_ID,
        driverName: 'هذا الجهاز',
      }, '');
      nav.replace({ pathname: '/router/[id]', params: { id: saved.id } });
    } catch (e: unknown) {
      Alert.alert('خطأ', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      setStep('');
    }
  }

  function onScanned(d: LabelData) {
    const got: string[] = [];
    if (d.host) { pickHost(d.host); got.push('العنوان'); }
    scannedLabel.current = {
      username: d.username, adminPassword: d.adminPassword,
      ssid: d.wifi?.ssid, wifiPassword: d.wifi?.password,
    };
    if (d.username) { setUsername(d.username); got.push('اسم المستخدم'); }
    if (d.adminPassword) { setPassword(d.adminPassword); got.push('كلمة المرور'); }
    if (d.wifi?.ssid) {
      setWifiState({ ssid: d.wifi.ssid, password: d.wifi.password ?? '' });
      got.push('الواي فاي');
      if (!name.trim()) setName(d.wifi.ssid);
    }
    setScanMsg(got.length ? `✓ عبّينا: ${got.join('، ')}` : '');
    // لقينا كلمة الإدارة ← ندخل عنه على طول (المستخدم شاف البيانات وأكدها في الماسح)
    if (d.adminPassword && !editId) {
      setScanMsg(`✓ عبّينا: ${got.join('، ')} — جاري الدخول للراوتر…`);
      setTimeout(() => {
        onSave({
          host: d.host, username: d.username, password: d.adminPassword, findHost: !d.host,
          wifi: d.wifi?.ssid ? { ssid: d.wifi.ssid, password: d.wifi.password ?? '' } : undefined,
          name: d.wifi?.ssid,
        });
      }, 300);
      return;
    }
    if (!d.adminPassword) {
      // رمز QR فيه الواي فاي بس — نوضح الخطوة الجاية بدل ما يحتار (أغلب الآيفون هنا: يقرأ QR بس)
      Alert.alert('باقي كلمة مرور الإدارة',
        `${d.wifi?.ssid ? 'تمام، قرينا الواي فاي ✓\n\n' : ''}اكتب «كلمة مرور الإدارة» المكتوبة على الملصق (غالباً جنب كلمة Password أو كلمة الدخول) في خانة كلمة المرور، واضغط «اتصل وأضف الراوتر».\n\nبعض الراوترات تستخدم نفس كلمة سر الواي فاي أو «admin».`);
    }
  }

  /**
   * over: قيم من الماسح (حالة React ما تتحدّث فوراً) — findHost: العنوان مو على الملصق،
   * فلو ما رد العنوان الحالي نجرّب العناوين المشهورة (هواوي/ZTE/غيرها) قبل ما نستسلم.
   */
  async function onSave(over?: { host?: string; username?: string; password?: string; findHost?: boolean; wifi?: SavedWifi; name?: string; finishSetup?: boolean; newPass?: string }) {
    if (!editId) markAddStep('tried');
    if (isDevice && editId) {
      setBusy(true);
      try {
        const saved = await updateRouter(editId, {
          name: name.trim() || 'هذا الجهاز',
          host: DEVICE_HOST,
          username: '',
          driverId: DEVICE_DRIVER_ID,
          driverName: 'هذا الجهاز',
        });
        if (saved) nav.replace({ pathname: '/router/[id]', params: { id: saved.id } });
      } finally {
        setBusy(false);
      }
      return;
    }
    let h = cleanHostInput(over?.host ?? host);
    const u = (over?.username ?? username).trim() || 'admin';
    const rawPass = over?.password ?? passwordState;
    let password = cleanPassword(rawPass);
    const junk = rawPass.length - password.length;
    const wifiNow = over?.wifi ?? wifi;
    const nameNow = (name.trim() || over?.name || '').trim();
    // كلام مو عنوان («buooo» «ماعرفه» «wifi»…) ← ندوّر على الراوتر عنه بدل «ما رد»
    if (!over?.findHost && !looksLikeAddress(h)) {
      const gw = net.diag?.gateway;
      Alert.alert('هذا مو عنوان الراوتر',
        `«${h || '—'}» مو عنوان. عنوان الراوتر أرقام مثل 192.168.8.1 — مكتوب على الملصق تحت الراوتر بجنب IP.\n\nتبي ندوّر عليه عنك؟ (لازم جوالك متصل بواي فاي الراوتر)`,
        [
          { text: 'أعدّل العنوان', style: 'cancel' },
          { text: 'دوّر عنّي', onPress: () => { const d = gw && looksLikeAddress(gw) ? gw : '192.168.8.1'; setHost(d); onSave({ ...over, host: d, findHost: true }); } },
        ]);
      return;
    }
    if (!isLanHost(h)) {
      Alert.alert('عنوان غير صالح', 'أدخل عنواناً محلياً، مثال: 192.168.8.1');
      return;
    }
    if (!password) {
      Alert.alert('كلمة المرور مطلوبة', 'أدخل كلمة مرور الراوتر للمتابعة');
      return;
    }
    setBusy(true);
    // فشل الإضافة يوصل للسيرفر (errors.jsonl · add-login) — بدون كلمة ولا آي بي عام: الموديل والعنوان المحلي والخطأ بس
    const addFail = (what: string, model?: string) => {
      if (!editId) markAddStep('failed');
      lastFail.current = { host: h, model: model ?? '؟', what, ctx: `مستخدم ${u === 'admin' ? 'admin' : 'مخصص'} · طول الكلمة ${password.length} · شكلها ${passwordShape(password)}${junk ? ` (شلنا ${junk} مسافة/رمز مخفي)` : ''}` };
      pendingDump.current = null;
      return reportError('add-login', `${model ?? '؟'} · ${h} · مستخدم ${u === 'admin' ? 'admin' : 'مخصص'} · طول الكلمة ${password.length} · شكلها ${passwordShape(password)}${junk ? ` (شلنا ${junk} مسافة/رمز مخفي)` : ''} · ${what.slice(0, 220)}`).catch(() => {});
    };
    try {
      setStep('نتعرّف على نوع الراوتر...');
      let driver = await detectDriver(h);
      if (!driver && over?.findHost) {
        setStep('ندوّر على الراوتر...');
        // كل العناوين مع بعض (ثانيتين) ← نتعرّف بس على اللي ردّ
        const ping = async (x: string) => {
          const c = new AbortController(); const t = setTimeout(() => c.abort(), 1800);
          try { await fetch(`http://${x}/`, { signal: c.signal }); return true; }
          catch (e) {
            if (isAtsError(e)) return true;
            // https بس (ZLT X300A)
            try { await fetch(`https://${x}/`, { signal: c.signal }); return true; } catch { return false; }
          } finally { clearTimeout(t); }
        };
        const answered = (await Promise.all(ROUTER_HOSTS.filter(x => x !== h).map(async x => ((await ping(x)) ? x : null)))).filter(Boolean) as string[];
        for (const alt of answered) {
          setStep(`ندوّر على الراوتر (${alt})...`);
          driver = await detectDriver(alt);
          if (driver) { h = alt; setHost(alt); break; }
        }
      }
      if (!driver) {
        if (await explainDetectFailure(h, net, pickHost)) return;
        // الآيفون منع اسم صفحة الراوتر وما قدرنا نتخطاه ← نقول السبب الحقيقي بدل «ما لقينا راوتر»
        const ats = atsBlockedName(h);
        if (ats) {
          addFail(`iOS ATS redirect -> ${ats}`);
          failAlert('لقينا راوترك، بس الآيفون منعنا', 'اتصالك بالواي فاي سليم. راوترك يفتح صفحته باسم خاص، ونسخة التطبيق الحالية على الآيفون ما يُسمح لها تفتحه. نحلها في نسخة جاية من المتجر، ومن جوال أندرويد تقدر تضيفه الحين.');
          return;
        }
        // نفرّق: فيه جهاز يرد بس نوعه مو مدعوم ← «نضيفه لك» / ما فيه شي يرد ← مو على شبكة الراوتر
        setStep('نتأكد…');
        const ctrl = new AbortController();
        const tm = setTimeout(() => ctrl.abort(), 2500);
        let tpNew = false;
        const answered = await fetch(`http://${h}/`, { signal: ctrl.signal })
          .then(async r => { tpNew = isTpNewUi(await r.text().catch(() => '')); return true; }, () => false).finally(() => clearTimeout(tm));
        if (answered && h === MESH_HOST) {
          // Huawei WiFi Mesh / AX (192.168.3.1): واي فاي بس بدون شريحة — مو «غير مدعوم» (عضو WS8100 ١٥ نوفمبر)
          addFail('راوتر واي فاي على 192.168.3.1 (Mesh/AX غالباً)');
          failAlert('هذا راوتر واي فاي بدون شريحة', MESH_TIP.trim());
          return;
        }
        if (answered && tpNew) {
          addFail('TP-Link new UI (js/su)');
          failAlert(TP_NEW_UI_TITLE, TP_NEW_UI_TEXT);
          return;
        }
        if (answered) {
          Alert.alert('راوترك مو مدعوم للحين',
            `لقينا راوتر على ${h}، بس نوعه للحين ما يشتغل مع Bandly.\n\nأرسل لنا تفاصيله (دقيقة وحدة) والمبرمج يتواصل معك ويضيفه.`,
            [{ text: 'رجوع', style: 'cancel' }, { text: 'نضيفه لك', onPress: () => nav.push({ pathname: '/newdevice', params: { host: h } } as any) }]);
        } else {
          // العنوان ما رد ← يمكن جوالك على راوتر ثاني: نعطيه عنوانه الصح بضغطة
          setStep('ندوّر على راوترك…');
          const alt = await findRouterElsewhere(h);
          addFail(`ما رد · ${alt ? `راوتر ثاني ${alt.label} على ${alt.host}` : 'ولا راوتر ثاني'}`);
          if (alt) { alertOtherRouter(h, alt, false); return; }
          failAlert('ما لقينا راوتر',
            `ما فيه جهاز يرد على ${h}.\n\nتأكد إن جوالك متصل بواي فاي الراوتر (مو بيانات الجوال)، أو خلّ التطبيق يدوّر عليه.`,
            [{ text: 'دوّر عليه', onPress: () => nav.push('/setup') }]);
        }
        return;
      }

      // الموديل بالضبط (بدون كلمة مرور) — التطبيق يضبط نفسه عليه
      const prof = driver.identify ? await driver.identify().catch(() => null) : null;
      if (prof) {
        setStep(`تعرّفنا على راوترك: ${prof.label} ✓`);
        await new Promise(r => setTimeout(r, 900));
      }

      // هواوي: الموديل اللي رد فعلاً (بدون دخول) + كلمة شكلها WPS PIN / كلمة الواي فاي ← نسأله قبل نصرف محاولة
      const isHw = /^huawei/.test(String((driver as any).id ?? ''));
      const [hwModel, hwSame] = isHw
        ? await Promise.all([withTimeout(huaweiModelNoLogin(h), 3500, null), withTimeout(huaweiSamePwdNoLogin(h), 3500, false)])
        : [null, false];
      if (isHw && !over?.finishSetup && !over?.newPass && !(await confirmLabelMixup(password, hwModel, hwSame))) return;
      // «كمّل الإعداد»: الدخول يكمّل معالج الإعداد الأولي بدل ما يوقف (huawei finishSetupOnce)
      if (isHw && over?.finishSetup) { (driver as any).finishSetupOnce = true; setStep('جاري إكمال إعداد الراوتر…'); }

      // H155 على كلمة المصنع: نغيّرها للي كتبها العضو، وبعدها كل شي بالجديدة (الحفظ كمان)
      let ready = false;
      if (isHw && over?.newPass) {
        const res = await changePassAndLogin(driver as any, h, u, password, over.newPass, setStep);
        if (res.state === 'unknown') {
          addFail(`كلمة جديدة: ما تأكدنا · ${res.msg}`, hwModel ? `Huawei ${hwModel}` : undefined);
          setPassword(over.newPass);
          failAlert('ما قدرنا نتأكد', `انقطع الاتصال وقت التغيير. كلمة الراوتر الحين وحدة من ثنتين:
الجديدة: ${over.newPass}
أو القديمة اللي دخلت فيها.

تأكد إنك على واي فاي الراوتر وجرّب الجديدة أول.`);
          return;
        }
        password = res.password;
        setPassword(res.password);
        if (res.state === 'same' && res.msg) {
          addFail(`كلمة جديدة: ما تغيّرت · ${res.msg}`, hwModel ? `Huawei ${hwModel}` : undefined);
          failAlert('ما تغيّرت الكلمة', res.msg);
          return;
        }
        if (res.state === 'changed') {
          reportError('hw-newpass', `${hwModel ?? '؟'} · تغيّرت · ${res.logged ? 'القراءة اشتغلت' : `بعدها: ${(res.msg ?? '').slice(0, 120)}`}`).catch(() => {});
          if (!res.logged) {
            failAlert('تغيّرت كلمة الراوتر ✓', `الكلمة الحين: ${res.password}
حطيناها لك في الخانة، بس الدخول بعدها ما كمل:
${res.msg ?? ''}`);
            return;
          }
        }
        ready = true;
      }

      setStep('نسجّل الدخول...');
      try {
        try {
          if (!ready) await driver.login(h, u, password, { fresh: true });
        } catch (e0) {
          // «كمّل الإعداد»: الراوتر حفظ «الإعداد خلص» بس جلسة المعالج ناقصة ← دخول جديد مرة وحدة
          if ((e0 as any)?.code !== 'SETUP_DONE') throw e0;
          setStep('كمّلنا الإعداد ✓ — نسجّل الدخول من جديد...');
          await new Promise(r => setTimeout(r, 2500));
          await driver.login(h, u, password, { fresh: true });
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        // ZTE: باقي محاولة/محاولتين — قبل كنا نوقف للأبد (والحل الوحيد ضبط المصنع). الحين نخيّر المستخدم.
        if ((e as any)?.code === 'LAST_TRY') {
          const left = (e as any)?.left as number | undefined;
          const go = await new Promise<boolean>(res => Alert.alert(
            left === 1 ? 'باقي محاولة أخيرة' : 'نجرّب الدخول؟',
            `${left === 1 ? 'الراوتر يسمح بمحاولة دخول وحدة قبل ما يقفل.' : msg}\n\nتأكد إن كلمة المرور صحيحة (الملصق تحت الراوتر، أو اللي غيّرتها أنت).\n\nلو طلعت غلط: الراوتر ممكن يقفل الدخول دقايق وبعدها يرجع طبيعي — ما يحتاج ضبط مصنع.`,
            [
              { text: 'أراجع الكلمة', style: 'cancel', onPress: () => res(false) },
              { text: 'جرّب الحين', onPress: () => res(true) },
            ],
          ));
          if (!go) return;
          setStep('المحاولة الأخيرة...');
          try {
            await driver.login(h, u, password, { lastTry: true, fresh: true });
          } catch (e2) {
            addFail(`المحاولة الأخيرة · ${e2 instanceof Error ? e2.message : String(e2)}`, prof?.label ?? (driver as any).name);
            failAlert('فشل الدخول', e2 instanceof Error ? e2.message : String(e2));
            return;
          }
        } else if (NET_ERR.test(msg)) {
          // الراوتر رد على التعرّف وانقطع وقت الدخول: لسا يرد؟ نعيد مرة. ما يرد؟ الجوال تحوّل لشبكة ثانية
          // نسأل الراوتر نفسه (بطريقته، مو الصفحة الرئيسية) بعد استراحة قصيرة — بعضها يعلق ثواني بعد ضغط الطلبات
          setStep('نتأكد من الاتصال…');
          await new Promise(r => setTimeout(r, 1500));
          if (await withTimeout(driver.detect(h), 8000, false)) {
            await new Promise(r => setTimeout(r, 1000));
            setStep('نسجّل الدخول مرة ثانية...');
            try {
              await driver.login(h, u, password, { fresh: true });
            } catch (e3) {
              addFail(`انقطع ثم رد وفشل مرة ثانية · ${msg} ⟶ ${e3 instanceof Error ? e3.message : String(e3)}`, prof?.label ?? (driver as any).name);
              failAlert('فشل الدخول', e3 instanceof Error ? e3.message : String(e3));
              return;
            }
          } else {
            setStep('ندوّر على راوترك…');
            const alt2 = await findRouterElsewhere(h);
            addFail(`انقطع ووقف يرد · ${msg} · ${alt2 ? `راوتر ثاني ${alt2.label} على ${alt2.host}` : 'ولا راوتر ثاني'}`, prof?.label ?? (driver as any).name);
            alertOtherRouter(h, alt2, true);
            return;
          }
        } else {
          addFail(msg || 'بدون رسالة', hwModel ? `Huawei ${hwModel}` : prof?.label ?? (driver as any).name);
          // الكلمة الغلط غالباً فيها زيادة ما تنشاف (حرف زايد/كلمتين لازقات) — نعطيه عدد الحروف يقارنه بالملصق
          const lenTip = /غلط|108006|incorrect|password/i.test(msg) ? `\n\nالكلمة اللي كتبتها: ${password.length} حرف — قارنها بالملصق أو باللي تدخل فيه من المتصفح.` : '';
          // اسم المستخدم مو دايماً admin: Soyealink / Orange (هواوي HiLink) على الملصق «User Name: user» (عضو ٨ نوفمبر —
          // 108006 بالكلمة الصحيحة لأن الخانة بقت admin). نذكّره بالخانة لو تركها على الافتراضي.
          const userTip = /غلط|108006|incorrect|password/i.test(msg) && u === 'admin' && (e as any)?.code !== 'PASS_ONLY' && !(e as any)?.nameOk
            ? `\n\nاسم المستخدم مكتوب «admin» — تأكد منه بالملصق (عند بعض الراوترات مثل Soyealink يكون «user»). الخانة فوق كلمة المرور.`
            : '';
          // راوتر هواوي على معالج الإعداد الأولي (الكلمة صحيحة): نعرض «كمّل الإعداد» — نفس «تخطي» في صفحة الراوتر
          if (isHw && (e as any)?.code === 'SETUP') {
            failAlert('الراوتر يبي يكمّل إعداده الأولي',
              over?.finishSetup
                ? 'جرّبنا نكمّل الإعداد عنك والراوتر ما قبل.\nافتح 192.168.8.1 من المتصفح (سفاري أو كروم) وكمّل الخطوات لين توصل الصفحة الرئيسية، وبعدها ارجع لـ Bandly وجرّب.'
                : 'كلمتك صحيحة ✓ بس الراوتر جديد (أو انسوى له ضبط مصنع) وما اكتمل إعداده الأولي — يمنع القراءة لين يكتمل.\nنقدر نكمّله عنك بضغطة: نفس زر «تخطي» في صفحة الراوتر، وما نغيّر الواي فاي ولا الكلمة ولا أي إعداد.\nأو افتح 192.168.8.1 من المتصفح وكمّله بنفسك.',
              over?.finishSetup ? [] : [{ text: 'كمّل الإعداد', onPress: () => { onSave({ ...over, host: h, username: u, password, finishSetup: true }); } }]);
            return;
          }
          if (isHw && (e as any)?.needPw) {
            const cur = { host: h, username: u, password };
            failAlert('الراوتر يبي كلمة دخول جديدة', msg, (e as any)?.canSet ? [{ text: 'غيّرها من هنا', onPress: () => setNewPassFor(cur) }] : []);
            return;
          }
          const hwTip = isHw && /غلط|108006|incorrect|password/i.test(msg) ? modelLine(hwModel) : '';
          // نفس كلمة راوتر ثاني محفوظ (٤ ديسمبر: كلمة BE3 انكتبت للأنتينا WIS) ← كل جهاز له كلمته
          const twin = /غلط|108006|incorrect|password/i.test(msg) ? await samePasswordAs(password, editId) : null;
          const twinTip = twin ? `\n\nهذي نفس كلمة «${twin}» المحفوظ عندك — كل جهاز له كلمة صفحة لحاله.` : '';
          failAlert('فشل الدخول', (msg || 'تحقق من اسم المستخدم وكلمة المرور') + twinTip + userTip + lenTip + hwTip);
          return;
        }
      }

      const dAny = driver as unknown as { id?: string; name?: string };
      const dId = dAny.id ?? 'unknown';
      const dName = prof?.label ?? dAny.name ?? dId;

      // تعديل راوتر «برمج لي جهازي»: التطبيق ما يتعرّف عليه بنفسه (كذا انضاف) — نحفظ درايفره المقترح وقراءة بس.
      // أي تعرّف حقيقي (مو الاحتياطي) = الراوتر صار مدعوم عادي ← تنشال «قراءة بس».
      const prevRo = editId ? await getRouter(editId).catch(() => null) : null;
      const keepRo = !!prevRo?.readOnly && dId === 'unknown';
      // اسم تلقائي قديم (اسم الدرايفر السابق، أو «راوتر تجريبي» لما العضو يعدّل التجريبي لراوتره — فيديو ١٥ نوفمبر)
      // ← ناخذ اسم الموديل الجديد بداله. اسم كتبه العضو بنفسه يبقى.
      const staleName = !!prevRo && (nameNow === prevRo.driverName || (nameNow === 'راوتر تجريبي' && h !== 'demo'));
      const payload = {
        name: (staleName ? '' : nameNow) || dName || 'راوتر',
        host: h,
        username: u,
        driverId: keepRo ? prevRo!.driverId : dId,
        driverName: keepRo ? prevRo!.driverName : dName,
        readOnly: keepRo ? true : undefined,
        auto: keepRo ? prevRo!.auto : undefined,
      };

      setStep('نحفظ...');
      // أول راوتر؟ ← بعد الحفظ نعرض «كيف تبدأ»
      const first = !editId && (await listRouters().catch(() => [] as SavedRouter[])).length === 0;
      let saved: SavedRouter | null;
      if (editId) {
        dropSession(editId);
        saved = await updateRouter(editId, payload, password);
        if (!saved) {
          Alert.alert('خطأ', 'ما لقينا الراوتر المحفوظ');
          return;
        }
      } else {
        // نفس الراوتر مضاف من قبل؟ نحدّثه بدل ما نسوي نسخة ثانية —
        // النسختين كانوا يسجّلون دخول بنفس الوقت ويطردون بعض
        const norm = (x: string) => x.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
        const dup = (await listRouters().catch(() => [] as SavedRouter[])).find(x => x.driverId === dId && norm(x.host) === norm(h));
        if (dup) {
          dropSession(dup.id);
          saved = (await updateRouter(dup.id, payload, password)) ?? (await saveRouter(payload, password));
        } else {
          saved = await saveRouter(payload, password);
        }
      }
      if (editId && isHwEdit) { try { await setDevPassword(saved.id, devPw.trim()); } catch {} }
      if (wifiNow?.ssid) { try { await setWifi(saved.id, wifiNow); } catch {} }
      // بيانات الملصق: لو صوّر الملصق نحفظها لحالها (منفصلة عن الكلمة الحالية) — تنفع بعد ضبط المصنع
      if (scannedLabel.current) {
        try { await setLabel(saved.id, { ...(await getLabel(saved.id)), ...scannedLabel.current }); } catch {}
      }
      nav.replace({ pathname: '/router/[id]', params: first ? { id: saved.id, welcome: '1' } : { id: saved.id } });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      Alert.alert('خطأ', msg);
    } finally {
      setBusy(false);
      setStep('');
    }
  }

  function onDelete() {
    if (!editId) return;
    Alert.alert('حذف الراوتر', `تبي تحذف "${name || 'الراوتر'}" من التطبيق؟ بتنحذف كلمة المرور المحفوظة معه.`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حذف', style: 'destructive', onPress: async () => {
          dropSession(editId);
          await deleteRouter(editId);
          nav.replace('/');
        },
      },
    ]);
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={C.blue} />
      </View>
    );
  }

  const isEdit = Boolean(editId);

  return (
    <LinearGradient colors={[tBg('#eaf2ff'), tBg('#f3efff'), tBg('#eaf9f3')]} style={styles.flex}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 0}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
          showsVerticalScrollIndicator={false}
        >
          {/* الترويسة */}
          <LinearGradient
            colors={[tBg('#2f6bff'), tBg('#6a4cff')]}
            start={{ x: 1, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={styles.hero}
          >
            <View style={styles.heroIcon}>
              <Text style={{ fontSize: 30 }}>{isEdit ? '✏️' : '📡'}</Text>
            </View>
            <Text style={styles.heroTitle}>{isEdit ? 'تعديل الراوتر' : 'أضف راوترك'}</Text>
            <Text style={styles.heroSub}>
              {isEdit
                ? 'عدّل البيانات وأدخل كلمة المرور عشان نتأكد من الدخول'
                : 'اتصل بشبكة الراوتر أول، وبعدها أدخل بيانات الدخول'}
            </Text>
            <View style={styles.safe}>
              <Icon name="lock" size={13} color={tFg('#fff')} />
              <Text style={styles.safeText}>{Platform.OS === 'web' ? 'كلمة المرور تنحفظ مشفّرة على جهازك فقط' : 'كلمة المرور تنحفظ مشفّرة على جوالك فقط'}</Text>
            </View>
          </LinearGradient>

          {/* كيف أضيف راوتري؟ — أكبر عقبة عند الجدد (الإحصائيات: «ما عرف كيف يضيفه») */}
          {!isEdit && (
            <View style={styles.guide}>
              <Pressable onPress={() => setGuide(v => !v)} style={styles.guideHead} hitSlop={6}>
                <View style={styles.guideIcon}><Text style={{ fontSize: 17 }}>🧭</Text></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.guideTitle}>كيف أضيف راوتري؟</Text>
                  <Text style={styles.guideSub}>٤ خطوات — أقل من دقيقة</Text>
                </View>
                <Text style={styles.guideArrow}>{guide ? '▲' : '▼'}</Text>
              </Pressable>
              {guide && (
                <View style={{ gap: 10 }}>
                  {[
                    ['📶', 'اتصل بواي فاي الراوتر', 'جوالك لازم يكون على شبكة الراوتر نفسه. لو ما زبط، اطفِ بيانات الجوال مؤقتاً.'],
                    ['🏷️', 'اقلب الراوتر وشوف الملصق', 'تحته أو خلفه: العنوان (غالباً 192.168.8.1 أو 192.168.0.1) وكلمة المرور (Password).'],
                    ['📷', 'صوّر الملصق أو اكتب البيانات', 'زر «صوّره» يعبّي العنوان وكلمة المرور لحاله — أو اكتبها تحت.'],
                    ['✅', 'اضغط «اتصل وأضف الراوتر»', 'التطبيق يتعرّف على نوع الراوتر ويدخل لحاله. كلمة المرور تبقى على جوالك بس.'],
                  ].map(([ic, t, d], i) => (
                    <View key={i} style={styles.guideRow}>
                      <View style={styles.guideNum}><Text style={styles.guideNumTxt}>{i + 1}</Text></View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.guideRowTitle}>{ic} {t}</Text>
                        <Text style={styles.guideRowDesc}>{d}</Text>
                      </View>
                    </View>
                  ))}
                  <Pressable onPress={() => Linking.openURL('https://t.me/hasa_n20').catch(() => {})}
                    style={({ pressed }) => [styles.tgBtn, pressed && { opacity: 0.85 }]}>
                    <Icon name="send" size={17} color="#ffffff" />
                    <Text style={styles.tgTxt}>ما زبط؟ كلّم المبرمج في تيليجرام يشرح لك</Text>
                  </Pressable>
                </View>
              )}
            </View>
          )}

          {/* النموذج */}
          <View style={styles.card}>
            {!isDevice && (<>
            <LinearGradient
              colors={[tBg('#eef3ff'), tBg('#f4efff')]}
              start={{ x: 1, y: 0 }}
              end={{ x: 0, y: 1 }}
              style={styles.credBox}
            >
              <View style={styles.credHead}>
                <View style={styles.credIcon}><Text style={{ fontSize: 17 }}>🔑</Text></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.credTitle}>بيانات دخول الراوتر</Text>
                  <Text style={styles.credSub}>مكتوبة على الملصق تحت الراوتر (Password)</Text>
                </View>
                {canScan && (
                  <Pressable
                    onPress={() => ensureScanner() && setScanning(true)}
                    disabled={busy}
                    hitSlop={6}
                    style={({ pressed }) => [styles.credScan, pressed && { opacity: 0.75 }]}
                  >
                    <Text style={styles.credScanTxt}>📷 صوّره</Text>
                  </Pressable>
                )}
              </View>
              <Field label="اسم المستخدم" icon="user" color={tFg('#12b76a')} focused={focus === 'user'}>
                <TextInput
                  value={username}
                  onChangeText={setUsername}
                  onFocus={() => setFocus('user')}
                  onBlur={() => setFocus(null)}
                  placeholder="admin"
                  placeholderTextColor={tFg('#9aa3bd')}
                  style={[styles.input, styles.ltr]}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="username"
                  returnKeyType="next"
                />
              </Field>

              <Field label="كلمة المرور" icon="lock" color={tFg('#f97316')} focused={focus === 'pass'}>
                <View style={styles.passwordRow}>
                  <TextInput
                    value={passwordState}
                    onChangeText={setPassword}
                    onFocus={() => setFocus('pass')}
                    onBlur={() => setFocus(null)}
                    placeholder="••••••••"
                    placeholderTextColor={tFg('#9aa3bd')}
                    style={[styles.input, styles.ltr, styles.passwordInput]}
                    autoCapitalize="none"
                    autoCorrect={false}
                    secureTextEntry={!showPass}
                    // ظاهرة 👁 ← بدون اقتراحات (الكيبورد يضيف مسافة/علامات اتجاه)
                    keyboardType={showPass && Platform.OS === 'android' ? 'visible-password' : 'default'}
                    spellCheck={false}
                    autoComplete="password"
                    textContentType="password"
                    returnKeyType="done"
                    onSubmitEditing={() => onSave()}
                  />
                  <Pressable
                    onPress={() => setShowPass((v) => !v)}
                    hitSlop={10}
                    style={styles.eye}
                    accessibilityRole="button"
                    accessibilityLabel={showPass ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  >
                    <Icon name={showPass ? 'eye-off' : 'eye'} size={20} color={C.sub} />
                  </Pressable>
                </View>
              </Field>

              {isHwEdit && (
                <Field label="كلمة صفحة المطوّر" hint="اختياري" icon="lock" color={tFg('#8b5cf6')} focused={focus === 'dev'}>
                  <TextInput
                    value={devPw}
                    onChangeText={setDevPw}
                    onFocus={() => setFocus('dev')}
                    onBlur={() => setFocus(null)}
                    placeholder="فاضية = نفس كلمة الراوتر"
                    placeholderTextColor={tFg('#9aa3bd')}
                    style={[styles.input, styles.ltr]}
                    autoCapitalize="none"
                    autoCorrect={false}
                    secureTextEntry={!showPass}
                    spellCheck={false}
                    autoComplete="off"
                    returnKeyType="done"
                  />
                </Field>
              )}
              {isHwEdit && <Text style={styles.devHint}>بعض راوترات هواوي من شركات الاتصالات لها كلمة ثانية لصفحة Developer options. اكتبها بس لو تعرفها — لا تخمّن، المحاولات الغلط تقفل الراوتر.</Text>}

              <Pressable onPress={() => setPassHelp(v => !v)} hitSlop={6} style={styles.helpToggle}>
                <Text style={styles.helpToggleTxt}>{passHelp ? '▲' : '▼'}  وين ألقى كلمة المرور؟</Text>
              </Pressable>
              {passHelp && (
                <View style={styles.helpBox}>
                  {[
                    ['1', 'اقلب الراوتر', 'فيه ملصق تحته أو خلفه، عليه بيانات الراوتر.'],
                    ['2', 'دوّر على كلمة المرور', 'مكتوبة جنب: Password أو Admin Password أو Login Password. واسم المستخدم غالباً admin.'],
                    ['3', 'لا تخلطها بالواي فاي', 'WiFi Key / WLAN Key هي كلمة الواي فاي. لو ما فيه غيرها على الملصق جرّبها، بعض الرواترات تستخدمها للدخول بعد.'],
                    ['4', 'غيّرتها قبل؟', 'لو أنت أو الفني غيّرتها من إعدادات الراوتر، اكتب الجديدة — اللي على الملصق ما تشتغل بعد التغيير.'],
                  ].map(([n, t, d]) => (
                    <View key={n} style={styles.helpRow}>
                      <View style={styles.helpNum}><Text style={styles.helpNumTxt}>{n}</Text></View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.helpTitle}>{t}</Text>
                        <Text style={styles.helpDesc}>{d}</Text>
                      </View>
                    </View>
                  ))}
                  <Text style={styles.helpNote}>نسيتها؟ زر Reset (اضغطه ١٠ ثواني بقلم) يرجّع كلمة الملصق — بس يمسح إعداداتك كلها، فخلّه آخر حل.</Text>
                </View>
              )}
            </LinearGradient>
            {!!scanMsg && <Text style={styles.passHint}>{scanMsg}</Text>}

            <DesktopNetCard net={net} />
            <Field label="عنوان الراوتر (IP)" icon="tower" color={tFg('#2f6bff')} focused={focus === 'host'}>
              <TextInput
                value={host}
                onChangeText={pickHost}
                onFocus={() => setFocus('host')}
                onBlur={() => setFocus(null)}
                placeholder="192.168.8.1"
                placeholderTextColor={tFg('#9aa3bd')}
                style={[styles.input, styles.ltr]}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
                keyboardType="numbers-and-punctuation"
                returnKeyType="next"
              />
            </Field>
            {!editId && model.state === 'found' && (
              <View style={styles.modelOk}>
                <Icon name="check" size={18} color={tFg('#12b76a')} stroke={3} />
                <Text style={styles.modelTxt}>تعرّفنا على راوترك: <Text style={styles.modelBold}>{model.label}</Text></Text>
              </View>
            )}
            {!editId && model.state === 'found' && !!model.other && (
              <Pressable
                onPress={() => { const o = model.other!; const cur = { host: model.host!, label: model.label!, cell: !!model.cell }; pickHost(o.host); setModel({ state: 'found', label: o.label, host: o.host, cell: o.cell, other: cur }); }}
                style={styles.modelWait}
              >
                <Text style={[styles.modelTxt, { flex: 1 }]}>
                  {model.cell
                    ? `الشريحة في ${model.label} (${model.host}) فأضفناه هو — الإشارة والترددات فيه. تبي راوتر الواي فاي ${model.other.label} (${model.other.host})؟ اضغط هنا`
                    : `تبي بداله ${model.other.label} (${model.other.host})؟ اضغط هنا`}
                </Text>
              </Pressable>
            )}
            {!editId && model.state === 'search' && (
              <View style={styles.modelWait}>
                <ActivityIndicator size="small" color={C.blue} />
                <Text style={styles.modelTxt}>نتعرّف على راوترك…</Text>
              </View>
            )}
            {!editId && model.state === 'none' && !isDevice && (
              <View style={styles.noneCard}>
                <Text style={styles.noneTitle}>📶 ما لقينا راوترك من جوالك</Text>
                <Text style={styles.noneStep}>١. افتح إعدادات الواي فاي في جوالك واتصل بشبكة الراوتر — اسمها مكتوب على الملصق تحت الراوتر (WiFi Name / SSID).</Text>
                <Text style={styles.noneStep}>٢. لو الراوتر ما فيه إنترنت الحين، جوالك ممكن يطلع منه لحاله — اختر «البقاء متصل» وطفّ بيانات الجوال.</Text>
                <Text style={styles.noneStep}>٣. ارجع هنا — ندوّر على الراوتر لحالنا.</Text>
                <View style={styles.noneRow}>
                  {Platform.OS === 'android' && (
                    <Pressable style={({ pressed }) => [styles.noneBtn, pressed && { opacity: 0.8 }]}
                      onPress={() => Linking.sendIntent('android.settings.WIFI_SETTINGS').catch(() => Linking.openSettings().catch(() => {}))}>
                      <Text style={styles.noneBtnTxt}>افتح إعدادات الواي فاي</Text>
                    </Pressable>
                  )}
                  <Pressable style={({ pressed }) => [styles.noneBtn, styles.noneBtn2, pressed && { opacity: 0.8 }]} onPress={() => setScanTry(n => n + 1)}>
                    <Text style={[styles.noneBtnTxt, styles.noneBtnTxt2]}>دوّر مرة ثانية</Text>
                  </Pressable>
                </View>
                <Text style={styles.modelNone}>أو اختر نوع راوترك تحت 👇</Text>
              </View>
            )}
            <Text style={styles.hostsCap}>وش نوع راوترك؟ اختره والعنوان يتعبى لحاله 👇</Text>
            <View style={styles.hosts}>
              {COMMON_HOSTS.map(h => {
                const on = host.trim() === h.host;
                const col = tFg(h.color);
                return (
                  <Pressable
                    key={h.host}
                    onPress={() => pickHost(h.host)}
                    style={({ pressed }) => [
                      styles.hostChip,
                      { borderColor: on ? col : tBd(h.color + '40'), backgroundColor: on ? col : tBg(h.color + '12') },
                      on && { shadowColor: h.color, shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
                      pressed && { opacity: 0.75, transform: [{ scale: 0.97 }] },
                    ]}
                  >
                    {on && <View style={styles.hostCheck}><Text style={{ color: col, fontSize: 10, fontWeight: '900' }}>✓</Text></View>}
                    <Text style={[styles.hostBrand, { color: on ? tFg('#fff') : col }]}>{h.hint}</Text>
                    <Text style={[styles.hostIp, { color: on ? tFg('rgba(255,255,255,0.9)') : C.sub }]}>{h.host}</Text>
                  </Pressable>
                );
              })}
            </View>

            </>)}

            <Field label="اسم الراوتر" hint="اختياري" icon="home" color={tFg('#8b5cf6')} focused={focus === 'name'}>
              <TextInput
                value={name}
                onChangeText={setName}
                onFocus={() => setFocus('name')}
                onBlur={() => setFocus(null)}
                placeholder="مثال: راوتر الصالة"
                placeholderTextColor={tFg('#9aa3bd')}
                style={styles.input}
                returnKeyType="next"
              />
            </Field>


            <Pressable
              onPress={() => onSave()}
              disabled={busy}
              style={({ pressed }) => [styles.primaryWrap, (busy || pressed) && { opacity: 0.85 }]}
            >
              <LinearGradient
                colors={[tBg('#2f6bff'), tBg('#6a4cff')]}
                start={{ x: 1, y: 0 }}
                end={{ x: 0, y: 0 }}
                style={styles.primaryBtn}
              >
                {busy ? (
                  <View style={styles.busyRow}>
                    <ActivityIndicator color={tFg('#fff')} />
                    {!!step && <Text style={styles.primaryBtnText}>{step}</Text>}
                  </View>
                ) : (
                  <Text style={styles.primaryBtnText}>
                    {isEdit ? '💾 حفظ التعديلات' : '🔗 اتصل وأضف الراوتر'}
                  </Text>
                )}
              </LinearGradient>
            </Pressable>

            <Pressable onPress={() => nav.back()} disabled={busy} style={styles.ghostBtn}>
              <Text style={styles.ghostBtnText}>إلغاء</Text>
            </Pressable>
          </View>

          {/* «هذا الجهاز» — للأجهزة اللي تشتغل بنظام أندرويد وفيها شريحة */}
          {!isEdit && Platform.OS === 'android' && (
            <Pressable
              onPress={onAddDevice}
              disabled={busy}
              style={({ pressed }) => [styles.deviceCard, pressed && { opacity: 0.8 }]}
            >
              <View style={styles.deviceIcon}><Text style={{ fontSize: 24 }}>📱</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.deviceTitle}>اقرأ إشارة هذا الجهاز</Text>
                <Text style={styles.deviceSub}>
                  لو Bandly مثبّت على جهاز فيه الشريحة نفسها (جهاز إنترنت منزلي بنظام أندرويد، أو جوالك) — بدون عنوان ولا كلمة مرور
                </Text>
              </View>
              <Icon name="chevron" size={18} color={C.blue} />
            </Pressable>
          )}

          {/* راوتر تجريبي — يشوف التطبيق كامل بدون راوتر */}
          {!isEdit && (
            <Pressable
              onPress={async () => { const id = await addDemoRouter(); nav.replace({ pathname: '/router/[id]', params: { id } }); }}
              disabled={busy}
              style={({ pressed }) => [styles.deviceCard, styles.demoCard, pressed && { opacity: 0.8 }]}
            >
              <View style={[styles.deviceIcon, { backgroundColor: tBg('#f3edff') }]}><Text style={{ fontSize: 24 }}>🧪</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.deviceTitle}>جرّب بدون راوتر · Demo</Text>
                <Text style={styles.deviceSub}>راوتر تجريبي بقراءات وأبراج وترددات — تشوف فيه كل المزايا قبل ما تربط راوترك</Text>
              </View>
              <Icon name="chevron" size={18} color={tFg('#7c3aed')} />
            </Pressable>
          )}

          {/* امسح ملصق الراوتر — يعبّي البيانات لحاله */}
          {!isDevice && canScan && (
            <Pressable
              onPress={() => ensureScanner() && setScanning(true)}
              disabled={busy}
              style={({ pressed }) => [styles.deviceCard, styles.scanCard, pressed && { opacity: 0.8 }]}
            >
              <View style={[styles.deviceIcon, { backgroundColor: tBg('#e9fbf2') }]}><Text style={{ fontSize: 24 }}>📷</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.deviceTitle}>امسح ملصق الراوتر</Text>
                <Text style={styles.deviceSub}>
                  {scanMsg || 'صوّر الملصق اللي تحت الراوتر ونعبّي العنوان وكلمة المرور والواي فاي لحالها'}
                </Text>
              </View>
              <Icon name="chevron" size={18} color={tFg('#12b76a')} />
            </Pressable>
          )}
          {/* عدّة الألياف بدون دخول (حسن ٢٣ نوفمبر): السرعة مقابل الباقة + الواي فاي بالغرف */}
          {!isEdit && (
            <Pressable
              onPress={() => nav.push('/fiberkit' as any)}
              disabled={busy}
              style={({ pressed }) => [styles.deviceCard, { borderColor: tBd('#9fdccd') }, pressed && { opacity: 0.8 }]}
            >
              <View style={[styles.deviceIcon, { backgroundColor: tBg('#e3f6f1') }]}><Text style={{ fontSize: 24 }}>🌐</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.deviceTitle}>ما أبي أدخل الراوتر</Text>
                <Text style={styles.deviceSub}>عندك ألياف أو أي راوتر؟ افحص سرعتك مقابل باقتك والواي فاي بالغرف — بدون كلمة مرور</Text>
              </View>
              <Icon name="chevron" size={18} color={tFg('#0d9488')} />
            </Pressable>
          )}
          <HwNewPassSheet current={newPassFor?.password ?? null} onClose={() => setNewPassFor(null)}
            onSubmit={np => { const c = newPassFor; setNewPassFor(null); if (c) onSave({ ...c, newPass: np }); }} />
          <LabelScannerHost visible={scanning} onClose={() => setScanning(false)} onResult={onScanned} />

          {isEdit && (
            <Pressable
              onPress={onDelete}
              disabled={busy}
              style={({ pressed }) => [styles.deleteBtn, pressed && { opacity: 0.7 }]}
            >
              <Icon name="trash" size={17} color={C.red} />
              <Text style={styles.deleteText}>حذف الراوتر من التطبيق</Text>
            </Pressable>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

function Field({
  label, hint, icon, color, focused, children,
}: {
  label: string; hint?: string; icon: IconName; color: string; focused?: boolean;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.field}>
      <View style={styles.labelRow}>
        <View style={[styles.labelIcon, { backgroundColor: color }]}>
          <Icon name={icon} size={13} color={tFg('#fff')} />
        </View>
        <Text style={styles.label}>{label}</Text>
        {!!hint && <Text style={styles.labelHint}>{hint}</Text>}
      </View>
      <View style={[styles.inputWrap, focused && { borderColor: color, backgroundColor: tBg('#f3f6fa') }]}>
        {children}
      </View>
    </View>
  );
}

const styles = sheet({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg },
  content: { padding: S.lg, paddingBottom: 200, gap: 14 },

  hero: {
    borderRadius: 26, paddingVertical: 22, paddingHorizontal: 18, alignItems: 'center', gap: 6,
    shadowColor: '#2f6bff', shadowOpacity: 0.3, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 6,
  },
  heroIcon: {
    width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center',
    backgroundColor: tBg('rgba(255,255,255,0.2)'), borderWidth: 1, borderColor: tBd('rgba(255,255,255,0.4)'), marginBottom: 4,
  },
  heroTitle: { color: tFg('#fff'), fontSize: 22, fontWeight: '900' },
  heroSub: { color: tFg('rgba(255,255,255,0.88)'), fontSize: 13, textAlign: 'center', lineHeight: 20 },
  safe: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 6, marginTop: 6,
    backgroundColor: tBg('rgba(255,255,255,0.18)'), borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6,
  },
  safeText: { color: tFg('#fff'), fontSize: 11.5, fontWeight: '700' },

  card: {
    backgroundColor: tBg('rgba(255,255,255,0.92)'), borderRadius: 24, padding: S.lg,
    borderWidth: 1, borderColor: tBd('#ffffff'),
    shadowColor: C.shadow, shadowOpacity: 0.07, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 2,
  },
  field: { marginBottom: S.md },
  labelRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, marginBottom: 7 },
  labelIcon: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 13.5, color: C.text, fontWeight: '800', textAlign: 'right' },
  devHint: { fontSize: 11.5, color: C.sub, textAlign: 'right', marginTop: 6, lineHeight: 18 },
  labelHint: { fontSize: 11, color: C.muted, fontWeight: '600' },
  inputWrap: { borderRadius: 16, borderWidth: 1.5, borderColor: tBd('#d8e0eb'), backgroundColor: tBg('#e9eef5') },
  input: {
    paddingHorizontal: S.md, paddingVertical: S.sm, color: C.text, fontSize: 15, minHeight: 50,
    textAlign: 'right',
  },
  ltr: { textAlign: 'left', writingDirection: 'ltr', fontWeight: '700', letterSpacing: 0.3 },
  modelOk: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, backgroundColor: tBg('#12b76a14'), borderColor: tBd('#12b76a40'), borderWidth: 1.5, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 12, marginBottom: 10 },
  modelWait: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingVertical: 8, marginBottom: 6 },
  modelTxt: { color: C.text, fontSize: 14, fontWeight: '700', textAlign: 'right', flex: 1 },
  modelBold: { fontWeight: '900', color: tFg('#0f9d58') },
  modelNone: { color: C.sub, fontSize: 12.5, textAlign: 'right', marginBottom: 8 },
  noneCard: { backgroundColor: tBg('#fff7ed'), borderColor: tBd('#fed7aa'), borderWidth: 1.5, borderRadius: 16, padding: 12, gap: 6, marginBottom: 8 },
  noneTitle: { color: tFg('#9a3412'), fontSize: 14.5, fontWeight: '900', textAlign: 'right' },
  noneStep: { color: C.text, fontSize: 12.5, lineHeight: 19, textAlign: 'right' },
  noneRow: { flexDirection: 'row-reverse', gap: 8, marginTop: 4 },
  noneBtn: { flex: 1, backgroundColor: tBg('#ea580c'), borderRadius: 12, paddingVertical: 10, alignItems: 'center' },
  noneBtn2: { backgroundColor: C.card, borderWidth: 1.5, borderColor: tBd('#fed7aa') },
  noneBtnTxt: { color: tFg('#ffffff'), fontSize: 13, fontWeight: '900' },
  noneBtnTxt2: { color: tFg('#c2410c') },
  hostsCap: { color: C.sub, fontSize: 12, fontWeight: '700', textAlign: 'right', marginTop: -4, marginBottom: 8 },
  hosts: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginBottom: S.md },
  hostChip: {
    flexBasis: '47%', flexGrow: 1, borderRadius: 16, borderWidth: 1.5,
    paddingVertical: 10, paddingHorizontal: 8, alignItems: 'center', gap: 2,
  },
  hostCheck: {
    position: 'absolute', top: 6, left: 6, width: 18, height: 18, borderRadius: 9,
    backgroundColor: tBg('#ffffff'), alignItems: 'center', justifyContent: 'center',
  },
  hostBrand: { fontSize: 15, fontWeight: '900' },
  hostIp: { fontSize: 11.5, fontWeight: '700', writingDirection: 'ltr' },
  guide: { backgroundColor: C.card, borderRadius: R.lg, padding: 14, gap: 12, borderWidth: 1.5, borderColor: tBd('#c7d7ff') },
  guideHead: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  guideIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: tBg('#eef3ff'), alignItems: 'center', justifyContent: 'center' },
  guideTitle: { color: C.text, fontSize: 15.5, fontWeight: '900', textAlign: 'right' },
  guideSub: { color: C.sub, fontSize: 11.5, textAlign: 'right' },
  guideArrow: { color: C.blue, fontSize: 13, fontWeight: '800' },
  guideRow: { flexDirection: 'row-reverse', gap: 10, alignItems: 'flex-start' },
  guideNum: { width: 24, height: 24, borderRadius: 12, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  guideNumTxt: { color: '#ffffff', fontSize: 12, fontWeight: '900' },
  guideRowTitle: { color: C.text, fontSize: 13.5, fontWeight: '800', textAlign: 'right' },
  guideRowDesc: { color: C.sub, fontSize: 12, lineHeight: 18, textAlign: 'right', marginTop: 1 },
  tgBtn: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#229ED9', borderRadius: 14, paddingVertical: 11, marginTop: 2 },
  tgTxt: { color: '#ffffff', fontSize: 13.5, fontWeight: '900' },
  helpToggle: { alignSelf: 'flex-end', paddingVertical: 4, marginTop: -4, marginBottom: S.sm },
  helpToggleTxt: { color: C.blue, fontSize: 13, fontWeight: '800' },
  helpBox: { backgroundColor: tBg('#ffffff'), borderRadius: 14, padding: S.md, gap: 10, marginBottom: S.md },
  helpRow: { flexDirection: 'row-reverse', gap: 10, alignItems: 'flex-start' },
  helpNum: { width: 24, height: 24, borderRadius: 12, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  helpNumTxt: { color: tFg('#fff'), fontSize: 12, fontWeight: '900' },
  helpTitle: { color: C.text, fontSize: 13.5, fontWeight: '800', textAlign: 'right' },
  helpDesc: { color: C.sub, fontSize: 12, lineHeight: 18, textAlign: 'right', marginTop: 1 },
  helpNote: { color: tFg('#b45309'), fontSize: 11.5, lineHeight: 17, textAlign: 'right', backgroundColor: tBg('#fff7e6'), borderRadius: 10, padding: 8 },
  passwordRow: { position: 'relative', justifyContent: 'center' },
  passwordInput: { paddingRight: 46 },
  eye: {
    position: 'absolute', right: S.sm, top: 0, bottom: 0, width: 40,
    alignItems: 'center', justifyContent: 'center',
  },
  credBox: {
    borderRadius: 20, padding: S.md, paddingBottom: 2, marginBottom: S.md,
    borderWidth: 1.5, borderColor: tBd('#c9d8ff'),
    shadowColor: '#2f6bff', shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2,
  },
  credHead: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, marginBottom: S.md },
  credIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: tBg('#ffffff'), alignItems: 'center', justifyContent: 'center' },
  credTitle: { color: C.text, fontSize: 15.5, fontWeight: '900', textAlign: 'right' },
  credSub: { color: C.sub, fontSize: 11.5, textAlign: 'right', marginTop: 1 },
  credScan: { backgroundColor: tBg('#12b76a'), borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 },
  credScanTxt: { color: tFg('#fff'), fontSize: 12, fontWeight: '800' },
  passHint: { color: C.muted, fontSize: 11.5, textAlign: 'right', marginTop: -6, lineHeight: 17 },

  primaryWrap: {
    marginTop: S.lg, borderRadius: 16,
    shadowColor: '#2f6bff', shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 6 }, elevation: 5,
  },
  primaryBtn: { borderRadius: 16, paddingVertical: S.md, alignItems: 'center', justifyContent: 'center', minHeight: 54 },
  primaryBtnText: { fontSize: 16, color: tFg('#ffffff'), fontWeight: '800' },
  busyRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  ghostBtn: { marginTop: S.sm, paddingVertical: S.sm, alignItems: 'center' },
  ghostBtnText: { fontSize: T.body, color: C.sub, fontWeight: '700' },

  deviceCard: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 12,
    backgroundColor: tBg('rgba(255,255,255,0.92)'), borderRadius: 20, padding: S.md,
    borderWidth: 1.5, borderColor: tBd('#cfdcff'),
  },
  scanCard: { borderColor: tBd('#bfeed6') },
  demoCard: { borderColor: tBd('#ddd0ff') },
  deviceIcon: {
    width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center',
    backgroundColor: tBg('#eef3ff'),
  },
  deviceTitle: { color: C.text, fontSize: 15, fontWeight: '900', textAlign: 'right' },
  deviceSub: { color: C.sub, fontSize: 11.5, lineHeight: 17, textAlign: 'right', marginTop: 2 },

  deleteBtn: {
    flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: tBg('#fff1f2'), borderColor: tBd('#fecdd3'), borderWidth: 1, borderRadius: 16, paddingVertical: 14,
  },
  deleteText: { color: C.red, fontWeight: '800', fontSize: 14 },
});
