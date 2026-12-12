/**
 * ⚠️ بيانات عرض فقط — لمعرض app/hunt-kit.tsx.
 * ممنوع تستوردها أي شاشة إنتاج أو خدمة: ما هي قراءات راوتر، ولا مأخوذة من صورة التصميم.
 * (tests/huntKitIsolation.test.ts يفشل لو انستوردت برا المعرض.)
 */
import type { DialTower } from './DialLayers';

/** خانات حرارة وهمية: أقوى اتجاه عند `best`، والمرور يغطي `covered` من الدورة بدايةً من `from` */
export function demoBins(best: number, covered = 1, from = 0, n = 24): (number | null)[] {
  const out: (number | null)[] = [];
  const step = 360 / n;
  const span = Math.round(covered * n);
  const start = Math.round(from / step);
  for (let i = 0; i < n; i++) {
    const k = (i - start + n) % n;
    if (k >= span) { out.push(null); continue; }
    const d = Math.abs(((i * step - best + 540) % 360) - 180);
    // قمة ناعمة حول best + تموّج خفيف (عشان تبان الدرجات)
    out.push(-112 + 22 * Math.exp(-(d * d) / (2 * 45 * 45)) + 2 * Math.sin(i * 1.7));
  }
  return out;
}

export const DEMO_TOWERS: DialTower[] = [
  { id: 'd1', bearing: 118, title: 'برج A', colorIndex: 1, kind: 'map', serving: true },
  { id: 'd2', bearing: 236, title: 'برج B', colorIndex: 0, kind: 'sweep' },
  { id: 'd3', bearing: 332, title: 'برج C', colorIndex: 2, kind: 'map', fresh: true },
];

export const DEMO = {
  heading: 96,
  target: 118,
  rsrp: -93,
  sinr: 11,
  rsrq: -12,
  pci: '217',
  enb: 40417,
  band: 'n41',
  bandName: '2500 · سرعة',
};
