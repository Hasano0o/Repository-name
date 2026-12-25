/** تصميم القراءة في صفحة الراوتر: الجديد (نيون — حسن ٢٥ ديسمبر) أو «التصميم القديم» — العضو يبدّل بزر، ومحفوظ على الجوال.
 * الافتراضي (٢٦ ديسمبر): 4G/5G على القديم — حسن رجّع النيون من السيرفر بعد نشره بـ ١٧ دقيقة؛ الألياف على الجديد. */
import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ReadingDesign = 'neo' | 'old';
const KEY = 'bandly.readingDesign';
/** null = العضو ما اختار ← الافتراضي حسب نوع الراوتر */
let cur: ReadingDesign | null = null;
let touched = false;
const subs = new Set<(d: ReadingDesign | null) => void>();
AsyncStorage.getItem(KEY).then(v => { if ((v === 'old' || v === 'neo') && !touched) { cur = v; subs.forEach(f => f(cur)); } }).catch(() => {});

export function setReadingDesign(d: ReadingDesign) {
  touched = true;
  cur = d;
  subs.forEach(f => f(cur));
  AsyncStorage.setItem(KEY, d).catch(() => {});
}
export function useReadingDesign(fiber: boolean): ReadingDesign {
  const [d, set] = useState(cur);
  useEffect(() => { subs.add(set); set(cur); return () => { subs.delete(set); }; }, []);
  return d ?? (fiber ? 'neo' : 'old');
}
