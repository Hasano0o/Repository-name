/**
 * «5G فقط (SA)» — منطق صافي (tests/saTrial.test.ts). تقارير ١٨–١٩ ديسمبر:
 *  • MC801A: NO_SERVICE ثم LIMITED_SERVICE_SA لين الإرجاع = لقى برج SA والشبكة ما سمحت له يسجّل (الشريحة/الباقة).
 *  • SRT858M: «no service» انحسبت اتصال ← وقفنا بعد ٣ ثواني ورجّعنا قبل ما ياخذ فرصته.
 */
export const isRefused = (network?: string): boolean => /LIMITED/i.test(network ?? '');
/** كم نصبر على «لقى البرج وما انسمح له» قبل ما نرجّع (بدل انتظار المهلة كاملة والنت مقطوع) */
export const REFUSED_GIVEUP_MS = 60_000;

/** يتابع حالة الشبكة وقت الانتظار: giveUp() = مرفوض من أكثر من دقيقة ورا بعض */
export function netWatch(now: () => number = Date.now) {
  let since = 0;
  let last: string | undefined;
  return {
    see(network?: string) {
      last = network;
      if (isRefused(network)) { if (!since) since = now(); } else since = 0;
    },
    giveUp: () => !!since && now() - since >= REFUSED_GIVEUP_MS,
    refused: () => isRefused(last),
  };
}

export interface SaResult { verdict: string; reason?: string; refused?: boolean; restoreNote?: string }
/** رسالة «ما بقينا على 5G فقط» بالسبب الحقيقي */
export function saFailText(res: SaResult): { title: string; body: string } {
  const tail = res.restoreNote ? `\n\n${res.restoreNote}` : '';
  if (res.verdict === 'worse') return { title: 'رجعنا عن 5G فقط', body: `5G فقط اشتغل عندك، بس كان أضعف فرجّعناك حسب اختيارك.${tail}` };
  if (res.refused) {
    return {
      title: 'الشبكة ما سمحت بـ 5G فقط',
      body: `راوترك لقى برج 5G SA، بس الشبكة ما سمحت له يتصل. غالباً شريحتك أو باقتك ما فيها 5G SA — اسأل شركة الاتصالات عنها.\n\nالـ 5G العادي (4G + 5G) ما يتأثر.${tail}`,
    };
  }
  if (res.reason === 'nosignal') return { title: 'ما قدرنا نقرأ الإشارة', body: `الراوتر تحوّل لـ 5G فقط بس ما طلعت قراءة إشارة، فرجّعنا إعدادك.${tail}` };
  return { title: 'ما لقى 5G فقط', body: `الراوتر ما لقى برج 5G SA يتصل عليه. غالباً ما فيه تغطية SA عندك — الـ 5G العادي (4G + 5G) ما يتأثر.${tail}` };
}
