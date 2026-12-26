/**
 * «الأبراج الحقيقية حولك» (٢٩ نوفمبر) — المنطق الصافي (اختبارات tests/towerDbCore.test.ts).
 * المواقع من قاعدة Bandly (قراءات الأعضاء) + OpenCelliD احتياط — السيرفر live-server/towerdb.py.
 */
import type { CellTower } from '../drivers/types';
import type { SaCarrier } from './towerMap';

export interface RealTower {
  src: 'bandly' | 'ocid';
  tech: 'LTE' | 'NR';
  enb: number | null;
  lat: number;
  lon: number;
  km: number;
  bearing: number;
  points: number;
  devs: number;
  conf: 'low' | 'mid' | 'high';
  located: boolean;
  cells: { earfcn: string; pci: string }[];
  /** شركة البرج (من وين سألنا القاعدة) */
  op?: SaCarrier;
}

/** أقرب برج معروف مكانه لكل شركة — الأقرب أول */
export function nearestByOp(towers: RealTower[]): RealTower[] {
  const best = new Map<SaCarrier, RealTower>();
  for (const t of towers) {
    if (!t.op || !t.located) continue;
    const b = best.get(t.op);
    if (!b || t.km < b.km) best.set(t.op, t);
  }
  return [...best.values()].sort((a, b) => a.km - b.km);
}

/** برج شركة ثانية: ما نطابقه مع خلايا راوترك (نفس رقم الخلية يتكرر بين الشركات) */
export const isOtherOp = (t: Pick<RealTower, 'op'>, mine: SaCarrier | null) => !!t.op && t.op !== mine;

export const GRID = 0.002;
/** الموقع مقرّب لشبكة ~٢٢٠م قبل ما يطلع من الجوال */
export const roundGrid = (v: number) => Math.round(Math.round(v / GRID) * GRID * 10000) / 10000;

/** رقم البرج (eNB/gNB) من Cell ID خلية */
export function enbFromCellId(tech: 'LTE' | 'NR', raw?: string): number | undefined {
  const s = String(raw ?? '').trim();
  if (!s) return undefined;
  const hex = /^0x/i.test(s) || /[a-f]/i.test(s);
  const id = hex ? parseInt(s.replace(/^0x/i, ''), 16) : Number(s);
  if (!Number.isFinite(id) || id < 256) return undefined;
  return Math.floor(id / (tech === 'NR' ? 4096 : 256));
}

/** الخلايا اللي تنرسل للقاعدة: لازم PCI + EARFCN + RSRP؛ الأساسية تاخذ رقم برج الراوتر لو ما عندها */
export function obsCells(cells: CellTower[], servingEnb?: number) {
  const out: { tech: 'LTE' | 'NR'; earfcn: string; pci: string; enb?: number; rsrp: number }[] = [];
  const seen = new Set<string>();
  for (const c of cells) {
    if (!c.pci || !c.arfcn || c.rsrp === undefined) continue;
    const k = `${c.tech}:${c.arfcn}:${c.pci}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const enb = enbFromCellId(c.tech, c.cellId) ?? (c.kind === 'serving' && c.tech === 'LTE' ? servingEnb : undefined);
    out.push({ tech: c.tech, earfcn: c.arfcn, pci: c.pci, ...(enb ? { enb } : {}), rsrp: c.rsrp });
  }
  return out.slice(0, 30);
}

/** هل البرج يوصل راوترك الحين؟ ← الخلية المطابقة (PCI + EARFCN) من قراءة الراوتر */
export function heardCell(t: Pick<RealTower, 'cells' | 'tech'>, cells: CellTower[]): CellTower | undefined {
  for (const tc of t.cells) {
    const hit = cells.find(c => c.tech === t.tech && c.pci === tc.pci && (!c.arfcn || c.arfcn === tc.earfcn));
    if (hit) return hit;
  }
  return undefined;
}

const DIRS = ['الشمال', 'الشمال الشرقي', 'الشرق', 'الجنوب الشرقي', 'الجنوب', 'الجنوب الغربي', 'الغرب', 'الشمال الغربي'];
export const dirOf = (deg: number) => DIRS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

/** نقطة على رادار شماله فوق: المركز (cx,cy)، نصف القطر R يمثّل rangeKm */
export function radarXY(t: Pick<RealTower, 'km' | 'bearing'>, rangeKm: number, cx: number, cy: number, R: number) {
  const d = Math.min(1, t.km / rangeKm) * R;
  const a = (t.bearing * Math.PI) / 180;
  return { x: cx + d * Math.sin(a), y: cy - d * Math.cos(a) };
}

export const fmtKm = (km: number) => (km < 1 ? `${Math.max(50, Math.round(km * 20) * 50)} م` : `${km < 10 ? km.toFixed(1) : Math.round(km)} كم`);
