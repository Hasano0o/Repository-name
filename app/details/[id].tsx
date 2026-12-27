import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, RefreshControl } from 'react-native';
import { ScrollView, View, Text } from '../../src/i18n/rn';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Href, router, useLocalSearchParams, useFocusEffect, useIsFocused } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { SavedRouter, getRouter } from '../../src/store/routers';
import { withSession } from '../../src/store/sessions';
import { Signal, Traffic } from '../../src/drivers/types';
import {
  rsrpLevel, rsrqLevel, sinrLevel, rssiLevel, connLevel, connReading, connScore } from '../../src/utils/signal';
import { fmtRate } from '../../src/utils/format';
import { Icon } from '../../src/ui/Icon';
import { P, RANGE, ratioOf } from '../../src/ui/Pro';
import { DetailsCard, DetailsHead, DetailsHero, DetailsTraffic, Facts, Meters } from '../../src/ui/DetailsDeck';
import { HOME_BG, HomeNav, NAV_SPACE } from '../../src/ui/HomeDeck';

import { isDark } from '../../src/ui/theme';
import { hostLabel } from '../../src/drivers/device';
import { sheet } from '../../src/i18n';
import { DiagnosisCard } from '../../src/ui/Diagnosis';
import { TowerMapLink } from '../../src/ui/TowerMapLink';

export default function DetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [info, setInfo] = useState<SavedRouter | null>(null);
  const [signal, setSignal] = useState<Signal | null>(null);
  const [traffic, setTraffic] = useState<Traffic | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const alive = useRef(true);
  const focused = useIsFocused();
  const [past, setPast] = useState(false);

  const load = useCallback(async (r: SavedRouter) => {
    try {
      const [sig, trf] = await withSession(r, async dd => Promise.all([
        dd.getSignal ? dd.getSignal().catch(() => null) : Promise.resolve(null),
        dd.getTraffic ? dd.getTraffic().catch(() => null) : Promise.resolve(null),
      ]));
      if (!alive.current) return;
      setSignal(sig);
      setTraffic(trf);
    } catch {}
  }, []);

  useFocusEffect(useCallback(() => {
    alive.current = true;
    (async () => {
      const r = await getRouter(id);
      if (!alive.current) return;
      if (!r) { setLoading(false); return; }
      setInfo(r);
      await load(r);
      if (alive.current) setLoading(false);
    })();
    return () => { alive.current = false; };
  }, [id, load]));

  // تتحدث كل ٣ ثواني والشاشة مفتوحة (حسن ٢٣ نوفمبر: القراءة ما تتغير لما يحرك الراوتر)
  useFocusEffect(useCallback(() => {
    if (!info) return;
    let busy = false;
    const t = setInterval(async () => {
      if (busy) return;
      busy = true;
      try { await load(info); } finally { busy = false; }
    }, 3000);
    return () => clearInterval(t);
  }, [info, load]));

  const onRefresh = async () => {
    if (!info) return;
    setRefreshing(true);
    await load(info);
    setRefreshing(false);
  };

  const hasNr = !!signal && (signal.nrRsrp !== undefined || !!signal.nrBand);
  const level = connLevel(signal);
  const score = connScore(signal);
  const str = (v?: number | string) => (v === undefined || v === null ? undefined : String(v));

  const read = connReading(signal);
  const join = (...v: (number | string | undefined)[]) => v.filter(x => x !== undefined && x !== '').join(' / ') || undefined;
  // بعض الراوترات ترسل الرقم لحاله («3») ← B3 / n78
  const named = (v: string | undefined, k: string) => (v && /^\d+$/.test(v.trim()) ? k + v.trim() : v);
  const band = named(signal?.band, 'B'), nrBand = named(signal?.nrBand, 'n');
  const go = (path: string) => router.push(`/${path}/${id}` as Href);
  const home = () => (router.canDismiss() ? router.dismissAll() : router.replace('/' as Href));

  return (
    <LinearGradient colors={HOME_BG} style={{ flex: 1 }}>
      {/* الترويسة كحلية حتى بالنهاري ← شريط الجوال أبيض طول ما هي ظاهرة */}
      {focused && (isDark || !past) && <StatusBar style="light" />}
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + NAV_SPACE }}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={64}
        onScroll={e => { const p = e.nativeEvent.contentOffset.y > 70; if (p !== past) setPast(p); }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#fff" colors={[P.blue]} progressViewOffset={insets.top} />}
      >
        <DetailsHead top={insets.top} onBack={() => (router.canGoBack() ? router.back() : router.replace('/' as Href))}
          onCarriers={() => go('carriers')} onReport={() => go('report')} />
        <View style={d.page}>
          {loading && (
            <View style={d.center}>
              <ActivityIndicator size="large" color={P.blue} />
              <Text style={d.muted}>نقرأ البيانات...</Text>
            </View>
          )}

          {!loading && signal && info && (
            <>
              <DetailsHero name={info.name} host={hostLabel(info.host)} driverId={info.driverId} score={score} level={level}
                rsrp={read?.rsrp ?? signal.rsrp} sinr={read?.sinr ?? signal.sinr} busy={refreshing} onRefresh={onRefresh}
                bands={[band, nrBand && `5G · ${nrBand}`].filter((x): x is string => !!x)} />

              {/* التشخيص (١٦ نوفمبر): الكفاءة والإرسال والمسارات لـ4G و5G + زحمة البرج */}
              {!!id && <DiagnosisCard routerId={id} signal={signal} downBps={traffic?.downBytesPerSec} />}

              <DetailsCard title="قياسات 4G LTE" tag="LTE" tone="blue">
                <Meters rows={[
                  { k: 'RSRP', v: signal.rsrp, unit: 'dBm', level: rsrpLevel(signal.rsrp), ratio: ratioOf(signal.rsrp, RANGE.rsrp) },
                  { k: 'SINR', v: signal.sinr, unit: 'dB', level: sinrLevel(signal.sinr), ratio: ratioOf(signal.sinr, RANGE.sinr) },
                  { k: 'RSRQ', v: signal.rsrq, unit: 'dB', level: rsrqLevel(signal.rsrq), ratio: ratioOf(signal.rsrq, RANGE.rsrq) },
                  { k: 'RSSI', v: signal.rssi, unit: 'dBm', level: rssiLevel(signal.rssi), ratio: ratioOf(signal.rssi, RANGE.rssi) },
                ]} />
                <Facts tone="blue" band={band}
                  top={[
                    { label: 'Cell ID', value: str(signal.cellId), icon: 'mast' },
                    { label: 'TAC (المنطقة)', value: str(signal.tac), icon: 'pin' },
                    { label: 'PCI', value: str(signal.pci), icon: 'grid' },
                  ]}
                  more={[
                    { label: 'EARFCN', value: str(signal.earfcn) },
                    { label: 'عرض النطاق', value: [signal.dlBandwidth, signal.ulBandwidth].filter(Boolean).join(' / ') || undefined },
                    { label: 'رقم البرج (eNodeB)', value: str(signal.enodebId) },
                    { label: 'CQI', value: str(signal.cqi) },
                    { label: 'MCS تنزيل / رفع', value: join(signal.dlMcs, signal.ulMcs) },
                    { label: 'قوة الإرسال', value: signal.txPower !== undefined ? `${signal.txPower} dBm` : undefined },
                  ]} />
                <TowerMapLink router={info} signal={signal} />
              </DetailsCard>

              {hasNr && (
                <DetailsCard title="قياسات 5G" tag="NR" tone="violet">
                  <Meters rows={[
                    { k: 'RSRP', v: signal.nrRsrp, unit: 'dBm', level: rsrpLevel(signal.nrRsrp), ratio: ratioOf(signal.nrRsrp, RANGE.rsrp) },
                    { k: 'SINR', v: signal.nrSinr, unit: 'dB', level: sinrLevel(signal.nrSinr), ratio: ratioOf(signal.nrSinr, RANGE.sinr) },
                    { k: 'RSRQ', v: signal.nrRsrq, unit: 'dB', level: rsrqLevel(signal.nrRsrq), ratio: ratioOf(signal.nrRsrq, RANGE.rsrq) },
                  ]} />
                  <Facts tone="violet" band={nrBand}
                    top={[
                      { label: 'ARFCN 5G', value: str(signal.nrArfcn), icon: 'mast' },
                      { label: 'PCI 5G', value: str(signal.nrPci), icon: 'grid' },
                    ]}
                    more={[
                      { label: 'عرض نطاق 5G', value: str(signal.nrDlBandwidth) },
                      { label: 'CQI 5G', value: str(signal.nrCqi) },
                      { label: 'MCS 5G تنزيل / رفع', value: join(signal.nrDlMcs, signal.nrUlMcs) },
                      { label: 'قوة إرسال 5G', value: signal.nrTxPower !== undefined ? `${signal.nrTxPower} dBm` : undefined },
                    ]} />
                </DetailsCard>
              )}

              {traffic && <DetailsTraffic down={fmtRate(traffic.downBytesPerSec)} up={fmtRate(traffic.upBytesPerSec)} />}
            </>
          )}

          {!loading && !signal && (
            <View style={d.emptyCard}>
              <View style={d.emptyIcon}><Icon name="wifi" size={26} color={P.red} /></View>
              <Text style={d.emptyTitle}>ما قدرنا نقرأ الإشارة</Text>
              <Text style={d.muted}>تأكد إن الراوتر متصل وإنك على شبكته، ثم اسحب للتحديث.</Text>
            </View>
          )}
        </View>
      </ScrollView>
      <HomeNav bottom={insets.bottom} onTools={() => go('features')} onRouters={home} onHome={home} onStats={() => go('history')}
        onMe={() => router.push('/pro' as Href)} />
    </LinearGradient>
  );
}

const d = sheet({
  page: { paddingHorizontal: 14, gap: 11 },
  center: { alignItems: 'center', gap: 10, paddingVertical: 60 },
  muted: { color: P.sub, textAlign: 'center', lineHeight: 20, fontSize: 13 },

  emptyCard: { backgroundColor: P.card, borderRadius: 24, padding: 24, alignItems: 'center', gap: 10, borderWidth: 1.5, borderColor: P.border },
  emptyIcon: { width: 60, height: 60, borderRadius: 20, backgroundColor: P.redSoft, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { color: P.text, fontSize: 17, fontWeight: '800' },
});
