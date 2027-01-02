/**
 * نافذة «قفل الخلية» (٢ يناير ٢٠٢٧ — طلب حسن): الخلايا اللي نقدر نثبّت عليها، ونصيحة لكل وحدة بكلام العضو.
 * منطق صافي (tests/cellPick.test.ts). الأوامر نفسها في الدرايفر (lockCell/unlockCell) والحماية في safeApply.
 */
import type { Carrier, CellLockState, CellTower, RouterDriver } from '../drivers/types';
import { cellTargets } from './cellTargets';
import { cellGrade, isLowBand, rankScore } from './towers';
import { bandLabel } from './bands';
import type { Trial } from './safeLock';

export type PickTag = 'locked' | 'best' | 'current' | 'slow' | 'weak' | 'failed' | 'ok';
export interface PickRow {
  key: string; tech: 'LTE' | 'NR'; pci: string; arfcn: string; band?: number;
  kind: CellTower['kind']; rsrp?: number; sinr?: number;
  /** عرض القناة — نعرفه للي الراوتر عليها الحين بس */
  bw?: number;
  /** الراوتر ما عطانا القناة، وهذي تقدير */
  guess?: boolean;
  tag: PickTag; score: number; bars: number;
}
type Seen = { tech: string; pci: string; arfcn: string; lastSeen: number };

const same = (l: CellLockState, tech: string, pci: string, arfcn?: string) =>
  l.pci === pci && (!l.tech || l.tech === tech) && (!l.arfcn || !arfcn || l.arfcn === arfcn);
const BARS: Record<string, number> = { excellent: 4, good: 3, fair: 2, poor: 1, unknown: 0 };
/** قناة ضيقة أو تردد منخفض = إشارته قوية وسرعته أقل */
const narrow = (r: { tech: 'LTE' | 'NR'; band?: number; bw?: number }) =>
  r.bw !== undefined ? r.bw <= (r.tech === 'NR' ? 20 : 10) : isLowBand(r);

export function pickRows(tech: 'LTE' | 'NR', cells: CellTower[], carriers: Carrier[], seen: Seen[], locks: CellLockState[], trials: Pick<Trial, 'key' | 'verdict'>[]): PickRow[] {
  const out: PickRow[] = [];
  for (const c of cells) {
    if (c.tech !== tech || !c.pci) continue;
    const g = c.arfcn ? null : cellTargets({ tech, pci: c.pci }, seen, cells)[0];
    const arfcn = c.arfcn ?? g?.arfcn;
    if (!arfcn) continue;
    const key = `cell:${tech}:${c.pci}:${arfcn}`;
    if (out.some(x => x.key === key)) continue;
    const band = c.band ?? g?.band;
    const ca = c.kind === 'neighbor' ? undefined : carriers.find(x => x.tech === tech && (x.arfcn ? x.arfcn === arfcn : x.band === band) && (!x.pci || x.pci === c.pci));
    const grade = cellGrade(c);
    const row: PickRow = { key, tech, pci: c.pci, arfcn, band, kind: c.kind, rsrp: c.rsrp, sinr: c.sinr, bw: ca?.bandwidth || undefined, guess: !!g || undefined, tag: 'ok', score: rankScore({ ...c, band }), bars: BARS[grade] ?? 0 };
    const last = trials.find(t => t.key === key)?.verdict;
    row.tag = locks.some(l => same(l, tech, c.pci!, arfcn)) ? 'locked'
      : last === 'worse' || last === 'noconn' ? 'failed'
      : grade === 'poor' ? 'weak'
      : narrow(row) ? 'slow' : 'ok';
    out.push(row);
  }
  // «الأنسب» وحدة بس، ولازم إشارتها جيدة وفوق — وإلا ما نوعد بشي. لو كلها ضيقة ناخذ أحسنها
  const fit = (t: PickTag) => out.filter(r => r.tag === t && r.bars >= 3).sort((a, b) => b.score - a.score)[0];
  const wide = out.some(r => r.tag === 'ok' || (r.tag === 'locked' && !narrow(r)));
  const best = out.some(r => r.tag === 'locked') ? undefined : fit('ok') ?? (wide ? undefined : fit('slow'));
  if (best) best.tag = 'best';
  const cur = out.find(r => r.kind === 'serving');
  if (cur && cur.tag === 'ok') cur.tag = 'current';
  const order = { serving: 0, secondary: 1, neighbor: 2 };
  return out.sort((a, b) => Number(b.tag === 'locked') - Number(a.tag === 'locked') || order[a.kind] - order[b.kind] || b.score - a.score);
}

/** سطر النصيحة تحت القائمة */
export function pickTip(r: PickRow): string {
  const on = r.kind === 'serving';
  switch (r.tag) {
    case 'locked': return 'راوترك مقفل على هذي الخلية الحين.';
    case 'best': return on ? 'هذي خليتك الحين، وهي الأنسب. القفل يمنع الراوتر يتنقل لغيرها.' : 'إشارتها أحسن من الباقي حسب القراءة الحالية.';
    case 'current': return 'هذي خليتك الحين. القفل يمنع الراوتر يتنقل لغيرها.';
    case 'slow': return 'إشارتها توصل بعيد، بس قناتها ضيقة وسرعتك ممكن تقل.';
    case 'weak': return 'إشارتها ضعيفة. جرّبها بس لو خليتك مزحومة.';
    case 'failed': return 'جرّبناها قبل وما نفعت. تقدر تعيدها لو غيّرت مكان الراوتر.';
    default: return r.guess ? 'راوترك ما عطانا قناتها، فبنجرّب الأقرب. لو ما اتصل نرجّعك.' : 'إشارتها مقبولة. نقيس قبل وبعد ونقول لك الفرق.';
  }
}

/** اللي نطلبه من safeApply: التثبيت، والإرجاع للتثبيت اللي قبله على نفس النوع (4G أو 5G) — النوع الثاني ما نلمسه */
export function cellLockOpts(t: { tech: 'LTE' | 'NR'; band?: number; arfcn: string; pci: string }, locks: CellLockState[]) {
  const prev = locks.find(l => (l.tech ?? 'LTE') === t.tech && l.pci);
  return {
    key: `cell:${t.tech}:${t.pci}:${t.arfcn}`,
    label: `التثبيت على خلية ${t.pci} · ${t.band ? bandLabel(t.tech, t.band) : t.tech === 'NR' ? '5G' : '4G'}`,
    withNr: t.tech === 'NR',
    apply: (d: RouterDriver) => d.lockCell!({ tech: t.tech, band: t.band, arfcn: t.arfcn, pci: t.pci }),
    revert: (d: RouterDriver) => (prev
      ? d.lockCell!({ tech: t.tech, band: prev.band, arfcn: prev.arfcn, pci: prev.pci! })
      : d.unlockCell!(t.tech)),
  };
}
