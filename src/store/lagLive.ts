/** كاشف اللاق: الجلسة الشغالة على الجوال (lagLiveCore) */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LagLive, packLive, resumeLive } from '../utils/lagLiveCore';

export const LAG_LIVE_KEY = 'bandly.lag.live';

export async function saveLagLive<R>(s: LagLive<R>): Promise<void> {
  try { await AsyncStorage.setItem(LAG_LIVE_KEY, packLive(s)); } catch {}
}
export async function loadLagLive<R>(routerId?: string): Promise<LagLive<R> | null> {
  try { return resumeLive<R>(await AsyncStorage.getItem(LAG_LIVE_KEY), Date.now(), routerId); } catch { return null; }
}
export async function clearLagLive(): Promise<void> {
  try { await AsyncStorage.removeItem(LAG_LIVE_KEY); } catch {}
}
