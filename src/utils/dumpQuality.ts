/**
 * هل الملفات اللي جمعناها فيها صفحات ما بعد الدخول فعلاً؟ (١٢ ديسمبر — طلب حسن: «اتفقنا الأمر يسحب كل شي من أول مرة»)
 * قبل: الجامع يرسل أي شي ويقول للعضو «✓ وصلت، شكراً» حتى لو كل الردود صفحة الدخول أو «SessionTimeout» أو 404
 * (H188A فودافون مصر: ٦ ملفات بس) ← نطلب من العضو مرة ثانية بعد كل إصلاح.
 * الحين: نحكم بالمحتوى — ملف «حقيقي» = مو ملفاتنا (_bandly) ولا «/» ولا صفحة دخول/انتهت الجلسة/خطأ.
 * منطق صافي (ينختبر في node).
 */
export interface DumpFileLite { p: string; t: string }

const LOGINISH = /SessionTimeout|session\s*(time\s*out|expired)|not\s*logged|NO_AUTH|\b100003\b|login_need_refresh|\bshowloginPage\b|انتهت الجلسة/i;
const NOTFOUND = /<title>\s*40[134]\b|404 Not Found|403 Forbidden|Page Not Found/i;
const LOGIN_FORM = /type=["']?password/i;

export function isRealFile(f: DumpFileLite): boolean {
  // tpsu/tpax/deco: ردود الراوتر نفسه بعد الدخول محفوظة بهالمسار (MR505 ٢٩ ديسمبر و AX12 ٢ يناير: وصلت كلها وانحسبت صفر)
  if ((/^\/_bandly\//.test(f.p) && !/^\/_bandly\/(tpsu|tpax|deco)\//.test(f.p)) || f.p === '/' || f.p === '/index.html') return false;
  const t = f.t ?? '';
  if (t.trim().length < 40) return false;
  if (NOTFOUND.test(t)) return false;
  // ردود قصيرة تقول «سجّل دخول» / صفحة دخول بدل الصفحة المطلوبة
  if (t.length < 8000 && LOGINISH.test(t)) return false;
  if (t.length < 4000 && LOGIN_FORM.test(t) && !/\.js(\?|$)/.test(f.p)) return false;
  return true;
}

export interface DumpVerdict { ok: boolean; real: number; total: number; why?: string }

/**
 * min: أقل عدد ملفات حقيقية نقبله (افتراضي ٣). FULL من صفحة «/» بس + ملفات JS ثابتة ممكن تعدّي —
 * عشان كذا AUTH (صفحات بعد الدخول بالاسم) يمرر `need` = الصفحات اللي طلبناها، ونحسب كم منها رجع حقيقي.
 */
export function judgeDump(files: DumpFileLite[], opts: { min?: number; need?: string[] } = {}): DumpVerdict {
  const min = opts.min ?? 3;
  const real = files.filter(isRealFile);
  if (opts.need && opts.need.length) {
    const got = opts.need.filter(p => real.some(f => f.p === p));
    const ok = got.length >= Math.min(min, opts.need.length);
    return { ok, real: got.length, total: opts.need.length, why: ok ? undefined : sessionHint(files) };
  }
  const ok = real.length >= min;
  return { ok, real: real.length, total: files.length, why: ok ? undefined : sessionHint(files) };
}

function sessionHint(files: DumpFileLite[]): string {
  const all = files.map(f => f.t ?? '').join('\n');
  if (/SessionTimeout|NO_AUTH|\b100003\b|showloginPage/.test(all)) return 'الراوتر اعتبرنا مو داخلين (انتهت الجلسة)';
  if (NOTFOUND.test(all)) return 'الصفحات المطلوبة ردت 404';
  return 'ما وصلت صفحات بعد الدخول';
}
