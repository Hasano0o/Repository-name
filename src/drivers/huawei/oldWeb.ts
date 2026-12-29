/**
 * هواوي بالواجهة القديمة (H138-380، فيرموير 11.0.5.51 — تسجيل صفحة جهاز حسن ٢٩ ديسمبر).
 * seccellinfo و nbrcellinfo و antenna_type مرفوضة عنده، والمعلومات في device/signal نفسه:
 *  nei_cellid «No1:268No2:269» = PCI الأبراج المجاورة · scc_pci = «5G PCI» (الصفحة تعرضه بس لو EndcStatus = 1)
 *  dlbandwidth «50KHz» = عدد الـ RB مو كيلوهرتز (٥٠ = ١٠ ميقا)
 */
const RB_MHZ: Record<string, string> = { 6: '1.4MHz', 15: '3MHz', 25: '5MHz', 50: '10MHz', 75: '15MHz', 100: '20MHz' };

/** عرض 4G: «50KHz» ← «10MHz»؛ أي شكل ثاني يرجع كما هو */
export function lteWidth(raw?: string): string | undefined {
  const m = (raw ?? '').match(/^\s*(\d+)\s*KHz\s*$/i);
  return m ? RB_MHZ[m[1]] : raw;
}
/** عرض 5G بـ KHz: وحدته مو مؤكدة ← فاضي بدل رقم غلط */
export const nrWidth = (raw?: string): string | undefined => (/^\s*\d+\s*KHz\s*$/i.test(raw ?? '') ? undefined : raw || undefined);

export function neighborPcis(raw?: string, own?: string): string[] {
  const out = [...(raw ?? '').matchAll(/No\d+:\s*(\d{1,3})(?=\D|$)/gi)].map(m => m[1]).filter(p => +p <= 503 && p !== own);
  return [...new Set(out)];
}
/** رقم برج 5G من الخانة القديمة */
export function endcPci(sccPci?: string, endcStatus?: string): string | undefined {
  const p = (sccPci ?? '').trim();
  return endcStatus?.trim() === '1' && /^\d{1,4}$/.test(p) && +p <= 1007 ? p : undefined;
}
