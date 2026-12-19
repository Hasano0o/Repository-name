/** «إيقاف النت»: الأجهزة الموقوفة لكل راوتر + المواعيد. تنحفظ قبل أول حظر عشان نعرف وش نرجّع لو التطبيق انقفل */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { mergeSlots, PauseState, Slot } from '../utils/netPauseCore';

const k = (id: string) => `bandly.netPause.${id}`;
const pk = (id: string) => `bandly.netPause.pick.${id}`;
const SLOTS = 'bandly.netPause.slots';
const SLOT_NOTIFS = 'bandly.netPause.slotNotifs';
const read = async (key: string): Promise<any> => { try { const v = await AsyncStorage.getItem(key); return v ? JSON.parse(v) : null; } catch { return null; } };

export async function getPauses(id: string): Promise<PauseState> {
  const s = await read(k(id));
  return s && Array.isArray(s.list) ? { list: s.list, notifs: Array.isArray(s.notifs) ? s.notifs : [], hold: Number(s.hold) || undefined } : { list: [], notifs: [] };
}
/** يرمي لو ما انحفظ — ما نوقف جهاز ما نقدر نتذكر نرجّعه */
export async function savePauses(id: string, s: PauseState): Promise<void> {
  if (s.list.length) await AsyncStorage.setItem(k(id), JSON.stringify(s));
  else await AsyncStorage.removeItem(k(id));
}
export const getPicked = async (id: string): Promise<string[]> => { const v = await read(pk(id)); return Array.isArray(v) ? v.map(String) : []; };
export async function savePicked(id: string, macs: string[]): Promise<void> { try { await AsyncStorage.setItem(pk(id), JSON.stringify(macs)); } catch {} }
export const getSlots = async (): Promise<Slot[]> => mergeSlots(await read(SLOTS));
export async function saveSlots(s: Slot[]): Promise<void> { await AsyncStorage.setItem(SLOTS, JSON.stringify(s)); }
export const getSlotNotifs = async (): Promise<string[]> => { const v = await read(SLOT_NOTIFS); return Array.isArray(v) ? v.map(String) : []; };
export async function saveSlotNotifs(ids: string[]): Promise<void> { try { await AsyncStorage.setItem(SLOT_NOTIFS, JSON.stringify(ids)); } catch {} }
