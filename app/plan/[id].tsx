/**
 * «باقتي» (٢٢ نوفمبر — اقتراح عضو): البطاقة الكاملة انتقلت من صفحة الراوتر لـ«كل المزايا» ← الأجهزة والباقة.
 * صفحة الراوتر صار فيها سطر الاستهلاك بس (PlanUsageStrip). الشكل: تصميم حسن ٢٨ ديسمبر.
 */
import { useLocalSearchParams } from 'expo-router';
import { WavePage } from '../../src/ui/PageKit';
import { ManualPlanCard } from '../../src/ui/ManualPlanCard';

export default function Plan() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <WavePage title="باقتي" sub="كم استهلكت وكم باقي" art="data">
      {!!id && <ManualPlanCard routerId={String(id)} full />}
    </WavePage>
  );
}
