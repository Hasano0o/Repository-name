/** تصميم القراءة في صفحة الراوتر: الجديد (نيون — حسن ٢٥ ديسمبر) أو «التصميم القديم» — العضو يبدّل بزر، ومحفوظ على الجوال. */
import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ReadingDesign = 'neo' | 'old';
const KEY = 'bandly.readingDesign';
let cur: ReadingDesign = 'neo';
let touched = false;
const subs = new Set<(d: ReadingDesign) => void>();
AsyncStorage.getItem(KEY).then(v => { if (v === 'old' && !touched) { cur = 'old'; subs.forEach(f => f(cur)); } }).catch(() => {});

export function setReadingDesign(d: ReadingDesign) {
  touched = true;
  cur = d;
  subs.forEach(f => f(cur));
  (d === 'old' ? AsyncStorage.setItem(KEY, d) : AsyncStorage.removeItem(KEY)).catch(() => {});
}
export function useReadingDesign(): ReadingDesign {
  const [d, set] = useState(cur);
  useEffect(() => { subs.add(set); set(cur); return () => { subs.delete(set); }; }, []);
  return d;
}
