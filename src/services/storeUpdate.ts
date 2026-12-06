/**
 * «فيه تحديث في المتجر» — يقرأ https://has-host.com/dl/bandly-store.json مرة كل فتحة (مهلة ٦ ثواني).
 * رقم بناء الجوال من ExpoApplication (موجود في كل النسخ — يجي مع expo-notifications)، ولو ما لقيناه ما يطلع شي.
 */
import { Platform, Linking } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LIVE_BASE } from './live';
import { storeAsk, storeLinks, StoreAsk, StoreCfg } from '../utils/storeUpdateCore';

const SEEN_KEY = 'bandly.storeUpdate.seen';

export function nativeBuild(): string | null {
  try {
    const m = requireOptionalNativeModule<{ nativeBuildVersion?: string | null }>('ExpoApplication');
    return m?.nativeBuildVersion ?? null;
  } catch { return null; }
}

let pending: Promise<StoreAsk | null> | null = null;
/** نفس النتيجة لكل اللي يسأل في نفس الفتحة (نافذة «وش الجديد» تنتظرها عشان ما يطلعون فوق بعض) */
export function checkStoreUpdate(): Promise<StoreAsk | null> {
  if (!pending) pending = (async () => {
    if (Platform.OS !== 'android' && Platform.OS !== 'ios') return null;
    const build = nativeBuild();
    if (!build) return null;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    try {
      const r = await fetch(`${LIVE_BASE}/dl/bandly-store.json?t=${Math.floor(Date.now() / 600_000)}`, { signal: ctrl.signal });
      if (!r.ok) return null;
      const cfg = (await r.json()) as StoreCfg;
      let seen: { latest: number; at: number } | null = null;
      try { seen = JSON.parse((await AsyncStorage.getItem(SEEN_KEY)) || 'null'); } catch {}
      return storeAsk(cfg, Platform.OS, build, seen, Date.now());
    } catch { return null; } finally { clearTimeout(t); }
  })();
  return pending;
}

export function markStoreSeen(latest: number) {
  AsyncStorage.setItem(SEEN_KEY, JSON.stringify({ latest, at: Date.now() })).catch(() => {});
}

export async function openStore(): Promise<void> {
  for (const u of storeLinks(Platform.OS)) {
    try { await Linking.openURL(u); return; } catch {}
  }
}
