/** القياسات المحفوظة في «وزن الإشارة المتقدم» — على الجوال بس، لكل راوتر */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Measure, pushMeasure } from '../utils/measureCore';

const KEY = (id: string) => `bandly.measures.${id}`;

export async function loadMeasures(id: string): Promise<Measure[]> {
  try { const v = JSON.parse((await AsyncStorage.getItem(KEY(id))) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
/** يرمي لو ما انحفظ — الشاشة تقول للفني */
export async function addMeasure(id: string, m: Measure): Promise<Measure[]> {
  const next = pushMeasure(await loadMeasures(id), m);
  await AsyncStorage.setItem(KEY(id), JSON.stringify(next));
  return next;
}
export async function removeMeasure(id: string, mid: string): Promise<Measure[]> {
  const next = (await loadMeasures(id)).filter(x => x.id !== mid);
  await AsyncStorage.setItem(KEY(id), JSON.stringify(next));
  return next;
}
