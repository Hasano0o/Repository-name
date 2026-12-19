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

// ═══ خدمات الفني (شبكة الأيقونات في الدليل والملف) ═══
export type SvcId = 'antenna' | 'weigh' | 'router' | 'perf' | 'repair';
export const SVC_LABEL: Record<SvcId, string> = {
  repair: 'تركيب وصيانة', perf: 'تحسين الأداء', antenna: 'تركيب هوائي', router: 'ضبط الراوتر', weigh: 'وزن الإشارة',
};
export const SVC_IDS = Object.keys(SVC_LABEL) as SvcId[];

/** اللي اختارها الفني بنفسه، وإلا من تخصصه وكلامه (الفنيين المسجلين قبل ١٩ ديسمبر) */
export function servicesOf(t: { svc?: string[]; kinds?: string[]; note?: string }): SvcId[] {
  const own = SVC_IDS.filter(x => t.svc?.includes(x));
  if (own.length) return own;
  const n = normCity(t.note ?? '');
  const kinds = t.kinds?.length ? t.kinds : ['antenna'];
  const hit: Record<SvcId, boolean> = {
    antenna: kinds.includes('antenna'),
    weigh: /وزن|توجيه|اشاره|ابراج|برج/.test(n),
    router: /ضبط|اعداد|برمج/.test(n),
    perf: /تحسين|سرع|اداء|العاب|بنق/.test(n),
    repair: kinds.includes('repair') || /صيان|اصلاح/.test(n),
  };
  return SVC_IDS.filter(x => hit[x]);
}

/** رضا العملاء = نسبة ٤ و٥ نجوم. أقل من ٣ تقييمات ما نحسبها */
export function satisfaction(dist?: number[]): number | null {
  const n = (dist ?? []).reduce((a, b) => a + b, 0);
  return n >= MIN_RATINGS && dist ? Math.round(((dist[3] + dist[4]) / n) * 100) : null;
}
/** نسب النجوم من ٥ لـ ١ */
export function starRows(dist?: number[]): { star: number; pct: number }[] {
  const n = (dist ?? []).reduce((a, b) => a + b, 0);
  return [5, 4, 3, 2, 1].map(star => ({ star, pct: n ? Math.round(((dist![star - 1] ?? 0) / n) * 100) : 0 }));
}
/** «٥ سنوات» / «3» / «+10 سنين» ← الرقم */
export function yearsNum(y?: string): number | null {
  const m = (y ?? '').replace(/[٠-٩]/g, c => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).match(/\d{1,2}/);
  return m && +m[0] > 0 ? +m[0] : null;
}

// ═══ خريطة السعودية المبسطة (نطاق الخدمة) — [طول، عرض] ═══
const KSA: [number, number][] = [[34.96,29.36],[36.07,29.2],[36.5,29.5],[37.5,30],[37.67,30.34],[38,30.51],[37,31.51],[39,32.01],[39.2,32.16],[40.4,31.89],[41.89,31.19],[44.71,29.18],[46.57,29.1],[47.46,29],[47.71,28.53],[48.42,28.55],[48.81,27.69],[49.3,27.46],[49.47,27.11],[50.15,26.69],[50.21,26.28],[50.11,25.94],[50.24,25.61],[50.53,25.33],[50.66,25],[50.81,24.75],[51.11,24.56],[51.39,24.63],[51.58,24.25],[51.62,24.01],[52,23],[55.01,22.5],[55.21,22.71],[55.67,22],[55,20],[52,19],[49.12,18.62],[48.18,18.17],[47.47,17.12],[47,16.95],[46.75,17.28],[46.37,17.23],[45.4,17.33],[45.22,17.43],[44.06,17.41],[43.79,17.32],[43.38,17.58],[43.12,17.09],[43.22,16.67],[42.78,16.35],[42.65,16.77],[42.35,17.08],[42.27,17.47],[41.75,17.83],[41.22,18.67],[40.94,19.49],[40.25,20.17],[39.8,20.34],[39.14,21.29],[39.02,21.99],[39.07,22.58],[38.49,23.69],[38.02,24.08],[37.48,24.29],[37.15,24.86],[37.21,25.08],[36.93,25.6],[36.64,25.83],[36.25,26.57],[35.64,27.38],[35.13,28.06],[34.63,28.06],[34.79,28.61],[34.83,28.96]];
/** صندوق الرسم ٠–١٠٠ عرض × ٠–٨٤ ارتفاع */
export const mapXY = (lon: number, lat: number): { x: number; y: number } => ({ x: 4 + (lon - 34.6) * 4.35, y: 4 + (32.2 - lat) * 4.75 });
export const ksaPath = () => KSA.map(([a, b], i) => { const p = mapXY(a, b); return `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`; }).join('') + 'Z';

// ═══ تقييم الخدمة (بعد التواصل من التطبيق) ═══
export const RATE_WAIT = 2 * 3600_000;
const RATE_MAX = 90 * 86400_000;
interface Rateable { at: number; token?: string; stars?: number; tech?: { phone: string; id?: string } }
/** none = ما يتقيّم (طلب عام / قديم) · wait = لسا ما مرت ساعتين · open · done */
export function rateState(o: Rateable, now: number): 'none' | 'wait' | 'open' | 'done' {
  if (o.stars) return 'done';
  if (!o.tech?.id || !o.token || now - o.at > RATE_MAX) return 'none';
  return now - o.at < RATE_WAIT + 60_000 ? 'wait' : 'open';
}
/** آخر طلب لهالفني يتقيّم (المفتوح أول) */
export function orderToRate<T extends Rateable>(list: T[], phone: string, now: number): T | undefined {
  const mine = list.filter(o => o.tech?.phone === phone);
  return mine.find(o => rateState(o, now) === 'open') ?? mine.find(o => rateState(o, now) === 'wait');
}
