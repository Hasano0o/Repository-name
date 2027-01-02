/**
 * مركز التحكم — إعدادات الراوتر المتقدمة في مكان واحد ومرتب:
 * التصميم: صورة حسن ٢٩ ديسمبر ٢٠٢٦ (ليلي ونهاري) — كل إعداد صف لحاله: مفتاح مباشر، أو سهم يفتح تفاصيله بمكانها.
 * كل صف يظهر بس لو الراوتر يدعمه. وكل تغيير نقرأه بعد الحفظ ونتأكد إنه انحفظ فعلاً.
 */
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Switch, Modal, KeyboardAvoidingView, Platform, useWindowDimensions } from 'react-native';
import { ScrollView, View, Text, Pressable, TextInput } from '../../src/i18n/rn';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams, Href } from 'expo-router';
import { SavedRouter, getRouter, getLabel, setPassword } from '../../src/store/routers';
import { reportError } from '../../src/services/errors';
import { withSession } from '../../src/store/sessions';
import { ConnectedDevice, PortRule, RouterExtras, TimeRule } from '../../src/drivers/types';
import { Icon } from '../../src/ui/Icon';
import { FootWaves, HeroCard, RouterHero, SetRow } from '../../src/ui/ControlArt';
import { FONT, fitW } from '../../src/ui/fonts';
import { Glow, Hint, K, PG, WavePage } from '../../src/ui/PageKit';
import { isDark } from '../../src/ui/theme';

import { EN_MODE, sheet, tr } from '../../src/i18n';
import { toLatinDigits } from '../../src/i18n/lookup';
/** تغييرها يعيد تشغيل الواي فاي — الجوال ينفصل وسطها */
const RADIO: string[] = ['guest', 'b2.4', 'b5'];
const NET_DROP = /تعذر الاتصال|ما رد|ما قدرنا نوصل|timeout|network|fetch|abort/i;
type Key = 'nat' | 'upnp' | 'dmz' | 'led' | 'reboot' | 'guest' | 'b2.4' | 'b5' | 'rule' | 'url' | 'recover' | 'sleep' | 'wifi' | 'reset' | 'power' | 'watch' | 'ports' | 'fixed' | 'autoup';

const hhmm = (mins: number) => `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}`;
/** مدة التشغيل: «01:01:47» → «ساعة و ١ دقيقة» */
function uptimeText(u: string): string {
  const m = u.match(/^(\d+):(\d{2}):(\d{2})$/);
  if (!m) return u;
  const h = Number(m[1]), min = Number(m[2]);
  if (h >= 24) {
    const d = Math.floor(h / 24), r = h % 24;
    const dd = d === 1 ? 'يوم' : d === 2 ? 'يومين' : d <= 10 ? `${d} أيام` : `${d} يوم`;
    return `${dd}${r ? ` و ${r} ساعة` : ''}`;
  }
  if (h === 0) return `${min} دقيقة`;
  return `${h} ساعة${min ? ` و ${min} دقيقة` : ''}`;
}
const remainText = (secs: number) => {
  const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60);
  return h ? `${h} ساعة و ${m} دقيقة` : `${m} دقيقة`;
};
const SLEEP_OPTS = [{ m: -1, label: 'دايماً شغّال' }, { m: 30, label: '٣٠ دقيقة' }, { m: 60, label: 'ساعة' }, { m: 10, label: '١٠ دقائق' }];
const GUEST_TIMES = [{ h: 4, label: '٤ ساعات' }, { h: 24, label: 'يوم كامل' }, { h: 0, label: 'بدون إطفاء' }];

/* ═══ أوقات النت — الراوتر يرتّب الأيام من الاثنين (خانة 0) للأحد (خانة 6) ═══ */
const DAYS_AR: { i: number; short: string }[] = [
  { i: 5, short: 'سبت' }, { i: 6, short: 'أحد' }, { i: 0, short: 'اثنين' }, { i: 1, short: 'ثلاثاء' },
  { i: 2, short: 'أربعاء' }, { i: 3, short: 'خميس' }, { i: 4, short: 'جمعة' },
];
function daysText(d: string) {
  if (d === '1111111') return 'كل يوم';
  if (d === '1111001') return 'الأحد – الخميس';
  if (d === '0000110') return 'الويكند';
  return DAYS_AR.filter(x => d[x.i] === '1').map(x => x.short).join('، ');
}
function time12(t: string) {
  const [h, m] = t.split(':').map(Number);
  const pm = h >= 12, hh = h % 12 || 12;
  return `${hh}${m ? ':' + String(m).padStart(2, '0') : ''} ${tr(pm ? 'م' : 'ص')}`;
}
const shiftTime = (t: string, mins: number) => {
  const [h, m] = t.split(':').map(Number);
  const v = (h * 60 + m + mins + 1440) % 1440;
  return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
};
/** «https://www.TikTok.com/foo» → «tiktok.com» */
const cleanUrl = (u: string) => u.trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').replace(/[/?#].*$/, '');

const PROTOS = [['both', 'الاثنين'], ['tcp', 'TCP'], ['udp', 'UDP']] as const;
const portText = (p: PortRule) => (p.from === p.to ? `${p.from}` : `${p.from}-${p.to}`);
interface PortSheet { kind: 'port' | 'ip'; devs: ConnectedDevice[]; mac: string; name: string; port: string; ip: string; proto: PortRule['proto']; err: string }
const LED_PRESETS = [
  { label: '١٢ص – ٦ص', start: '00:00', end: '06:00' },
  { label: '١١م – ٧ص', start: '23:00', end: '07:00' },
  { label: '١٠م – ٦ص', start: '22:00', end: '06:00' },
];

/* ═══ قطع التصميم ═══ */

function Row({ title, sub, right, children }: {
  title: string; sub?: string; right?: ReactNode; children?: ReactNode;
}) {
  return (
    <View style={[s.row, s.rowLine]}>
      <View style={s.rowTop}>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={s.rowTitle}>{title}</Text>
          {!!sub && <Text style={s.rowSub}>{sub}</Text>}
        </View>
        {right}
      </View>
      {children}
    </View>
  );
}

/** سطر يفتح نافذة أو صفحة — داخل صف مفتوح */
function NavRow({ title, sub, onPress, disabled }: { title: string; sub: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" style={({ pressed }) => [s.row, s.rowLine, pressed && { opacity: 0.7 }]}>
      <View style={s.rowTop}>
        <View style={{ flex: 1, gap: 3 }}><Text style={s.rowTitle}>{title}</Text><Text style={s.rowSub}>{sub}</Text></View>
        <View style={{ transform: [{ rotate: EN_MODE ? '0deg' : '180deg' }] }}><Icon name="chevron" size={17} color={K.blue} stroke={2.6} /></View>
      </View>
    </Pressable>
  );
}

const ON = isDark ? '#8a3cf5' : '#1565f0', OFF = isDark ? '#4a5a8f' : '#b9c4dc';
const TRACK = { trackColor: { true: ON, false: OFF }, thumbColor: '#ffffff', ios_backgroundColor: OFF, ...({ activeThumbColor: '#ffffff' } as object) };
function Toggle({ value, busy, onChange }: { value: boolean; busy: boolean; onChange: (v: boolean) => void }) {
  if (busy) return <ActivityIndicator color={ON} style={{ width: 51 }} />;
  return <Switch value={value} onValueChange={onChange} {...TRACK} />;
}

function Badge({ text, tone }: { text: string; tone: 'good' | 'warn' | 'info' }) {
  const c = isDark
    ? { good: ['#0b4a2b', '#7dffb8'], warn: ['#5a3a08', '#ffd79a'], info: ['#1a2f72', '#cfe0ff'] }[tone]
    : { good: ['#dcf7e8', '#07683b'], warn: ['#fff0d0', '#8a4a00'], info: ['#e1ebff', '#1d3f9e'] }[tone];
  return <View style={[s.badge, { backgroundColor: c[0] }]}><Text style={[s.badgeTxt, { color: c[1] }]}>{text}</Text></View>;
}

/* ═══ الشاشة ═══ */

export default function ControlCenter() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [info, setInfo] = useState<SavedRouter | null>(null);
  const [ex, setEx] = useState<RouterExtras | null>(null);
  const [wifiCh, setWifiCh] = useState(false);
  const [canReset, setCanReset] = useState(false);
  const [canRename, setCanRename] = useState(false);
  const [wifiSheet, setWifiSheet] = useState<{ names: Record<string, string>; pass: string } | null>(null);
  const [loading, setLoading] = useState(true);
  /** الصف المفتوح الحين */
  const [open, setOpen] = useState('');
  const { width } = useWindowDimensions();
  const [busy, setBusy] = useState<Key | null>(null);
  const [error, setError] = useState('');
  const [picker, setPicker] = useState<ConnectedDevice[] | null>(null);
  const [devNames, setDevNames] = useState<Record<string, string>>({});
  /** وقت مخصص لوضع الليل (طلب حسن ٢٩ نوفمبر) — null = مقفول */
  const [ledCustom, setLedCustom] = useState<{ start: string; end: string } | null>(null);
  const [ruleSheet, setRuleSheet] = useState<{ devs: ConnectedDevice[]; mac: string; days: string; start: string; end: string } | null>(null);
  const [portSheet, setPortSheet] = useState<PortSheet | null>(null);
  const [urlInput, setUrlInput] = useState('');
  /** أجهزة الشبكة + اللي يتطبق عليها الحجب (فاضي = كل الأجهزة) — للراوترات اللي تدعم التخصيص */
  const [devList, setDevList] = useState<ConnectedDevice[]>([]);
  const [urlMacs, setUrlMacs] = useState<string[]>([]);
  const mounted = useRef(true);

  const read = useCallback(async (r: SavedRouter) => {
    const v = await withSession(r, async d => (d.getExtras ? d.getExtras() : {}), false);
    if (mounted.current) setEx(v);
    return v;
  }, []);

  useEffect(() => {
    mounted.current = true;
    (async () => {
      const r = await getRouter(id);
      if (!r) { setError('الراوتر غير موجود'); setLoading(false); return; }
      setInfo(r);
      try {
        const caps = await withSession(r, async d => ({ wifi: !!d.setWifiChannel, reset: !!d.factoryReset, rename: !!d.setWifiNames }), false)
          .catch(() => ({ wifi: false, reset: false, rename: false }));
        if (mounted.current) { setWifiCh(caps.wifi); setCanReset(caps.reset); setCanRename(caps.rename); }
        await read(r);
        const devs = await withSession(r, d => (d.getDevices ? d.getDevices() : Promise.resolve([] as ConnectedDevice[])), false).catch(() => []);
        if (mounted.current) setDevList(devs.filter(x => !!x.mac));
        if (mounted.current) setDevNames(Object.fromEntries(devs.flatMap(x => [[x.mac.toUpperCase(), x.name || x.mac], ...(x.ip ? [[x.ip, x.name || x.mac]] : [])])));
      } catch (e: any) {
        if (mounted.current) setError(e?.message ?? String(e));
      reportError('control', e, info);
      } finally {
        if (mounted.current) setLoading(false);
      }
    })();
    return () => { mounted.current = false; };
  }, [id, read]);

  /** نطبّق ثم نقرأ ونتأكد — لو ما انحفظ نقول للمستخدم */
  const apply = async (key: Key, fn: (d: any) => Promise<void>, check: (v: RouterExtras) => boolean) => {
    if (!info || busy) return;
    setBusy(key); setError('');
    try {
      await withSession(info, fn, false);
      await new Promise(r => setTimeout(r, 1200));
      let v = await read(info).catch(e => { if (!RADIO.includes(key) || !NET_DROP.test(String(e?.message ?? e))) throw e; return null; });
      // الواي فاي نفسه أعاد التشغيل ← الجوال ينفصل ثواني. هذا مو فشل: ننتظر رجوعه ثم نتأكد
      for (let i = 0; !v && i < 3 && mounted.current; i++) {
        await new Promise(r => setTimeout(r, 4000));
        v = await read(info).catch(() => null);
      }
      if (!v) {
        Alert.alert('أرسلنا التغيير', 'الواي فاي يعيد التشغيل وجوالك انفصل عنه. اتصل بالشبكة من جديد وافتح مركز التحكم تتأكد.');
        return;
      }
      if (!check(v)) reportError('control', `ما انحفظ: ${key}`, info);
      if (!check(v)) Alert.alert('ما انحفظ', 'الراوتر رد بموافقة بس الإعداد ما تغيّر. ممكن موديلك ما يسمح بهالتعديل من خارج صفحته.');
    } catch (e: any) {
      if (mounted.current) setError(e?.message ?? String(e));
      reportError('control', e, info);
    } finally {
      if (mounted.current) setBusy(null);
    }
  };

  const pickDmz = async () => {
    if (!info) return;
    const devs = await withSession(info, d => (d.getDevices ? d.getDevices() : Promise.resolve([] as ConnectedDevice[])), false).catch(() => []);
    setPicker(devs.filter(d => d.ip));
  };

  /* ═══ فتح منفذ وآي بي ثابت ═══ */
  const openPortSheet = async (kind: PortSheet['kind']) => {
    if (!info) return;
    const devs = await withSession(info, d => (d.getDevices ? d.getDevices() : Promise.resolve([] as ConnectedDevice[])), false).catch(() => []);
    if (mounted.current) setPortSheet({ kind, devs: devs.filter(d => d.mac && /^\d+\.\d+\.\d+\.\d+$/.test(d.ip ?? '')), mac: '', name: '', port: '', ip: '', proto: 'both', err: '' });
  };
  const savePort = () => {
    const p = portSheet, dev = p?.devs.find(d => d.mac === p.mac);
    if (!p) return;
    const bad = (err: string) => setPortSheet({ ...p, err });
    if (!dev?.ip) return bad('اختر الجهاز أول.');
    if (p.kind === 'ip') {
      const ip = toLatinDigits(p.ip).trim(), mac = dev.mac.toUpperCase();
      if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return bad('اكتب الآي بي كامل، مثل 192.168.8.120');
      setPortSheet(null);
      return void apply('fixed', d => d.setFixedIp({ mac, ip, name: dev.hostName || dev.name }), x => !!x.fixedIps?.some(f => f.mac === mac && f.ip === ip));
    }
    const m = toLatinDigits(p.port).trim().match(/^(\d{1,5})(?:\s*-\s*(\d{1,5}))?$/);
    const from = Number(m?.[1]), to = Number(m?.[2] ?? m?.[1]);
    if (!m || from < 1 || to > 65535 || from > to) return bad('اكتب رقم من 1 إلى 65535، أو مدى مثل 3074-3080');
    const r: PortRule = { name: p.name, on: true, ip: dev.ip, from, to, proto: p.proto };
    setPortSheet(null);
    void apply('ports', d => d.addPort(r), x => !!x.ports?.some(y => y.ip === r.ip && y.from === from && y.to === to && y.proto === r.proto));
  };
  const removePort = (p: PortRule) => Alert.alert('إغلاق المنفذ', `بنقفل المنفذ ${portText(p)} عن ${devNames[p.ip] || p.ip}.`, [
    { text: 'إلغاء', style: 'cancel' },
    { text: 'احذف', style: 'destructive', onPress: () => apply('ports', d => d.editPort(p), x => !x.ports?.some(y => y.ip === p.ip && y.from === p.from && y.to === p.to && y.proto === p.proto)) },
  ]);
  const setUpdates = (on: boolean) => {
    const go = () => apply('autoup', d => d.setAutoUpdate(on), x => x.autoUpdate === on);
    if (on) return void go();
    Alert.alert('إيقاف التحديث التلقائي', 'الراوتر ما يحدّث نظامه لحاله، فما توصله إصلاحات الأمان إلا لو حدّثته بنفسك من صفحته.', [
      { text: 'إلغاء', style: 'cancel' }, { text: 'أوقفه', style: 'destructive', onPress: go },
    ]);
  };

  const bandOff = (band: '2.4' | '5') => Alert.alert(
    `إطفاء شبكة ${band === '5' ? '٥ جيجا' : '٢.٤'}`,
    'الأجهزة المتصلة عليها بتنقطع وتنتقل للشبكة الثانية لو تقدر. لو جوالك عليها بينقطع ثواني ويرجع.',
    [{ text: 'إلغاء', style: 'cancel' }, {
      text: 'اطفها', style: 'destructive',
      onPress: () => apply(`b${band}` as Key, d => d.setBandOn(band, false), x => !!x.bands?.find(b => b.band === band && !b.on)),
    }]);

  const guestOn = (hours: number) => {
    const go = () => apply('guest', d => d.setGuest(true, hours), x => !!x.guest?.on);
    if (ex?.guest?.open && !ex.guest.noTimer) {
      Alert.alert('شبكة الضيوف مفتوحة', 'شبكة الضيوف في راوترك بدون كلمة سر — أي أحد قريب يقدر يتصل. ننصح تخليها تنطفي بعد ٤ ساعات.', [
        { text: 'إلغاء', style: 'cancel' }, { text: 'شغّلها', onPress: go },
      ]);
    } else go();
  };

  const openRuleSheet = async () => {
    if (!info) return;
    const devs = await withSession(info, d => (d.getDevices ? d.getDevices() : Promise.resolve([] as ConnectedDevice[])), false).catch(() => []);
    setRuleSheet({ devs, mac: '', days: '1111001', start: '16:00', end: '21:00' });
  };
  const saveRule = () => {
    const r = ruleSheet;
    if (!r?.mac) { Alert.alert('اختر جهاز', 'اختر الجهاز اللي تبي تحدد له وقت النت.'); return; }
    if (r.days === '0000000') { Alert.alert('اختر الأيام', 'اختر يوم واحد على الأقل.'); return; }
    setRuleSheet(null);
    const name = r.devs.find(d => d.mac === r.mac)?.name || r.mac;
    apply('rule', d => d.addTimeRule({ mac: r.mac, name, days: r.days, start: r.start, end: r.end }),
      x => !!x.timeRules?.some(y => y.mac === r.mac.toUpperCase() && y.start === r.start));
  };
  const removeRule = (r: TimeRule) => Alert.alert('حذف الوقت', `بنرجّع النت مفتوح لـ ${devNames[r.mac] || r.mac} طول الوقت.`, [
    { text: 'إلغاء', style: 'cancel' },
    { text: 'احذف', style: 'destructive', onPress: () => apply('rule', d => d.updateTimeRule(r, 'delete'), x => !x.timeRules?.some(y => y.id === r.id)) },
  ]);
  const addUrl = () => {
    const u = cleanUrl(urlInput);
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(u)) { Alert.alert('الرابط غير صحيح', 'اكتب اسم الموقع مثل tiktok.com'); return; }
    const cur = ex?.urlBlocks ?? [];
    if (cur.some(x => x.url === u)) { setUrlInput(''); return; }
    setUrlInput('');
    apply('url', d => d.setUrlBlocks([...cur, { url: u, macs: ex?.urlBlockPerDevice ? urlMacs : [] }]), x => !!x.urlBlocks?.some(y => y.url === u));
  };
  const removeUrl = (u: string) => apply('url', d => d.setUrlBlocks((ex?.urlBlocks ?? []).filter(x => x.url !== u)), x => !x.urlBlocks?.some(y => y.url === u));

  /* ═══ اسم الواي فاي وكلمة المرور ═══ */
  const openWifiSheet = () => {
    const nets = ex?.wifiNets ?? [];
    setWifiSheet({ names: Object.fromEntries(nets.map(n => [n.index, n.name])), pass: '' });
  };
  const saveWifi = () => {
    const w = wifiSheet;
    if (!w || !info) return;
    const nets = ex?.wifiNets ?? [];
    const names = nets.map(n => ({ index: n.index, name: (w.names[n.index] ?? n.name).trim() }));
    if (names.some(n => !n.name || n.name.length > 32)) { Alert.alert('اسم الشبكة', 'اكتب اسم من ١ إلى ٣٢ حرف.'); return; }
    const pass = w.pass.trim();
    if (pass && (pass.length < 8 || pass.length > 63)) { Alert.alert('كلمة المرور', 'كلمة مرور الواي فاي لازم تكون من ٨ إلى ٦٣ حرف.'); return; }
    const changedName = names.some(n => n.name !== nets.find(x => x.index === n.index)?.name);
    if (!changedName && !pass) { setWifiSheet(null); return; }
    const main = names[0]?.name ?? '';
    Alert.alert('تغيير الواي فاي',
      `كل الأجهزة بتنفصل عن الواي فاي، وجوالك معها.\n\nبعدها اتصل بالشبكة «${main}»${pass ? ' بكلمة المرور الجديدة' : ''} وارجع للتطبيق.${pass ? '\n\n⚠️ احفظ كلمة المرور الجديدة قبل ما تكمل.' : ''}`,
      [{ text: 'إلغاء', style: 'cancel' }, {
        text: 'غيّرها', style: 'destructive', onPress: async () => {
          setWifiSheet(null); setBusy('wifi'); setError('');
          try {
            // الجوال بينفصل وسط الأمر — الرد ممكن ما يوصل، فما نحكم بالخطأ هنا
            await withSession(info, d => d.setWifiNames!(names, pass || undefined), false).catch(e => {
              if (!/timeout|network|fetch|abort|ما رد|ما قدرنا نوصل/i.test(String(e?.message ?? e))) throw e;
            });
            Alert.alert('✓ أرسلنا التغيير', `الراوتر يعيد تشغيل الواي فاي. اتصل بـ «${main}»${pass ? ' بكلمة المرور الجديدة' : ''}، وبعدها افتح مركز التحكم مرة ثانية تتأكد.`);
          } catch (e: any) {
            if (mounted.current) setError(e?.message ?? String(e));
            reportError('control', e, info);
          } finally {
            if (mounted.current) setBusy(null);
          }
        },
      }]);
  };

  /* ═══ ضبط المصنع ═══ */
  const askReset = () => Alert.alert('ضبط المصنع',
    'كل إعدادات الراوتر تنمسح وترجع مثل يوم ما اشتريته:\n\n• اسم الواي فاي وكلمته ← اللي على الملصق\n• كلمة دخول الراوتر ← اللي على الملصق\n• الترددات والأقفال والإعدادات ← الافتراضي\n\nجرّب «رجّع الإشارة» و«الإعدادات الأصلية» قبلها. هذا آخر حل.',
    [{ text: 'إلغاء', style: 'cancel' }, {
      text: 'كمّل', style: 'destructive', onPress: () => Alert.alert('متأكد؟', 'ما تقدر تتراجع بعدها. صوّر الملصق اللي تحت الراوتر قبل ما تكمل.', [
        { text: 'لا', style: 'cancel' },
        { text: 'امسح كل شي', style: 'destructive', onPress: doReset },
      ]),
    }]);
  const doReset = async () => {
    if (!info) return;
    setBusy('reset'); setError('');
    try {
      await withSession(info, d => d.factoryReset!(), false).catch(e => {
        if (!/timeout|network|fetch|abort|ما رد|ما قدرنا نوصل/i.test(String(e?.message ?? e))) throw e;
      });
      const lb = await getLabel(info.id).catch(() => null);
      if (lb?.adminPassword) {
        // عندنا كلمة الملصق — نخليها هي المحفوظة، فالتطبيق يدخل لحاله بعد ما يشتغل الراوتر
        await setPassword(info.id, lb.adminPassword).catch(() => {});
        Alert.alert('الراوتر يرجع لضبط المصنع',
          `١) انتظر ٣ دقايق لين يشتغل.\n٢) اتصل بالواي فاي «${lb.ssid || 'اللي على الملصق'}»${lb.wifiPassword ? ` بكلمة: ${lb.wifiPassword}` : ' بكلمة الملصق'}\n٣) ارجع لـ Bandly — بيدخل الراوتر لحاله بكلمة الملصق المحفوظة.\n٤) شغّل «رجّع النت لحاله لو طاح» من مركز التحكم لو موجود.`,
          [{ text: 'تمام', onPress: () => router.back() }]);
      } else {
        Alert.alert('الراوتر يرجع لضبط المصنع',
          '١) انتظر ٣ دقايق لين يشتغل.\n٢) اتصل بالواي فاي اللي اسمه على الملصق، بكلمة مرور الملصق.\n٣) في Bandly: عدّل الراوتر وحط كلمة دخول الملصق (أو صوّر الملصق ونعبّيها لك).\n٤) شغّل «رجّع النت لحاله لو طاح» من مركز التحكم لو موجود.',
          [{ text: 'تمام', onPress: () => router.replace(`/add-router?id=${info.id}` as Href) }]);
      }
    } catch (e: any) {
      if (mounted.current) setError(e?.message ?? String(e));
      reportError('control', e, info);
    } finally {
      if (mounted.current) setBusy(null);
    }
  };

  const empty = ex && !ex.nat && ex.upnp === undefined && !ex.dmz && !ex.ledNight && ex.led === undefined && !ex.autoReboot && !ex.guest && !ex.bands && !ex.timeRules && !ex.urlBlocks && ex.autoRecover === undefined && ex.wifiSleep === undefined && !ex.health && ex.directPower === undefined && !ex.netWatch && !ex.ports && !ex.fixedIps && ex.autoUpdate === undefined;
  const toggleOpen = (k: string) => setOpen(o => (o === k ? '' : k));
  /** صف يفتح تحته */
  const fold = (k: string) => ({ open: open === k, onPress: () => toggleOpen(k) });
  const wifiAny = wifiCh || !!ex?.bands?.length || (canRename && !!ex?.wifiNets?.length);
  const hot = !!ex?.health && (!!ex.health.throttle || (ex.health.tempC ?? 0) >= 60);
  const w = '#ffffff';

  return (
    <View style={{ flex: 1 }}>
      <WavePage title="مركز التحكم" foot={<FootWaves w={width} />}
        right={info ? <Pressable onPress={() => router.push(`/add-router?id=${info.id}` as Href)} hitSlop={10} accessibilityRole="button" accessibilityLabel="تعديل الراوتر" style={({ pressed }) => [s.gear, pressed && { opacity: 0.6 }]}><Icon name="settings" size={23} color={K.text} stroke={2.1} /></Pressable> : <View />}>
        <HeroCard kicker={info?.name ?? 'الراوتر'} title="مركز التحكم" sub="إعدادات الراوتر المتقدمة في مكان واحد. كل تغيير نتأكد إنه انحفظ." art={<RouterHero driverId={info?.driverId} />} />

        {loading ? (
          <View style={s.loading}><ActivityIndicator color={K.violet} /><Text style={s.loadingTxt}>نقرأ إعدادات الراوتر...</Text></View>
        ) : (
          <>
            {!!error && <View style={s.err}><Text style={s.errTxt}>{error}</Text></View>}

            {!!ex && !empty && !!info && (
              <SetRow icon={<Icon name="game" size={23} color={w} />} hue="violet" title="الألعاب" sub="مُحسّن الألعاب: أقل بنق وأثبت اتصال للعبتك." onPress={() => router.push(`/ping/${info.id}` as Href)} />
            )}
            {!!ex?.nat && (
              <SetRow icon={<Text style={s.natT} maxFontSizeMultiplier={1}>NAT</Text>} hue="orange" title="نوع الـ NAT" {...fold('nat')}
                sub={ex.nat === 'cone' ? 'مفتوح — مناسب للألعاب والمكالمات الجماعية.' : 'مقيّد — افتحه لو عندك مشكلة في الألعاب أو المكالمات.'}
                right={busy === 'nat' ? <ActivityIndicator color={K.violet} /> : undefined}>
                {open === 'nat' && (
                    <View style={s.seg}>
                      {([['cone', 'مفتوح', 'للألعاب'], ['symmetric', 'مقيّد', 'أمان أعلى']] as const).map(([v, t, sub]) => {
                        const on = ex.nat === v;
                        return (
                          <Pressable key={v} disabled={!!busy || on} style={[s.segBtn, on && s.segOn]}
                            onPress={() => apply('nat', d => d.setNat(v), x => x.nat === v)}>
                            <Text style={[s.segTxt, on && s.segTxtOn]}>{t}</Text>
                            <Text style={[s.segSub, on && { color: K.violet }]}>{sub}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                )}
              </SetRow>
            )}
            {ex?.upnp !== undefined && (
              <SetRow icon={<PG n="net" size={23} color={w} />} hue="indigo" title="فتح المنافذ تلقائياً (UPnP)" sub="الجهاز يفتح المنافذ اللي تحتاجها اللعبة لحاله."
                right={<Toggle value={ex.upnp} busy={busy === 'upnp'} onChange={v => apply('upnp', d => d.setUpnp(v), x => x.upnp === v)} />}>
                    {!!ex.upnpMaps?.length && (
                      <View style={s.maps}>
                        <Text style={s.mapsTitle}>منافذ مفتوحة الحين</Text>
                        {ex.upnpMaps.slice(0, 6).map((m, i) => (
                          <Text key={i} style={s.mapsRow}>
                            {(devNames[m.ip] || m.ip)}{m.app ? ` · ${m.app}` : ''} · {m.port} {m.proto}
                          </Text>
                        ))}
                      </View>
                    )}
              </SetRow>
            )}
            {!!ex?.ports && (
              <SetRow icon={<Icon name="login" size={22} color={w} stroke={2.3} />} hue="purple" title="فتح منفذ لجهاز" sub="لكاميرا أو سيرفر أو لعبة تطلب رقم منفذ معيّن." {...fold('ports')}
                right={busy === 'ports' ? <ActivityIndicator color={K.violet} /> : ex.ports.length ? <Badge text={String(ex.ports.length)} tone="info" /> : undefined}>
                {open === 'ports' && (
                  <View style={{ gap: 9 }}>
                    {ex.behindNat && <Badge text="⚠️ خطك بدون آي بي عام — المنفذ ما ينوصل له من برّا البيت" tone="warn" />}
                    {ex.ports.map((p, i) => (
                      <View key={i} style={s.rule}>
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text style={s.ruleDev} numberOfLines={1}>{p.name ? `${portText(p)} · ${p.name}` : portText(p)}</Text>
                          <Text style={s.ruleTime} numberOfLines={1}>{devNames[p.ip] || p.ip} · {p.proto === 'both' ? 'TCP + UDP' : p.proto.toUpperCase()}</Text>
                        </View>
                        <Switch value={p.on} disabled={!!busy} {...TRACK}
                          onValueChange={v => apply('ports', d => d.editPort(p, v), x => !!x.ports?.some(y => y.ip === p.ip && y.from === p.from && y.proto === p.proto && y.on === v))} />
                        <Pressable onPress={() => removePort(p)} disabled={!!busy} hitSlop={8} accessibilityRole="button" accessibilityLabel="احذف" style={s.ruleDel}><Icon name="trash" size={16} color={K.red} /></Pressable>
                      </View>
                    ))}
                    {ex.ports.length < (ex.portMax ?? 16) && (
                      <Pressable onPress={() => openPortSheet('port')} disabled={!!busy} style={s.addBtn}><Icon name="plus" size={16} color={K.blue} stroke={2.4} /><Text style={s.addTxt}>افتح منفذ</Text></Pressable>
                    )}
                  </View>
                )}
              </SetRow>
            )}
            {!!ex?.fixedIps && (
              <SetRow icon={<Icon name="pin" size={23} color={w} />} hue="green" title="آي بي ثابت لجهاز" sub="الجهاز ياخذ نفس الآي بي دايماً. ثبّته قبل ما تفتح له منفذ." {...fold('fixed')}
                right={busy === 'fixed' ? <ActivityIndicator color={K.violet} /> : ex.fixedIps.length ? <Badge text={String(ex.fixedIps.length)} tone="info" /> : undefined}>
                {open === 'fixed' && (
                  <View style={{ gap: 9 }}>
                    {ex.fixedIps.map(f => (
                      <View key={f.mac} style={s.rule}>
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text style={s.ruleDev} numberOfLines={1}>{devNames[f.mac] || f.name || f.mac}</Text>
                          <Text style={s.ruleTime}>{f.ip}</Text>
                        </View>
                        <Pressable onPress={() => apply('fixed', d => d.setFixedIp({ mac: f.mac, ip: null }), x => !x.fixedIps?.some(y => y.mac === f.mac))} disabled={!!busy} hitSlop={8} accessibilityRole="button" accessibilityLabel="احذف" style={s.ruleDel}><Icon name="trash" size={16} color={K.red} /></Pressable>
                      </View>
                    ))}
                    {ex.fixedIps.length < (ex.fixedMax ?? 32) && (
                      <Pressable onPress={() => openPortSheet('ip')} disabled={!!busy} style={s.addBtn}><Icon name="plus" size={16} color={K.blue} stroke={2.4} /><Text style={s.addTxt}>ثبّت آي بي لجهاز</Text></Pressable>
                    )}
                  </View>
                )}
              </SetRow>
            )}
            {!!ex?.dmz && (
              <SetRow icon={<PG n="shieldOk" size={23} color={w} />} hue="teal" title="جهاز الألعاب المفتوح (DMZ)"
                sub={ex.dmz.on
                  ? `مفتوح بالكامل لـ: ${devNames[ex.dmz.ip] || ex.dmz.ip}`
                  : 'تفتح كل المنافذ لجهاز واحد. للبلايستيشن أو الإكس بوكس بس، مو للجوال أو اللابتوب.'}
                right={<Toggle value={ex.dmz.on} busy={busy === 'dmz'} onChange={v => (v ? pickDmz() : apply('dmz', d => d.setDmz(false, ex.dmz!.ip), x => !x.dmz?.on))} />}>
                {ex.dmz.on && (
                  <Pressable onPress={pickDmz} disabled={!!busy} style={s.linkBtn}>
                    <Text style={s.linkTxt}>غيّر الجهاز</Text>
                  </Pressable>
                )}
              </SetRow>
            )}

            {wifiAny && (
              <SetRow icon={<Icon name="wifi" size={23} color={w} stroke={2.4} />} hue="blue" title="الواي فاي" {...fold('wifi')}
                sub={busy === 'wifi' ? 'نرسل التغيير...' : 'شبكاتك، الاسم وكلمة المرور، والقناة الأنظف.'}
                right={busy === 'wifi' ? <ActivityIndicator color={K.blue} /> : undefined}>
                {open === 'wifi' && (
                  <View>
                {ex?.bands?.map(b => (
                  <Row key={b.band} title={b.band === '5' ? 'شبكة ٥ جيجا' : 'شبكة ٢.٤ جيجا'}
                    sub={b.band === '5' ? 'أسرع وأقرب — للجوالات والتلفزيون' : 'أبعد مدى — للأجهزة الذكية والغرف البعيدة'}
                    right={ex.bandsReadOnly ? <Badge text={b.on ? 'شغّالة' : 'طافية'} tone={b.on ? 'good' : 'warn'} /> : <Toggle value={b.on} busy={busy === `b${b.band}`}
                      onChange={v => (v ? apply(`b${b.band}` as Key, d => d.setBandOn(b.band, true), x => !!x.bands?.find(y => y.band === b.band && y.on)) : bandOff(b.band))} />} />
                ))}
                    {canRename && !!ex?.wifiNets?.length && (
                      <NavRow title="اسم الشبكة وكلمة المرور" sub={ex.wifiNets.map(n => n.name).join(' · ')} onPress={openWifiSheet} disabled={!!busy} />
                    )}
                    {wifiCh && !!info && (
                      <NavRow title="قناة الواي فاي" sub="نجرّب القنوات ونثبّت الأنظف — يقل التذبذب والتقطيع." onPress={() => router.push(`/wifich/${info.id}` as Href)} />
                    )}
                  </View>
                )}
              </SetRow>
            )}

            {!!ex?.guest && (
              <SetRow icon={<Icon name="users" size={24} color={w} />} hue="amber" title={ex.guest.name && ex.guest.name !== 'شبكة الضيوف' ? `شبكة الضيوف · ${ex.guest.name}` : 'شبكة الضيوف'}
                sub={ex.guest.on
                  ? (ex.guest.remainSecs ? `شغّالة — تنطفي بعد ${remainText(ex.guest.remainSecs)}` : 'شغّالة بدون وقت إطفاء')
                  : 'طافية — نت للضيوف بدون ما يشوفون أجهزتك.'}
                right={<Toggle value={ex.guest.on} busy={busy === 'guest'}
                  onChange={v => (v ? guestOn(ex.guest!.noTimer ? 0 : ex.guest!.offHours || 4) : apply('guest', d => d.setGuest(false, ex.guest!.offHours), x => !x.guest?.on))} />}>
                  {ex.guest.open && <Badge text="⚠️ بدون كلمة سر — أي أحد قريب يقدر يتصل" tone="warn" />}
                  {ex.guest.on && !ex.guest.noTimer && (
                    <View style={s.chips}>
                      {GUEST_TIMES.map(t => {
                        const on = ex.guest!.offHours === t.h;
                        return (
                          <Pressable key={t.h} disabled={!!busy || on} style={[s.chip, on && s.chipOn]}
                            onPress={() => apply('guest', d => d.setGuest(true, t.h), x => x.guest?.offHours === t.h)}>
                            <Text style={[s.chipTxt, on && s.chipTxtOn]}>{t.label}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  )}
              </SetRow>
            )}

            {(ex?.wifiSleep !== undefined || ex?.directPower !== undefined || !!ex?.autoReboot) && (
              <SetRow icon={<Icon name="power" size={23} color={w} stroke={2.4} />} hue="violet" title="الطاقة" sub={ex?.autoReboot ? 'النوم والكهرباء وإعادة التشغيل التلقائية.' : 'نوم الواي فاي والتشغيل من الكهرباء.'} {...fold('power')}>
                {open === 'power' && (
                  <View>
                {ex?.directPower !== undefined && (
                  <Row title="تشغيل مباشر من الكهرباء"
                    sub={ex.directPower
                      ? 'شغّال — الراوتر ياخذ الكهرباء من الشاحن مباشرة وما يشحن البطارية. يحميها لو الراوتر دايم على الشاحن.'
                      : 'طافي — الراوتر يشحن البطارية وهو شغّال. لو الراوتر دايم على الشاحن، شغّله عشان تطوّل عمر البطارية.'}
                    right={<Toggle value={ex.directPower} busy={busy === 'power'}
                      onChange={v => apply('power', d => d.setDirectPower(v), x => x.directPower === v)} />} />
                )}
                {ex?.wifiSleep !== undefined && (
                  <Row title="نوم الواي فاي"
                    sub={ex.wifiSleep < 0 ? 'الواي فاي شغّال دايماً.' : `الواي فاي ينطفي لحاله بعد ${ex.wifiSleep} دقيقة لو ما فيه أجهزة متصلة — يوفّر البطارية بس ممكن يفصل أجهزة البيت.`}>
                    <View style={s.chips}>
                      {SLEEP_OPTS.map(o => {
                        const on = ex.wifiSleep === o.m;
                        return (
                          <Pressable key={o.m} disabled={!!busy || on} style={[s.chip, on && s.chipOn]}
                            onPress={() => apply('sleep', d => d.setWifiSleep(o.m), x => x.wifiSleep === o.m)}>
                            <Text style={[s.chipTxt, on && s.chipTxtOn]}>{o.label}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </Row>
                )}
                {ex?.autoReboot && <Row title="إعادة تشغيل تلقائية"
                  sub={ex.autoReboot.on
                    ? (ex.autoReboot.from === ex.autoReboot.to
                      ? `${ex.autoReboot.everyDays === 1 ? 'كل يوم' : `كل ${ex.autoReboot.everyDays} أيام تقريباً`} الساعة ${hhmm(ex.autoReboot.from)}.`
                      : `كل ${ex.autoReboot.everyDays} أيام، وقت ما أحد يستخدم النت (بين ${hhmm(ex.autoReboot.from)} و ${hhmm(ex.autoReboot.to)} الفجر).`)
                    : 'طافية. ننصح تشغّلها — تنظّف ذاكرة الراوتر وتمنع البطء مع الأيام.'}
                  right={<Toggle value={ex.autoReboot.on} busy={busy === 'reboot'}
                    onChange={v => apply('reboot', d => d.setAutoReboot(v), x => x.autoReboot?.on === v)} />} />}
                  </View>
                )}
              </SetRow>
            )}

            {!!ex?.timeRules && (
              <SetRow icon={<Icon name="clock" size={23} color={w} />} hue="green" title="أوقات النت" sub="الجهاز يشتغل عليه النت بس في الوقت اللي تحدده، وباقي اليوم ينقطع عنه." {...fold('rules')}
                right={busy === 'rule' ? <ActivityIndicator color={K.violet} /> : ex.timeRules.length ? <Badge text={String(ex.timeRules.length)} tone="info" /> : undefined}>
                {open === 'rules' && (
                  <View style={{ gap: 9 }}>
                    {ex.timeRules.map(r => (
                      <View key={r.id} style={s.rule}>
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text style={s.ruleDev} numberOfLines={1}>{devNames[r.mac] || r.mac}</Text>
                          <Text style={s.ruleTime}>{time12(r.start)} – {time12(r.end)} · {daysText(r.days)}</Text>
                        </View>
                        <Switch value={r.on} disabled={!!busy}
                          onValueChange={v => apply('rule', d => d.updateTimeRule(r, 'update', v), x => !!x.timeRules?.some(y => y.id === r.id && y.on === v))}
                          {...TRACK} />
                        <Pressable onPress={() => removeRule(r)} disabled={!!busy} hitSlop={8} style={s.ruleDel}>
                          <Icon name="trash" size={16} color={K.red} />
                        </Pressable>
                      </View>
                    ))}
                    {ex.timeRules.length < (ex.timeRuleMax ?? 16) && (
                      <Pressable onPress={openRuleSheet} disabled={!!busy} style={s.addBtn}>
                        <Icon name="plus" size={16} color={K.blue} stroke={2.4} />
                        <Text style={s.addTxt}>أضف وقت لجهاز</Text>
                      </Pressable>
                    )}
                  </View>
                )}
              </SetRow>
            )}
            {!!ex?.urlBlocks && (
              <>
                <SetRow icon={<Icon name="grid" size={22} color={w} />} hue="purple" title="حجب التطبيقات" sub="واتساب، سناب، تيك توك، يوتيوب وغيرها — لجهاز أو للبيت كله." onPress={() => router.push(`/family/${id}` as Href)} disabled={!!busy} />
                <SetRow icon={<PG n="block" size={23} color={w} w={2.2} />} hue="red" title="حجب المواقع" {...fold('urls')}
                  sub={ex.urlBlockPerDevice ? 'اختر الأجهزة اللي ينحجب عليها الموقع، أو خلّها فاضية لكل الأجهزة.' : 'المواقع اللي تضيفها ما تفتح على أي جهاز في البيت.'}
                  right={busy === 'url' ? <ActivityIndicator color={K.violet} /> : ex.urlBlocks.length ? <Badge text={String(ex.urlBlocks.length)} tone="info" /> : undefined}>
                  {open === 'urls' && (
                    <View style={{ gap: 10 }}>
                    {ex.urlBlocks.length > 0 && (
                      <View style={s.chips}>
                        {ex.urlBlocks.map(u => (
                          <Pressable key={u.url} onPress={() => removeUrl(u.url)} disabled={!!busy} style={s.urlChip}>
                            <Text style={s.urlTxt}>{u.url}{ex.urlBlockPerDevice ? ` · ${u.macs.length ? u.macs.map(m => devNames[m.toUpperCase()] || m).join('، ') : 'كل الأجهزة'}` : ''}</Text>
                            <Text style={s.urlX}>✕</Text>
                          </Pressable>
                        ))}
                      </View>
                    )}
                    {ex.urlBlockPerDevice && (
                      <View style={s.chips}>
                        <Pressable onPress={() => setUrlMacs([])} style={[s.chip, !urlMacs.length && s.chipOn]}>
                          <Text style={[s.chipTxt, !urlMacs.length && s.chipTxtOn]}>كل الأجهزة</Text>
                        </Pressable>
                        {devList.map(d => {
                          const m = d.mac.toUpperCase(); const on = urlMacs.includes(m);
                          return (
                            <Pressable key={m} onPress={() => setUrlMacs(p => (p.includes(m) ? p.filter(x => x !== m) : [...p, m]))} style={[s.chip, on && s.chipOn]}>
                              <Text style={[s.chipTxt, on && s.chipTxtOn]} numberOfLines={1}>{d.name || d.ip || d.mac}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    )}
                    <View style={s.urlRow}>
                      <TextInput value={urlInput} onChangeText={setUrlInput} placeholder="مثال: tiktok.com" placeholderTextColor={K.muted}
                        autoCapitalize="none" autoCorrect={false} keyboardType="url" onSubmitEditing={addUrl} style={s.urlInput} />
                      <Pressable onPress={addUrl} disabled={!!busy || !urlInput.trim()} style={[s.urlAdd, (!urlInput.trim() || !!busy) && { opacity: 0.5 }]}>
                        <Text style={s.urlAddTxt}>احجب</Text>
                      </Pressable>
                    </View>
                    </View>
                  )}
                </SetRow>
              </>
            )}

            {ex?.led !== undefined && (
              <SetRow icon={<Icon name="bulb" size={23} color={w} />} hue="night" title="أنوار الراوتر" sub={ex.led ? 'شغّالة' : 'طافية — النت شغّال عادي'}
                right={<Toggle value={ex.led} busy={busy === 'led'} onChange={v => apply('led', d => d.setLed(v), x => x.led === v)} />} />
            )}
            {!!ex?.ledNight && (
              <SetRow icon={<Icon name="moon" size={23} color={w} />} hue="night" title="إطفاء الأنوار بالليل"
                sub={ex.ledNight.on ? `من ${time12(ex.ledNight.start)} إلى ${time12(ex.ledNight.end)} — النت شغّال عادي` : 'الأنوار تشتغل طول اليوم'}
                right={<Toggle value={ex.ledNight.on} busy={busy === 'led'} onChange={v => apply('led', d => d.setLedNight(v, ex.ledNight!.start, ex.ledNight!.end), x => x.ledNight?.on === v)} />}>
                  {ex.ledNight.on && (
                    <View style={s.chips}>
                      {LED_PRESETS.map(p => {
                        const on = ex.ledNight!.start === p.start && ex.ledNight!.end === p.end;
                        return (
                          <Pressable key={p.label} disabled={!!busy || on} style={[s.chip, on && s.chipOn]}
                            onPress={() => apply('led', d => d.setLedNight(true, p.start, p.end), x => x.ledNight?.start === p.start)}>
                            <Text style={[s.chipTxt, on && s.chipTxtOn]}>{p.label}</Text>
                          </Pressable>
                        );
                      })}
                      {(() => {
                        const preset = LED_PRESETS.some(p => ex.ledNight!.start === p.start && ex.ledNight!.end === p.end);
                        const on = !!ledCustom || !preset;
                        return (
                          <Pressable disabled={!!busy} style={[s.chip, on && s.chipOn]}
                            onPress={() => setLedCustom(ledCustom ? null : { start: ex.ledNight!.start, end: ex.ledNight!.end })}>
                            <Text style={[s.chipTxt, on && s.chipTxtOn]}>{preset ? '⏰ وقت مخصص' : `⏰ ${time12(ex.ledNight!.start)} – ${time12(ex.ledNight!.end)}`}</Text>
                          </Pressable>
                        );
                      })()}
                    </View>
                  )}
                  {ex.ledNight.on && !!ledCustom && (
                    <View style={{ gap: 10, marginTop: 10 }}>
                      <View style={s.timeRow}>
                        {(['start', 'end'] as const).map(k => (
                          <View key={k} style={s.timeBox}>
                            <Text style={s.timeLbl}>{k === 'start' ? 'تنطفي من' : 'تشتغل الساعة'}</Text>
                            <View style={s.stepper}>
                              <Pressable hitSlop={6} style={s.stepBtn} onPress={() => setLedCustom({ ...ledCustom, [k]: shiftTime(ledCustom[k], 30) })}><Text style={[s.stepTxt, { color: K.violet }]}>+</Text></Pressable>
                              <Text style={s.timeVal}>{time12(ledCustom[k])}</Text>
                              <Pressable hitSlop={6} style={s.stepBtn} onPress={() => setLedCustom({ ...ledCustom, [k]: shiftTime(ledCustom[k], -30) })}><Text style={[s.stepTxt, { color: K.violet }]}>−</Text></Pressable>
                            </View>
                          </View>
                        ))}
                      </View>
                      <Pressable disabled={!!busy || ledCustom.start === ledCustom.end}
                        style={({ pressed }) => [s.saveBtn, { marginTop: 0 }, (pressed || ledCustom.start === ledCustom.end) && { opacity: 0.6 }]}
                        onPress={() => {
                          const t = ledCustom;
                          apply('led', d => d.setLedNight(true, t.start, t.end), x => x.ledNight?.start === t.start && x.ledNight?.end === t.end);
                          setLedCustom(null);
                        }}>
                        <Text style={s.saveTxt}>طبّق الوقت</Text>
                      </Pressable>
                    </View>
                  )}
              </SetRow>
            )}

            {ex?.autoUpdate !== undefined && (
              <SetRow icon={<Icon name="refresh" size={23} color={w} stroke={2.3} />} hue="blue" title="تحديث الراوتر التلقائي"
                sub={ex.autoUpdate ? 'شغّال — الراوتر يحدّث نظامه لحاله، والتحديث ممكن يغيّر بعض الميزات.' : 'طافي — نظام الراوتر يبقى على نسخته لين تحدّثه بنفسك.'}
                right={<Toggle value={ex.autoUpdate} busy={busy === 'autoup'} onChange={setUpdates} />} />
            )}

            {(ex?.uptime || ex?.autoRecover !== undefined || ex?.health || ex?.netWatch) && (
              <SetRow icon={<PG n="tools" size={23} color={w} />} hue="teal" title="الصيانة" warn={hot} {...fold('care')}
                sub={ex?.health?.throttle ? 'الراوتر حار وقاعد يخفّف قوته — افتح وشف الحل.' : hot ? 'حرارة الراوتر عالية — افتح وشف الحل.' : 'صحة الراوتر، ورجوع النت لحاله لو طاح.'}>
                {open === 'care' && (
                  <View>
                {!!ex?.health && (
                  <Row title="صحة الجهاز"
                    sub={ex.health.throttle
                      ? '🔥 الراوتر حار وقاعد يخفّف قوته — السرعة تنزل. حطه في مكان مهوّى بعيد عن الشمس.'
                      : (ex.health.tempC ?? 0) >= 60 ? 'حرارته عالية — لو زادت ينزّل السرعة. هوّه شوي.' : 'الحرارة طبيعية.'}
                    right={<View style={{ flexDirection: 'row-reverse', gap: 6 }}>
                      {ex.health.battery !== undefined && <Badge text={`${ex.health.charging ? '⚡' : '🔋'} ${ex.health.battery}%`} tone={ex.health.battery <= 20 && !ex.health.charging ? 'warn' : 'info'} />}
                      {ex.health.tempC !== undefined && <Badge text={`🌡️ ${ex.health.tempC}°`} tone={ex.health.throttle || ex.health.tempC >= 60 ? 'warn' : 'good'} />}
                    </View>} />
                )}
                {ex?.autoRecover !== undefined && (
                  <Row title="رجّع النت لحاله لو طاح"
                    sub={ex.autoRecover ? 'شغّال — لو انقطعت الخدمة (No Service) الراوتر يعيد الاتصال بنفسه.' : 'طافي. ننصح تشغّله — يرجّع الشبكة لحالها بدل ما تطفي وتشغّل.'}
                    right={<Toggle value={ex.autoRecover} busy={busy === 'recover'}
                      onChange={v => apply('recover', d => d.setAutoRecover(v), x => x.autoRecover === v)} />} />
                )}
                {!!ex?.netWatch && (
                  <Row title="مراقبة الاتصال"
                    sub={ex.netWatch.on
                      ? `شغّالة — لو ما رد النت ${ex.netWatch.times} مرات ورا بعض، الراوتر يعيد تشغيل نفسه.`
                      : 'طافية — لو النت علّق، الراوتر يبقى معلّق لين تطفيه وتشغّله بنفسك.'}
                    right={<Toggle value={ex.netWatch.on} busy={busy === 'watch'}
                      onChange={v => apply('watch', d => d.setNetWatch(v), x => x.netWatch?.on === v)} />} />
                )}
                {!!ex?.uptime && (
                  <Row title="الراوتر شغّال من"
                    right={<Badge text={uptimeText(ex.uptime)} tone="info" />} />
                )}
                  </View>
                )}
              </SetRow>
            )}

            {canReset && (
              <Pressable onPress={askReset} disabled={!!busy} accessibilityRole="button" accessibilityLabel="ضبط المصنع" style={({ pressed }) => [{ marginTop: 5 }, pressed && { opacity: 0.8 }]}>
                <LinearGradient colors={isDark ? ['#c43a5c', '#7a1c3c'] : ['#f0445c', '#cf1736']} style={s.reset}>
                  {busy === 'reset' ? <ActivityIndicator color="#fff" /> : (
                    <View style={s.resetTop}><PG n="restore" size={21} color={w} w={2.2} /><Text style={[s.resetT, { minWidth: fitW('ضبط المصنع', 17) }]} maxFontSizeMultiplier={1.15}>ضبط المصنع</Text></View>
                  )}
                  <Text style={s.resetS}>آخر حل لو الراوتر علق وما رجع بأي طريقة. يمسح كل الإعدادات.</Text>
                </LinearGradient>
              </Pressable>
            )}

            {empty && !wifiCh && !canReset && (
              <Glow style={{ alignItems: 'center', padding: 20 }}>
                <Text style={s.rowTitle}>راوترك ما يسمح بهالإعدادات من التطبيق</Text>
                <Text style={[s.rowSub, { textAlign: 'center' }]}>نضيف دعم موديلات أكثر مع التحديثات.</Text>
              </Glow>
            )}

            <Hint center>🔒 نقرأ كل إعداد بعد ما ينحفظ ونتأكد منه. ما نغيّر شي بدون ما تضغط.</Hint>
          </>
        )}
      </WavePage>

      <Modal visible={!!wifiSheet} transparent animationType="slide" onRequestClose={() => setWifiSheet(null)} statusBarTranslucent>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable style={s.backdrop} onPress={() => setWifiSheet(null)} />
        {wifiSheet && (
          <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
            <View style={s.grip} />
            <Text style={s.sheetTitle}>اسم الشبكة وكلمة المرور</Text>
            <Text style={s.sheetSub}>بعد الحفظ بتنفصل كل الأجهزة، وتتصل من جديد بالاسم والكلمة الجديدة.</Text>
            {(ex?.wifiNets ?? []).map(n => (
              <View key={n.index} style={{ gap: 6, marginTop: 10 }}>
                <Text style={s.rowTitle}>{n.band === '5' ? 'شبكة ٥ جيجا' : 'شبكة ٢.٤ جيجا'}</Text>
                <TextInput value={wifiSheet.names[n.index] ?? ''} maxLength={32} autoCapitalize="none" autoCorrect={false}
                  onChangeText={t => setWifiSheet(w => w && ({ ...w, names: { ...w.names, [n.index]: t } }))}
                  style={s.urlInput} placeholder="اسم الشبكة" placeholderTextColor={K.muted} />
              </View>
            ))}
            <View style={{ gap: 6, marginTop: 10 }}>
              <Text style={s.rowTitle}>كلمة مرور جديدة</Text>
              <TextInput value={wifiSheet.pass} maxLength={63} autoCapitalize="none" autoCorrect={false}
                onChangeText={t => setWifiSheet(w => w && ({ ...w, pass: t }))}
                style={s.urlInput} placeholder="اتركها فاضية لو ما تبي تغيّرها" placeholderTextColor={K.muted} />
              <Text style={s.rowSub}>٨ أحرف أو أكثر. اكتبها في مكان قبل ما تحفظ.</Text>
            </View>
            <Pressable onPress={saveWifi} style={({ pressed }) => [s.saveBtn, pressed && { opacity: 0.85 }]}>
              <Text style={s.saveTxt}>احفظ</Text>
            </Pressable>
          </View>
        )}
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={!!picker} transparent animationType="slide" onRequestClose={() => setPicker(null)}>
        <Pressable style={s.backdrop} onPress={() => setPicker(null)} />
        <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <View style={s.grip} />
          <Text style={s.sheetTitle}>اختر جهاز الألعاب</Text>
          <Text style={s.sheetSub}>بنفتح له كل المنافذ. اختر البلايستيشن أو الإكس بوكس.</Text>
          <ScrollView style={{ maxHeight: 360 }}>
            {picker?.length ? picker.map(d => (
              <Pressable key={d.mac} style={({ pressed }) => [s.devRow, pressed && { backgroundColor: K.inner }]}
                onPress={() => { setPicker(null); apply('dmz', x => x.setDmz(true, d.ip!, d.mac), v => !!v.dmz?.on && v.dmz.ip === d.ip); }}>
                <View style={s.devIcon}><Icon name={/play|xbox|ps\d|بلاي|اكس/i.test(d.name || '') ? 'game' : 'phone'} size={18} color={K.violet} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={s.devName}>{d.name || 'جهاز بدون اسم'}</Text>
                  <Text style={s.devIp}>{d.ip}</Text>
                </View>
              </Pressable>
            )) : <Text style={[s.rowSub, { textAlign: 'center', padding: 20 }]}>ما لقينا أجهزة متصلة</Text>}
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={!!portSheet} transparent animationType="slide" onRequestClose={() => setPortSheet(null)} statusBarTranslucent>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable style={s.backdrop} onPress={() => setPortSheet(null)} />
        {portSheet && (
          <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
            <View style={s.grip} />
            <Text style={s.sheetTitle}>{portSheet.kind === 'port' ? 'افتح منفذ لجهاز' : 'آي بي ثابت لجهاز'}</Text>
            <Text style={s.sheetSub}>{portSheet.kind === 'port' ? 'أي أحد من برّا يقدر يوصل للجهاز على هالمنفذ. افتح اللي تحتاجه بس.' : 'لو غيّرت الرقم، افصل الجهاز ورجّعه عشان ياخذ الجديد.'}</Text>
            <Text style={s.label}>الجهاز</Text>
            <ScrollView style={{ maxHeight: 150 }} keyboardShouldPersistTaps="handled">
              <View style={s.chips}>
                {portSheet.devs.length ? portSheet.devs.map(d => {
                  const on = portSheet.mac === d.mac;
                  return (
                    <Pressable key={d.mac} style={[s.chip, on && s.chipOn]}
                      onPress={() => setPortSheet({ ...portSheet, mac: d.mac, err: '', ip: ex?.fixedIps?.find(f => f.mac === d.mac.toUpperCase())?.ip ?? d.ip ?? '' })}>
                      <Text style={[s.chipTxt, on && s.chipTxtOn]} numberOfLines={1}>{d.name || d.ip || d.mac}</Text>
                    </Pressable>
                  );
                }) : <Text style={s.rowSub}>ما لقينا أجهزة متصلة</Text>}
              </View>
            </ScrollView>
            {portSheet.kind === 'port' ? (
              <>
                <Text style={s.label}>رقم المنفذ</Text>
                <View style={s.urlRow}>
                  <TextInput value={portSheet.port} onChangeText={t => setPortSheet(p => p && ({ ...p, port: t, err: '' }))} placeholder="3074" placeholderTextColor={K.muted}
                    keyboardType="numbers-and-punctuation" maxLength={11} autoCorrect={false} style={s.urlInput} />
                  <TextInput value={portSheet.name} onChangeText={t => setPortSheet(p => p && ({ ...p, name: t.replace(/[^A-Za-z0-9 _-]/g, '') }))} placeholder="PS5" placeholderTextColor={K.muted}
                    maxLength={32} autoCorrect={false} accessibilityLabel="اسم المنفذ" style={s.urlInput} />
                </View>
                <Text style={s.rowSub}>الخانة الثانية اسم بالإنجليزي، اختياري.</Text>
                <View style={[s.seg, { marginTop: 8 }]}>
                  {PROTOS.map(([v, t]) => (
                    <Pressable key={v} onPress={() => setPortSheet({ ...portSheet, proto: v })} style={[s.segBtn, portSheet.proto === v && s.segOn]}>
                      <Text style={[s.segTxt, portSheet.proto === v && s.segTxtOn]}>{t}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : (
              <>
                <Text style={s.label}>الآي بي</Text>
                <View style={s.urlRow}>
                  <TextInput value={portSheet.ip} onChangeText={t => setPortSheet(p => p && ({ ...p, ip: t, err: '' }))} placeholder="192.168.8.120" placeholderTextColor={K.muted}
                    keyboardType="numbers-and-punctuation" maxLength={15} autoCorrect={false} style={s.urlInput} />
                </View>
              </>
            )}
            {!!portSheet.err && <Text style={s.errTxt}>{portSheet.err}</Text>}
            <Pressable onPress={savePort} style={({ pressed }) => [s.saveBtn, pressed && { opacity: 0.85 }]}>
              <Text style={s.saveTxt}>{portSheet.kind === 'port' ? 'افتح المنفذ' : 'ثبّت'}</Text>
            </Pressable>
          </View>
        )}
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={!!ruleSheet} transparent animationType="slide" onRequestClose={() => setRuleSheet(null)}>
        <Pressable style={s.backdrop} onPress={() => setRuleSheet(null)} />
        {ruleSheet && (
          <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
            <View style={s.grip} />
            <Text style={s.sheetTitle}>وقت النت لجهاز</Text>
            <Text style={s.sheetSub}>النت يشتغل على الجهاز بس داخل هالوقت.</Text>

            <Text style={s.label}>الجهاز</Text>
            <View style={s.chips}>
              {ruleSheet.devs.length ? ruleSheet.devs.map(d => {
                const on = ruleSheet.mac === d.mac;
                return (
                  <Pressable key={d.mac} onPress={() => setRuleSheet({ ...ruleSheet, mac: d.mac })} style={[s.chip, on && s.chipOn]}>
                    <Text style={[s.chipTxt, on && s.chipTxtOn]} numberOfLines={1}>{d.name || d.ip || d.mac}</Text>
                  </Pressable>
                );
              }) : <Text style={s.rowSub}>ما لقينا أجهزة متصلة</Text>}
            </View>

            <Text style={s.label}>الأيام</Text>
            <View style={s.chips}>
              {DAYS_AR.map(x => {
                const on = ruleSheet.days[x.i] === '1';
                return (
                  <Pressable key={x.i} style={[s.dayChip, on && s.chipOn]}
                    onPress={() => { const a = ruleSheet.days.split(''); a[x.i] = on ? '0' : '1'; setRuleSheet({ ...ruleSheet, days: a.join('') }); }}>
                    <Text style={[s.chipTxt, on && s.chipTxtOn]}>{x.short}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={s.label}>الوقت المسموح</Text>
            <View style={s.timeRow}>
              {(['start', 'end'] as const).map(k => (
                <View key={k} style={s.timeBox}>
                  <Text style={s.timeLbl}>{k === 'start' ? 'من' : 'إلى'}</Text>
                  <View style={s.stepper}>
                    <Pressable hitSlop={6} style={s.stepBtn} onPress={() => setRuleSheet({ ...ruleSheet, [k]: shiftTime(ruleSheet[k], 30) })}><Text style={s.stepTxt}>+</Text></Pressable>
                    <Text style={s.timeVal}>{time12(ruleSheet[k])}</Text>
                    <Pressable hitSlop={6} style={s.stepBtn} onPress={() => setRuleSheet({ ...ruleSheet, [k]: shiftTime(ruleSheet[k], -30) })}><Text style={s.stepTxt}>−</Text></Pressable>
                  </View>
                </View>
              ))}
            </View>

            <Pressable onPress={saveRule} style={({ pressed }) => [s.saveBtn, pressed && { opacity: 0.85 }]}>
              <Text style={s.saveTxt}>احفظ</Text>
            </Pressable>
          </View>
        )}
      </Modal>
    </View>
  );
}

const s = sheet({
  gear: { width: 42, height: 36, alignItems: 'center', justifyContent: 'center' },
  natT: { color: '#ffffff', fontFamily: FONT.numHeavy, fontSize: 13.5, lineHeight: 18 },
  reset: { borderRadius: 19, borderWidth: isDark ? 1.2 : 0, borderColor: '#ff7d98', paddingVertical: 11, paddingHorizontal: 14, alignItems: 'center', gap: 2 },
  resetTop: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  resetT: { color: '#ffffff', fontSize: 17, lineHeight: 27, fontWeight: '800', textAlign: 'center' },
  resetS: { color: '#ffe9ed', fontSize: 12.5, lineHeight: 20, fontWeight: '600', textAlign: 'center', alignSelf: 'stretch' },
  loading: { alignItems: 'center', gap: 10, paddingVertical: 40 },
  loadingTxt: { color: K.sub, fontSize: 13, lineHeight: 21 },
  row: { paddingVertical: 11, gap: 10 },
  rowLine: { borderTopWidth: 1, borderTopColor: K.div },
  rowTop: { flexDirection: 'row-reverse', alignItems: 'center', gap: 11 },
  rowTitle: { color: K.text, fontSize: 14.5, lineHeight: 23, fontWeight: '800', textAlign: 'right' },
  rowSub: { color: K.sub, fontSize: 12.5, lineHeight: 20, textAlign: 'right' },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  badgeTxt: { fontSize: 12, lineHeight: 19, fontWeight: '800' },
  seg: { flexDirection: 'row-reverse', backgroundColor: K.inner, borderRadius: 16, padding: 4, gap: 4 },
  segBtn: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 12, borderWidth: 1.5, borderColor: 'transparent' },
  segOn: { backgroundColor: isDark ? '#3a1690' : '#ffffff', borderColor: K.pickLine },
  segTxt: { color: K.sub, fontSize: 14.5, lineHeight: 23, fontWeight: '800' },
  segTxtOn: { color: K.text },
  segSub: { color: K.muted, fontSize: 11.5, lineHeight: 18, fontWeight: '700' },
  maps: { backgroundColor: K.inner, borderRadius: 14, padding: 10, gap: 4 },
  mapsTitle: { color: K.violet, fontSize: 12, lineHeight: 19, fontWeight: '800', textAlign: 'right' },
  mapsRow: { color: K.text, fontSize: 12.5, lineHeight: 20, textAlign: 'right' },
  linkBtn: { alignSelf: 'flex-end', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, backgroundColor: K.inner, borderWidth: 1, borderColor: K.innerLine },
  linkTxt: { color: K.violet, fontSize: 13, lineHeight: 21, fontWeight: '800' },
  chips: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, backgroundColor: K.inner, borderWidth: 1.2, borderColor: K.innerLine },
  chipOn: { backgroundColor: isDark ? '#7a2fe8' : '#1565f0', borderColor: isDark ? K.onLine : '#1565f0' },
  chipTxt: { color: K.text, fontSize: 13, lineHeight: 21, fontWeight: '800' },
  chipTxtOn: { color: '#ffffff' },
  rule: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, backgroundColor: K.inner, borderRadius: 16, padding: 11 },
  ruleDev: { color: K.text, fontSize: 14.5, lineHeight: 23, fontWeight: '800', textAlign: 'right' },
  ruleTime: { color: K.sub, fontSize: 12.5, lineHeight: 20, fontWeight: '700', textAlign: 'right' },
  ruleDel: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: isDark ? '#4a1428' : '#ffe4e8' },
  addBtn: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: K.innerLine },
  addTxt: { color: K.blue, fontSize: 14, lineHeight: 22, fontWeight: '800' },
  urlChip: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: isDark ? '#3a1024' : '#fff0f2', borderWidth: 1, borderColor: isDark ? '#a83a58' : '#ffc4ce' },
  urlTxt: { color: isDark ? '#ffc4ce' : '#9f1239', fontSize: 13, lineHeight: 21, fontWeight: '800', flexShrink: 1 },
  urlX: { color: K.red, fontSize: 12, fontWeight: '900' },
  urlRow: { flexDirection: 'row-reverse', gap: 8 },
  urlInput: { flex: 1, minWidth: 0, backgroundColor: K.inner, borderRadius: 14, borderWidth: 1.2, borderColor: K.innerLine, paddingHorizontal: 12, minHeight: 46, color: K.text, fontSize: 14.5, textAlign: 'left', writingDirection: 'ltr' },
  urlAdd: { paddingHorizontal: 18, borderRadius: 14, backgroundColor: isDark ? '#b82a4c' : '#d3283a', alignItems: 'center', justifyContent: 'center' },
  urlAddTxt: { color: '#ffffff', fontSize: 14, lineHeight: 22, fontWeight: '800' },
  label: { color: K.text, fontSize: 13.5, lineHeight: 21, fontWeight: '800', textAlign: 'right', marginTop: 10, marginBottom: 6 },
  dayChip: { minWidth: 58, alignItems: 'center', paddingVertical: 7, paddingHorizontal: 8, borderRadius: 12, backgroundColor: K.inner, borderWidth: 1.2, borderColor: K.innerLine },
  timeRow: { flexDirection: 'row-reverse', gap: 10 },
  timeBox: { flex: 1, backgroundColor: K.inner, borderRadius: 16, padding: 10, gap: 6, alignItems: 'center' },
  timeLbl: { color: K.sub, fontSize: 12, lineHeight: 19, fontWeight: '800' },
  stepper: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  stepBtn: { width: 34, height: 34, borderRadius: 11, backgroundColor: isDark ? '#17296a' : '#ffffff', borderWidth: 1, borderColor: K.innerLine, alignItems: 'center', justifyContent: 'center' },
  stepTxt: { color: K.violet, fontSize: 20, fontWeight: '900', lineHeight: 24 },
  timeVal: { color: K.text, fontSize: 16.5, lineHeight: 26, fontWeight: '800', minWidth: 60, textAlign: 'center' },
  saveBtn: { marginTop: 16, backgroundColor: isDark ? '#7a2fe8' : '#1565f0', borderRadius: 16, paddingVertical: 12, alignItems: 'center' },
  saveTxt: { color: '#ffffff', fontSize: 16, lineHeight: 25, fontWeight: '800' },
  err: { backgroundColor: isDark ? '#3a1024' : '#fff1f3', borderRadius: 14, padding: 12, borderWidth: 1, borderColor: isDark ? '#a83a58' : '#ffc4ce' },
  errTxt: { color: K.red, fontSize: 13.5, lineHeight: 21, textAlign: 'right' },
  backdrop: { flex: 1, backgroundColor: 'rgba(4,8,28,0.6)' },
  sheet: { backgroundColor: isDark ? '#07143c' : '#ffffff', borderTopLeftRadius: 26, borderTopRightRadius: 26, borderTopWidth: isDark ? 1.2 : 0, borderColor: '#4a5cc8', padding: 18, gap: 6 },
  grip: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: K.innerLine, marginBottom: 6 },
  sheetTitle: { color: K.text, fontSize: 18, lineHeight: 28, fontWeight: '800', textAlign: 'right' },
  sheetSub: { color: K.sub, fontSize: 13, lineHeight: 21, textAlign: 'right', marginBottom: 8 },
  devRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 6, borderRadius: 14 },
  devIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: K.inner, alignItems: 'center', justifyContent: 'center' },
  devName: { color: K.text, fontSize: 15, lineHeight: 24, fontWeight: '800', textAlign: 'right' },
  devIp: { color: K.sub, fontSize: 12.5, lineHeight: 19, textAlign: 'right' },
});
