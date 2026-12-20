import AsyncStorage from '@react-native-async-storage/async-storage';
import type { DeviceUsageReport } from '../drivers/types';
import { DevUsageLog, addDevReadings, emptyDevLog } from '../utils/devUsage';

/** سجل استهلاك كل جهاز — على الجوال بس، لكل راوتر (src/utils/devUsage.ts) */
const KEY = (id: string) => `bandly.devUsage.${id}`;
const chain = new Map<string, Promise<unknown>>();

export async function getDevUsageLog(routerId: string): Promise<DevUsageLog> {
  try {
    const j = JSON.parse((await AsyncStorage.getItem(KEY(routerId))) ?? 'null');
    if (j && typeof j === 'object' && j.devs && typeof j.devs === 'object') return j as DevUsageLog;
  } catch {}
  return emptyDevLog();
}

/** بس الراوترات اللي وحدتها مؤكدة (exact) — الكتابات لنفس الراوتر ورا بعض */
export function recordDevUsage(routerId: string, rep: DeviceUsageReport | null | undefined, at = Date.now()): Promise<DevUsageLog | null> {
  if (!rep?.exact || !rep.list.length) return Promise.resolve(null);
  const p = (chain.get(routerId) ?? Promise.resolve()).catch(() => {}).then(async () => {
    const next = addDevReadings(await getDevUsageLog(routerId), rep.list, at);
    try { await AsyncStorage.setItem(KEY(routerId), JSON.stringify(next)); } catch {}
    return next;
  });
  chain.set(routerId, p);
  return p.catch(() => null);
}
