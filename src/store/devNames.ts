/** تخزين أسماء الأجهزة (bandly.devNames) + اشتراك عشان كل الشاشات تتحدث مع بعض. المنطق في utils/devNames.ts */
import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DevNick, DevNicks, parseNicks, setNick } from '../utils/devNames';

const KEY = 'bandly.devNames';
let cache: DevNicks | null = null;
let loading: Promise<DevNicks> | null = null;
const subs = new Set<(n: DevNicks) => void>();

export function loadNicks(): Promise<DevNicks> {
  if (cache) return Promise.resolve(cache);
  if (!loading) loading = AsyncStorage.getItem(KEY).catch(() => null).then(raw => (cache = parseNicks(raw)));
  return loading;
}

export async function saveNick(mac: string, nick: DevNick | null): Promise<void> {
  const next = setNick(await loadNicks(), mac, nick);
  cache = next;
  subs.forEach(f => f(next));
  try { await AsyncStorage.setItem(KEY, JSON.stringify(next)); } catch {}
}

/** استعادة نسخة: يرمي لو ما انحفظت (عشان ما نقول «تم» وهي ما انحفظت) */
export async function saveAllNicks(next: DevNicks): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(next));
  cache = next;
  subs.forEach(f => f(next));
}

export function useDevNicks(): DevNicks {
  const [n, setN] = useState<DevNicks>(cache ?? {});
  useEffect(() => {
    let on = true;
    subs.add(setN);
    loadNicks().then(x => { if (on) setN(x); });
    return () => { on = false; subs.delete(setN); };
  }, []);
  return n;
}
