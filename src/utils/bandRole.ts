/**
 * دور كل تردد شغال الحين — علامة «أساسي / ثانوي» في شاشة الترددات (١٩ ديسمبر، طلب حسن).
 * 4G له أساسي واحد والباقي ثانوي · 5G مع 4G (NSA) له أساسي خاص فيه (أول ناقل 5G، الدرايفرات تحطه أول).
 * ما نخمّن: أكثر من 5G بدون نواقل من الراوتر ← بدون علامة. منطق صافي (tests/bandRole.test.ts).
 */
export type BandRoleKind = 'lteMain' | 'lteSec' | 'nrMain' | 'nrSec';
interface CarrierLike { tech: 'LTE' | 'NR'; band: number; role: 'PCC' | 'SCC' }

/** المفتاح "LTE:3" أو "NR:78" */
export function liveRoles(carriers: CarrierLike[], activeLte: number[], activeNr: number[]): Record<string, BandRoleKind> {
  const out: Record<string, BandRoleKind> = {};
  const list = carriers.filter(c => c.band > 0);
  const lte = list.filter(c => c.tech === 'LTE');
  const nr = list.filter(c => c.tech === 'NR');

  // 5G لحاله (SA) ← ما فيه أساسي 4G. بدون نواقل: أول تردد في سطر الإشارة هو الأساسي (مثل bandChips)
  const sa = nr.some(c => c.role === 'PCC');
  const lteMain = lte.find(c => c.role === 'PCC')?.band ?? (sa ? undefined : activeLte[0]);
  if (lteMain) {
    for (const b of [...lte.map(c => c.band), ...activeLte]) out['LTE:' + b] = 'lteSec';
    out['LTE:' + lteMain] = 'lteMain';
  }

  const nrMain = (nr.find(c => c.role === 'PCC') ?? nr[0])?.band ?? (activeNr.length === 1 ? activeNr[0] : undefined);
  if (nrMain) {
    for (const c of nr) out['NR:' + c.band] = 'nrSec';
    out['NR:' + nrMain] = 'nrMain';
  }
  return out;
}
