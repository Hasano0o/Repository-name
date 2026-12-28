/**
 * العائلة — تصميم حسن ٢٨ ديسمبر ٢٠٢٦ (ليلي ونهاري): إيقاف الإنترنت (NetPauseCard) · حجب التطبيقات · الحجب المحفوظ.
 * المنطق utils/appBlockCore · الحفظ مع التأكد والإرجاع services/appBlock.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal } from 'react-native';
import { router, Href, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScrollView, View, Text, Pressable } from '../../src/i18n/rn';
import { sheet } from '../../src/i18n';
import type { ConnectedDevice, RouterExtras } from '../../src/drivers/types';
import { getRouter, SavedRouter } from '../../src/store/routers';
import { withSession } from '../../src/store/sessions';
import { useDevNicks } from '../../src/store/devNames';
import { shownName } from '../../src/utils/devNames';
import { saveAppBlocks, turnOnFilter } from '../../src/services/appBlock';
import { reportError } from '../../src/services/errors';
import { APPS, appState, applyApps, blockedApps, blockedMacs, clearScope, Scope, UrlBlock } from '../../src/utils/appBlockCore';
import { NetPauseCard } from '../../src/ui/NetPauseCard';
import { haptic } from '../../src/utils/haptic';
import { Icon, IconName } from '../../src/ui/Icon';
import { fitW, FONT } from '../../src/ui/fonts';
import { C, isDark } from '../../src/ui/theme';
import { Panel } from '../../src/ui/LockDeck';
import { CardHead, devGlyph, FK as K, SceneBtn, ScenePage, SG, Toggle, VIOLET } from '../../src/ui/SceneKit';

const up = (m: string) => m.toUpperCase();

export default function Family() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const nicks = useDevNicks();
  const [info, setInfo] = useState<SavedRouter | null>(null);
  const [ex, setEx] = useState<RouterExtras | null>(null);
  const [list, setList] = useState<UrlBlock[] | null>(null);
  /** الراوتر يحظر جهاز كامل ← بطاقة «إيقاف النت» */
  const [canPause, setCanPause] = useState(false);
  const [devs, setDevs] = useState<ConnectedDevice[]>([]);
  /** null = ما اختار للحين */
  const [scope, setScope] = useState<Scope | null>(null);
  const [draft, setDraft] = useState<Record<string, boolean>>({});
  const [pick, setPick] = useState(false);
  /** «الحجب المحفوظ» مقفول من البداية — قائمته طويلة (طلب حسن ٢٨ ديسمبر) */
  const [savedOpen, setSavedOpen] = useState(false);
  const [busy, setBusy] = useState<'' | 'load' | 'save'>('load');
  const [err, setErr] = useState('');
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const load = useCallback(async () => {
    setBusy('load'); setErr('');
    try {
      const r = await getRouter(id);
      if (!r) throw new Error('الراوتر غير موجود');
      const [can, e, d, pause] = await withSession(r, async drv => [
        !!drv.setUrlBlocks,
        // بدون حجب تطبيقات: فشل الإضافات ما يمنع «إيقاف النت»
        drv.getExtras ? await drv.getExtras().catch(x => { if (drv.setUrlBlocks || !drv.blockDevice) throw x; return null; }) : null,
        drv.getDevices ? await drv.getDevices().catch(() => null) : null,
        !!drv.blockDevice && !!drv.getDevices,
      ] as const);
      if (!alive.current) return;
      setInfo(r); setEx(e); setCanPause(pause);
      setList(can ? e?.urlBlocks ?? null : null);
      if (d) setDevs(d);
      // راوتر ما يحجب لجهاز لحاله ← كل الأجهزة
      if (e?.urlBlocks && !e.urlBlockPerDevice) setScope('');
    } catch (e: any) {
      if (alive.current) setErr(e?.message ?? String(e));
    } finally { if (alive.current) setBusy(''); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const reloadDevs = useCallback(async () => {
    const r = await getRouter(id);
    const d = r ? await withSession(r, async drv => (drv.getDevices ? drv.getDevices() : null)).catch(() => null) : null;
    if (d && alive.current) setDevs(d);
  }, [id]);

  const perDev = !!ex?.urlBlockPerDevice;
  const nameOf = (mac: string) => {
    const d = devs.find(x => up(x.mac) === up(mac));
    return shownName(nicks, { mac, name: d?.name, ip: d?.ip });
  };
  const changed = Object.keys(draft).length > 0;

  const run = async (make: (cur: UrlBlock[], e: RouterExtras) => UrlBlock[], okMsg: string) => {
    if (!info || busy) return;
    setBusy('save');
    try {
      const got = await saveAppBlocks(info, make);
      if (!alive.current) return;
      setList(got); setDraft({});
      haptic.success();
      Alert.alert('✓ تم', okMsg);
    } catch (e: any) {
      reportError('family', e, info);
      if (!alive.current) return;
      Alert.alert('ما تغيّر الحجب', e?.message ?? String(e));
      await load();
    } finally { if (alive.current) setBusy(''); }
  };

  const save = () => {
    if (scope === null) { Alert.alert('اختر الجهاز', 'اختر الجهاز اللي تبي تحجب عليه التطبيقات.'); return; }
    const go = () => run((cur, e) => applyApps(cur, draft, scope, e.urlBlockMax, e.urlBlockNoDash),
      'انحفظ في الراوتر. لو التطبيق لسا يفتح: افصل الجهاز عن الواي فاي ورجّعه.');
    if (!scope && Object.values(draft).some(Boolean)) {
      Alert.alert('حجب على كل الأجهزة؟', 'التطبيقات المختارة تنحجب على كل جهاز على واي فاي الراوتر، وجوالك معهم.', [
        { text: 'إلغاء', style: 'cancel' }, { text: 'احجب على الكل', style: 'destructive', onPress: go }]);
    } else go();
  };
  const turnOn = () => Alert.alert('تشغيل فلتر المواقع؟', 'يشتغل الفلتر وجدار الحماية في راوترك، وأي موقع محفوظ في قائمته ينحجب معه.', [
    { text: 'إلغاء', style: 'cancel' },
    { text: 'شغّل', onPress: async () => {
      if (!info || busy) return;
      setBusy('save');
      try { await turnOnFilter(info); haptic.success(); } catch (e: any) {
        reportError('family', e, info);
        Alert.alert('ما اشتغل الفلتر', e?.message ?? String(e));
      }
      if (alive.current) await load();
    } },
  ]);
  const remove = (sc: Scope) => Alert.alert('إزالة الحجب؟', sc ? nameOf(sc) : 'كل الأجهزة', [
    { text: 'إلغاء', style: 'cancel' },
    { text: 'أزل الحجب', onPress: () => run(cur => clearScope(cur, sc), 'انشال الحجب من الراوتر.') },
  ]);

  const rows: { key: string; sc: Scope; name: string; ip: string }[] = !list ? [] : [
    ...(!perDev || blockedApps(list, '').length ? [{ key: 'all', sc: '', name: 'كل الأجهزة', ip: '' }] : []),
    ...(perDev ? [...devs.map(d => up(d.mac)), ...blockedMacs(list).filter(m => !devs.some(d => up(d.mac) === m))]
      .map(m => ({ key: m, sc: m, name: nameOf(m), ip: devs.find(d => up(d.mac) === m)?.ip ?? 'غير متصل' })) : []),
  ];
  const held = rows.filter(r => blockedApps(list ?? [], r.sc).length > 0);
  // اللي عليها حجب أول
  const sorted = [...held, ...rows.filter(r => !held.includes(r))];
  const scopeName = scope === null ? 'اختر الجهاز' : scope === '' ? 'كل الأجهزة' : nameOf(scope);

  return (
    <>
      <ScenePage art="family" title="العائلة" sub="وقت آمن وحجب التطبيقات" icon={<SG n="people" size={25} color={VIOLET} w={2.1} />}>
        {!!err && <View style={s.err}><Text style={s.errT}>{err}</Text></View>}
        {info && canPause && <NetPauseCard info={info} devs={devs} nameOf={nameOf} onChange={reloadDevs} />}
        {!info && busy === 'load' ? <ActivityIndicator color={VIOLET} size="large" style={{ marginVertical: 80 }} /> : !list && canPause && !err ? (
          <Text style={s.only}>{ex?.urlFilterWhite ? 'فلتر المواقع في راوترك على «المسموح بس»، فما نقدر نحجب التطبيقات من هنا.' : 'راوترك ما يسمح بحجب تطبيقات معينة، بس تقدر توقف النت عن الجهاز كامل من فوق.'}</Text>
        ) : !list ? (
          <Panel style={{ gap: 9 }}>
            <Text style={s.none}>{err ? 'اتصل بواي فاي الراوتر وجرّب مرة ثانية.' : ex?.urlFilterWhite ? 'فلتر المواقع في راوترك على «المسموح بس». غيّره إلى الحظر من صفحة الراوتر، وبعدها ارجع هنا.' : 'راوترك ما يسمح بحجب التطبيقات من التطبيق. تقدر توقف النت عن الجهاز كامل من صفحة الأجهزة.'}</Text>
            <SceneBtn text={err ? 'جرّب مرة ثانية' : 'صفحة الأجهزة'} height={42} icon={<Icon name={err ? 'refresh' : 'phone'} size={18} color="#fff" stroke={2.3} />} busy={busy === 'load'}
              onPress={() => (err ? load() : router.push(`/device/${id}` as Href))} />
          </Panel>
        ) : (
          <>
            <Panel style={{ gap: 9 }}>
              <CardHead icon={<Icon name="layers" size={32} color={VIOLET} stroke={1.9} />} title="حجب التطبيقات"
                sub="الراوتر يمنع التطبيق على الواي فاي بس. بيانات الجوال والـ VPN تتخطى الحجب، والتطبيق المفتوح ممكن يكمّل لين يعيد الاتصال." />
              {ex?.urlFilterOff && <Text style={s.warn}>⚠️ فلتر المواقع أو جدار الحماية طافي في راوترك، فالحجب ما يشتغل.</Text>}
              {ex?.urlFilterOff && !ex.urlFilterCanOn && <Text style={s.desc}>شغّله من صفحة الراوتر ← الأمان ← جدار الحماية.</Text>}
              {ex?.urlFilterOff && ex.urlFilterCanOn && <SceneBtn text="شغّل الفلتر" height={40} icon={<Icon name="lock" size={17} color="#fff" stroke={2.3} />} busy={!!busy} onPress={turnOn} />}

              <View style={s.devRow}>
                <Pressable onPress={() => perDev && setPick(true)} disabled={!perDev || !!busy} accessibilityRole="button" accessibilityLabel="الجهاز المتصل" style={s.select}>
                  <SG n={scope ? devGlyph(scopeName) : 'laptop'} size={19} color={VIOLET} w={2} />
                  <Text style={[s.selectT, { flex: 1 }]} numberOfLines={1}>{scopeName}</Text>
                  {perDev && <View style={{ transform: [{ rotate: '90deg' }] }}><Icon name="chevron" size={14} color={K.text} stroke={3} /></View>}
                </Pressable>
                <Pressable onPress={load} disabled={!!busy} accessibilityRole="button" style={({ pressed }) => [s.refresh, (!!busy || pressed) && { opacity: 0.6 }]}>
                  <Icon name="refresh" size={17} color={isDark ? '#fff' : VIOLET} stroke={2.4} /><Text style={s.refreshT} numberOfLines={1}>تحديث القائمة</Text>
                </Pressable>
              </View>
              {!perDev && <Text style={s.desc}>راوترك يحجب على البيت كله، ما يقدر يخصص جهاز.</Text>}

              <View style={s.grid}>
                {APPS.map(a => {
                  const st = appState(list, a, scope ?? '');
                  const base = scope !== null && st !== 'off';
                  const on = draft[a.id] ?? base;
                  const locked = st === 'all';
                  return (
                    <View key={a.id} style={[s.app, on && s.appOn]}>
                      <View style={[s.ic, { backgroundColor: a.color }]}><Icon name={a.icon as IconName} size={16} color="#ffffff" stroke={2.3} /></View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={s.appT} numberOfLines={1} adjustsFontSizeToFit>{a.name}</Text>
                        {locked ? <Text style={s.appS} numberOfLines={1}>على الكل</Text> : a.weak ? <Text style={s.appS} numberOfLines={1}>حجب جزئي</Text> : null}
                      </View>
                      <Toggle on={on} disabled={!!busy || scope === null || locked} label={a.name}
                        onPress={() => setDraft(p => { const n = { ...p }; if (!on === base) delete n[a.id]; else n[a.id] = !on; return n; })} />
                    </View>
                  );
                })}
              </View>
              {scope === null && <Text style={s.desc}>اختر الجهاز أول عشان تشتغل المفاتيح.</Text>}
              <View style={!changed && { opacity: 0.75 }}>
                <SceneBtn text={busy === 'save' ? 'جاري الحفظ…' : scope === '' ? 'تطبيق الحظر على الكل' : 'تطبيق الحظر على الجهاز'} height={42} busy={!!busy || !changed} onPress={save}
                  colors={isDark ? ['#8a5cf0', '#5a2fc0', '#4a2aa8'] : ['#a98cf8', '#5a45f0', '#2a80f0']} icon={<Icon name="lock" size={19} color="#fff" stroke={2.2} />} />
              </View>
            </Panel>

            <Panel style={{ gap: 9 }}>
              <Pressable onPress={() => setSavedOpen(o => !o)} accessibilityRole="button" accessibilityState={{ expanded: savedOpen }} accessibilityLabel="الحجب المحفوظ" hitSlop={8}>
                <CardHead icon={<SG n="bookmark" size={25} color={VIOLET} w={2} />} title="الحجب المحفوظ"
                  sub={held.length ? held.map(r => r.name).join(' · ') : 'ما فيه حجب محفوظ'}
                  right={<View style={[s.arrow, { transform: [{ rotate: savedOpen ? '-90deg' : '90deg' }] }]}><Icon name="chevron" size={16} color={K.text} stroke={3} /></View>} />
              </Pressable>
              {savedOpen && <>
              <View style={[s.tr, s.thead]}>
                <Text style={[s.th, s.c1]}>الجهاز</Text><Text style={[s.th, s.c2]}>الحجب</Text><Text style={[s.th, s.c3]}>إزالة</Text>
              </View>
              {!rows.length && <Text style={s.none}>ما فيه أجهزة متصلة.</Text>}
              {sorted.map(r => {
                const apps = blockedApps(list, r.sc);
                return (
                  <View key={r.key} style={[s.tr, s.line]}>
                    <View style={[s.c1, { flexDirection: 'row-reverse', alignItems: 'center', gap: 7 }]}>
                      <SG n={r.sc ? devGlyph(r.name) : 'monitor'} size={17} color={VIOLET} w={2} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={s.td} numberOfLines={1}>{r.name}</Text>
                        {!!r.ip && r.ip !== r.name && <Text style={s.ip} numberOfLines={1}>{r.ip}</Text>}
                      </View>
                    </View>
                    <View style={[s.c2, s.names]}>
                      {apps.length ? apps.map(a => <Text key={a.id} style={[s.tag, { minWidth: fitW(a.name, 11) + 10, textAlign: 'center' }]}>{a.name}</Text>) : <Text style={[s.off, { flex: 1, textAlign: 'right' }]}>ما فيه</Text>}
                    </View>
                    <View style={[s.c3, { alignItems: 'center' }]}>
                      {apps.length ? (
                        <Pressable onPress={() => remove(r.sc)} disabled={!!busy} hitSlop={6} accessibilityRole="button" accessibilityLabel="إزالة الحجب" style={({ pressed }) => [s.del, pressed && { opacity: 0.6 }]}>
                          <Icon name="trash" size={18} color={K.poor} />
                        </Pressable>
                      ) : <Text style={s.off}>—</Text>}
                    </View>
                  </View>
                );
              })}
              </>}
            </Panel>
          </>
        )}
      </ScenePage>

      <Modal visible={pick} transparent animationType="slide" onRequestClose={() => setPick(false)}>
        <Pressable style={s.back} onPress={() => setPick(false)} />
        <ScrollView style={{ maxHeight: '65%', flexGrow: 0 }} contentContainerStyle={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
          {[{ mac: '', name: 'كل الأجهزة', ip: '' }, ...devs.map(d => ({ mac: up(d.mac), name: shownName(nicks, d), ip: d.ip ?? '' }))].map(d => {
            const on = scope === d.mac;
            return (
              <Pressable key={d.mac || 'all'} onPress={() => { setScope(d.mac); setDraft({}); setPick(false); }} accessibilityRole="button" accessibilityState={{ selected: on }} style={[s.opt, on && s.optOn]}>
                <Icon name={d.mac ? 'phone' : 'home'} size={18} color={VIOLET} />
                <Text style={s.optT} numberOfLines={1}>{d.name}</Text>
                {!!d.ip && d.ip !== d.name && <Text style={s.ip}>{d.ip}</Text>}
              </Pressable>
            );
          })}
        </ScrollView>
      </Modal>
    </>
  );
}

const s = sheet({
  err: { backgroundColor: '#7f1d1d', borderRadius: 14, padding: 12 },
  errT: { color: '#ffffff', fontSize: 13, fontWeight: '700', textAlign: 'center' },
  none: { color: K.sub, fontSize: 13.5, lineHeight: 22, textAlign: 'center', paddingVertical: 10 },
  only: { color: K.sub, fontSize: 13, lineHeight: 21, textAlign: 'center', paddingHorizontal: 14, paddingVertical: 6 },
  desc: { color: K.sub, fontSize: 12, lineHeight: 19, fontWeight: '600', textAlign: 'right' },
  warn: { color: '#7c2d12', backgroundColor: '#ffedd5', borderRadius: 12, overflow: 'hidden', padding: 10, fontSize: 12.5, lineHeight: 20, fontWeight: '700', textAlign: 'right' },
  devRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  select: { flex: 1.2, minWidth: 0, minHeight: 38, flexDirection: 'row-reverse', alignItems: 'center', gap: 8, backgroundColor: isDark ? '#16235e' : '#fbfcff', borderRadius: isDark ? 12 : 19, borderWidth: 1.2, borderColor: isDark ? '#2a3c80' : '#d3def5', paddingHorizontal: 11 },
  selectT: { color: K.text, fontSize: 13, lineHeight: 20, fontWeight: '800', textAlign: 'right', flexShrink: 1 },
  refresh: { flex: 1, minWidth: 0, minHeight: 38, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 7, backgroundColor: isDark ? '#2f1a80' : '#fbfcff', borderRadius: isDark ? 14 : 19, borderWidth: 1.2, borderColor: isDark ? '#5a3cc0' : '#d3def5', paddingHorizontal: 8 },
  refreshT: { color: isDark ? '#fff' : '#5a22d0', fontSize: 12.5, lineHeight: 19, fontWeight: '800', flexShrink: 1 },
  grid: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 },
  app: { flexBasis: '47%', flexGrow: 1, maxWidth: '49.5%', minWidth: 0, minHeight: 38, flexDirection: 'row-reverse', alignItems: 'center', gap: 6, backgroundColor: isDark ? '#0c184c' : '#fbfcff', borderRadius: 14, borderWidth: 1.2, borderColor: isDark ? '#2a3f88' : '#d3def5', paddingHorizontal: 8, paddingVertical: 3 },
  appOn: { borderColor: K.onLine },
  ic: { width: 30, height: 26, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  appT: { color: K.text, fontSize: 12.5, lineHeight: 19, fontWeight: '800', textAlign: 'right' },
  appS: { color: K.sub, fontSize: 10, textAlign: 'right' },
  tr: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  line: { borderTopWidth: isDark ? 0 : 1, borderTopColor: '#d3def5', minHeight: 40, paddingHorizontal: 8, paddingVertical: 3, borderRadius: isDark ? 11 : 0, backgroundColor: isDark ? '#0e1a4e' : 'transparent' },
  thead: { paddingHorizontal: 8, paddingVertical: isDark ? 0 : 5, borderRadius: 10, backgroundColor: isDark ? 'transparent' : '#cfdafb' },
  c1: { flex: 1.4, minWidth: 0 }, c2: { flex: 1.5, minWidth: 0 }, c3: { width: 48 },
  th: { color: K.text, fontSize: 12, fontWeight: '800', textAlign: 'right' },
  td: { color: K.text, fontSize: 13, fontWeight: '800', textAlign: 'right' },
  ip: { color: K.sub, fontSize: 11, fontFamily: FONT.numSemi, textAlign: 'right' },
  names: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 4 },
  tag: { color: K.text, backgroundColor: K.soft, fontSize: 11, fontWeight: '700', borderRadius: 999, overflow: 'hidden', paddingVertical: 3, paddingHorizontal: 8 },
  off: { color: K.sub, fontSize: 12.5 },
  arrow: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: K.inner },
  del: { width: 40, height: 32, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: K.inner },
  back: { flex: 1, backgroundColor: 'rgba(8,12,30,0.5)' },
  sheet: { backgroundColor: C.card, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 16, gap: 8 },
  opt: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, minHeight: 50, borderRadius: 14, paddingHorizontal: 14, backgroundColor: C.rowBg, borderWidth: 1.5, borderColor: 'transparent' },
  optOn: { borderColor: K.violet },
  optT: { flex: 1, color: C.text, fontSize: 14.5, fontWeight: '800', textAlign: 'right' },
});
