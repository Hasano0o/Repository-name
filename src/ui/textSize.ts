/** حجم الخط المختار — ينقرى متزامن وقت الإقلاع مثل المظهر واللغة، وتغييره يعيد تشغيل التطبيق ثانية. المنطق في utils/textScaleCore. */
import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Updates from 'expo-updates';
import { parseSize, scaleOf, TextSize } from '../utils/textScaleCore';

const PREF_FILE = 'bandly-textsize.txt', WEB_KEY = 'bandly.textsize';

function read(): TextSize {
  try {
    if (Platform.OS === 'web') return parseSize(globalThis.localStorage?.getItem(WEB_KEY));
    const f = new File(Paths.document, PREF_FILE);
    return f.exists ? parseSize(f.textSync().trim()) : 'normal';
  } catch { return 'normal'; }
}
export const TEXT_SIZE: TextSize = read();
export const TEXT_K = scaleOf(TEXT_SIZE);

export async function setTextSize(v: TextSize): Promise<void> {
  if (Platform.OS === 'web') {
    try { globalThis.localStorage?.setItem(WEB_KEY, v); } catch {}
    try { (globalThis as any).location?.reload(); } catch {}
    return;
  }
  try {
    const f = new File(Paths.document, PREF_FILE);
    if (!f.exists) f.create();
    f.write(v);
  } catch {}
  try { await Updates.reloadAsync(); } catch {}
}
