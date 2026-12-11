/**
 * «اكتشف الأبراج تلقائياً» في صيد الإشارة (١١ ديسمبر — فكرة حسن): زر يلف شعاع مع صوت خفيف،
 * ويطلع سهم لكل برج على حلقة البوصلة. مصدرين للاتجاه:
 *  - map  = موقع البرج الحقيقي (خريطة Bandly/OpenCelliD) + GPS الجوال ← اتجاه أكيد بدون ما تلف شي.
 *  - sweep = الخلية اللي يسمعها الراوتر: أقوى اتجاه لها وقت ما العضو لفّ الأنتينا والجوال عليها.
 * المنطق الصافي هنا (اختبارات tests/towerSweep.test.ts).
 */
import type { CellTower } from '../drivers/types';
import type { RealTower } from './towerDbCore';
import { heardCell } from './towerDbCore';

export interface CellPeak {
  tech: 'LTE' | 'NR';
  pci: string;
  arfcn?: string;
  band?: number;
  best: number;      // أقوى RSRP شفناه
  worst: number;     // أضعف RSRP — الفرق يقول هل الاتجاه واضح
  deg: number;       // الاتجاه عند أقوى قراءة
  n: number;         // كم قراءة
  serving: boolean;
}

export interface SweepArrow {
  key: string;
  src: 'map' | 'sweep';
  bearing: number;
  title: string;      // «البرج 110984» / «خلية 21»
  km?: number;
  heard?: CellTower;  // الخلية المطابقة لو الراوتر يسمعها الحين
  serving: boolean;
  sure: boolean;      // map دايماً أكيد · sweep: الفرق بين أقوى وأضعف ≥ ٤ dB
}

const norm = (d: number) => ((d % 360) + 360) % 360;
export const cellKey = (c: Pick<CellTower, 'tech' | 'pci' | 'arfcn'>) => `${c.tech}:${c.pci}:${c.arfcn ?? ''}`;

/** قراءة خلايا الراوتر + اتجاه الجوال الحين ← نحدّث أقوى اتجاه لكل خلية */
export function notePeaks(acc: Map<string, CellPeak>, cells: CellTower[], heading: number) {
  for (const c of cells) {
    if (!c.pci || c.rsrp === undefined) continue;
    const k = cellKey(c);
    const p = acc.get(k);
    if (!p) {
      acc.set(k, { tech: c.tech, pci: c.pci, arfcn: c.arfcn, band: c.band, best: c.rsrp, worst: c.rsrp, deg: norm(heading), n: 1, serving: c.kind === 'serving' });
      continue;
    }
    p.n++;
    if (c.kind === 'serving') p.serving = true;
    if (c.rsrp < p.worst) p.worst = c.rsrp;
    // أقوى بـ ١ dB على الأقل يغيّر الاتجاه (القراءات تتذبذب)
    if (c.rsrp >= p.best + 1) { p.best = c.rsrp; p.deg = norm(heading); }
  }
}

/** كم جهة (من ٢٤) لفّها العضو وقت البحث — الاتجاهات بالتعلّم ما تنصدّق تحت ٨ (١٢٠°) */
export function coverage(headings: number[]): number {
  const s = new Set(headings.map(h => Math.round(norm(h) / 15) % 24));
  return s.size;
}

/** نجمع الأسهم: الأبراج المعروف موقعها أولاً، بعدها الخلايا المتعلّمة (بدون تكرار)، ٦ بالكثير */
export function sweepArrows(opts: {
  real: RealTower[];
  peaks: Map<string, CellPeak>;
  cells: CellTower[];
  turned: number;              // coverage()
  servingGeo?: { bearing: number; km: number } | null;
  servingEnb?: number;
  tech: 'LTE' | 'NR';
  max?: number;
}): SweepArrow[] {
  const { real, peaks, cells, turned, servingGeo, servingEnb, tech } = opts;
  const out: SweepArrow[] = [];
  const used = new Set<string>();

  const servingCell = cells.find(c => c.kind === 'serving' && c.tech === tech);
  if (servingGeo) {
    out.push({
      key: `enb:${servingEnb ?? 'me'}`, src: 'map', bearing: norm(servingGeo.bearing), km: servingGeo.km,
      title: servingEnb ? `البرج ${servingEnb}` : 'برجك', heard: servingCell, serving: true, sure: true,
    });
    if (servingCell) used.add(cellKey(servingCell));
  }

  const located = real
    .filter(t => t.located && t.tech === tech && !(servingEnb && t.enb === servingEnb && servingGeo))
    .sort((a, b) => a.km - b.km);
  for (const t of located) {
    const hit = heardCell(t, cells);
    if (hit) used.add(cellKey(hit));
    for (const tc of t.cells) used.add(`${t.tech}:${tc.pci}:${tc.earfcn}`);
    const isServing = !!(servingEnb && t.enb === servingEnb);
    out.push({
      key: `enb:${t.enb ?? `${t.lat},${t.lon}`}`, src: 'map', bearing: norm(t.bearing), km: t.km,
      title: t.enb ? `البرج ${t.enb}` : `خلية ${t.cells[0]?.pci ?? '?'}`, heard: hit, serving: isServing, sure: true,
    });
  }

  if (turned >= 8) {
    const learned = [...peaks.entries()]
      .filter(([k, p]) => p.tech === tech && p.n >= 2 && !used.has(k))
      .sort((a, b) => (b[1].serving ? 1 : 0) - (a[1].serving ? 1 : 0) || b[1].best - a[1].best);
    for (const [k, p] of learned) {
      // نفس الاتجاه تقريباً لسهم موجود ← خلية ثانية على نفس البرج، ما نكرر
      if (out.some(a => Math.abs(((p.deg - a.bearing + 540) % 360) - 180) < 12 && a.src === 'sweep')) continue;
      out.push({
        key: k, src: 'sweep', bearing: p.deg, title: `خلية ${p.pci}`,
        heard: cells.find(c => cellKey(c) === k), serving: p.serving, sure: p.best - p.worst >= 4,
      });
    }
  }
  return out.slice(0, opts.max ?? 6);
}

/** ألوان ثابتة للأسهم بالترتيب (نفس اللون في القائمة تحت) */
export const ARROW_COLORS = ['#ffb648', '#47e08a', '#ff7eb6', '#7fd4ff', '#c79bff', '#ffe066'];
