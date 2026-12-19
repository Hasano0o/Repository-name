/** «طلباتي» والفنيين المفضلين — على الجوال بس */
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface TechOrder {
  id: string; at: number; city: string; what: string;
  /** فاضي = طلب لكل فنيين المدينة */
  tech?: { name: string; phone: string; id?: string };
  /** رمز التقييم من السيرفر + نجوم العميل بعد ما يقيّم */
  token?: string; stars?: number;
}
const OK = 'bandly.techOrders', FK = 'bandly.techFavs', NK = 'bandly.techNoticeSeen';
const read = async <T>(k: string, d: T): Promise<T> => { try { const v = JSON.parse((await AsyncStorage.getItem(k)) ?? 'null'); return Array.isArray(v) ? v as T : d; } catch { return d; } };

export const loadOrders = () => read<TechOrder[]>(OK, []);
export async function addOrder(o: Omit<TechOrder, 'id' | 'at'>): Promise<TechOrder[]> {
  const next = [{ ...o, id: String(Date.now()), at: Date.now() }, ...await loadOrders()].slice(0, 50);
  try { await AsyncStorage.setItem(OK, JSON.stringify(next)); } catch {}
  return next;
}
export async function patchOrder(id: string, p: Partial<TechOrder>): Promise<TechOrder[]> {
  const next = (await loadOrders()).map(o => (o.id === id ? { ...o, ...p } : o));
  try { await AsyncStorage.setItem(OK, JSON.stringify(next)); } catch {}
  return next;
}
export async function removeOrder(id: string): Promise<TechOrder[]> {
  const next = (await loadOrders()).filter(o => o.id !== id);
  try { await AsyncStorage.setItem(OK, JSON.stringify(next)); } catch {}
  return next;
}
export const loadFavs = () => read<string[]>(FK, []);
export async function toggleFav(k: string): Promise<string[]> {
  const cur = await loadFavs();
  const next = cur.includes(k) ? cur.filter(x => x !== k) : [...cur, k];
  try { await AsyncStorage.setItem(FK, JSON.stringify(next)); } catch {}
  return next;
}
/** نقطة الجرس: نتيجة تسجيل الفني اللي ما شافها للحين */
export const noticeSeen = async () => { try { return await AsyncStorage.getItem(NK); } catch { return null; } };
export const markNotice = async (v: string) => { try { await AsyncStorage.setItem(NK, v); } catch {} };
