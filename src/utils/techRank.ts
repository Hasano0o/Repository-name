/**
 * ترتيب الفنيين (١٩ ديسمبر ٢٠٢٦ — قسم الفنيين الجديد) — منطق صافي (tests/techRank.test.ts).
 * ما عندنا موقع الفني، عندنا مدينته بس ← المسافة بين مدينتين (تقريبية) ونقولها «بين المدينتين»، مو «يبعد عنك».
 */
import { haversineKm } from './cellScan';

/** «الرياض» يطابق «الرياض - حي النرجس» ويتجاهل «ال» والهمزات */
export const normCity = (s: string) => (s || '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim().replace(/^ال/, '');
export const sameCity = (a: string, b: string) => !!a && !!b && (normCity(a).includes(normCity(b)) || normCity(b).includes(normCity(a)));

/** مراكز المدن (تقريب لمنزلتين) */
const POS: Record<string, [number, number]> = {
  'الرياض': [24.71, 46.68], 'جدة': [21.54, 39.17], 'مكة': [21.42, 39.83], 'المدينة': [24.47, 39.61], 'المدينة المنورة': [24.47, 39.61],
  'الدمام': [26.43, 50.10], 'الخبر': [26.22, 50.20], 'الظهران': [26.29, 50.11], 'القطيف': [26.56, 50.01], 'الجبيل': [27.01, 49.66],
  'الأحساء': [25.38, 49.59], 'الهفوف': [25.38, 49.59], 'الطائف': [21.27, 40.42], 'أبها': [18.22, 42.51], 'خميس مشيط': [18.31, 42.73],
  'جازان': [16.89, 42.55], 'جيزان': [16.89, 42.55], 'صبيا': [17.15, 42.63], 'نجران': [17.49, 44.13], 'شرورة': [17.49, 47.12],
  'تبوك': [28.38, 36.57], 'حائل': [27.52, 41.69], 'بريدة': [26.33, 43.97], 'عنيزة': [26.09, 43.99], 'الرس': [25.87, 43.50],
  'الخرج': [24.15, 47.31], 'الدوادمي': [24.51, 44.39], 'المجمعة': [25.90, 45.35], 'الزلفي': [26.30, 44.81], 'وادي الدواسر': [20.49, 44.80],
  'السليل': [20.46, 45.58], 'بيشة': [19.98, 42.60], 'الباحة': [20.01, 41.47], 'محايل عسير': [18.55, 42.05], 'القنفذة': [19.13, 41.08],
  'ينبع': [24.09, 38.06], 'رابغ': [22.80, 39.03], 'العلا': [26.61, 37.92], 'الوجه': [26.23, 36.45], 'سكاكا': [29.97, 40.21],
  'عرعر': [30.98, 41.04], 'رفحاء': [29.62, 43.49], 'القريات': [31.33, 37.34], 'حفر الباطن': [28.43, 45.97], 'الخفجي': [28.44, 48.49],
};
const IDX = Object.entries(POS).map(([n, p]) => ({ n: normCity(n), p })).sort((a, b) => b.n.length - a.n.length);

export function cityPos(city: string): { lat: number; lon: number } | null {
  const c = ` ${normCity(city).replace(/[-–،,/]/g, ' ').replace(/\s+/g, ' ')} `;
  const hit = IDX.find(x => c.includes(` ${x.n} `));
  return hit ? { lat: hit.p[0], lon: hit.p[1] } : null;
}

/** ٠ = نفس المدينة · null = ما نعرف وحدة منهم */
export function cityKm(a: string, b: string): number | null {
  if (!a || !b) return null;
  if (sameCity(a, b)) return 0;
  const pa = cityPos(a), pb = cityPos(b);
  return pa && pb ? Math.round(haversineKm(pa, pb)) : null;
}

export interface RankTech { name: string; city: string; phone: string; note?: string; areas?: string; rating: number | null; rating_n: number }
export type SortBy = 'near' | 'rating';

/** أقل عدد تقييمات عشان نقول «أفضل فني» أو «الأكثر تقييماً» — تقييم واحد ما يكفي */
export const MIN_RATINGS = 3;
/** «منطقتك» = مدينتك وما حولها */
export const REGION_KM = 150;

/** الترتيب بالتقييم: عدد التقييمات القليل ينقص الوزن (مثل الرسيفر) */
const weight = (t: RankTech) => (t.rating ?? 0) * Math.min(t.rating_n, 5);

export function sortTechs<T extends RankTech>(list: T[], by: SortBy, city: string): T[] {
  const km = (t: T) => cityKm(city, t.city) ?? Infinity;
  const byRate = (a: T, b: T) => weight(b) - weight(a);
  return [...list].sort((a, b) => {
    if (by === 'near' && city) {
      const ka = km(a), kb = km(b);
      if (ka !== kb) return ka < kb ? -1 : 1;
    }
    return byRate(a, b) || a.name.localeCompare(b.name, 'ar');
  });
}

/** أفضل فني في مدينتك وما حولها — null لو ما فيه أحد عنده تقييمات كافية */
export function bestInRegion<T extends RankTech>(list: T[], city: string): T | null {
  if (!city) return null;
  const ok = list.filter(t => t.rating != null && t.rating_n >= MIN_RATINGS && (cityKm(city, t.city) ?? Infinity) <= REGION_KM);
  return ok.length ? [...ok].sort((a, b) => (b.rating! - a.rating!) || b.rating_n - a.rating_n)[0] : null;
}

/** صاحب أكثر تقييمات — null لو متعادلين أو قليلة */
export function mostRated<T extends RankTech>(list: T[]): T | null {
  const s = [...list].sort((a, b) => b.rating_n - a.rating_n);
  if (!s.length || s[0].rating_n < MIN_RATINGS || s[1]?.rating_n === s[0].rating_n) return null;
  return s[0];
}

/** خدمات الفني كحبات قصيرة. وصف طويل (جملة) ما ينقسم — يطلع كنص */
export function serviceTags(note?: string): string[] {
  const parts = (note || '').split(/[،,·•\n/|]+/).map(x => x.trim()).filter(Boolean);
  return parts.length && parts.every(p => p.length <= 24) ? [...new Set(parts)].slice(0, 5) : [];
}

export function searchTechs<T extends RankTech>(list: T[], q: string): T[] {
  const words = normCity(q).toLowerCase().split(' ').filter(Boolean);
  if (!words.length) return list;
  return list.filter(t => {
    const hay = normCity(`${t.name} ${t.city} ${t.areas ?? ''} ${t.note ?? ''}`).toLowerCase();
    return words.every(w => hay.includes(w));
  });
}
