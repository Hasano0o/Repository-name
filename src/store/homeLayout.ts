/** «رتّب صفحتي» — الحفظ على الجوال (كل الرواترات نفس الترتيب). المنطق في utils/homeLayoutCore. */
import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { cleanLayout, DEFAULT_LAYOUT, HomeLayout, isDefault } from '../utils/homeLayoutCore';

const KEY = 'bandly.homeLayout.v1';
let cur: HomeLayout = DEFAULT_LAYOUT;
let loading: Promise<void> | null = null;
/** غيّر قبل ما يخلص التحميل ← تغييره أولى من المحفوظ */
let touched = false;
const subs = new Set<(l: HomeLayout) => void>();
const emit = () => subs.forEach(f => f(cur));

function load(): Promise<void> {
  loading ??= AsyncStorage.getItem(KEY).then(v => { if (v && !touched) { cur = cleanLayout(JSON.parse(v)); emit(); } }).catch(() => {});
  return loading;
}
load();

export function setHomeLayout(l: HomeLayout) {
  touched = true;
  cur = l;
  emit();
  (isDefault(l) ? AsyncStorage.removeItem(KEY) : AsyncStorage.setItem(KEY, JSON.stringify(l))).catch(() => {});
}

export function useHomeLayout(): HomeLayout {
  const [l, set] = useState(cur);
  useEffect(() => { subs.add(set); set(cur); return () => { subs.delete(set); }; }, []);
  return l;
}
