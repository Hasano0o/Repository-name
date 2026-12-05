/** «حارس الدمج» — التخزين على الجوال لكل راوتر + الإعداد (تلقائي / خفيف / طافي). المنطق في utils/caGuardCore. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { CaGuardMode, CaGuardState } from '../utils/caGuardCore';

const KEY = (id: string) => `bandly.caGuard.${id}`;
const MODE = 'bandly.caGuard.mode';

export async function getCaGuard(id: string): Promise<CaGuardState> {
  try { const s = await AsyncStorage.getItem(KEY(id)); return s ? (JSON.parse(s) as CaGuardState) : {}; } catch { return {}; }
}
export async function saveCaGuard(id: string, s: CaGuardState): Promise<void> {
  try { await AsyncStorage.setItem(KEY(id), JSON.stringify(s)); } catch {}
}
/** الافتراضي «تلقائي» (حسن ٥ ديسمبر: «لازم تحلها») */
export async function getCaGuardMode(): Promise<CaGuardMode> {
  try { const m = await AsyncStorage.getItem(MODE); return m === 'light' || m === 'off' ? m : 'auto'; } catch { return 'auto'; }
}
export async function setCaGuardMode(m: CaGuardMode): Promise<void> {
  try { await AsyncStorage.setItem(MODE, m); } catch {}
}
