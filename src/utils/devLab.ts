/**
 * مفاتيح التجربة على جوال المطوّر بس (١٩ ديسمبر) — ميزة كتابة على راوتر ما تأكدت ميدانياً تبقى مخفية عن الأعضاء.
 * تنفتح بضغطة طويلة على «عن التطبيق» في الإعدادات. القيمة في الذاكرة عشان الدرايفر يقراها بدون انتظار.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'bandly.lab.dns';
export const devLab: { zteDns: boolean; onStep?: (i: number) => void; onNote?: (msg: string, extraSecs?: number) => void } = { zteDns: false };
/** تجربة أمر فك الخلية (zte/cellUnlockTest.ts) — نفس مفتاح التجربة، MU5001 بس */
export const UNLOCK_TEST_ID = 'cell-unlock-test';

export async function loadDevLab(): Promise<void> {
  try { devLab.zteDns = (await AsyncStorage.getItem(KEY)) === '1'; } catch {}
}
export async function toggleZteDns(): Promise<boolean> {
  devLab.zteDns = !devLab.zteDns;
  try { await AsyncStorage.setItem(KEY, devLab.zteDns ? '1' : '0'); } catch {}
  return devLab.zteDns;
}
