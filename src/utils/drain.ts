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

/** أكبر قطعة رفع بأندرويد: ٦ اتصالات × ٢ ميقا (× ٢ وقت النسخ) = ٢٤ ميقا بالكثير */
export const ANDROID_MAX_UP = 2_000_000;

let forced: boolean | null = null;
/** للاختبارات بس */
export const _setAndroid = (v: boolean | null) => { forced = v; };

export function isAndroidApp(): boolean {
  if (forced !== null) return forced;
  try { return require('react-native').Platform.OS === 'android'; } catch { return false; }
}

/** سقف القطعة حسب الجهاز */
export const capChunk = (bytes: number) => (isAndroidApp() ? Math.min(bytes, ANDROID_MAX_CHUNK) : bytes);

/** سقف قطعة الرفع حسب الجهاز */
export const capUp = (bytes: number) => (isAndroidApp() ? Math.min(bytes, ANDROID_MAX_UP) : bytes);

const UP_STEP = 250_000;
const UP_CACHE_MAX = 12_000_000;
/**
 * نصوص الرفع: الحجم يتقرّب لـ ٢٥٠ ألف عشان نفس النص يتكرر استخدامه، والمحفوظ له سقف.
 * قبل (٢ يناير): كل قطعة حجمها يختلف بكم بايت ← نص جديد بالميقات ينحفظ لكل قطعة لين يخلص الاختبار.
 */
export function upPayloads() {
  const cache = new Map<number, string>();
  let held = 0;
  return {
    size: (n: number) => Math.max(UP_STEP, Math.floor(n / UP_STEP) * UP_STEP),
    get(n: number): string {
      let p = cache.get(n);
      if (!p) {
        if (held + n > UP_CACHE_MAX) { cache.clear(); held = 0; }
        p = '0'.repeat(n);
        cache.set(n, p);
        held += n;
      }
      return p;
    },
    held: () => held,
  };
}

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

/**
 * يرفع نص للقياس ← حجمه. أندرويد بـ XHR: طلب fetch حق Expo (NativeRequest) يبقى ماسك كل بيانات الرفع في ذاكرة
 * أندرويد بعد ما يخلص لين Hermes ينظّف — ٦ اتصالات × ١٠ ميقا تتراكم مئات الميقا (٢ يناير ٢٠٢٧، بقية أعطال 1.1.6).
 */
export async function pushUp(url: string, body: string, signal?: AbortSignal, timeoutMs = 15000): Promise<number> {
  if (isAndroidApp()) { await viaXhr(url, signal, timeoutMs, body); return body.length; }
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  const onOuter = () => ctrl.abort();
  signal?.addEventListener?.('abort', onOuter);
  try {
    const r = await fetch(url, { method: 'POST', body, signal: ctrl.signal });
    clearTimeout(t);
    await r.text();
    return body.length;
  } finally {
    clearTimeout(t);
    signal?.removeEventListener?.('abort', onOuter);
  }
}

/**
 * طلب يهمنا منه «رد ولا ما رد» بس: بأندرويد الرد اللي ما ينقرا يبقى كامل في الذاكرة (ResponseSink) لين Hermes ينظّف.
 * نقراه بدون ما ننتظره. غير أندرويد ما يسوي شي.
 */
export function dropBody(r: { text?: () => Promise<unknown>; bodyUsed?: boolean } | null | undefined): void {
  if (!r || !isAndroidApp()) return;
  try { if (!r.bodyUsed) r.text?.().catch(() => {}); } catch {}
}

/** body موجود = رفع (POST)، وبدونه تنزيل */
function viaXhr(url: string, signal: AbortSignal | undefined, headerTimeoutMs: number, body?: string): Promise<number> {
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
    if (body === undefined) { x.open('GET', url); x.responseType = 'blob'; }
    else { x.open('POST', url); x.setRequestHeader('Content-Type', 'text/plain'); }
    x.onreadystatechange = () => { if (x.readyState >= 2) clearTimeout(t); };
    // التحرير برا end: حتى لو وصل الرد بعد الإلغاء ما يبقى في الذاكرة
    x.onload = () => { const n = body === undefined ? releaseBlob(x) : body.length; end(() => resolve(n)); };
    x.onerror = () => end(() => reject(new Error('network')));
    x.ontimeout = () => end(() => reject(new Error('timeout')));
    if (body === undefined) x.send(); else x.send(body);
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
