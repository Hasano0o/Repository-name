/** «إعداداتي الممتازة» في شاشة لحالها (٢١ ديسمبر — حسن: البطاقة الكبيرة كانت تشوّه صفحة الراوتر، وصار مكانها زر) */
import { useEffect, useState } from 'react';
import { ScrollView, Text } from '../../src/i18n/rn';
import { useLocalSearchParams } from 'expo-router';
import { SavedRouter, getRouter } from '../../src/store/routers';
import { BestLocksCard } from '../../src/ui/BestLocksCard';
import { C, S } from '../../src/ui/theme';

export default function BestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [info, setInfo] = useState<SavedRouter | null>(null);
  useEffect(() => { getRouter(id).then(r => setInfo(r ?? null)).catch(() => {}); }, [id]);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: S.lg, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      {info ? <BestLocksCard r={info} /> : <Text style={{ color: C.sub, textAlign: 'center', marginTop: 40 }}>جاري التحميل…</Text>}
    </ScrollView>
  );
}
