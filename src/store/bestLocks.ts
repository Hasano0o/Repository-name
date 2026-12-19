/** «إعداداتي الممتازة» — التخزين على الجوال لكل راوتر. المنطق في utils/bestLocksCore. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { BestLock, BestPending } from '../utils/bestLocksCore';
import type { Seen } from '../utils/bestFindCore';

const LIST = (id: string) => `bandly.bestLocks.${id}`;
const SKIP = (id: string) => `bandly.bestLocks.skip.${id}`;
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

/** إعدادات العضو حذفها أو الحارس رجّعها — ما نلقطها لحالنا مرة ثانية (لو ثبّتها بنفسه تنحسب عادي) */
export async function getBestSkip(id: string): Promise<string[]> {
  try { const s = await AsyncStorage.getItem(SKIP(id)); const l = s ? JSON.parse(s) : []; return Array.isArray(l) ? l : []; } catch { return []; }
}
export async function addBestSkip(id: string, summary: string): Promise<void> {
  try { const l = await getBestSkip(id); await AsyncStorage.setItem(SKIP(id), JSON.stringify([summary, ...l.filter(x => x !== summary)].slice(0, 20))); } catch {}
}

/** «لقينا لك تردد ممتاز»: التركيبات اللي شفناها + التنبيه الحالي + مفتاح «ثبّت الأفضل لحاله» (طافي لين يشغّله العضو) */
export interface BestFound { key: string; lte: number[]; nr: number[]; at: number; grade: 'excellent' | 'good'; rsrp?: number; sinr?: number; of: number; locked: boolean }
export interface FindState { seen: Seen[]; cool: Record<string, number>; auto: boolean; found?: BestFound }
const FIND = (id: string) => `bandly.bestLocks.find.${id}`;
export async function getFind(id: string): Promise<FindState> {
  try { const s = await AsyncStorage.getItem(FIND(id)); return { seen: [], cool: {}, auto: false, ...(s ? JSON.parse(s) : {}) }; } catch { return { seen: [], cool: {}, auto: false }; }
}
export async function saveFind(id: string, f: FindState): Promise<void> {
  try { await AsyncStorage.setItem(FIND(id), JSON.stringify(f)); } catch {}
}
