/** «إعداداتي الممتازة» — التخزين على الجوال لكل راوتر. المنطق في utils/bestLocksCore. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { BestLock, BestPending } from '../utils/bestLocksCore';

const LIST = (id: string) => `bandly.bestLocks.${id}`;
const PEND = (id: string) => `bandly.bestLocks.pending.${id}`;

export async function getBestLocks(id: string): Promise<BestLock[]> {
  try { const s = await AsyncStorage.getItem(LIST(id)); const l = s ? JSON.parse(s) : []; return Array.isArray(l) ? l : []; } catch { return []; }
}
export async function setBestLocks(id: string, l: BestLock[]): Promise<void> {
  try { await AsyncStorage.setItem(LIST(id), JSON.stringify(l)); } catch {}
}
export async function getBestPending(id: string): Promise<BestPending | null> {
  try { const s = await AsyncStorage.getItem(PEND(id)); return s ? (JSON.parse(s) as BestPending) : null; } catch { return null; }
}
export async function setBestPending(id: string, p: BestPending): Promise<void> {
  try { await AsyncStorage.setItem(PEND(id), JSON.stringify(p)); } catch {}
}
export async function clearBestPending(id: string): Promise<void> {
  try { await AsyncStorage.removeItem(PEND(id)); } catch {}
}
