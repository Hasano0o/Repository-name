/**
 * «امسح الأبراج» (٢٨ نوفمبر — طلب حسن): الرادار يلف ١٥ ثانية والتطبيق يقرأ الخلايا كل ثانيتين
 * ويجمع كل خلية تطلع ولو لحظة. هنا المنطق الصافي (اختبارات tests/cellScan.test.ts):
 * الدمج · تقدير المسافة من قوة الإشارة · بصمة الجديدة/المختفية · مسافة حقيقية بين إحداثيتين.
 */
import type { CellTower, Signal } from '../drivers/types';

export const scanKey = (c: Pick<CellTower, 'tech' | 'pci' | 'arfcn' | 'band'>) =>
  `${c.tech}:${c.pci ?? '?'}:${c.arfcn ?? (c.band !== undefined ? `b${c.band}` : '')}`;

export interface ScanHit { cell: CellTower; hits: number; first: number }

/** يدمج قراءة جديدة في نتيجة المسح: أقوى RSRP لكل خلية + كم مرة طلعت. يرجّع مفاتيح اللي أول مرة تطلع */
export function mergeScan(acc: Map<string, ScanHit>, cells: CellTower[], t: number): string[] {
  const fresh: string[] = [];
  for (const c of cells) {
    if (!c.pci) continue;
    const k = scanKey(c);
    const old = acc.get(k);
    if (!old) {
      acc.set(k, { cell: { ...c }, hits: 1, first: t });
      fresh.push(k);
      continue;
    }
    old.hits++;
    const better = (c.rsrp ?? -999) > (old.cell.rsrp ?? -999);
    // الخدمة تغلب: لو الخلية صارت serving/secondary بأي قراءة نخليها كذا
    const kind = old.cell.kind === 'neighbor' ? c.kind : old.cell.kind;
    old.cell = better ? { ...old.cell, ...c, kind } : { ...old.cell, kind, sinr: old.cell.sinr ?? c.sinr, rsrq: old.cell.rsrq ?? c.rsrq };
  }
  return fresh;
}

/** التردد بالميقاهيرتز من رقم الـ Band (تقريبي — وسط النطاق النازل) */
export function bandMhz(tech: 'LTE' | 'NR', band?: number): number {
  const LTE: Record<number, number> = { 1: 2140, 3: 1840, 5: 880, 7: 2655, 8: 940, 20: 806, 28: 780, 32: 1474, 38: 2595, 40: 2350, 41: 2593, 42: 3500, 43: 3700 };
  const NR: Record<number, number> = { 1: 2140, 3: 1840, 28: 780, 41: 2593, 77: 3700, 78: 3550, 79: 4700 };
  const m = band === undefined ? undefined : (tech === 'NR' ? NR : LTE)[band];
  return m ?? (tech === 'NR' ? 3500 : 1800);
}

/**
 * تقدير المسافة (كم) من RSRP — نموذج Hata/COST-231 للضواحي، ارتفاع البرج ٣٠م والراوتر ١٫٥م،
 * وقوة الإشارة المرجعية من البرج ~٣٣ dBm (١٨ dBm لكل RE + كسب الهوائي − الفقد).
 * ⚠️ تقدير بس: الجدران والتضاريس والأنتنا الخارجية تغيّره كثير — فنرجّع مدى (ضعف ↔ نص) مو رقم.
 */
export function estimateKm(rsrp: number | undefined, tech: 'LTE' | 'NR', band?: number): { km: number; min: number; max: number } | undefined {
  if (rsrp === undefined || !Number.isFinite(rsrp) || rsrp > -30 || rsrp < -140) return undefined;
  const f = bandMhz(tech, band);
  const lf = Math.log10(f);
  const hb = 30;
  const hm = 1.5;
  const ahm = (1.1 * lf - 0.7) * hm - (1.56 * lf - 0.8);
  const base = f >= 1500
    ? 46.3 + 33.9 * lf - 13.82 * Math.log10(hb) - ahm
    : 69.55 + 26.16 * lf - 13.82 * Math.log10(hb) - ahm;
  const suburban = -2 * Math.pow(Math.log10(Math.min(f, 2000) / 28), 2) - 5.4;
  const slope = 44.9 - 6.55 * Math.log10(hb);
  const pl = 33 - rsrp;
  const km = Math.pow(10, (pl - base - suburban) / slope);
  const clamp = (x: number) => Math.max(0.05, Math.min(30, x));
  return { km: clamp(km), min: clamp(km / 2), max: clamp(km * 2) };
}

/** «تقريباً ٨٠٠ م – ٣ كم» */
export function fmtDistance(d: { min: number; max: number }): string {
  const one = (x: number) => (x < 1 ? `${Math.max(50, Math.round(x * 20) * 50)} م` : `${x < 10 ? Math.round(x * 10) / 10 : Math.round(x)} كم`);
  return `${one(d.min)} – ${one(d.max)}`;
}

/** المسافة الحقيقية بين نقطتين (كم) — هافرساين */
export function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371;
  const toR = (x: number) => (x * Math.PI) / 180;
  const dLat = toR(b.lat - a.lat);
  const dLon = toR(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** الاتجاه من نقطة لنقطة (درجات من الشمال) */
export function bearingDeg(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const toR = (x: number) => (x * Math.PI) / 180;
  const y = Math.sin(toR(b.lon - a.lon)) * Math.cos(toR(b.lat));
  const x = Math.cos(toR(a.lat)) * Math.sin(toR(b.lat)) - Math.sin(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.cos(toR(b.lon - a.lon));
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

export interface SeenLite { tech: string; pci: string; arfcn: string; lastSeen: number; times: number }

/**
 * بصمة الخلايا: «جديدة» = ما شفناها قبل أبداً · «اختفت» = شفناها ٣ مرات أو أكثر آخر ٧ أيام وما طلعت بالمسح.
 * before = سجل الخلايا قبل المسح.
 */
export function fingerprint(before: SeenLite[], found: CellTower[], now: number): { fresh: Set<string>; gone: SeenLite[] } {
  const k = (t: string, p: string, a: string) => `${t}:${p}:${a}`;
  const old = new Set(before.map(s => k(s.tech, s.pci, s.arfcn)));
  const foundKeys = new Set(found.filter(c => c.pci && c.arfcn).map(c => k(c.tech, c.pci!, c.arfcn!)));
  const fresh = new Set([...foundKeys].filter(x => !old.has(x)));
  const WEEK = 7 * 86400_000;
  const gone = before.filter(s => s.times >= 3 && now - s.lastSeen < WEEK && !foundKeys.has(k(s.tech, s.pci, s.arfcn)));
  return { fresh, gone };
}

const bandNum = (b?: string) => {
  const m = /(\d+)/.exec(String(b ?? ''));
  return m ? Number(m[1]) : undefined;
};

/**
 * راوتر ما يرجّع قائمة خلايا (getCells فاضي) بس قراءته فيها PCI (٢٩ نوفمبر — عضو: «الخلايا حولك 0»):
 * نبني خليتك (4G + 5G لو فيه) من القراءة نفسها عشان تطلع بالرادار والقائمة.
 */
export function servingFromSignal(sig: Partial<Signal> | null | undefined): CellTower[] {
  if (!sig) return [];
  const out: CellTower[] = [];
  if (sig.pci) out.push({ kind: 'serving', tech: 'LTE', pci: String(sig.pci), arfcn: sig.earfcn ? String(sig.earfcn) : undefined, band: bandNum(sig.band), cellId: sig.cellId, rsrp: sig.rsrp, rsrq: sig.rsrq, sinr: sig.sinr });
  if (sig.nrPci) out.push({ kind: out.length ? 'secondary' : 'serving', tech: 'NR', pci: String(sig.nrPci), arfcn: sig.nrArfcn ? String(sig.nrArfcn) : undefined, band: bandNum(sig.nrBand), rsrp: sig.nrRsrp, rsrq: sig.nrRsrq, sinr: sig.nrSinr });
  return out;
}
