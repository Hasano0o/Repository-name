/**
 * تقدّم «الضبط الشامل» وقت التجارب: نسبة ووقت باقي من خطة العضو (بدون react-native — tests/pilotProgress.test.ts).
 * النسبة تمشي مع التجارب الفعلية، والوقت يحرّكها شوي بين تجربة وتجربة — وما توصل ١٠٠٪ قبل ما نخلص.
 */
export interface LiveStep { key: string; secs: number }
export interface LiveTry { key: string; i: number; n: number; at: number }
export const SECS_FINAL = 25;

/** كم مضى من المرحلة الحالية (٠–٠٫٩٧): التجارب الخالصة + جزء من الجارية، ونترك آخر حصة للاختيار والتثبيت */
function stepFrac(secs: number, startedAt: number, now: number, t?: LiveTry | null): number {
  if (!t || t.n < 1) return Math.min(0.1, Math.max(0, now - startedAt) / 1000 / Math.max(1, secs));
  const per = Math.max(1, secs / (t.n + 0.5));
  const inTry = Math.min(0.92, Math.max(0, now - t.at) / 1000 / per);
  return Math.min(0.97, (Math.min(t.i, t.n) - 1 + inTry) / (t.n + 0.5));
}

export function liveProgress(steps: LiveStep[], cur: string | undefined, curAt: number, now: number, t?: LiveTry | null): { pct: number; left: number; index: number; total: number } {
  const all = steps.reduce((a, x) => a + x.secs, 0) || 1;
  const i = steps.findIndex(x => x.key === cur);
  let done = 0;
  if (i >= 0) {
    for (let k = 0; k < i; k++) done += steps[k].secs;
    done += steps[i].secs * stepFrac(steps[i].secs, curAt, now, t && t.key === cur ? t : null);
  }
  const pct = Math.min(98, Math.max(1, Math.round((done / all) * 100)));
  return { pct, left: Math.max(0, Math.round(all - done)), index: Math.max(0, i), total: steps.length };
}

/** «تجربة B20 لحاله (1/3) — النت بينقطع شوي» ← «تجربة B20 لحاله» (العدد والتنبيه لهم مكانهم في البطاقة) */
export function liveTitle(status: string): string {
  return status.replace(/^\d+\/\d+\s*—\s*/, '').replace(/^:\s*/, '').replace(/\s*\(\d+\/\d+\)/, '').replace(/\s*—\s*(النت|الواي فاي) بينقطع.*$/, '').trim();
}
export const clock = (secs: number) => `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}`;
