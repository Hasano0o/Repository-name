/**
 * رموز ألوان عائلة «الصيد» — توجيه الأنتنا · صيد الإشارة · اكتشاف الأبراج.
 * المواصفات: docs/design/antenna-hunt/DESIGN_SPEC.md (§3).
 *
 * ملف صافي (بدون react-native) عشان يتختبر في node — tests/huntTokens.test.ts يحسب التباين
 * ويفشل لو أي نص نزل عن الحد. ما يلمس `C` العام في src/ui/theme.ts: باقي التطبيق ما يتغيّر.
 *
 * القاعدة: الألوان الأربعة الأساسية للتعبئة والرسوم كما هي؛ النص فوق سطح الأداة الكحلي ياخذ
 * النسخة الفاتحة، والنص على الفاتح ياخذ النسخة الغامقة. ما فيه نص أبيض على الأخضر أبداً (1.85).
 */

/** الألوان الأربعة المقترحة (هوية الصيد) */
export const HUNT_BRAND = {
  /** = C.blue — الإجراء الأساسي، السهم، القوس الفعّال */
  primary: '#2F6BFF',
  /** الاستكشاف: شعاع المسح، علامات الأبراج، 5G */
  accent: '#7C5CFF',
  /** سطح الأداة (البوصلة/العدّاد) — كحلي بالوضعين */
  field: '#07182F',
  /** لقيناه · اتجاه مطابق · نجاح */
  found: '#20D98A',
} as const;

export type HuntStage = 'waiting' | 'cold' | 'warm' | 'hot' | 'found' | 'lost' | 'error';

export interface HuntPalette {
  dark: boolean;
  // ═══ سطح الأداة (نفسه بالوضعين) ═══
  field: string;
  /** مربعات/شرائح داخل الأداة */
  fieldRaised: string;
  fieldLine: string;
  fieldEdge: string;
  /** النص على سطح الأداة */
  onField: string;
  onFieldSub: string;
  onFieldMuted: string;

  // ═══ الأسطح خارج الأداة (تتبع وضع التطبيق) ═══
  surface: string;
  surfaceLine: string;
  text: string;
  sub: string;

  // ═══ الألوان الأساسية — تعبئة/رسوم ═══
  primary: string;
  accent: string;
  found: string;
  /** خلفية زر أزرق فيه نص أبيض (أبيض على 2F6BFF = 4.497 — تحت حد 4.5 بشعرة) */
  primaryStrong: string;
  /** خلفية زر بنفسجي فيه نص أبيض (7C5CFF = 4.35 ما يكفي للنص العادي) */
  accentStrong: string;

  // ═══ النص الملوّن — على سطح الأداة ═══
  primaryOnField: string;
  accentOnField: string;
  foundOnField: string;
  warnOnField: string;
  errorOnField: string;

  // ═══ النص الملوّن — على السطح العادي (يتبع الوضع) ═══
  primaryText: string;
  accentText: string;
  foundText: string;
  warnText: string;
  errorText: string;

  // ═══ النص فوق التعبئة ═══
  onPrimary: string;
  onAccent: string;
  /** على الأخضر: كحلي مو أبيض */
  onFound: string;

  /** لون كل مرحلة (على سطح الأداة) */
  stage: Record<HuntStage, string>;
  /** درجات حلقة الحرارة من الأضعف للأقوى (٧) */
  heat: readonly string[];
  heatEmpty: string;
  /** شعاع المسح */
  beam: string;
  /** تقنيات */
  tech: { LTE: string; NR: string };
  /** توهج الحد */
  glow: { primary: string; found: string };
}

const HEAT = ['#1E3A66', '#24479A', '#2F6BFF', '#5566FF', '#7C5CFF', '#3CC3A0', '#20D98A'] as const;

const FIELD = {
  field: HUNT_BRAND.field,
  fieldRaised: '#0E2446',
  fieldLine: '#1F3A63',
  fieldEdge: '#4B6892',
  onField: '#E5EDFF',
  onFieldSub: '#A5B4CE',
  onFieldMuted: '#8C9DBB',
  primaryOnField: '#8EB3FF',
  accentOnField: '#A996FF',
  foundOnField: HUNT_BRAND.found,
  warnOnField: '#FFD166',
  errorOnField: '#FF7D6B',
};

const COMMON = {
  primary: HUNT_BRAND.primary,
  accent: HUNT_BRAND.accent,
  found: HUNT_BRAND.found,
  primaryStrong: '#2457E0',
  accentStrong: '#6A48F0',
  onPrimary: '#FFFFFF',
  onAccent: '#FFFFFF',
  onFound: HUNT_BRAND.field,
  stage: {
    waiting: FIELD.onFieldSub,
    cold: '#C9D3E6',
    warm: '#FFD166',
    hot: '#9DF0B4',
    found: HUNT_BRAND.found,
    lost: '#FFD166',
    error: '#FF7D6B',
  } as Record<HuntStage, string>,
  heat: HEAT,
  heatEmpty: 'rgba(255,255,255,0.08)',
  beam: HUNT_BRAND.accent,
  tech: { LTE: HUNT_BRAND.primary, NR: HUNT_BRAND.accent },
  glow: { primary: HUNT_BRAND.primary, found: HUNT_BRAND.found },
};

const DARK: HuntPalette = {
  dark: true,
  ...FIELD,
  ...COMMON,
  surface: '#0E2446',
  surfaceLine: '#263753',
  text: '#E5EDFF',
  sub: '#A5B4CE',
  primaryText: FIELD.primaryOnField,
  accentText: FIELD.accentOnField,
  foundText: HUNT_BRAND.found,
  warnText: FIELD.warnOnField,
  errorText: FIELD.errorOnField,
};

const LIGHT: HuntPalette = {
  dark: false,
  ...FIELD,
  ...COMMON,
  surface: '#FFFFFF',
  surfaceLine: '#D8E0EB',
  text: '#1E2D4D',
  sub: '#5B6788',
  primaryText: '#2457E0',
  accentText: '#5B3FE0',
  foundText: '#0B7A4B',
  warnText: '#8A5A00',
  errorText: '#C0341D',
};

export function huntPalette(dark: boolean): HuntPalette {
  return dark ? DARK : LIGHT;
}

// ═══ التباين (WCAG 2.1) ═══

function lum(hex: string): number {
  const h = hex.replace('#', '');
  const c = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255)
    .map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/** نسبة التباين بين لونين hex (#RRGGBB) */
export function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

export interface ContrastPair { role: string; fg: string; bg: string; min: number }

/**
 * كل تركيبة نص/خلفية تستخدمها المكونات — الاختبار يمر عليها كلها بالوضعين.
 * 4.5 = نص عادي · 3 = نص كبير/عريض ≥ 18.7 أو عناصر رسومية.
 */
export function contrastPairs(p: HuntPalette): ContrastPair[] {
  const out: ContrastPair[] = [];
  const add = (role: string, fg: string, bg: string, min = 4.5) => out.push({ role, fg, bg, min });
  for (const bg of [p.field, p.fieldRaised]) {
    const on = bg === p.field ? 'field' : 'raised';
    add(`onField/${on}`, p.onField, bg);
    add(`onFieldSub/${on}`, p.onFieldSub, bg);
    add(`onFieldMuted/${on}`, p.onFieldMuted, bg);
    add(`primaryOnField/${on}`, p.primaryOnField, bg);
    add(`accentOnField/${on}`, p.accentOnField, bg);
    add(`foundOnField/${on}`, p.foundOnField, bg);
    add(`warnOnField/${on}`, p.warnOnField, bg);
    add(`errorOnField/${on}`, p.errorOnField, bg);
    for (const [k, v] of Object.entries(p.stage)) add(`stage.${k}/${on}`, v, bg);
  }
  add('text/surface', p.text, p.surface);
  add('sub/surface', p.sub, p.surface);
  add('primaryText/surface', p.primaryText, p.surface);
  add('accentText/surface', p.accentText, p.surface);
  add('foundText/surface', p.foundText, p.surface);
  add('warnText/surface', p.warnText, p.surface);
  add('errorText/surface', p.errorText, p.surface);
  add('onPrimary/primaryStrong', p.onPrimary, p.primaryStrong);
  add('onPrimary/primary (large/bold only)', p.onPrimary, p.primary, 3);
  add('onAccent/accentStrong', p.onAccent, p.accentStrong);
  add('onFound/found', p.onFound, p.found);
  // رسوم (القوس الفعّال، السهم، علامة البرج) على سطح الأداة
  add('graphic primary/field', p.primary, p.field, 3);
  add('graphic accent/field', p.accent, p.field, 3);
  add('graphic found/field', p.found, p.field, 3);
  return out;
}
