/**
 * «المسافة الحقيقية لبرجك» (٢٨ نوفمبر): موقع البرج من OpenCelliD عبر الرسيفر (أرقام البرج بس)،
 * وموقع الجوال من GPS — المسافة والاتجاه تنحسب في الجوال، وموقعه ما ينرسل في هالميزة.
 * expo-location مكتبة أصلية: النسخ القديمة (قبل البناء الجاي) ترجع 'old' بدل ما تطيح.
 */
import { requireOptionalNativeModule } from 'expo-modules-core';
import { Signal } from '../drivers/types';
import { LIVE_BASE } from './live';
import { MNC, SaCarrier } from '../utils/towerMap';
import { haversineKm, bearingDeg } from '../utils/cellScan';

export type TowerDistance =
  | { ok: true; km: number; bearing: number; range: number; samples: number; sector: boolean }
  | { ok: false; why: 'old' | 'perm' | 'gps' | 'ids' | 'nokey' | 'notfound' | 'net' };

export const hasLocation = () => !!requireOptionalNativeModule('ExpoLocation');

/** موقع الجوال — ask=false: بدون نافذة إذن (يرجع 'perm' لو ما انعطى قبل) */
export async function phonePos(ask = true): Promise<{ lat: number; lon: number } | 'old' | 'perm' | 'gps'> {
  if (!hasLocation()) return 'old';
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const L = require('expo-location') as typeof import('expo-location');
  try {
    const p = ask ? await L.requestForegroundPermissionsAsync() : await L.getForegroundPermissionsAsync();
    if (p.status !== 'granted') return 'perm';
    const pos = await L.getCurrentPositionAsync({ accuracy: L.Accuracy.Balanced });
    return { lat: pos.coords.latitude, lon: pos.coords.longitude };
  } catch {
    return 'gps';
  }
}

/** ask=false: بدون نافذة إذن — لو الموقع ما انسمح قبل يرجع 'perm' (صيد الإشارة يعرض زر بدل ما يفاجئ العضو) */
export async function towerDistance(sig: Signal | null, carrier: SaCarrier | null, ask = true): Promise<TowerDistance> {
  const tac = String(sig?.tac ?? '').trim();
  const eci = String(sig?.cellId ?? '').trim();
  // بدون TAC نكمل: السيرفر يدوّر البرج برقمه (eNB) في خريطة Bandly (٢٩ نوفمبر)
  if (!eci || !carrier) return { ok: false, why: 'ids' };
  const me = await phonePos(ask);
  if (typeof me === 'string') return { ok: false, why: me };
  let t: any;
  try {
    const q = new URLSearchParams({ mnc: String(MNC[carrier]), tac, eci });
    const r = await fetch(`${LIVE_BASE}/live-api/app/towerloc?${q.toString()}`);
    t = await r.json();
  } catch {
    return { ok: false, why: 'net' };
  }
  if (!t || typeof t.lat !== 'number') return { ok: false, why: t?.error === 'nokey' ? 'nokey' : t?.error === 'notfound' ? 'notfound' : 'net' };
  const tw = { lat: t.lat, lon: t.lon };
  return { ok: true, km: haversineKm(me, tw), bearing: bearingDeg(me, tw), range: t.range ?? 0, samples: t.samples ?? 0, sector: !!t.sector };
}

const DIRS = ['الشمال', 'الشمال الشرقي', 'الشرق', 'الجنوب الشرقي', 'الجنوب', 'الجنوب الغربي', 'الغرب', 'الشمال الغربي'];
export const dirName = (deg: number) => DIRS[Math.round(((deg % 360) + 360) % 360 / 45) % 8];

export const WHY_TEXT: Record<Exclude<TowerDistance, { ok: true }>['why'], string> = {
  old: 'هالميزة تحتاج آخر نسخة من Bandly من المتجر (فيها صلاحية الموقع).',
  perm: 'نحتاج إذن الموقع عشان نحسب المسافة بينك وبين الأبراج. موقعك ما ينحفظ.',
  gps: 'ما قدرنا نجيب موقعك — شغّل الموقع (GPS) وجرّب مرة ثانية.',
  ids: 'راوترك ما يعطينا رقم البرج (Cell ID)، فما نقدر ندوّر موقعه.',
  nokey: 'الميزة لسا ما تفعّلت على السيرفر — جرّب بعدين.',
  notfound: 'برجك لسا مو مسجّل في قاعدة الأبراج ولا في خريطة Bandly — يطلع لما يساهم أعضاء قريبين منك بقراءاتهم.',
  net: 'ما قدرنا نوصل للسيرفر — تأكد من النت وجرّب مرة ثانية.',
};
