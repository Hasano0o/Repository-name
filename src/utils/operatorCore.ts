/**
 * شركات الشبكة وتردداتها (السعودية + الكويت + السودان) — المنطق بدون React/تخزين (store/operator.ts يستخدمه).
 * القوائم «سخية» عمداً: إخفاء تردد شغال أسوأ من عرض تردد زيادة.
 * الكويت (٣٠ ديسمبر، من عضو كويتي): زين و stc هناك نفس اسم السعودية بس ترددات غير ← نفرّق برمز الشبكة (419/420)، ولو الراوتر ما يعطيه بمنطقة الجوال.
 * B7 مو في قائمة العضو، انضاف من frequencycheck/kimovil (احتياط).
 * السودان (٢ يناير ٢٠٢٧، طلب حسن): زين/MTN = B3 (+B1 زين) من قائمته و kimovil · سوداني B1+B3+B20 من powertec (ونصهم يذكر B7) · كنار B40 (رخصة 2.3GHz — SAMENA).
 * الباقي في القوائم و 5G احتياط. الرمز 63404 (عضو V3T على B40) ما عرفنا صاحبه ← كل الترددات.
 */
export type OpKey = 'zain' | 'mobily' | 'stc' | 'zain-kw' | 'ooredoo-kw' | 'stc-kw' | 'zain-sd' | 'mtn-sd' | 'sudani-sd' | 'canar-sd';
export interface OpBands { lte: number[]; nr: number[] }

export const OP_NAME: Record<OpKey, string> = { zain: 'زين', mobily: 'موبايلي', stc: 'stc', 'zain-kw': 'زين', 'ooredoo-kw': 'Ooredoo', 'stc-kw': 'stc',
  'zain-sd': 'زين', 'mtn-sd': 'MTN', 'sudani-sd': 'سوداني', 'canar-sd': 'كنار' };
export const OP_DEFAULT: Record<OpKey, OpBands> = {
  zain: { lte: [1, 3, 8, 20, 28, 38], nr: [28, 78] },
  mobily: { lte: [1, 3, 8, 20, 28, 38, 41], nr: [28, 41, 78] },
  stc: { lte: [1, 3, 7, 8, 28, 40], nr: [28, 41, 78] },
  'zain-kw': { lte: [1, 3, 7, 8, 20, 38], nr: [1, 3, 8, 20, 41, 78] },
  'ooredoo-kw': { lte: [1, 3, 7, 8, 20, 40], nr: [1, 3, 8, 20, 40, 78] },
  'stc-kw': { lte: [1, 3, 7, 8, 28, 38], nr: [1, 3, 8, 20, 41, 78] },
  'zain-sd': { lte: [1, 3, 8, 20, 40], nr: [41, 78] },
  'mtn-sd': { lte: [1, 3, 8, 20, 40], nr: [41, 78] },
  'sudani-sd': { lte: [1, 3, 7, 8, 20, 40], nr: [41, 78] },
  'canar-sd': { lte: [1, 3, 40], nr: [41, 78] },
};
const BY_PLMN: Record<string, OpKey> = {
  '42001': 'stc', '42003': 'mobily', '42004': 'zain', '41902': 'zain-kw', '41903': 'ooredoo-kw', '41904': 'stc-kw',
  '63401': 'zain-sd', '63402': 'mtn-sd', '63405': 'canar-sd', '63407': 'sudani-sd',
};

type Country = 'SA' | 'KW' | 'SD' | 'other' | undefined;
const plmnIn = (v?: string) => /^\s*(\d{3})[\s-]?(\d{2,3})\s*$/.exec(v ?? '');

/**
 * الشركة من رمز الشبكة أو اسمها. null = ما نعرفها ← نعرض كل الترددات.
 * tz = منطقة الجوال (Asia/Kuwait · Africa/Khartoum) — بس لو الراوتر ما يعطي رمز والاسم ما يذكر الدولة. منطقة ما نعرفها ← السعودية (مثل قبل).
 */
export function opKey(name?: string, plmn?: string, tz?: string): OpKey | null {
  const p = plmnIn(plmn) ?? plmnIn(name);
  if (p) {
    const k = BY_PLMN[p[1] + p[2].slice(0, 2)];
    if (k) return k;
  }
  const n = (name ?? '').toLowerCase();
  if (!n) return null;
  const c: Country = p ? (p[1] === '420' ? 'SA' : p[1] === '419' ? 'KW' : p[1] === '634' ? 'SD' : 'other')
    : /ksa|saudi|السعودية|\bsa\b/.test(n) ? 'SA' : /kuwait|الكويت|\bkwt?\b/.test(n) ? 'KW' : /sudan|السودان|سوداني/.test(n) ? 'SD'
      : tz === 'Asia/Kuwait' ? 'KW' : tz === 'Africa/Khartoum' ? 'SD' : undefined;
  if (c === 'other') return null;
  if (c === 'KW') return /zain|زين/.test(n) ? 'zain-kw' : /ooredoo|wataniya|أوريدو|اوريدو|الوطنية/.test(n) ? 'ooredoo-kw' : /\bstc\b|\bviva\b|فيفا/.test(n) ? 'stc-kw' : null;
  if (c === 'SD') return /zain|زين/.test(n) ? 'zain-sd' : /\bmtn\b/.test(n) ? 'mtn-sd' : /canar|كنار/.test(n) ? 'canar-sd' : /sudani|sudatel|سوداني/.test(n) ? 'sudani-sd' : null;
  if (/zain|زين/.test(n)) return 'zain';
  if (/mobily|موبايلي|etihad|اتحاد/.test(n)) return 'mobily';
  if (/\bstc\b|al ?jawal|aljawal|الجوال|saudi telecom|الاتصالات السعودية|ksa-?stc/.test(n)) return 'stc';
  return null;
}
/** رمز شبكة من دولة ثانية (مثل زين العراق) ← ننسى الشركة المحفوظة غلط */
export const foreignPlmn = (plmn?: string) => { const p = plmnIn(plmn); return !!p && p[1] !== '420' && p[1] !== '419'; };
