/** «حارس الدمج» — التخزين على الجوال لكل راوتر + الإعداد (تلقائي / خفيف / طافي). المنطق في utils/caGuardCore. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { CaGuardMode, CaGuardState } from '../utils/caGuardCore';

/** v2 (١٩ ديسمبر): السجل القديم كان يحسب أساسي 5G دمج ← نبدأ من جديد */
const KEY = (id: string) => `bandly.caGuard2.${id}`;
const MODE = 'bandly.caGuard.mode';

export async function getCaGuard(id: string): Promise<CaGuardState> {
  try { const s = await AsyncStorage.getItem(KEY(id)); return s ? (JSON.parse(s) as CaGuardState) : {}; } catch { return {}; }
}
export async function saveCaGuard(id: string, s: CaGuardState): Promise<void> {
  try { await AsyncStorage.setItem(KEY(id), JSON.stringify(s)); } catch {}
}
/** شفنا دمج فعلي والتطبيق مفتوح ← الحارس يعرف إن البرج يدمج هنا */
export async function noteCaSeen(id: string, scc: number): Promise<void> {
  const s = await getCaGuard(id);
  await saveCaGuard(id, { ...s, seenAt: Date.now(), maxScc: Math.max(s.maxScc ?? 0, scc), stuck: 0 });
}
/** الافتراضي «تلقائي» (حسن ٥ ديسمبر: «لازم تحلها») */
export async function getCaGuardMode(): Promise<CaGuardMode> {
  try { const m = await AsyncStorage.getItem(MODE); return m === 'light' || m === 'off' ? m : 'auto'; } catch { return 'auto'; }
}
export async function setCaGuardMode(m: CaGuardMode): Promise<void> {
  try { await AsyncStorage.setItem(MODE, m); } catch {}
}
