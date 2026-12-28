/**
 * «حالة الفايبر» — بديل حالة الأنتنا لأجهزة الفايبر (هواوي ONT): قراءة الضوء (Rx/Tx) + نصيحة + متابعة النزول المفاجئ.
 * التصميم (٢٨ ديسمبر): نفس عدّاد وبطاقات صفحة راوتر الألياف (NeoFiber) + خطوات الحل.
 * القراءات تنحفظ بالجوال (وحدة كل ١٠ دقايق، آخر ٢٠٠) عشان نعرف «المعتاد» وننبه لو نزل فجأة.
 */
import { useCallback, useState } from 'react';
import { ActivityIndicator, RefreshControl, useWindowDimensions } from 'react-native';
import { useLocalSearchParams, useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getRouter } from '../../src/store/routers';
import { withSession } from '../../src/store/sessions';
import type { OpticReading } from '../../src/drivers/types';
import { adviseFiber, ETH_UPLINK, addFiberSample, FiberAdvice, FiberSample } from '../../src/utils/fiberAdvice';
import { FiberAdviceCard, FiberReading, FiberRecent } from '../../src/ui/NeoFiber';
import { Glow, Hint, K, WavePage } from '../../src/ui/PageKit';

const histKey = (id: string) => `bandly.fiberRx.${id}`;

async function loadHist(id: string): Promise<FiberSample[]> {
  try { const v = await AsyncStorage.getItem(histKey(id)); const a = v ? JSON.parse(v) : []; return Array.isArray(a) ? a : []; } catch { return []; }
}

export default function FiberAdvisor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [optic, setOptic] = useState<OpticReading | null>(null);
  const [adv, setAdv] = useState<FiberAdvice | null>(null);
  const [hist, setHist] = useState<FiberSample[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [at, setAt] = useState<number | undefined>();
  const { width } = useWindowDimensions();

  const load = useCallback(async () => {
    setError('');
    try {
      const r = await getRouter(String(id));
      if (!r) { setError('الراوتر مو موجود'); return; }
      const o = await withSession(r, async d => (d.getOptic ? d.getOptic() : null));
      let h = await loadHist(r.id);
      if (o?.rx !== undefined) {
        const next = addFiberSample(h, o.rx);
        if (next !== h) { h = next; AsyncStorage.setItem(histKey(r.id), JSON.stringify(h)).catch(() => {}); }
      }
      // النصيحة تقارن بالمعتاد قبل هالقراءة
      setOptic(o);
      setAt(Date.now());
      setHist(h);
      setAdv(o?.viaEthernet ? ETH_UPLINK : adviseFiber(o?.rx, o?.tx, o?.rx !== undefined ? h.slice(0, -1) : h));
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const W = Math.min(width, 620) - 24;
  return (
    <WavePage title="حالة الفايبر" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={K.blue} colors={[K.blue]} />}>
      {loading ? <ActivityIndicator style={{ marginTop: 40 }} color={K.blue} /> : (
        <>
          {!!error && <Glow><Hint center color={K.red}>{error}</Hint></Glow>}
          {optic?.rx !== undefined && <FiberReading W={W} optic={optic} hist={hist} />}
          {!!adv && !error && <FiberAdviceCard adv={adv} steps />}
          {optic?.rx !== undefined && <FiberRecent W={W} hist={hist} updatedAt={at} n={24} />}
          {!error && <Hint center>المقبول: الاستقبال من −8 إلى −27 · الإرسال من 0.5 إلى 5</Hint>}
        </>
      )}
    </WavePage>
  );
}
