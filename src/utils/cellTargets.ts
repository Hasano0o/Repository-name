/**
 * خلية مجاورة الراوتر عطانا رقمها بس (هواوي nei_cellid: H138 · E6888 …) ← على أي قناة نثبّتها؟
 * ١) قنوات شفنا عليها نفس الرقم قبل (seenCells)  ٢) قناة خليتك الحالية: المجاورة غالباً على نفس التردد — مو أكيد، والتجربة الآمنة تحكم.
 */
import type { CellTower } from '../drivers/types';
import { checkManual } from './arfcn';

export interface CellGuess { tech: 'LTE' | 'NR'; pci: string; arfcn: string; band: number; from: 'seen' | 'current' }
type Seen = { tech: string; pci: string; arfcn: string; lastSeen: number };

export function cellTargets(t: { tech: 'LTE' | 'NR'; pci?: string }, seen: Seen[], cells: CellTower[]): CellGuess[] {
  if (!t.pci) return [];
  const out: CellGuess[] = [];
  const add = (arfcn: string | undefined, from: CellGuess['from']) => {
    const a = (arfcn ?? '').trim();
    if (!a || out.some(x => x.arfcn === a)) return;
    const c = checkManual(t.tech, a, t.pci!);
    if (c.ok && c.band !== undefined) out.push({ tech: t.tech, pci: t.pci!, arfcn: a, band: c.band, from });
  };
  seen.filter(c => c.tech === t.tech && c.pci === t.pci).sort((a, b) => b.lastSeen - a.lastSeen).slice(0, 3).forEach(c => add(c.arfcn, 'seen'));
  add(cells.find(c => c.kind === 'serving' && c.tech === t.tech && c.arfcn)?.arfcn, 'current');
  return out;
}
