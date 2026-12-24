/**
 * راوترات TP-Link الواي فاي (بدون شريحة) — رسالة واضحة بدل «نوعه غير معروف» (٢٥ ديسمبر ٢٠٢٦، عضو Archer C50 من البصرة يطلب «الترددات»).
 * الواجهة الجديدة (js/su/frame1.js + tpEncrypt) درايفرها src/drivers/tpsu — الرسالة تطلع بس لو ما تعرّف على الراوتر. نفس الواجهة ممكن تكون لراوتر شريحة (Archer NX/MR)،
 * فالصفحة لحالها ما تكفي نقول «بدون شريحة» — هذا من اسم الموديل بس.
 */
export function isTpNewUi(html: string): boolean {
  return /js\/su\/frame1\.js/.test(html ?? '') && /js\/libs\/tpEncrypt[\w.]*\.js/.test(html ?? '');
}

/** موديل TP-Link واي فاي بدون شريحة: Archer C/A/AX/BE · TL-WR/WA · Deco. راوترات الشريحة (MR/NX، وDeco X..-5G/4G) ← null */
export function tpWifiModel(model: string): string | null {
  const t = (model ?? '').toUpperCase();
  if (/\b[45]G\b|\bLTE\b|\b(MR|NX)\d/.test(t)) return null;
  const a = /\bARCHER[\s_-]*(C|A|AX|BE)[\s_-]?(\d{1,4}[A-Z]?)\b/.exec(t);
  if (a) return `Archer ${a[1]}${a[2]}`;
  const w = /\b(?:TL[\s_-]*)?(W[RA]\d{3,4}[A-Z]{0,3})\b/.exec(t);
  if (w && /TP[\s_-]?LINK|\bTL\b/.test(t)) return `TL-${w[1]}`;
  return null;
}

export const TP_NEW_UI_TITLE = 'راوتر TP-Link بواجهة جديدة';
export const TP_NEW_UI_TEXT = 'أنت متصل ✓ بس Bandly ما يدعم هالواجهة للحين، فلا تكرر المحاولة — المشكلة مو من كلمتك.\n\nلو موديله Archer C أو TL-WR فهو واي فاي بدون شريحة، وما فيه إشارة ولا أبراج ولا ترددات. لو النت يجيك من راوتر شريحة 4G/5G ثاني، اتصل بواي فايه وأضفه هو.';
