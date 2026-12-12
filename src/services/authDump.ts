/**
 * صفحات الراوتر اللي ما تنفتح إلا بعد الدخول (٣١ أكتوبر — FiberHome LG6851F الجديد).
 * «جهاز جديد» يسحب بدون دخول، فصفحة الإعدادات (main.html) ما وصلتنا وما نعرف أسماء أوامر الحفظ.
 * هنا: «أرسل تشخيص» ← لكل راوتر محفوظ درايفره يطلب صفحات بعد الدخول (afterLoginPages) ← ندخل (أو نستخدم
 * الجلسة الحالية) ← نسحبها GET بس بنفس قواعد «جهاز جديد» (حذف الأسرار، الشبكة المحلية بس) ← zip للبوت
 * باسم فيه «AUTH». والصفحة اللي ما وصلت تنكتب في README مع رد الراوتر (عشان نعرف ليش).
 */
import { listRouters, SavedRouter } from '../store/routers';
import { connect, dropSession } from '../store/sessions';
import { driverById } from '../drivers/registry';
import { collectRouterFiles, sendRouterFiles, scrub, DumpFile } from './routerDump';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { RouterDriver } from '../drivers/types';
import { MODELS, ModelProfile } from '../drivers/models';
import { diagText } from './errors';
import { fullDumpEligible, fullDumpFingerprint, fullDumpKnown } from './fullDumpRule';
import { LIVE_BASE } from './live';
import { judgeDump } from '../utils/dumpQuality';
import { reportError } from './errors';

/** راوتر واحد (زر صفحة الراوتر) — null = درايفره ما يحتاج شي */
export async function sendAfterLoginPagesFor(r: SavedRouter, onStep?: (msg: string) => void): Promise<string | null> {
  const d = await connect(r);
  if (!(d.afterLoginPages?.() ?? []).length) return null;
  await d.prepareAfterLogin?.().catch(() => {});
  // بعد التجهيز — بعض الدرايفرات تكمّل القائمة منه (BE3: بصمة ملفات الصفحات)
  const pages = d.afterLoginPages?.() ?? [];
  const model = `${(r.driverName || r.name || r.driverId).slice(0, 40)}-AUTH`;
  onStep?.('نسحب صفحة الإعدادات…');
  const { files, skipped } = await collectRouterFiles(r.host, n => onStep?.(`نسحب صفحة الإعدادات… ${n}`), { start: pages, afterLogin: true, headers: d.authHeaders?.(), fetcher: d.fetchAuthPage ? (x: string) => d.fetchAuthPage!(x) : undefined });
  // الراوتر ممكن يحوّل main.html لصفحة البداية/الدخول (302 يتبعه fetch لحاله) ← هذا مو صفحة الإعدادات
  const loginish = (t: string) => t.length < 6000 && /frmLoad\s*\(|login\.html\?|js\/login\.js|DO_WEB_LOGIN/.test(t);
  const got = pages.filter(p => files.some(f => f.p === p && !loginish(f.t)));
  const authVerdict = judgeDump(files, { need: pages });
  if (!authVerdict.ok) reportError('auth-thin', `${r.driverId} · ${authVerdict.why} · حقيقي ${authVerdict.real} من ${authVerdict.total}`, r);
  // حتى لو ما وصل شي نرسل ملف صغير فيه السبب — عشان يبان في البوت وما نخمّن
  const send = files.length ? files : [{ p: '/_bandly/auth-miss.txt', t: skipped.filter(x => x.startsWith('✗')).join('\n') || 'ما وصل ولا ملف' }];
  // تفاصيل الجهاز (الموديل/الفيرموير/المودم — ZLT يقرأ المودم بأوامر AT قراءة بس) + التشخيص — كانت تجي في FULL بس،
  // و«أرسل تشخيص» من X300A (٢٢ نوفمبر) وصل صفحات بدون ما نعرف المودم
  try {
    const det = d.getDeviceDetails ? await d.getDeviceDetails().catch(() => null) : null;
    if (det) send.push({ p: '/_bandly/device.txt', t: scrub([`model: ${det.model ?? '—'}`, `software: ${det.software ?? '—'}`, `hardware: ${det.hardware ?? '—'}`, `operator: ${det.operator ?? '—'}`].join('\n')) });
    send.push({ p: '/_bandly/diag.txt', t: scrub(diagText('صفحات بعد الدخول (AUTH)', { driverName: model })) });
  } catch {}
  onStep?.(`نرسل ${send.length} ملف…`);
  const res = await sendRouterFiles(send, { model, host: r.host, skipped });
  if (!res.ok) return 'صفحة الإعدادات ما وصلت للمطوّر — تأكد من النت وجرّب مرة ثانية';
  if (got.length && authVerdict.ok) return `✓ وصلت صفحة الإعدادات للمطوّر (${res.sent} ملف) — شكراً لك. نشتغل على الأجهزة بالدور، ونعلن في القروب أول ما يجهز`;
  if (got.length) return `⚠️ وصلت ملفات بس ${authVerdict.why} — وصل السبب للمطوّر ويصلحه`;
  return 'الراوتر ما عطى صفحة الإعدادات — وصل السبب للمطوّر';
}

/** كل الراوترات المحفوظة اللي درايفرها يطلب صفحات بعد الدخول («أرسل تشخيص») */
export async function sendAfterLoginPages(onStep?: (msg: string) => void): Promise<string | null> {
  const notes: string[] = [];
  for (const r of await listRouters()) {
    if (r.host === 'demo' || r.host === 'device') continue;
    // ما ندخل راوتر درايفره ما يطلب شي (ZTE/هواوي جلسة وحدة — ما نطردهم على الفاضي)
    if (!driverById(r.driverId)?.afterLoginPages) continue;
    try {
      const n = await sendAfterLoginPagesFor(r, onStep);
      if (n) notes.push(n.replace(/ — شكراً لك$/, ''));
    } catch { /* مو على شبكته / الدخول فشل — التشخيص نفسه وصل */ }
  }
  return notes.length ? notes.join(' · ') : null;
}

/* ═══ ملفات الراوتر الشاملة (FULL) — مرة وحدة لكل راوتر/فيرموير غير مؤكد (٣١ أكتوبر) ═══
 * اللي فتح FiberHome كامل: ملفات الصفحة قبل وبعد الدخول. هنا نفسها لأي راوتر مو مؤكد (MC801A العادي، زيكسل، U30…):
 * zip واحد = صفحات الراوتر (بجلسة التطبيق — نفس الكوكي) + الفحوص الحية + سبب كل ملف ما وصل + ملخص التشخيص.
 * بموافقة المستخدم (كرت في صفحة الراوتر). بعد ما يوصل: ما يطلع مرة ثانية لنفس الراوتر ونفس الفيرموير.
 */
const FULL_KEY = (id: string) => `bandly.fullDump.${id}`;

/** يحتاج الراوتر نرسل ملفاته؟ يرجّع «بصمة» الموديل/الفيرموير لو يحتاج، وإلا null. d = جلسة شغالة */
export async function fullDumpNeeded(r: SavedRouter, d: RouterDriver): Promise<string | null> {
  if (r.host === 'demo' || r.host === 'device') return null;
  if (d.pageFilesKnown?.()) return null;
  const prof: ModelProfile | null = d.identify ? await d.identify().catch(() => null) : null;
  if (!fullDumpEligible(r.driverId, prof, MODELS.huawei.id)) return null;
  const soft = d.getDeviceDetails ? (await d.getDeviceDetails().catch(() => null))?.software : undefined;
  const fp = fullDumpFingerprint(prof?.id ?? r.driverId, soft);
  let sent: string | null = null;
  try { sent = await AsyncStorage.getItem(FULL_KEY(r.id)); } catch {}
  if (sent === fp) return null;
  // ملفاته وصلتنا من عضو ثاني؟ ← ما نطلب مرة ثانية (قرار حسن ٨ نوفمبر: الكرت بس للأجهزة الجديدة)
  if (fullDumpKnown(fp, prof?.id ?? r.driverId, await fetchFullKnown())) return null;
  return fp;
}

let knownCache: { at: number; v: { fps: string[]; models: string[] } | null } | null = null;
async function fetchFullKnown(): Promise<{ fps: string[]; models: string[] } | null> {
  if (knownCache && Date.now() - knownCache.at < 10 * 60_000) return knownCache.v;
  let v: { fps: string[]; models: string[] } | null = null;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 5000);
  try {
    const r = await fetch(`${LIVE_BASE}/live-api/community/full-known`, { signal: ctrl.signal });
    if (r.ok) {
      const j: any = await r.json();
      if (Array.isArray(j?.fps) && Array.isArray(j?.models)) v = { fps: j.fps.map(String), models: j.models.map(String) };
    }
  } catch {} finally { clearTimeout(t); }
  knownCache = { at: Date.now(), v };
  return v;
}

export async function sendFullRouterFiles(r: SavedRouter, fp: string, onStep?: (msg: string) => void): Promise<string> {
  const d = await connect(r);
  const prof = d.identify ? await d.identify().catch(() => null) : null;
  const label = (prof?.label || r.driverName || r.name || r.driverId).slice(0, 40);
  onStep?.('نجمع ملفات الراوتر…');
  // من "/" (مثل «جهاز جديد» بالفحوص الحية) + صفحات بعد الدخول لو الدرايفر يعرفها — والكوكي من جلسة التطبيق
  if ((d.afterLoginPages?.() ?? []).length) await d.prepareAfterLogin?.().catch(() => {});
  const start = ['/', ...(d.afterLoginPages?.() ?? [])];
  const { files, skipped } = await collectRouterFiles(r.host, n => onStep?.(`نجمع ملفات الراوتر… ${n}`), { start, headers: d.authHeaders?.(), fetcher: d.fetchAuthPage ? (x: string) => d.fetchAuthPage!(x) : undefined });
  // ١٢ ديسمبر: نحكم بالمحتوى قبل ما نقول «وصلت» — لو ما فيه صفحات بعد الدخول حقيقية (صفحة دخول/SessionTimeout/404)
  // نعيد الجمع مرة (دخول جديد)، ولو بقى فاضي نرسله «thin» (الرسيفر ما يحسبه معروف) وما نخفي الكرت
  let got = { files, skipped };
  let verdict = judgeDump(files);
  if (!verdict.ok) {
    onStep?.('ما وصلنا لصفحات الإعدادات — نعيد الدخول ونجرّب مرة ثانية…');
    try {
      dropSession(r.id);
      const d2 = await connect(r);   // دخول جديد بالكلمة المحفوظة
      if ((d2.afterLoginPages?.() ?? []).length) await d2.prepareAfterLogin?.().catch(() => {});
      const again = await collectRouterFiles(r.host, n => onStep?.(`نجمع ملفات الراوتر… ${n}`), { start: ['/', ...(d2.afterLoginPages?.() ?? [])], headers: d2.authHeaders?.(), fetcher: d2.fetchAuthPage ? (x: string) => d2.fetchAuthPage!(x) : undefined });
      const v2 = judgeDump(again.files);
      if (v2.real >= verdict.real) { got = again; verdict = v2; }
    } catch {}
  }
  const thin = !verdict.ok;
  if (thin) reportError('full-thin', `${r.driverId} · ${verdict.why} · حقيقي ${verdict.real} من ${verdict.total}`, r);
  const extra: DumpFile[] = [
    { p: '/_bandly/router.txt', t: scrub([`driver: ${r.driverId}`, `model: ${label}`, `profile: ${prof?.id ?? '—'}`, `fingerprint: ${fp}`, `quality: ${thin ? 'thin' : 'ok'} (real ${verdict.real}/${verdict.total})`].join('\n')) },
    { p: '/_bandly/diag.txt', t: scrub(diagText('ملفات الراوتر الشاملة', { driverName: label })) },
  ];
  const send = [...got.files, ...extra];
  onStep?.(`نرسل ${send.length} ملف…`);
  const res = await sendRouterFiles(send, { model: `${label}-FULL${thin ? '-THIN' : ''}`, host: r.host, skipped: got.skipped });
  if (!res.ok) return 'ما وصلت الملفات للمطوّر — تأكد من النت وجرّب مرة ثانية';
  if (thin) return `⚠️ دخلنا راوترك بس ${verdict.why} — وصل السبب للمطوّر ويصلحه، والكرت يبقى عشان ترسلها بضغطة بعد التحديث`;
  try { await AsyncStorage.setItem(FULL_KEY(r.id), fp); } catch {}
  return `✓ وصلت ملفات راوترك للمطوّر (${res.sent} ملف) — شكراً لك. نشتغل على الأجهزة بالدور، ونعلن في القروب أول ما يجهز`;
}
