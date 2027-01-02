/**
 * 5G في «هذا الجهاز» (حسن ٢ يناير ٢٠٢٧: «القراءة تظهر للفورجي بس مو للفايف جي») — منطق صافي (tests/deviceNr.test.ts).
 * في NSA الجوال مسجّل على 4G، وخلية 5G تجي «مو مسجّلة» لأنها ثانوية ← كنا نرميها مع الجيران.
 */
export interface NrCellLike { tech: 'LTE' | 'NR'; registered: boolean; rsrp?: number | null }

/** من نص ServiceState: on = 5G شغال الحين · near = متاح حولك والجوال على 4G */
export function nrStatus(raw: string): 'on' | 'near' | undefined {
  if (/nrState\s*=\s*CONNECTED|mIs5GConnected\s*=\s*true|accessNetworkTechnology\s*=\s*NR\b/i.test(raw)) return 'on';
  return /nrState\s*=\s*NOT_RESTRICTED/i.test(raw) ? 'near' : undefined;
}

/**
 * خلية 5G اللي الجوال شغال عليها. المسجّلة أول (SA)، وإلا الثانوية: بس لو النظام قال إن 5G شغال
 * وفيه خلية 5G وحدة — لو أكثر ما نعرف أي وحدة، فنقول «5G شغال» بدون رقم ممكن يكون لبرج جار.
 */
export function servingNr<T extends NrCellLike>(cells: T[], status: ReturnType<typeof nrStatus>): T | undefined {
  const all = cells.filter(c => c.tech === 'NR');
  const reg = all.find(c => c.registered);
  if (reg) return reg;
  return status === 'on' && all.length === 1 ? all[0] : undefined;
}
