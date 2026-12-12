/**
 * منطق «الصيد» الصافي — توجيه الأنتنا · صيد الإشارة · اكتشاف الأبراج.
 * بدون react-native (يتختبر في node: tests/huntCore.test.ts).
 *
 * التعريفات (norm · diff · dirName · midDeg · scoreOf، وحدود ١٢/٣٠/٦٠) مطابقة للي داخل
 * app/hunt/[id].tsx حرفياً — الشاشة ما انلمست؛ لما تنركّب المكتبة تستورد من هنا (المرحلة ٤).
 * الاتجاهات: 0 = شمال، تزيد مع عقارب الساعة. موجب = يمين.
 */

/** 0..360 */
export const norm = (d: number) => ((d % 360) + 360) % 360;

/**
 * الفرق من -180 لـ 180 (موجب = يمين / مع عقارب الساعة).
 * نفس نتيجة الشاشة ((to-from+540)%360)-180 لزوايا 0..360، بس يتحمّل زوايا متصلة (> 360 أو سالبة)
 * — باقي القسمة السالب في JS كان يعطي -350 بدل 10.
 */
export const diff = (to: number, from: number) => norm(to - from + 180) - 180;

/** متوسط اتجاهين (يتعامل مع ٣٥٩° ↔ ١°) */
export const midDeg = (a: number, b: number) =>
  norm((Math.atan2(Math.sin(a * Math.PI / 180) + Math.sin(b * Math.PI / 180), Math.cos(a * Math.PI / 180) + Math.cos(b * Math.PI / 180)) * 180) / Math.PI);

/** درجة القراءة للمقارنة بين الاتجاهات */
export const scoreOf = (rsrp?: number, sinr?: number) => (rsrp === undefined ? undefined : rsrp + 0.5 * (sinr ?? 0));

/** أسماء الاتجاهات الثمانية (عربي — Text يترجمها؛ داخل svg استخدم tr) */
export const DIRS_AR = ['شمال', 'شمال شرق', 'شرق', 'جنوب شرق', 'جنوب', 'جنوب غرب', 'غرب', 'شمال غرب'] as const;
/** الحروف المختصرة للأطراف الأربعة */
export const CARDINALS = [
  { deg: 0, ar: 'شمال', en: 'N' },
  { deg: 90, ar: 'شرق', en: 'E' },
  { deg: 180, ar: 'جنوب', en: 'S' },
  { deg: 270, ar: 'غرب', en: 'W' },
] as const;

export const dirIndex = (deg: number) => Math.round(norm(deg) / 45) % 8;
export const dirName = (deg: number) => DIRS_AR[dirIndex(deg)];

// ═══ المراحل ═══

export type HuntStage = 'waiting' | 'cold' | 'warm' | 'hot' | 'found' | 'lost';

/** حدود القرب (مطابقة لـ arrowColor في صيد الإشارة) */
export const NEAR = { found: 12, hot: 30, warm: 60 } as const;

/**
 * مرحلة القرب من الاتجاه الهدف.
 * found تحتاج `stable` (قراءتين ثابتة) — بدونها ≤ ١٢° = hot. ما نقول «لقيناه» على قراءة وحدة.
 * `wasFound` + |Δ| > ٣٠ = lost (ابتعد بعد ما لقيناه).
 */
export function stageOf(delta: number | undefined, opts: { stable?: boolean; wasFound?: boolean } = {}): HuntStage {
  if (delta === undefined || !Number.isFinite(delta)) return 'waiting';
  const a = Math.abs(delta);
  if (opts.wasFound && a > NEAR.hot) return 'lost';
  if (a <= NEAR.found) return opts.stable ? 'found' : 'hot';
  if (a <= NEAR.hot) return 'hot';
  if (a <= NEAR.warm) return 'warm';
  return 'cold';
}

/** وين يلف (الحد ١٢° مثل turnLeft في الشاشة) — اتجاه فيزيائي، ما ينعكس بالعربي */
export function turnOf(delta: number | undefined, dead = NEAR.found): 'left' | 'right' | null {
  if (delta === undefined || !Number.isFinite(delta) || Math.abs(delta) <= dead) return null;
  return delta > 0 ? 'right' : 'left';
}

/** أقرب ٥ درجات (للنص — «لف يمين 20°») */
export const roundDeg = (d: number, step = 5) => Math.round(Math.abs(d) / step) * step;

// ═══ الرسم ═══

/** نقطة على دائرة: 0 = فوق (شمال)، مع عقارب الساعة */
export function polar(cx: number, cy: number, r: number, deg: number): { x: number; y: number } {
  const a = (deg * Math.PI) / 180;
  return { x: cx + r * Math.sin(a), y: cy - r * Math.cos(a) };
}

/**
 * زاوية متصلة للدوران الناعم: من 359 لـ 1 = +2 مو -358.
 * prev = آخر زاوية متصلة رجعتها، next = الزاوية الجديدة (0..360).
 */
export function unwrap(prev: number, next: number): number {
  return prev + diff(next, prev);
}

/** مستوى الحرارة (0..levels-1) لخانة، نسبةً لأضعف/أقوى خانة شفناها */
export function heatLevel(score: number | null | undefined, min: number, max: number, levels = 7): number | null {
  if (score === null || score === undefined || !Number.isFinite(score)) return null;
  if (max - min < 0.5) return levels - 1;
  const t = Math.max(0, Math.min(1, (score - min) / (max - min)));
  return Math.min(levels - 1, Math.round(t * (levels - 1)));
}

/** ملخص حلقة الخانات: أقل/أكثر/أقوى خانة/كم خانة مرّينا عليها */
export function binStats(bins: (number | null)[]): { min: number; max: number; best: number; scanned: number } {
  let min = Infinity, max = -Infinity, best = -1, scanned = 0;
  bins.forEach((v, i) => {
    if (v === null || !Number.isFinite(v)) return;
    scanned++;
    if (v < min) min = v;
    if (v > max) { max = v; best = i; }
  });
  return scanned ? { min, max, best, scanned } : { min: 0, max: 0, best: -1, scanned: 0 };
}

/** RSRP ← 0..1 على مقياس العدّاد (-120 ضعيف · -70 قوي — نفس AimArc) */
export function frac(v: number | undefined, min = -120, max = -70): number | undefined {
  if (v === undefined || !Number.isFinite(v)) return undefined;
  return Math.max(0, Math.min(1, (v - min) / (max - min)));
}

/** كم قطعة تشتعل من n */
export function litSegments(v: number | undefined, n: number, min = -120, max = -70): number {
  const f = frac(v, min, max);
  return f === undefined ? 0 : Math.round(f * n);
}

/**
 * علامات الأبراج على الحلقة: لو اثنين قريبين (≤ gap°) الثاني يدخل للداخل خطوة
 * عشان ما يتراكبون. يرجّع رقم «الطبقة» لكل علامة بنفس الترتيب.
 */
export function stackMarkers(bearings: number[], gap = 6): number[] {
  const lanes: number[] = [];
  bearings.forEach((b, i) => {
    let lane = 0;
    for (let j = 0; j < i; j++) if (Math.abs(diff(b, bearings[j])) <= gap && lanes[j] === lane) lane++;
    lanes.push(lane);
  });
  return lanes;
}

/** مكان بطاقة البرج حول القرص: يمين/يسار وفوق/تحت حسب الزاوية على الشاشة */
export function tagAnchor(screenDeg: number): { h: 'left' | 'right' | 'center'; v: 'top' | 'bottom' | 'middle' } {
  const d = norm(screenDeg);
  const h = d > 20 && d < 160 ? 'right' : d > 200 && d < 340 ? 'left' : 'center';
  const v = d <= 60 || d >= 300 ? 'top' : d >= 120 && d <= 240 ? 'bottom' : 'middle';
  return { h, v };
}
