import { hostOnly, isLanHost } from '../utils/host';
import { diag, describeReq, describeRes } from '../services/diag';

/**
 * طبقة HTTP الموحدة لكل درايفرات الراوترات.
 *
 * ═══ ضمانات أمنية ═══
 * 1. ترفض أي URL ليس في شبكة محلية (192.168/10/172/127/link-local/IPv6-local).
 * 2. تفرض timeout على كل طلب (افتراضي 8 ثواني).
 * 3. لا تتبع redirects إلى hosts خارجية — يتم رفض الرد.
 *
 * ⚠️ للطلبات الخارجية (Cloudflare speedtest، إلخ):
 *    استخدم fetch() مباشرة، لا تستخدم http().
 */
/** قراءة الرد (text/json/arrayBuffer) بمهلة — بعض الراوترات ترسل الرأس وتعلق بالباقي،
 *  وفي الآيفون ممكن الطلب يعلق للأبد لو التطبيق راح للخلفية. */
function guardBody(res: Response, ms: number): Response {
  const wrap = <K extends 'text' | 'json' | 'arrayBuffer'>(k: K) => {
    const orig = (res as any)[k].bind(res);
    (res as any)[k] = () => new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('الراوتر ما رد — تأكد إنك متصل بشبكته')), ms);
      orig().then((v: unknown) => { clearTimeout(t); resolve(v); }, (e: unknown) => { clearTimeout(t); reject(e); });
    });
  };
  try { wrap('text'); wrap('json'); wrap('arrayBuffer'); } catch {}
  return res;
}

/**
 * النسخة المثبّتة تقبل شهادات الراوترات الذاتية (https محلي)؟ — يتعبّى من app/_layout.tsx
 * (هنا بدون react-native عشان الاختبارات). افتراضياً لا.
 */
let lanTlsFlag: () => boolean = () => false;
export function setLanTlsFlag(f: () => boolean) { lanTlsFlag = f; }
/** خطأ شهادة/TLS: الآيفون «A TLS error… / An SSL error…» · أندرويد SSLHandshake / Trust anchor / CertPath / Hostname not verified */
export const TLS_ERR = /(TLS|SSL|certificate|Trust anchor|CertPath|not verified|handshake)/i;

/**
 * الآيفون (ATS) منع http على اسم مو في app.json المثبّت. على عنوان IP يعني: الراوتر **رد** وحوّلنا لاسمه (my.5g.device)،
 * والآيفون وقف التحويل — مو «ما فيه راوتر» (عضو Aurora ٢٧ ديسمبر: كل المسارات انرفضت بـ ٦–٨ms حتى /api.cgi).
 */
export const isAtsError = (e: any): boolean => /App Transport Security/i.test(String(e?.message ?? e ?? ''));

/** عنوان ← الاسم اللي يبيه الراوتر في ترويسة Host. مؤقت (نفس العنوان ممكن يكون راوتر ثاني بعدين) */
const HOST_TTL = 5 * 60_000;
const hostAlias = new Map<string, { name: string; at: number }>();
const atsBlock = new Map<string, { name: string; at: number }>();
/** الآيفون منعنا من هالعنوان قبل شوي وما قدرنا نتخطاه؟ يرجّع الاسم («؟» لو ما عرفناه) */
export function atsBlockedName(host: string): string | null {
  const b = atsBlock.get(hostOnly(host));
  return b && Date.now() - b.at < 60_000 ? b.name : null;
}
function plainHeaders(h: any): Record<string, string> {
  if (!h) return {};
  if (typeof h.forEach === 'function' && !Array.isArray(h)) { const o: Record<string, string> = {}; h.forEach((v: string, k: string) => { o[k] = v; }); return o; }
  return Array.isArray(h) ? Object.fromEntries(h) : { ...h };
}
/** وين يبي يودّينا الرد؟ اسم راوتر معروف على http بس، غيره null */
function redirectName(r: Response, url: string): string | null {
  try {
    const raw = r.headers?.get?.('location');
    if (!raw) return null;
    const loc = new URL(raw, url);
    diag(`[ats] الراوتر يحوّل: ${r.status} ← ${loc.protocol}//${loc.host.slice(0, 60)}`);
    return loc.protocol === 'http:' && /[a-z]/i.test(loc.hostname) && isLanHost(loc.hostname) ? loc.hostname : null;
  } catch { return null; }
}

export async function http(
  url: string,
  init: RequestInit = {},
  timeoutMs = 8000,
): Promise<Response> {
  // ── 1. فحص host
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('عنوان غير صالح');
  }
  if (!isLanHost(parsed.host)) {
    throw new Error('رفض: عنوان غير محلي');
  }

  // ── 2. تنفيذ الطلب
  const what = describeReq(url, init);
  const t0 = Date.now();
  const ctrl = new AbortController();
  // أندرويد: الإلغاء بالمهلة يطلع «Fetch request has been canceled» مو AbortError — كنا نكتبه «تعذر الاتصال» وهو مهلة
  let timedOut = false;
  const t = setTimeout(() => { timedOut = true; ctrl.abort(); }, timeoutMs);
  try {
    const ip = parsed.hostname;
    const send = (name?: string, extra?: RequestInit) => fetch(url, {
      ...init,
      ...(name ? { headers: { ...plainHeaders(init.headers), Host: name } } : {}),
      // الافتراضي: جرة الكوكيز حق النظام. هواوي على الآيفون يدير الكوكي بنفسه (omit) — انظر huawei/index.ts
      credentials: (init as any).credentials ?? 'include',
      ...extra,
      signal: ctrl.signal,
    });
    const known = hostAlias.get(ip);
    const name = known && Date.now() - known.at < HOST_TTL ? known.name : undefined;
    let res: Response;
    try {
      res = await send(name);
    } catch (e) {
      // name موجود = الطريقة نفعت قبل، وهالمسار لحاله يتحوّل (مو موجود في الراوتر) — ما نلغيها (٢٧ ديسمبر ٩:٤٣: كنا نلغيها فينقطع الدخول)
      if (name || !isAtsError(e) || !/^\d+\.\d+\.\d+\.\d+$/.test(ip)) throw e;
      // نفس الطلب بدون ما نتبع التحويل (مو «/» — الآيفون يجاوب عنها من الكاش). الطلب الأول ما وصل لوجهته، فإعادته آمنة حتى لو POST
      const raw = await send(undefined, { redirect: 'manual' });
      if (raw.status < 300 || raw.status >= 400) {
        diag(`[ats] بدون متابعة التحويل رد ${raw.status} ${parsed.pathname}`);
        res = raw;
      } else {
        const to = redirectName(raw, url);
        if (!to) { atsBlock.set(ip, { name: '؟', at: Date.now() }); throw e; }
        try {
          res = await send(to).catch(e2 => {
            if (!isAtsError(e2)) throw e2;
            diag(`[ats] Host: ${to} ما نفع على ${parsed.pathname} — نجرّب بدون كوكيز`);
            return send(to, { credentials: 'omit' });
          });
        } catch (e3) {
          if (isAtsError(e3)) { diag(`[ats] Host: ${to} ما نفع على ${parsed.pathname}`); atsBlock.set(ip, { name: to, at: Date.now() }); }
          throw e3;
        }
        diag(`[ats] Host: ${to} نفع ✓ (${res.status} ${parsed.pathname})`);
        hostAlias.set(ip, { name: to, at: Date.now() });
        atsBlock.delete(ip);
      }
    }

    // ── 3. بعد الرد: نتحقق أن الـ final URL (بعد redirects) ما زال محلياً
    //     إن كان خارجياً، نرفض الرد لمنع أي استخدام عرضي.
    try {
      const finalUrl = new URL(res.url);
      if (!isLanHost(finalUrl.host)) {
        // اسم الوجهة بس (بدون مسار) — نعرف منه اسم الراوتر (H112-370 أندرويد ٣١ أكتوبر: «redirect خارجي» بدون ما نعرف لوين)
        throw new Error(`رفض: redirect خارجي (${finalUrl.hostname.slice(0, 60)})`);
      }
    } catch (e: any) {
      // خطأ URL parsing فقط — نتجاهله (الحالة النادرة)
      if (String(e?.message ?? '').startsWith('رفض: redirect خارجي')) throw e;
    }

    // التشخيص: نسجّل كود الرد لما ينقرى النص (بدون المحتوى)
    const st = res.status;
    try {
      const origText = res.text.bind(res);
      (res as any).text = () => origText().then((tx: string) => {
        diag(`${what} → ${st} ${Date.now() - t0}ms ${describeRes(url, tx)}`);
        return tx;
      });
    } catch {}
    return guardBody(res, timeoutMs);
  } catch (e: any) {
    diag(`${what} ✗ ${Date.now() - t0}ms ${e?.name === 'AbortError' || timedOut ? 'timeout' : isAtsError(e) ? 'ATS (تحويل ممنوع)' : String(e?.message ?? e).slice(0, 40)}`);
    if (e?.name === 'AbortError' || timedOut) {
      throw new Error('الراوتر ما رد — تأكد إنك متصل بشبكته');
    }
    if (String(e?.message ?? '').startsWith('رفض: redirect خارجي') || e?.message === 'رفض: عنوان غير محلي') {
      throw e;
    }
    // الراوتر حوّلنا لـ https بشهادة ذاتية (H112-370 من Three): النسخ القديمة ترفضها — نقول له يحدّث بدل «تعذر الاتصال»
    if (TLS_ERR.test(String(e?.message ?? e))) {
      throw new Error(lanTlsFlag()
        ? `الاتصال المشفّر بالراوتر فشل (${what.split(' ').slice(0, 2).join(' ')})`
        : 'راوترك يفتح صفحته باتصال مشفّر (https) — يحتاج آخر نسخة من Bandly من المتجر');
    }
    // نذكر الطلب اللي انقطع (المسار بس، بدون أي قيم) — الراوتر يرد على غيره، فنعرف وش اللي يقطعه بالضبط
    const err: any = new Error(`تعذر الاتصال بالراوتر (${what.split(' ').slice(0, 2).join(' ')})`);
    err.raw = String(e?.message ?? e).slice(0, 200);   // الخطأ الأصلي (ProtocolException…) — الدرايفر يقرر يعيد ولا لا
    throw err;
  } finally {
    clearTimeout(t);
  }
}
