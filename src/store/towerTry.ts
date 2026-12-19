/**
 * «افتح تجربة الأبراج» (١٩ ديسمبر، طلب حسن) — موافقة العضو لكل راوتر، طافية افتراضياً.
 * للموديلات اللي تثبيت خلية 4G مفتوح لها بس الراوتر ممكن يرفض الفك (MU5001): الرجوع = تثبيت على الخلية الأصلية.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const key = (routerId: string) => `bandly.towertry.${routerId}`;
export async function getTowerTry(routerId: string): Promise<boolean> {
  try { return (await AsyncStorage.getItem(key(routerId))) === '1'; } catch { return false; }
}
export async function setTowerTry(routerId: string, on: boolean): Promise<void> {
  if (on) await AsyncStorage.setItem(key(routerId), '1');
  else await AsyncStorage.removeItem(key(routerId));
}
