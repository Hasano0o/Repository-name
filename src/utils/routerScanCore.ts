/**
 * لقّاط عنوان الراوتر (١٢ ديسمبر — حسن: «أي راوتر أو جهاز لازم يتعرّف على الآيبي بدون ما أكتبه»).
 * منطق صافي بدون شبكة — الشبكة في src/services/routerScan.ts.
 *
 * جولتين: المشهورة أول (طلبات قليلة — هواوي بدون إنترنت يعترض كل العناوين، والكثير مع بعض يعلّقه)،
 * والباقي بس لو ما رد ولا واحد. العنوان اللي جاي من الشاشة (prefer) يتجرّب أول دايماً.
 */
export const SCAN_FIRST = ['192.168.8.1', '192.168.0.1', '192.168.1.1', '192.168.31.1', '192.168.3.1', '192.168.225.1'];

export function scanPasses(all: string[], prefer?: string): [string[], string[]] {
  const p = (prefer ?? '').trim().toLowerCase();
  const first = [...(p ? [p] : []), ...SCAN_FIRST.filter(h => h !== p)];
  const rest = all.filter(h => !first.includes(h));
  return [first, rest];
}

/**
 * رد من نفس العنوان؟ هواوي بدون إنترنت/شريحة يحوّل أي عنوان لصفحته (192.168.1.1 ← 192.168.8.1) —
 * هذا مو راوتر ثاني. التحويل لاسم (router.local) عادي ونقبله.
 */
export function sameHost(asked: string, to: string | null): boolean {
  return !!to && (to === asked.toLowerCase() || !/^\d+\.\d+\.\d+\.\d+$/.test(to));
}

/** اللي ردوا بترتيب القائمة (الترتيب = الأولوية)، بدون تكرار */
export function orderHits(list: string[], answered: Array<string | null>): string[] {
  const ok = new Set(answered.filter(Boolean) as string[]);
  return list.filter((h, i) => ok.has(h) && list.indexOf(h) === i);
}
