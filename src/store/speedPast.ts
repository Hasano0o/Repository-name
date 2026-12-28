/** سرعات التنزيل القديمة لكل راوتر (على الجوال بس) — عشان نعرف «المعتاد» في كاشف تقييد السرعة */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { FupLog } from '../utils/fupCore';

const KEY = (id: string) => `bandly.speedPast.${id}`;
const LOG = (id: string) => `bandly.fup.${id}`;
const list = async <T,>(k: string): Promise<T[]> => {
  try { const v = JSON.parse((await AsyncStorage.getItem(k)) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
};
export async function speedPast(id: string): Promise<number[]> { return (await list<{ down: number }>(KEY(id))).map(x => x.down); }
export interface SpeedPast { at: number; down: number; up?: number; ping?: number }
/** سجل السرعة (الأحدث أول) — النتايج القديمة فيها التنزيل بس */
export const speedLog = (id: string) => list<SpeedPast>(KEY(id));
export async function noteSpeed(id: string, down: number, more?: { up?: number; ping?: number }): Promise<void> {
  if (!(down > 0)) return;
  const l = await list<SpeedPast>(KEY(id));
  await AsyncStorage.setItem(KEY(id), JSON.stringify([{ at: Date.now(), down, ...more }, ...l].slice(0, 40))).catch(() => {});
}
export const fupLog = (id: string) => list<FupLog>(LOG(id));
export async function addFupLog(id: string, e: FupLog): Promise<FupLog[]> {
  const next = [e, ...(await fupLog(id))].slice(0, 20);
  await AsyncStorage.setItem(LOG(id), JSON.stringify(next)).catch(() => {});
  return next;
}
