/** بطاقة «خط الإنترنت» (LineCard) — النصوص والحكم. صافي وعليه اختبار */
import type { LineInfo } from '../drivers/types';

export function lineUpText(secs: number): string {
  const d = Math.floor(secs / 86400), h = Math.floor((secs % 86400) / 3600), m = Math.floor((secs % 3600) / 60);
  return d ? `${d} يوم ${h} س` : h ? `${h} س ${m} د` : `${m} د`;
}
export function lineVerdict(l: LineInfo, connected: boolean): { level: 'good' | 'ok' | 'bad'; text: string } {
  if (l.cable === false && !connected) return { level: 'bad', text: 'كيبل النت مو راكب في منفذ WAN — ركّبه زين أو بدّله.' };
  if (!connected) return { level: 'bad', text: l.cable ? 'الكيبل راكب بس النت ما وصل — المشكلة من جهاز الفايبر أو الشركة.' : 'النت ما وصل للراوتر.' };
  if (l.mbps !== undefined && l.mbps <= 100) return { level: 'ok', text: 'الكيبل ماسك على ١٠٠ ميقا — لو باقتك أعلى بدّله بكيبل Cat5e أو أحسن.' };
  if (l.half) return { level: 'ok', text: 'الكيبل يشتغل باتجاه واحد (Half) — بدّله.' };
  return { level: 'good', text: 'الخط سليم.' };
}
