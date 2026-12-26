/**
 * تنزيل نقيس حجمه بس ونرميه (اختبارات السرعة، حِمل الألعاب، تصحية 5G) — بدون ما تتراكم البيانات في ذاكرة أندرويد.
 * ─────────────────────────────────────────────
 * ٢٦ ديسمبر: أغلب أعطال 1.1.6 في قوقل بلاي OutOfMemoryError، وأكبرها ResponseSink.finalize:
 *  • fetch حق Expo SDK 57: ‏blob() = ‏arrayBuffer() + نسخة ثانية للمخزن الأصلي عن طريق JS، والـ ByteBuffer المباشر
 *    ما يتحرر إلا لما Hermes ينظّف — ومع خط سريع تتراكم مئات الميقا قبل ما ينظّف.
 * الحل بأندرويد: XHR بـ responseType='blob' (نسخة وحدة أصلية ما تمر على JS) و close() على طول = تتحرر فوراً.
 * الآيفون والويب والكمبيوتر: نفس طريقتهم القديمة.
 * منطق صافي بدون import لـ react-native (الاختبارات تشغّله بـ node) — tests/drain.test.ts.
 */

/** أكبر قطعة تنزيل بأندرويد: ٨ اتصالات × ٥ ميقا (× ٢ وقت النسخ) = ٨٠ ميقا بالكثير، والجوالات الضعيفة سقفها ١٢٨–٢٥٦ */
export const ANDROID_MAX_CHUNK = 5_000_000;

let forced: boolean | null = null;
/** للاختبارات بس */
export const _setAndroid = (v: boolean | null) => { forced = v; };

export function isAndroidApp(): boolean {
  if (forced !== null) return forced;
  try { return require('react-native').Platform.OS === 'android'; } catch { return false; }
}

/** سقف القطعة حسب الجهاز */
export const capChunk = (bytes: number) => (isAndroidApp() ? Math.min(bytes, ANDROID_MAX_CHUNK) : bytes);

/** يحرر بيانات XHR من الذاكرة الأصلية ويرجع حجمها. لازم بعد كل blob: لو ما قرينا response ما ينعرف له صاحب وما يتحرر أبداً */
export function releaseBlob(x: { response?: any }): number {
  try {
    const b = x.response;
    const size = Number(b?.size) || 0;
    b?.close?.();
    return size;
  } catch { return 0; }
}

const abortError = () => Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' });

/** ينزّل الرابط ويرميه ← عدد البايتات. headerTimeoutMs: مهلة وصول الرد نفسه (مو كامل التنزيل) */
export async function drainGet(url: string, signal?: AbortSignal, headerTimeoutMs = 15000): Promise<number> {
  return isAndroidApp() ? viaXhr(url, signal, headerTimeoutMs) : viaFetch(url, signal, headerTimeoutMs);
}

function viaXhr(url: string, signal: AbortSignal | undefined, headerTimeoutMs: number): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    if (signal?.aborted) { reject(abortError()); return; }
    const x = new XMLHttpRequest();
    let settled = false;
    const end = (f: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(t);
      signal?.removeEventListener?.('abort', stop);
      f();
    };
    const stop = () => end(() => { reject(abortError()); try { x.abort(); } catch {} });
    const t = setTimeout(stop, headerTimeoutMs);
    signal?.addEventListener?.('abort', stop);
    x.open('GET', url);
    x.responseType = 'blob';
    x.onreadystatechange = () => { if (x.readyState >= 2) clearTimeout(t); };
    // التحرير برا end: حتى لو وصل الرد بعد الإلغاء ما يبقى في الذاكرة
    x.onload = () => { const n = releaseBlob(x); end(() => resolve(n)); };
    x.onerror = () => end(() => reject(new Error('network')));
    x.ontimeout = () => end(() => reject(new Error('timeout')));
    x.send();
  });
}

async function viaFetch(url: string, signal: AbortSignal | undefined, headerTimeoutMs: number): Promise<number> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), headerTimeoutMs);
  const onOuter = () => ctrl.abort();
  signal?.addEventListener?.('abort', onOuter);
  if (signal?.aborted) ctrl.abort();
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    clearTimeout(t); // المهلة للرد بس — القطعة الكبيرة على خط بطيء تاخذ وقتها
    const b = await r.blob();
    const n = b.size;
    try { (b as any).close?.(); } catch {}
    return n;
  } finally {
    clearTimeout(t);
    signal?.removeEventListener?.('abort', onOuter);
  }
}
