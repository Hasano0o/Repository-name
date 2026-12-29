import { useCallback, useEffect, useRef, useState } from 'react';
import { ReactNode } from 'react';
import { Alert, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { View, Text, Pressable } from '../../src/i18n/rn';
import { useLocalSearchParams, useFocusEffect, router, Href } from 'expo-router';
import { SavedRouter, getRouter } from '../../src/store/routers';
import { withSession, routerWrite } from '../../src/store/sessions';
import { DeviceDetails, Usage, DataPlan, ConnectedDevice, Traffic, LabItem, SpeedLimit } from '../../src/drivers/types';
import { Chip, Chips, Glow, Head, Hint, K, MainBtn, PG, RouterStage, SoftBtn, WavePage } from '../../src/ui/PageKit';
import { SG } from '../../src/ui/SceneKit';
import { SigBars } from '../../src/ui/LockDeck';
import { ltr } from '../../src/ui/deck';
import { Skeleton } from '../../src/ui/States';
import { FONT } from '../../src/ui/fonts';
import { UsageRing } from '../../src/ui/UsageRing';
import { DeviceRow, DevIcon } from '../../src/ui/DeviceRow';
import { DeviceNameSheet } from '../../src/ui/DeviceNameSheet';
import { NamesBackupCard } from '../../src/ui/NamesBackupCard';
import { SpeedLimitSheet } from '../../src/ui/SpeedLimitSheet';
import { useDevNicks } from '../../src/store/devNames';
import { shownName } from '../../src/utils/devNames';
import { DeviceUsageCard } from '../../src/ui/DeviceUsageCard';
import { UsageDaysCard } from '../../src/ui/UsageDaysCard';
import { ManualPlanCard } from '../../src/ui/ManualPlanCard';
import { MaxUsersCard } from '../../src/ui/MaxUsersCard';
import { UsageTableCard } from '../../src/ui/UsageTableCard';
import { recordUsage } from '../../src/store/usageLog';
import { Icon } from '../../src/ui/Icon';
import { isDark } from '../../src/ui/theme';
import { fmtBytes } from '../../src/utils/format';

import { sheet } from '../../src/i18n';
import { reportError } from '../../src/services/errors';
/** خانة معلومة: أيقونة يمين، والاسم فوق القيمة */
function Info({ label, value, icon }: { label: string; value?: string; icon: ReactNode }) {
  const latin = !/[؀-ۿ]/.test(value ?? '');
  return (
    <View style={[s.info, { flex: 1 }]}>
      {icon}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.infoL} numberOfLines={1}>{label}</Text>
        <Text style={[s.infoV, latin && { fontFamily: FONT.numSemi }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{value ? (latin ? ltr(value) : value) : '—'}</Text>
      </View>
    </View>
  );
}
const IC = isDark ? { a: '#a06bff', b: '#38b6ff' } : { a: '#5a35d8', b: '#2f45c8' };
const LIMITS = [0, 100, 200, 300, 500, 1000];

export default function DeviceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [info, setInfo] = useState<SavedRouter | null>(null);
  const [details, setDetails] = useState<DeviceDetails | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [usageTick, setUsageTick] = useState(0);
  const [traffic, setTraffic] = useState<Traffic | null>(null);
  const [plan, setPlan] = useState<DataPlan | null>(null);
  const [devices, setDevices] = useState<ConnectedDevice[]>([]);
  const [blocked, setBlocked] = useState<ConnectedDevice[]>([]);
  const [editDev, setEditDev] = useState<ConnectedDevice | null>(null);
  /** تحديد السرعة بالميجا (راوتر يدعمها) — cur = الحد الحالي */
  const [limitDev, setLimitDev] = useState<{ d: ConnectedDevice; cur: SpeedLimit } | null>(null);
  const { width } = useWindowDimensions();
  const nicks = useDevNicks();
  // ok = قرينا القائمة · none = درايفر راوترك ما يقرا الأجهزة للحين · fail = حاولنا وما قدرنا — ما نعرض «0» إلا لو قرينا فعلاً
  const [devState, setDevState] = useState<'ok' | 'none' | 'fail'>('ok');
  const [devErr, setDevErr] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [canPlan, setCanPlan] = useState(false);
  const [canBlock, setCanBlock] = useState(false);
  const [canName, setCanName] = useState(false);
  const alive = useRef(true);
  const [error, setError] = useState('');
  const [readAt, setReadAt] = useState(0);
  /** بطاقة الحجب: قائمة اختيار جهاز، أو المحظورة */
  const [blockView, setBlockView] = useState<'' | 'pick' | 'list'>('');

  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const load = useCallback(async (r: SavedRouter) => {
    const [d, u, p, dev, blk] = await withSession(r, async drv => Promise.all([
      drv.getDeviceDetails ? drv.getDeviceDetails().catch(() => null) : Promise.resolve(null),
      drv.getUsage ? drv.getUsage().catch(() => null) : Promise.resolve(null),
      drv.getDataPlan ? drv.getDataPlan().catch(() => null) : Promise.resolve(null),
      drv.getDevices ? drv.getDevices().catch(e => { setDevErr(String(e?.message ?? e).slice(0, 120)); reportError('devices', e, r); return null; }) : Promise.resolve(undefined),
      drv.getBlockedDevices ? drv.getBlockedDevices().catch(() => [] as ConnectedDevice[]) : Promise.resolve([] as ConnectedDevice[]),
    ])) as [DeviceDetails | null, Usage | null, DataPlan | null, ConnectedDevice[] | null | undefined, ConnectedDevice[]];
    if (!alive.current) return;
    if (u) setReadAt(Date.now());
    setDetails(d); setUsage(u); setPlan(p); setDevices(dev ?? []); setBlocked(blk);
    recordUsage(r.id, u).then(l => { if (l && alive.current) setUsageTick(t => t + 1); });
    setDevState(dev === undefined ? 'none' : dev === null ? 'fail' : 'ok');
    const caps = await withSession(r, async drv => ({
      plan: typeof drv.setDataPlan === 'function',
      block: typeof drv.blockDevice === 'function',
      name: drv.renameDevice && drv.canRenameDevice ? await drv.canRenameDevice().catch(() => false) : false,
    }));
    if (!alive.current) return;
    setCanPlan(caps.plan); setCanBlock(caps.block); setCanName(caps.name);
  }, []);

  useFocusEffect(useCallback(() => {
    let alive = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    (async () => {
      const r = await getRouter(id);
      if (!alive) return;
      if (!r) { setError('الراوتر غير موجود'); setLoading(false); return; }
      setInfo(r);
      try { await load(r); } catch (e: any) { setError(e?.message ?? String(e)); }
      if (alive) setLoading(false);
      // السرعة واستهلاك هالاتصال — تتحدّث كل ٣ ثواني والشاشة مفتوحة
      const tick = async () => {
        const t = await withSession(r, async d => (d.getTraffic ? d.getTraffic().catch(() => null) : null)).catch(() => null);
        if (alive) setTraffic(t);
      };
      await tick();
      if (alive) timer = setInterval(tick, 3000);
    })();
    return () => { alive = false; if (timer) clearInterval(timer); };
  }, [id, load]));

  const setLimit = async (gb: number) => {
    if (!info) return;
    setBusy(true);
    try {
      await withSession(info, d => d.setDataPlan!({
        startDay: plan?.startDay ?? 1,
        limitBytes: gb * 1e9,
        monthThreshold: plan?.monthThreshold ?? 90,
      }), false);
      await load(info);
    } catch (e: any) { setError(e?.message ?? String(e)); }
    finally { setBusy(false); }
  };

  /** الاسم انحفظ في الجوال خلاص — هنا نكتبه في الراوتر، ولو رفض نقول له وين انحفظ */
  const nameOnRouter = async (d: ConnectedDevice, name: string) => {
    if (!info) return;
    try {
      await routerWrite(info, drv => drv.renameDevice!(d.mac, name), { label: 'اسم الجهاز' });
      if (alive.current) setDevices(l => l.map(x => (x.mac === d.mac ? { ...x, name, hostName: x.hostName ?? x.name } : x)));
    } catch (e: any) {
      reportError('rename-device', e, info);
      Alert.alert('الاسم ما انتقل للراوتر', `${e?.message ?? String(e)}\n\nالاسم اللي كتبته باقي في جوالك.`);
    }
  };

  const toggleBlock = (d: ConnectedDevice, block: boolean) => {
    if (!info) return;
    Alert.alert(block ? 'حظر الجهاز' : 'إلغاء الحظر', shownName(nicks, d), [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: block ? 'احظر' : 'ألغِ الحظر',
        style: block ? 'destructive' : 'default',
        onPress: async () => {
          setBusy(true);
          try {
            const on = await withSession(info, async drv => {
              await drv.blockDevice!(d.mac, block, d.name);
              return block && drv.blockCheck ? drv.blockCheck([d.mac]).catch(() => []) : [];
            }, false);
            if (on.length) Alert.alert('النت لسا شغال عنده', on[0].why);
            setError('');
            await load(info);
          } catch (e: any) {
            // الخطأ فوق الصفحة وزر الحظر تحتها ← العضو ما يشوفه (٢٨ ديسمبر)
            const m = e?.message ?? String(e);
            setError(m); reportError(block ? 'block' : 'unblock', e, info);
            Alert.alert(block ? 'ما تم الحظر' : 'ما انفك الحظر', m);
          }
          finally { setBusy(false); }
        },
      },
    ]);
  };

  /**
   * «أولوية السرعة» لكل جهاز (اقتراح عضو ٢٩ نوفمبر — تحديد السرعة): من «مزايا تجريبية» نفسها (ZTE SET_WIFI_SPEED — من كود صفحة الراوتر).
   * راوتر صفحته ما فيها الميزة ← نقول له بصراحة. ما فيه تحديد ميغابت — ZTE يعطي أولوية عالية/عادي/منخفضة بس.
   */
  const speedPick = async (d: ConnectedDevice) => {
    if (!info) return;
    const mac = d.mac.toUpperCase();
    // راوتر صفحته تحدد السرعة بالميجا (TP-Link الواجهة الجديدة) ← ورقة الحدود بدل الأولوية
    const lim = await withSession(info, async drv => (drv.getSpeedLimit ? { cur: await drv.getSpeedLimit(d.mac) } : null)).catch(() => null);
    if (lim?.cur) { setLimitDev({ d, cur: lim.cur }); return; }
    let labs: LabItem[] = [];
    try { labs = await withSession(info, async drv => (drv.getLabs ? drv.getLabs() : [])); } catch {}
    if (!labs.some(x => x.id === 'speed-on')) {
      Alert.alert('أولوية السرعة', 'راوترك ما يسمح بتحديد سرعة الأجهزة — صفحته نفسها ما فيها هالميزة.');
      return;
    }
    const cur = labs.find(x => x.id === 'speed:' + mac)?.value ?? 'normal';
    const mark = (v: string, t: string) => (cur === v ? '✓ ' : '') + t;
    const apply = async (v: string) => {
      setBusy(true);
      try {
        await routerWrite(info, drv => drv.runLab!('speed:' + mac, v), { label: 'أولوية السرعة' });
        Alert.alert('✓', v === 'high' ? 'صار له أولوية عالية — ياخذ السرعة قبل الباقي' : v === 'low' ? 'صار أولويته منخفضة — ياخذ اللي يتبقى' : 'رجع عادي');
      } catch (e: any) {
        reportError('lab-speed:' + mac, e, info);
        Alert.alert('ما قدرنا', e?.message ?? String(e));
      } finally { setBusy(false); }
    };
    Alert.alert('أولوية السرعة', `${shownName(nicks, d) || mac}\n\nالأولوية العالية تخلي الجهاز ياخذ السرعة قبل الباقي (مثل جوال اللعب)، والمنخفضة ياخذ اللي يتبقى.`, [
      { text: mark('high', 'أولوية عالية'), onPress: () => apply('high') },
      { text: mark('normal', 'عادي'), onPress: () => apply('normal') },
      { text: mark('low', 'منخفضة'), onPress: () => apply('low') },
      { text: 'إلغاء', style: 'cancel' },
    ]);
  };

  const applyLimit = async (l: SpeedLimit) => {
    if (!info || !limitDev) return;
    const d = limitDev.d;
    setBusy(true);
    try {
      await routerWrite(info, drv => drv.setSpeedLimit!(d.mac, l), { label: 'تحديد السرعة' });
      setLimitDev(null);
      Alert.alert('✓', l.downKbps || l.upKbps ? 'انحفظ حد السرعة في الراوتر' : 'انشال حد السرعة');
    } catch (e: any) {
      reportError('speed-limit', e, info);
      Alert.alert('ما قدرنا', e?.message ?? String(e));
    } finally { setBusy(false); }
  };

  const total = usage ? usage.downloadBytes + usage.uploadBytes : 0;
  const limit = plan?.limitBytes ?? 0;
  const pct = limit > 0 ? Math.min(100, Math.round((total / limit) * 100)) : 0;
  const pctColor = pct >= 90 ? K.red : pct >= 70 ? K.gold : K.green;
  const op = details?.operator || details?.simStatus;
  const at = readAt ? new Date(readAt) : null;
  const white = { color: '#fff', size: 19 };

  return (
    <WavePage title="الجهاز" navy>
      {!!error && <Hint center color={K.red}>{error}</Hint>}
      {loading && <><Skeleton h={210} radius={22} /><Skeleton h={230} radius={22} /><Skeleton h={160} radius={22} /></>}

      {!!details && (
        <Glow colors={isDark ? undefined : ['#1d3f9e', '#4a55c0', '#8a86e0']} edge={isDark ? undefined : ['#a9b8ff', '#5a78e0', '#c3b0ff']} style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}>
            <View style={{ flex: 1, minWidth: 0, gap: 8 }}>
              <Head line={false} color="#fff" icon={<Icon name="router" {...white} />} title="معلومات الجهاز" />
              <View style={s.infoRow}><Info label="الطراز" value={details.model} icon={<Icon name="layers" size={20} color={IC.a} />} /></View>
            </View>
            <RouterStage label={details.operator ?? ''} w={112} />
          </View>
          <View style={s.infoRow}>
            <Info label="الشركة" value={op} icon={<SigBars on={4} size={19} color={IC.b} />} />
            <Info label="عنوان IP" value={details.wanIp} icon={<SG n="nodes" size={20} color={IC.b} />} />
          </View>
          <View style={s.infoRow}><Info label="إصدار النظام" value={details.software} icon={<Icon name="settings" size={20} color={IC.a} />} /></View>
          <View style={s.infoRow}><Info label="DNS" value={details.dns} icon={<Icon name="globe" size={20} color={IC.b} />} /></View>
        </Glow>
      )}

      {!!usage && (
        <Glow>
          <Head icon={<Icon name="bands" {...white} stroke={3.4} />} title="استهلاك هذا الشهر" />
          <UsageRing download={usage.downloadBytes} upload={usage.uploadBytes} limit={limit} size={width < 370 ? 134 : 150} />
          {limit > 0
            ? <Text style={[s.left, { color: pctColor }]}>{`${ltr(pct + '%')} · المتبقي ${ltr(fmtBytes(Math.max(0, limit - total)))}`}</Text>
            : canPlan && <Hint center>حدد حجم باقتك عشان نحسب المتبقي</Hint>}
          {!!at && (
            <View style={s.at}>
              <Icon name="refresh" size={14} color={K.blue} stroke={2.4} />
              <Text style={s.atT}>{`آخر تحديث ${ltr(`${at.getHours()}:${String(at.getMinutes()).padStart(2, '0')}`)}`}</Text>
            </View>
          )}
          {canPlan && (
            <Chips>
              {LIMITS.map(gb => <Chip key={gb} tone="violet" basis="30%" label={gb === 0 ? 'بدون' : gb === 1000 ? '1TB' : gb + 'GB'} on={limit === gb * 1e9} disabled={busy} onPress={() => setLimit(gb)} />)}
            </Chips>
          )}
        </Glow>
      )}

      <UsageTableCard traffic={traffic} usage={usage} />

      {!!usage && !!info && <ManualPlanCard routerId={info.id} refresh={usageTick} />}
      {!!usage && !!info && <UsageDaysCard routerId={info.id} refresh={usageTick} month={total} />}

      {!loading && (
        <Glow style={{ gap: 7 }}>
          <Head icon={<SG n="people" {...white} />} title={devState === 'ok' ? `الأجهزة المتصلة (${devices.length})` : 'الأجهزة المتصلة'} />
          {devState === 'none' && <Hint center>قائمة الأجهزة لسا ما انضافت لراوترك — نضيفها قريب</Hint>}
          {devState === 'fail' && <Hint center>ما قدرنا نقرا الأجهزة من الراوتر — جرّب بعد شوي{devErr ? `\n(${devErr})` : ''}</Hint>}
          {devState === 'ok' && devices.length === 0 && <Hint center>ما فيه أجهزة متصلة</Hint>}
          {devices.map(d => (
            <DeviceRow key={d.mac} device={d} onBlock={() => toggleBlock(d, true)} onLimit={() => speedPick(d)} onEdit={() => setEditDev(d)} blockable={canBlock} />
          ))}
          {devices.length > 0 && <Hint center>{canBlock ? 'اضغط أي جهاز: سمّه، أعطه أولوية السرعة، أو احظره' : 'اضغط أي جهاز: سمّه أو أعطه أولوية السرعة'}</Hint>}
          <DeviceNameSheet device={editDev} onClose={() => setEditDev(null)} onRouter={canName ? nameOnRouter : undefined} />
          {limitDev && <SpeedLimitSheet name={shownName(nicks, limitDev.d) || limitDev.d.mac} cur={limitDev.cur} busy={busy} onSave={applyLimit} onClose={() => setLimitDev(null)} />}
        </Glow>
      )}

      {!loading && !!info && (canBlock || blocked.length > 0) && (
        <Glow>
          <Head icon={<PG n="shield" {...white} />} title="قائمة الحجب والقيود" />
          <Hint>احجب جهاز عن شبكتك، أو احجب تطبيقات معيّنة من صفحة العائلة.</Hint>
          <MainBtn text="حظر جهاز جديد" icon={<Icon name="plus" size={20} color="#fff" stroke={2.8} />} off={!canBlock || devices.length === 0} busy={busy} onPress={() => setBlockView(v => (v === 'pick' ? '' : 'pick'))} />
          {blockView === 'pick' && devices.map(d => (
            <Pressable key={d.mac} disabled={busy} onPress={() => toggleBlock(d, true)} accessibilityRole="button" accessibilityLabel={`حظر ${shownName(nicks, d, 'جهاز')}`} style={({ pressed }) => [s.blk, pressed && { opacity: 0.6 }]}>
              <DevIcon name={d.name} />
              <Text style={s.blkT} numberOfLines={1}>{shownName(nicks, d, 'جهاز غير معروف')}</Text>
              <PG n="block" size={19} color={K.red} />
            </Pressable>
          ))}
          <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
            <SoftBtn text={`المحظورة (${blocked.length})`} icon={<PG n="block" size={18} color={K.blue} />} onPress={() => setBlockView(v => (v === 'list' ? '' : 'list'))} />
            <SoftBtn text="حجب التطبيقات" icon={<Icon name="grid" size={18} color={K.violet} />} onPress={() => router.push(`/family/${info.id}` as Href)} />
          </View>
          {blockView === 'list' && blocked.length === 0 && <Hint center>ما فيه أجهزة محظورة</Hint>}
          {blockView === 'list' && blocked.map(b => (
            <View key={b.mac} style={s.blk}>
              <Icon name="lock" size={18} color={K.red} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.blkT} numberOfLines={1}>{shownName(nicks, b, 'جهاز')}</Text>
                <Text style={s.blkS}>{ltr(b.mac)}</Text>
              </View>
              <SoftBtn flex={false} text="إلغاء الحظر" color={K.red} off={busy} onPress={() => toggleBlock(b, false)} />
            </View>
          ))}
        </Glow>
      )}

      {!loading && <NamesBackupCard devices={devices} />}
      {info && <MaxUsersCard r={info} />}
      {info && <DeviceUsageCard r={info} />}
    </WavePage>
  );
}

const s = sheet({
  infoRow: { flexDirection: 'row-reverse', gap: 8 },
  info: { minWidth: 0, flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderRadius: 13, borderWidth: 1.2, borderColor: isDark ? '#2f4a9c' : '#ffffff', backgroundColor: isDark ? '#0b1a46' : '#eef0ff', paddingHorizontal: 10, paddingVertical: 5 },
  infoL: { color: K.sub, fontSize: 11, lineHeight: 17, fontWeight: '600', textAlign: 'right' },
  infoV: { color: K.text, fontSize: 13.5, lineHeight: 20, fontWeight: '800', textAlign: 'right' },
  left: { fontSize: 13.5, lineHeight: 21, fontWeight: '800', textAlign: 'center' },
  at: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 5, marginTop: -4 },
  atT: { color: K.sub, fontSize: 11.5, lineHeight: 18, fontWeight: '600' },
  blk: { flexDirection: 'row-reverse', alignItems: 'center', gap: 9, minHeight: 46, borderRadius: 14, borderWidth: 1.2, borderColor: K.innerLine, backgroundColor: K.inner, paddingHorizontal: 11, paddingVertical: 6 },
  blkT: { flex: 1, minWidth: 0, color: K.text, fontSize: 14, lineHeight: 21, fontWeight: '800', textAlign: 'right' },
  blkS: { color: K.sub, fontSize: 11, lineHeight: 16, textAlign: 'right' },
});
