import { RouterDriver } from '../drivers/types';
import { activeOps } from './activeOps';
import { driverById } from '../drivers/registry';
import { readOnlyDriver } from '../drivers/readOnly';
import { SavedRouter, getDevPassword, getPassword, getLabel, setPassword, getRouter } from './routers';
import { assertLanHost } from '../utils/host';
import { getBaseline, saveBaseline } from './baseline';
import { http } from '../drivers/http';
import { diag } from '../services/diag';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { wasRejected, noteRejected, forgetRejected, REJECTED_MSG } from '../utils/savedPassGuard';
import { createRouterLocks, RouterOp, routerBusyError, isRouterBusyError } from './routerLockCore';

interface Sess { d: RouterDriver; authAt: number; }
const sessions = new Map<string, Sess>();

/** بعد كذا نعيد تسجيل الدخول احتياطاً — لو المستخدم غيّر كلمة مرور الراوتر من المتصفح */
const MAX_AGE = 5 * 60 * 1000;

const connecting = new Map<string, Promise<RouterDriver>>();

/**
 * مفتاح الجلسة = نوع الراوتر + عنوانه (مو رقم الراوتر في التطبيق).
 * لو المستخدم أضاف نفس الراوتر مرتين، كانت كل نسخة تسجّل دخول لحالها وتطرد الثانية
 * (الراوتر يقبل جلسة وحدة) — فيطلع «الراوتر يطلّع التطبيق كل ما يدخل» بدون أي جهاز ثاني.
 */
const keyOf = (r: SavedRouter) =>
  // «قراءة بس» بمفتاح لحاله: جلسته ما تنخلط أبداً مع جلسة درايفر يكتب
  `${r.driverId}${r.readOnly ? '#ro' : ''}@${r.host.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '')}`;
const idKey = new Map<string, string>();

/** اتصال واحد لكل راوتر في نفس الوقت — الشاشات والمهام الخلفية تنتظر نفس تسجيل الدخول بدل ما كل وحدة تسجّل لحالها */
export function connect(r: SavedRouter, force = false): Promise<RouterDriver> {
  const k = keyOf(r);
  idKey.set(r.id, k);
  const busy = connecting.get(k);
  if (busy) return busy;
  const p = doConnect(r, force).finally(() => connecting.delete(k));
  connecting.set(k, p);
  return p;
}

async function doConnect(r: SavedRouter, force = false): Promise<RouterDriver> {
  const k = keyOf(r);
  const cur = sessions.get(k);
  if (cur && !force && Date.now() - cur.authAt < MAX_AGE) return cur.d;
  const made = cur ? null : driverById(r.driverId);
  // راوتر «برمج لي جهازي»: الدرايفر يتغلّف — يمر بس التغيير اللي انفتح له (auto.writes)، وغيره يوقف قبل ما يوصله (drivers/readOnly.ts)
  // الجلسة تمسك الغلاف: أي تغيير في auto (اكتشاف / رد الرسيفر) لازم بعده dropSession عشان ينبني من جديد
  // الشاشات تمسك نسخة قديمة من الراوتر — اللي مفتوح له ناخذه من المحفوظ الحين (قفل من الرسيفر لازم يسري)
  const auto = made && r.readOnly ? ((await getRouter(r.id).catch(() => null)) ?? r).auto : undefined;
  const d = cur?.d ?? (made && r.readOnly ? readOnlyDriver(made, { writes: auto?.writes, hide: auto?.hide }) : made);
  if (!d) throw new Error('نوع الراوتر غير مدعوم');
  // ═══ حماية: نتحقق أن العنوان لا يزال محلياً قبل إرسال كلمة المرور.
  // يمنع هجوم تعديل AsyncStorage لإرسال كلمة المرور لخادم خارجي.
  assertLanHost(r.host);
  // ═══ قبل تسجيل الدخول: هل الراوتر أصلاً موجود على الشبكة؟
  // بدونها لو المستخدم على راوتر ثاني، الدخول يجرّب طرق كثيرة وكل وحدة تنتظر مهلتها — دقايق «يتصل…»
  if (r.host !== 'device' && r.host !== 'demo' && !(await reachable(r.host, r.driverId === 'zyxel' ? 12000 : 5000))) {
    throw new Error('الراوتر ما رد — تأكد إنك متصل بشبكته');
  }
  const pw = (await getPassword(r.id)) ?? '';
  if (wasRejected(r.driverId, r.host, r.username, pw)) throw new Error(REJECTED_MSG);
  if (d.setDevPassword) d.setDevPassword(await getDevPassword(r.id));
  diag(`[login] ${r.driverId}${force ? ' (force)' : ''}`);
  try {
    try {
      await d.login(r.host, r.username, pw);
    } catch (e: any) {
      // الكلمة المحفوظة ما نفعت — غالباً الراوتر انضبط مصنع. نجرّب «كلمة الملصق» مرة وحدة بس،
      // وما نجرّب لو الراوتر قريب يقفل الدخول (عشان ما نقفله على المستخدم)
      const msg = String(e?.message ?? e);
      noteRejected(r.driverId, r.host, r.username, pw, msg);
      const label = /كلمة المرور|108006|108002/.test(msg) && !/قفل|مقفول|محاولات كثيرة|محاولة وحدة/.test(msg)
        ? await getLabel(r.id).catch(() => null) : null;
      if (!label?.adminPassword || label.adminPassword === pw) throw e;
      diag(`[login] saved password failed — trying label password`);
      await d.login(r.host, label.username || r.username, label.adminPassword);
      await setPassword(r.id, label.adminPassword).catch(() => {});
      diag(`[login] label password worked — saved it`);
    }
  } finally {
    // لا نحتفظ بكلمة المرور في متغير أطول من اللازم (نتساعد مع GC)
    // لا نقدر "نمسح" متغير نصي في JS، لكن تضييق النطاق يخفف.
  }
  forgetRejected(r.host);
  sessions.set(k, { d, authAt: Date.now() });
  // راوتر حقيقي باقي باسم «راوتر تجريبي» (عدّل التجريبي لراوتره قبل إصلاح الاسم) ← اسم الموديل
  if (r.host !== 'demo' && r.name === 'راوتر تجريبي' && d.name && d.name !== 'راوتر تجريبي') {
    const { id: _i, createdAt: _c, ...rest } = r as any;
    import('./routers').then(m => m.updateRouter(r.id, { ...rest, name: d.name, driverName: r.driverName === 'راوتر تجريبي' ? d.name : r.driverName })).catch(() => {});
  }
  // الإحصائيات: دخول حقيقي لراوتر (مو التجريبي ولا الجوال نفسه)
  if (r.host !== 'demo' && r.host !== 'device' && d.name !== 'راوتر تجريبي') {
    import('../services/stats').then(m => m.markLogin(d.name || r.driverId)).catch(() => {});
  }
  if (!cur) await attachBaseline(r, d);
  // راوتر «برمج لي جهازي»: مرة باليوم نسأل الرسيفر وش أوامر التغيير المفتوحة لبصمته (لو قفلنا شي يسري هنا)
  if (r.readOnly) import('../services/autoprog').then(m => m.refreshCaps(r.id)).catch(() => {});
  return d;
}

/** يعطي الدرايفر إعدادات الراوتر الأصلية — ولو ما عندنا، نحفظها الحين (لو الراوتر نظيف) */
async function attachBaseline(r: SavedRouter, d: RouterDriver) {
  if (!d.useBaseline && !d.readBaseline) return;
  const b = await getBaseline(r.id);
  d.useBaseline?.(b);
  if (b || !d.readBaseline) return;
  // ما ننتظرها — ما تأخّر فتح الشاشة
  d.readBaseline()
    .then(async nb => {
      if (!nb) return;
      await saveBaseline(r.id, nb);
      d.useBaseline?.(nb);
    })
    .catch(() => {});
}

/* ═══ الحجز / طبقة التحكم الموحّدة (القلب في routerLockCore.ts) ═══
 * المفتاح = هوية الراوتر الفعلية (نوعه + عنوانه) مثل الجلسة — مو رقم البطاقة في التطبيق،
 * عشان نفس الراوتر لو مضاف مرتين ما تشتغل عليه عمليتين.
 * فيه عملية شغالة ← الثانية تنرفض فوراً. الحجز يبقى لين العملية تخلص فعلاً (بدون مهلة تفكه).
 * حارس 5G والصيانة الليلية والتبديل حسب الوقت يشيكون isRouterBusyAnywhere ويتخطون لو محجوز.
 */
const locks = createRouterLocks({
  get: k => AsyncStorage.getItem(k),
  set: (k, v) => AsyncStorage.setItem(k, v),
  remove: k => AsyncStorage.removeItem(k),
}, { log: diag });

/** هوية الراوتر الفعلية — نفس مفتاح الجلسة */
export const routerKey = (r: SavedRouter) => keyOf(r);

/** يبقي الراوتر محجوز لين الوعد يخلص (أمر كتابة من مهمة خلفية مثلاً) */
export function holdRouter(r: SavedRouter, p: Promise<unknown>): void {
  locks.holdPromise(keyOf(r), p);
}

/** محجوز في هذا التشغيل للتطبيق */
export function isRouterBusy(r: SavedRouter): boolean {
  return locks.isBusy(keyOf(r));
}

/** محجوز هنا أو في تشغيل ثاني للتطبيق (المهام الخلفية تشتغل أحياناً في ذاكرة منفصلة) */
export function isRouterBusyAnywhere(r: SavedRouter): Promise<boolean> {
  return locks.isBusyAnywhere(keyOf(r));
}

export type { RouterOp };
export { routerBusyError, isRouterBusyError };

/**
 * أي تعديل على الراوتر (تثبيت، فك، ترددات، وضع الشبكة، إعادة تشغيل) يمر من هنا.
 * op: الخطوات اللي جوا عملية شغالة (safeApply داخل فحص، الفك داخل الإرجاع) تمرر العملية نفسها وتكمّل.
 */
export function withRouterLock<T>(
  r: SavedRouter,
  fn: (op: RouterOp) => Promise<T>,
  opts: { op?: RouterOp; label?: string } = {},
): Promise<T> {
  const k = keyOf(r);
  idKey.set(r.id, k);
  // «العملية الحالية»: العمليات اللي لها اسم (مو الخطوات الداخلية) ← زر يرجّع لها من أي شاشة + نتيجتها
  if (opts.op || !opts.label) return locks.withLock(k, fn, opts);
  return locks.withLock(k, async op => {
    const end = activeOps.begin(opts.label!);
    try {
      const v = await fn(op);
      end({ ok: true });
      return v;
    } catch (e) {
      end({ ok: false, msg: String((e as any)?.message ?? e) });
      throw e;
    }
  }, opts);
}

/** أمر كتابة واحد (أو كم أمر مع بعض) بجلسة الراوتر — من خلال الطبقة الموحّدة */
export function routerWrite<T>(
  r: SavedRouter,
  fn: (d: RouterDriver) => Promise<T>,
  opts: { op?: RouterOp; label?: string } = {},
): Promise<T> {
  return withRouterLock(r, () => withSession(r, fn, false), opts);
}

// «إعدادات المصنع»: هواوي يقبل الدخول ويمنع القراءة لين يكتمل معالج الإعداد — إعادة الدخول ما تفيد
const AUTH_FAIL = /(كلمة المرور|جلسة عالقة|جلسة أخرى|محاولات كثيرة|تعذّر تسجيل الدخول|قفل تسجيل الدخول|مستخدم ثاني|إعدادات المصنع|يمنع قراءة الإشارة|108006|108007|108001|108002)/;
const SESSION_GONE = /(ما عندك صلاحية|انتهت الجلسة|رمز الجلسة غير صالح|\b100003\b|\b125002\b|\b125003\b)/;
const NET_FAIL = /(تعذر الاتصال بالراوتر|Network request failed|timed? ?out|timeout|aborted|AbortError|انتهت المهلة|ما رد|ECONN|ENETUNREACH)/i;

/** الراوتر يطلّعنا كل ما دخلنا — غالباً جهاز ثاني ماسك الجلسة (الراوتر يقبل جلسة وحدة) */
const KICKED_MSG = 'الراوتر يطلّع التطبيق كل ما يدخل — غالباً تطبيق «HUAWEI AI Life» أو صفحة الراوتر مفتوحة في جوال أو كمبيوتر ثاني. سكّرها وجرّب مرة ثانية.';
const KICKED_ANY = 'الراوتر يطلّع التطبيق كل ما يدخل — ممكن صفحة الراوتر مفتوحة في جوال أو كمبيوتر ثاني. سكّرها وجرّب مرة ثانية.';
const kickedMsg = (r: SavedRouter) => (/^huawei/.test(r.driverId ?? '') ? KICKED_MSG : KICKED_ANY);
const kickedAt = new Map<string, number>();
/** رد مختصر للتشخيص: كود الخطأ أو أول الكلام */
const short = (m: string) => (m.match(/\b(1\d{5})\b/)?.[1] ?? m.replace(/\s+/g, ' ').slice(0, 28));

export async function withSession<T>(
  r: SavedRouter,
  fn: (d: RouterDriver) => Promise<T>,
  retry = true,
): Promise<T> {
  const d = await connect(r);
  try {
    return await fn(d);
  } catch (e) {
    const msg = String((e as any)?.message ?? e);
    diag(`[session] error: ${short(msg)}`);
    // الراوتر طلّعنا (انتهت الجلسة / دخل أحد من المتصفح / بعد تغيير الإعدادات) —
    // ندخل من جديد ونكمّل مرة وحدة، حتى لو retry=false: الأوامر نفسها تتكرر بأمان (نفس القيم)
    if (SESSION_GONE.test(msg)) {
      // لو طُردنا قبل شوي وما زبط الدخول: نوقف بسرعة بدل ما نعيد مع كل خطوة
      if (Date.now() - (kickedAt.get(keyOf(r)) ?? 0) < 12_000) throw new Error(kickedMsg(r));
      // ندخل من جديد ونعيد — بعض الموديلات (H155 مثلاً) تطرد كل الجلسات بعد تغيير الترددات
      // وتاخذ ثواني لين تقبل دخول جديد، فننتظر أطول شوي كل مرة
      const trail: string[] = [short(msg)];
      for (const wait of [1500, 4000, 8000]) {
        await new Promise(res => setTimeout(res, wait));
        let fresh: RouterDriver | undefined;
        // دخول حقيقي: الدرايفر ما يصدّق «داخل» ويرمي الرموز/الكوكي القديم (هواوي — أخطاء ٢٣–٣٠ أكتوبر)
        try { d.markStale?.(); } catch {}
        try {
          fresh = await connect(r, true);
          return await fn(fresh);
        } catch (e2) {
          const m2 = String((e2 as any)?.message ?? e2);
          trail.push(short(m2));
          if (!SESSION_GONE.test(m2)) throw e2;
        }
        // فيرموير هواوي الجديدة (H155/H158…) ترد 100003 على أي رابط مو موجود — مو طرد!
        // دخلنا للتو: لو قراءة الإشارة شغالة، فالمشكلة إن راوترك ما يدعم هالأمر بالذات
        // الدخول نفسه فشل (مثل 125003) — ما فيه جلسة نفحصها، نكمّل المحاولات
        if (!fresh) continue;
        // رفض «رمز الجلسة» (125002/125003) مو «أمر غير مدعوم» — الراوتر غالباً لسا يعيد الاتصال بعد تغيير
        if (/\b12500[23]\b|رمز الجلسة|انتهت الجلسة/.test(trail[trail.length - 1] ?? '')) continue;
        try {
          if (fresh.getSignal) {
            await fresh.getSignal();
            diag(`[session] 100003 بس الجلسة شغالة → أمر غير مدعوم trail=${trail.join('>')}`);
            const err = new Error('راوترك ما يدعم هالخاصية (الراوتر رفض الأمر وهو داخل) — جرّب خاصية ثانية أو أرسل تشخيص للمطوّر');
            (err as any).unsupported = true;
            throw err;
          }
        } catch (e3) {
          if ((e3 as any)?.unsupported) {
            import('../services/errors').then(m => m.reportError('unsupported', `${String((e as any)?.message ?? e).slice(0, 60)} [${trail.join(' → ')}]`, r)).catch(() => {});
            throw e3;
          }
          trail.push('sig:' + short(String((e3 as any)?.message ?? e3)));
        }
      }
      kickedAt.set(keyOf(r), Date.now());
      diag(`[session] KICKED trail=${trail.join('>')}`);
      // نسجّله عند المطوّر (من أي شاشة) مع تسلسل الردود — مرة باليوم لكل جهاز
      import('../services/errors').then(m => m.reportError('session', `${kickedMsg(r)} [${trail.join(' → ')}]`, r)).catch(() => {});
      throw new Error(kickedMsg(r));
    }
    if (!retry) throw e;
    if (AUTH_FAIL.test(msg)) throw e;
    // انقطاع شبكة/مهلة: إعادة تسجيل الدخول ما تفيد وتصرف محاولات على الراوتر
    if (NET_FAIL.test(msg)) throw e;
    const fresh = await connect(r, true);
    return fn(fresh);
  }
}

/**
 * للخطوات اللي لازم تنجح (إرجاع الإعداد بعد فشل): نتجاهل «طُردنا قبل شوي» ونعيد الدخول
 * بصبر لين maxMs — بعض الموديلات (H155) تطرد الجلسات وترفض الدخول دقيقة بعد تغيير وضع الشبكة،
 * ولو استسلمنا بسرعة يبقى الراوتر على إعداد بلا خدمة.
 */
export async function withSessionPatient<T>(
  r: SavedRouter,
  fn: (d: RouterDriver) => Promise<T>,
  maxMs = 90_000,
  onTry?: (n: number) => void,
): Promise<T> {
  const deadline = Date.now() + maxMs;
  const waits = [0, 3000, 6000, 10000, 15000, 20000];
  let last: unknown;
  for (let i = 0; ; i++) {
    const w = waits[Math.min(i, waits.length - 1)];
    if (i && Date.now() + w > deadline) break;
    if (w) await napUntilBack(r, w, last);
    kickedAt.delete(keyOf(r));
    onTry?.(i);
    try {
      const d = await connect(r, i > 0);
      return await fn(d);
    } catch (e) {
      last = e;
      const m = String((e as any)?.message ?? e);
      // قفل دخول بسبب محاولات كثيرة: ما نزيده. وأمر غير مدعوم: إعادة الدخول ما تفيد
      if (/قفل تسجيل الدخول|محاولات كثيرة|108007|ما يدعم/.test(m) || (e as any)?.unsupported) break;
      // الإرجاع انكتب وقرأناه وما تطابق — إعادة الدخول ما تغيّر النتيجة
      if (Array.isArray((e as any)?.mismatch)) break;
    }
  }
  throw last ?? new Error('ما قدرنا ندخل الراوتر');
}

export function dropSession(id: string) {
  const k = idKey.get(id) ?? id;
  sessions.get(k)?.d.logout().catch(() => {});
  sessions.delete(k);
}

/** ننتظر w — ولو السبب «الجوال ما يوصل الراوتر» نكمّل أول ما يرد بدل ما نكمّل النومة (كانت لين ٢٠ث بين المحاولات) */
async function napUntilBack(r: SavedRouter, w: number, last: unknown): Promise<void> {
  const end = Date.now() + w;
  if (!NET_FAIL.test(String((last as any)?.message ?? last)) || r.host === 'device' || r.host === 'demo') {
    await new Promise(res => setTimeout(res, w));
    return;
  }
  while (Date.now() < end) {
    await new Promise(res => setTimeout(res, Math.min(2000, Math.max(1, end - Date.now()))));
    if (await reachable(r.host, 2500)) return;
  }
}

/**
 * الجوال انقطع ورجع على الواي فاي: الاتصالات المحفوظة (keep-alive) قبل القطع ميتة، وكل طلب يركب على وحدة وينتظر مهلته (٨–١٥ث).
 * ٤ طلبات خفيفة مع بعض تطيّحها مرة وحدة، ولو الراوتر موجود وحدة منها تفتح اتصال جديد وترد.
 */
export async function wakeLan(host: string): Promise<boolean> {
  const h = /^https?:/i.test(host) ? host.replace(/\/+$/, '') : `http://${host}`;
  const got = await Promise.all([1, 2, 3, 4].map(() => http(`${h}/`, { method: 'GET' }, 2500).then(() => true, () => false)));
  const ok = got.filter(Boolean).length;
  if (ok && ok < got.length) diag(`[wait] اتصالات قديمة ميتة: ${got.length - ok} من ${got.length} — تخلصنا منها`);
  return ok > 0;
}

/** أي رد من الراوتر (حتى 404) يعني إنه موجود. نجرب http و https مع بعض، بمهلة قصيرة */
export async function reachable(host: string, ms: number): Promise<boolean> {
  const h = host.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const tryUrl = (u: string) => http(u, { method: 'GET' }, ms).then(() => true);
  const urls = /^https:/i.test(host) ? [`https://${h}/`] : [`http://${h}/`, `https://${h}/`];
  return new Promise<boolean>(resolve => {
    let left = urls.length;
    for (const u of urls) {
      tryUrl(u).then(() => resolve(true), () => { if (--left === 0) resolve(false); });
    }
  });
}
