import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, } from 'react-native';
import { ScrollView, View, Text, Pressable } from '../../src/i18n/rn';
import { useLocalSearchParams, useFocusEffect } from 'expo-router';
import { SavedRouter, getRouter } from '../../src/store/routers';
import { withSession, routerWrite } from '../../src/store/sessions';
import { DeviceDetails, Usage, DataPlan, ConnectedDevice, Traffic, LabItem, SpeedLimit } from '../../src/drivers/types';
import { GlassCard } from '../../src/ui/GlassCard';
import { UsageRing } from '../../src/ui/UsageRing';
import { DeviceRow } from '../../src/ui/DeviceRow';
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
import { C } from '../../src/ui/theme';
import { fmtBytes } from '../../src/utils/format';

import { sheet } from '../../src/i18n';
import { reportError } from '../../src/services/errors';
function Pill({ label, value, wide }: { label: string; value?: string; wide?: boolean }) {
  return (
    <View style={[s.pill, wide && { flexBasis: '100%' }]}>
      <Text style={s.pillLabel}>{label}</Text>
      <Text style={s.pillValue} numberOfLines={1}>{value || '—'}</Text>
    </View>
  );
}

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
  const nicks = useDevNicks();
  // ok = قرينا القائمة · none = درايفر راوترك ما يقرا الأجهزة للحين · fail = حاولنا وما قدرنا — ما نعرض «0» إلا لو قرينا فعلاً
  const [devState, setDevState] = useState<'ok' | 'none' | 'fail'>('ok');
  const [devErr, setDevErr] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [canPlan, setCanPlan] = useState(false);
  const [canBlock, setCanBlock] = useState(false);
  const alive = useRef(true);
  const [error, setError] = useState('');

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
    setDetails(d); setUsage(u); setPlan(p); setDevices(dev ?? []); setBlocked(blk);
    recordUsage(r.id, u).then(l => { if (l && alive.current) setUsageTick(t => t + 1); });
    setDevState(dev === undefined ? 'none' : dev === null ? 'fail' : 'ok');
    const caps = await withSession(r, async drv => ({
      plan: typeof drv.setDataPlan === 'function',
      block: typeof drv.blockDevice === 'function',
    }));
    if (!alive.current) return;
    setCanPlan(caps.plan); setCanBlock(caps.block);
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
            await withSession(info, drv => drv.blockDevice!(d.mac, block, d.name), false);
            await load(info);
          } catch (e: any) { setError(e?.message ?? String(e)); }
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

  if (loading) return <View style={s.center}><ActivityIndicator color={C.blue} /></View>;

  const total = usage ? usage.downloadBytes + usage.uploadBytes : 0;
  const limit = plan?.limitBytes ?? 0;
  const pct = limit > 0 ? Math.min(100, Math.round((total / limit) * 100)) : 0;
  const barColor = pct >= 90 ? C.red : pct >= 70 ? C.gold : C.green;

  return (
    <ScrollView style={s.wrap} contentContainerStyle={s.page}>
      {!!error && <Text style={s.err}>{error}</Text>}

      {!!details && (
        <GlassCard title="معلومات الجهاز" icon="📟" tint={C.blueSoft} collapsible={false}>
          <View style={s.pills}>
            <Pill label="الموديل" value={details.model} />
            <Pill label="المشغّل" value={details.operator || details.simStatus} />
            <Pill label="الإصدار" value={details.software} wide />
            <Pill label="IP الخارجي" value={details.wanIp} />
            <Pill label="DNS" value={details.dns} />
          </View>
        </GlassCard>
      )}

      {!!usage && (
        <GlassCard title="استهلاك هذا الشهر" icon="📊" tint={C.greenSoft} collapsible={false}>
          <UsageRing download={usage.downloadBytes} upload={usage.uploadBytes} size={150} />
          {limit > 0 ? (
            <View style={{ gap: 6, marginTop: 8 }}>
              <View style={s.planHead}>
                <Text style={[s.planPct, { color: barColor }]}>{pct}%</Text>
                <Text style={s.planTitle}>من باقة {fmtBytes(limit)}</Text>
              </View>
              <View style={s.barBg}>
                <View style={[s.bar, { width: `${pct}%` as const, backgroundColor: barColor }]} />
              </View>
              <Text style={s.hint}>المتبقي {fmtBytes(Math.max(0, limit - total))}</Text>
            </View>
          ) : (
            <Text style={s.hint}>حدد حجم باقتك عشان نحسب المتبقي</Text>
          )}
          {canPlan && <View style={s.planRow}>
            {[0, 100, 200, 500, 1000].map(gb => (
              <Pressable
                key={gb}
                style={[s.planChip, limit === gb * 1e9 && s.planChipOn]}
                disabled={busy}
                onPress={() => setLimit(gb)}
              >
                <Text style={[s.planChipTxt, limit === gb * 1e9 && { color: C.onAccent }]}>
                  {gb === 0 ? 'بدون' : gb + 'GB'}
                </Text>
              </Pressable>
            ))}
          </View>}
        </GlassCard>
      )}

      <UsageTableCard traffic={traffic} usage={usage} />

      {!!usage && !!info && <ManualPlanCard routerId={info.id} refresh={usageTick} />}
      {!!usage && !!info && <UsageDaysCard routerId={info.id} refresh={usageTick} />}

      <GlassCard
        title={devState === 'ok' ? `الأجهزة المتصلة (${devices.length})` : 'الأجهزة المتصلة'}
       
        icon="🔗"
        tint={C.violetSoft}
        collapsible={false}
      >
        {devState === 'none' && <Text style={s.hint}>قائمة الأجهزة لسا ما انضافت لراوترك — نضيفها قريب</Text>}
        {devState === 'fail' && <Text style={s.hint}>ما قدرنا نقرا الأجهزة من الراوتر — جرّب بعد شوي{devErr ? `\n(${devErr})` : ''}</Text>}
        {devState === 'ok' && devices.length === 0 && <Text style={s.hint}>ما فيه أجهزة متصلة</Text>}
        {devices.map(d => (
          <DeviceRow key={d.mac} device={d} onBlock={() => canBlock ? toggleBlock(d, true) : Alert.alert('غير مدعوم', 'راوترك ما يدعم حظر الأجهزة')} onLimit={() => speedPick(d)} onEdit={() => setEditDev(d)} blockable={canBlock} />
        ))}
        {devices.length > 0 && <Text style={s.hint}>اضغط أي جهاز تغيّر اسمه وأيقونته · اسحبه لأولوية السرعة</Text>}
        <DeviceNameSheet device={editDev} onClose={() => setEditDev(null)} />
        {limitDev && <SpeedLimitSheet name={shownName(nicks, limitDev.d) || limitDev.d.mac} cur={limitDev.cur} busy={busy} onSave={applyLimit} onClose={() => setLimitDev(null)} />}

        {blocked.length > 0 && (
          <View style={s.blockedWrap}>
            <Text style={s.blockedTitle}>المحظورة ({blocked.length})</Text>
            {blocked.map(b => (
              <View key={b.mac} style={s.blockedRow}>
                <Pressable style={s.unblock} disabled={busy} onPress={() => toggleBlock(b, false)}>
                  <Text style={s.unblockTxt}>إلغاء الحظر</Text>
                </Pressable>
                <View style={{ flex: 1 }}>
                  <Text style={s.blockedName} numberOfLines={1}>{shownName(nicks, b, 'جهاز')}</Text>
                  <Text style={s.blockedMac}>{b.mac}</Text>
                </View>
                <Icon name="lock" size={16} color={C.red} />
              </View>
            ))}
          </View>
        )}
      </GlassCard>
      <NamesBackupCard devices={devices} />
      {info && <MaxUsersCard r={info} />}
      {info && <DeviceUsageCard r={info} />}
    </ScrollView>
  );
}

const s = sheet({
  wrap: { flex: 1, backgroundColor: C.bg },
  page: { padding: 13, gap: 10, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg },
  pills: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 },
  pill: {
    flexBasis: '47%', flexGrow: 1, backgroundColor: C.rowBg, borderRadius: 13,
    borderWidth: 1.5, borderColor: C.cardBorder, paddingHorizontal: 11, paddingVertical: 9, gap: 3,
  },
  pillLabel: { color: C.muted, fontSize: 10, textAlign: 'right' },
  pillValue: { color: C.text, fontSize: 12.5, fontWeight: '700', textAlign: 'right' },
  planHead: { flexDirection: 'row-reverse', alignItems: 'baseline', gap: 8 },
  planPct: { fontSize: 18, fontWeight: '900' },
  planTitle: { color: C.sub, fontSize: 12.5 },
  barBg: { height: 7, borderRadius: 999, backgroundColor: C.track, overflow: 'hidden' },
  bar: { height: 7, borderRadius: 999 },
  planRow: { flexDirection: 'row-reverse', gap: 6, marginTop: 10, flexWrap: 'wrap' },
  planChip: {
    backgroundColor: C.rowBg, borderRadius: 14, borderWidth: 1.5, borderColor: C.cardBorder,
    paddingHorizontal: 11, paddingVertical: 6,
  },
  planChipOn: { backgroundColor: C.blue, borderColor: C.blue },
  planChipTxt: { color: C.sub, fontSize: 11.5, fontWeight: '700' },
  hint: { color: C.muted, fontSize: 11, textAlign: 'center', marginTop: 6 },
  blockedWrap: { marginTop: 12, gap: 8 },
  blockedTitle: { color: C.sub, fontSize: 12, fontWeight: '700', textAlign: 'right' },
  blockedRow: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 10,
    backgroundColor: C.rowBg, borderRadius: 13, padding: 10,
  },
  blockedName: { color: C.text, fontSize: 12.5, fontWeight: '700', textAlign: 'right' },
  blockedMac: { color: C.muted, fontSize: 10, textAlign: 'right' },
  unblock: { backgroundColor: C.redSoft, borderRadius: 14, paddingHorizontal: 11, paddingVertical: 6 },
  unblockTxt: { color: C.red, fontSize: 11.5, fontWeight: '800' },
  err: { color: C.red, fontSize: 13, textAlign: 'center' },
});
