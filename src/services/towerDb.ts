/**
 * قاعدة أبراج Bandly (٢٩ نوفمبر): العضو اللي يفعّل «ساهم في خريطة الأبراج» (موافقة لحالها، مقفلة افتراضياً) يرسل خلايا راوتره + موقعه
 * مقرّب لـ ~٢٢٠م (بدون نافذة إذن — بس لو الإذن معطى من قبل)، والرسيفر يحسب مواقع الأبراج من كل الأعضاء.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CellTower, Signal } from '../drivers/types';
import { LIVE_BASE } from './live';
import { deviceId } from './community';
import { phonePos } from './towerLoc';
import { MNC, SaCarrier, enbOf } from '../utils/towerMap';
import { obsCells, roundGrid, RealTower } from '../utils/towerDbCore';

const LAST = 'bandly.towerObs.last.';
const SHARE = 'bandly.towerMap.share';

export async function getMapShare(): Promise<boolean> {
  try { return (await AsyncStorage.getItem(SHARE)) === 'on'; } catch { return false; }
}
export async function setMapShare(on: boolean) {
  try { await AsyncStorage.setItem(SHARE, on ? 'on' : 'off'); } catch {}
}
const EVERY = 30 * 60_000;

/** يرسل قراءة للقاعدة — مرة كل ٣٠ دقيقة لكل راوتر، بس بموافقة العضو وإذن موقع موجود */
export async function contributeTowers(routerId: string, sig: Signal | null, cells: CellTower[], carrier: SaCarrier | null, force = false) {
  try {
    if (!carrier || cells.length === 0) return;
    if (!(await getMapShare())) return;
    const last = Number(await AsyncStorage.getItem(LAST + routerId)) || 0;
    if (!force && Date.now() - last < EVERY) return;
    const body = obsCells(cells, enbOf(sig));
    if (!body.length) return;
    const pos = await phonePos(false);
    if (typeof pos === 'string') return;
    await AsyncStorage.setItem(LAST + routerId, String(Date.now()));
    await fetch(`${LIVE_BASE}/live-api/app/towerobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ device: await deviceId(), mnc: MNC[carrier], lat: roundGrid(pos.lat), lon: roundGrid(pos.lon), cells: body }),
    });
  } catch {}
}

export type NearResult =
  | { ok: true; towers: RealTower[]; me: { lat: number; lon: number } }
  | { ok: false; why: 'old' | 'perm' | 'gps' | 'ids' | 'net' };

/** الأبراج الحقيقية حولك بمدى rKm (موقعك يروح للرسيفر مقرّب ~٢٢٠م، وما ينحفظ) */
export async function towersNear(carrier: SaCarrier | null, rKm: number): Promise<NearResult> {
  if (!carrier) return { ok: false, why: 'ids' };
  const pos = await phonePos(true);
  if (typeof pos === 'string') return { ok: false, why: pos };
  try {
    const q = new URLSearchParams({ lat: String(roundGrid(pos.lat)), lon: String(roundGrid(pos.lon)), r: String(rKm), mnc: String(MNC[carrier]) });
    const r = await fetch(`${LIVE_BASE}/live-api/app/towersnear?${q.toString()}`);
    const j = await r.json();
    // me: موقعك الحقيقي يبقى بالجوال (للخريطة) — اللي راح للسيرفر المقرّب بس
    return { ok: true, towers: Array.isArray(j?.towers) ? j.towers : [], me: { lat: pos.lat, lon: pos.lon } };
  } catch {
    return { ok: false, why: 'net' };
  }
}
