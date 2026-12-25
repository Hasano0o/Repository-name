/**
 * أرقام الجوال: السعودي بأي كتابة (05… · 5… · 966… · 00966…)، وباقي الدول بمفتاح الدولة (218910000000 · +20… · 00971…).
 * ٢٥ ديسمبر: الشرط كان سعودي بس. نفس القاعدة في live-server/app.py (norm_phone).
 */
const ARAB_CC = ['966', '971', '965', '973', '974', '968', '967', '962', '963', '964', '961', '970', '218', '216', '213', '212', '249', '222', '252', '253', '269', '20'];

/** الرقم جاهز للإرسال (السعودي 05xxxxxxxx · غيره +…) أو null لو ناقص. بدون مفتاح دولة ما نخمّن الدولة */
export function normPhone(raw: string): string | null {
  const t = String(raw ?? '').replace(/[٠-٩]/g, c => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).trim();
  const intl = /^(\+|00)/.test(t);
  const d = t.replace(/\D/g, '').replace(/^00/, '');
  const ksa = /^(?:9660?|0)?(5\d{8})$/.exec(d);
  if (ksa) return '0' + ksa[1];
  if (d.startsWith('966') || !/^[1-9]\d{9,14}$/.test(d)) return null;
  return intl || ARAB_CC.some(c => d.startsWith(c)) ? '+' + d : null;
}
