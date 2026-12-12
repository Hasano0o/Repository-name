# Bandly — مكونات «توجيه الأنتنا واكتشاف الأبراج»

> **الحالة:** مسودة (توثيق فقط — **ما انكتب أي مكون برمجي**).
> الواجهات (interfaces) تحت **وصف للعقد المتوقع**، مو كود جاهز. الأسماء مقترحة وتتغيّر عند التنفيذ.
> المرجع: [`DESIGN_SPEC.md`](./DESIGN_SPEC.md) للألوان والطباعة والحركة.

---

## ٠. القواعد المشتركة لكل مكون

| القاعدة | التفصيل |
|---|---|
| المكان المقترح | `src/ui/hunt/<اسم>.tsx` + تصدير من `src/ui/hunt/index.ts` |
| المكتبات | **الموجودة بس:** `react-native-svg` · `react-native-reanimated` · `expo-linear-gradient` · `expo-haptics` (عبر `src/utils/haptic.ts`) · `expo-speech` · `expo-sensors` (عبر الشاشة، مو المكون). ما فيه مكتبة جديدة |
| الألوان | من رموز `hunt.*` (DESIGN_SPEC §3) + `C` من `src/ui/theme.ts` — ما فيه hex مكتوب داخل المكون |
| النصوص | `Text` من `src/i18n/rn` (الترجمة تلقائية) — والنص الجديد ترجمته في `src/i18n/en.ts` |
| المنطق | المكون **عرض بس** (presentational): ما يقرأ الراوتر ولا الحساس ولا التخزين. الحسابات في `src/utils/*Core.ts` مع اختبارات |
| الوضعين | يشتغل فاتح وداكن (`isDark`) — سطح الأداة كحلي في الاثنين |
| الاتجاه | الاتجاهات الفيزيائية ما تنعكس في RTL (DESIGN_SPEC §7) |
| التحديث عن بعد | كل المكونات JS/TS ← توصل بـ OTA بدون بناء |
| العروض | يتجرّب على ٣٠٠ · ٣٤٠ · ٣٥٢ · ٣٩٠ |

خريطة المكونات:

```
HuntScreen / AimScreen (الشاشات — موجودة)
├── HuntHeader ─────────── العنوان + شارة الحالة + كتم الصوت
├── InstrumentCard ─────── سطح الأداة الكحلي #07182F
│   ├── CompassDial ────── قرص البوصلة (الشمال + التدريج)
│   │   ├── HeatRing ───── حلقة ٢٤ خانة حار/بارد
│   │   ├── DirectionArrow  سهم أفضل اتجاه (يخضرّ بالقرب)
│   │   ├── TowerMarker ── علامة كل برج (خريطة / مسح)
│   │   └── SweepBeam ──── شعاع المسح
│   └── SignalArc ──────── القوس المقطّع (وضع العدّاد)
├── SignalReadout ──────── RSRP كبير + SINR/RSRQ
├── GuidanceBanner ─────── «لف يسار ٢٠°» / «ثبّتها»
├── WarmthBar ──────────── شريط حار ← بارد
├── TechSwitch ─────────── 4G | 5G
├── TargetCellChip ─────── خلية مستهدفة (PCI) + صوت
├── SweepButton ────────── «اكتشف الأبراج تلقائياً»
├── TowerListItem ──────── سطر برج: eNB · خلية · البعد · ثبّت/صيد
├── FoundCard ──────────── لقيناه + ثبّت + أعد
└── HuntStateCard ──────── الحالات: تحميل / حدّث / بدون حساس / معايرة / بدون موقع
```

---

## ١. `InstrumentCard` — سطح الأداة

**الدور:** الإطار الكحلي اللي يحتوي البوصلة أو العدّاد. يعطي الإحساس بإنها «أداة» واضحة تحت الشمس.
**يستبدل/يوحّد:** خلفية البوصلة في `app/hunt/[id].tsx` والبطاقة المتدرجة في `AimMeter` (`Hero`).

```ts
interface InstrumentCardProps {
  children: ReactNode;
  glow?: 'none' | 'primary' | 'found';   // توهج الحد: أزرق عادي، أخضر لما نلقاه
  compact?: boolean;                     // تحت ٣٤٥ يقل الحشو
}
```

| الخاصية | القيمة |
|---|---|
| الخلفية | `hunt.field #07182F` (الوضعين) |
| الحد | ١px `#263753` + حافة علوية `#4b6892` (نفس `cardEdge` الداكن) |
| التوهج | ظل `#2F6BFF` شفافية ١٥٪ نصف قطر ٢٤ — `found` يصير `#20D98A` |
| نصف القطر | `R.lg` (28) |
| الحشو | ١٦ (١٢ في compact) |

---

## ٢. `CompassDial` — قرص البوصلة

**الدور:** القرص الثابت اللي يدور مع اتجاه الجوال: الشمال، التدريج كل ١٥° (رئيسي كل ٩٠°)، أسماء الاتجاهات.
**مصدره الحالي:** svg داخل `app/hunt/[id].tsx` (viewBox ٣٠٠، المركز 150,150، R=120).

```ts
interface CompassDialProps {
  heading: number;          // اتجاه الجوال بالدرجات (0 = شمال)، الشاشة تنعّمه
  size?: number;            // افتراضي min(عرض المحتوى، 300)
  children?: ReactNode;     // HeatRing / Arrow / Markers / Beam كطبقات
  showCardinals?: boolean;  // N/E/S/W أو ش/ق/ج/غ حسب اللغة
}
```

- القرص يدور بـ `-heading`؛ الطبقات الداخلية تاخذ زواياها نسبة للشمال الحقيقي والقرص يتكفّل بالدوران (يشيل التكرار الحالي `x - heading - 90` من كل عنصر).
- **التنعيم:** الشاشة ترسل الزاوية؛ المكون يحرّك بأقصر طريق (من 359 لـ 1 = +2° مو −358°).
- **RTL:** ما ينعكس. أسماء الاتجاهات تتترجم بس.
- **a11y:** `accessibilityRole="image"` + وصف «البوصلة، تأشر شمال شرق».

---

## ٣. `HeatRing` — حلقة حار/بارد

**الدور:** ٢٤ قطعة حول القرص، كل قطعة = أقوى قراءة شفناها في هالاتجاه.
**مصدره الحالي:** `BINS = 24`، `SEG = (CIRC / BINS) * 0.87`، `scoreOf = rsrp + 0.5·sinr`.

```ts
interface HeatRingProps {
  bins: (number | null)[];   // طولها 24 — null = ما مرّينا عليه
  best?: number;             // فهرس أقوى خانة (تتعلّم بحد أبيض)
  current?: number;          // فهرس الخانة الحالية (نبض خفيف)
  min?: number; max?: number; // مدى التلوين — من البيانات نفسها
}
```

| الحالة | الشكل |
|---|---|
| خانة ما مرّينا عليها | `#FFFFFF` شفافية ٨٪ |
| مستويات القوة | ٧ درجات: `#1E3A66` ← `#2F6BFF` ← `#7C5CFF` ← `#20D98A` |
| أقوى خانة | حد أبيض ٢px |
| الخانة الحالية | نبض شفافية ٠٫٦↔١ (يوقف مع تقليل الحركة) |

**منطق:** دالة التلوين `heatLevel(score, min, max) → 0..6` في `src/utils/huntCore.ts` (جديد لاحقاً) مع اختبار.

---

## ٤. `DirectionArrow` — سهم أفضل اتجاه

**الدور:** يأشر للاتجاه اللي تلفّ له الأنتنا، ولونه يتبع القرب.
**مصدره الحالي:** `arrowColor(delta)` (≤12 أخضر · ≤30 أخضر فاتح · ≤60 ذهبي · غيره أبيض).

```ts
interface DirectionArrowProps {
  bearing: number;              // الاتجاه الهدف (من الشمال)
  delta: number;                // الفرق عن اتجاه الجوال (−180..180)
  source: 'sweep' | 'map' | 'saved';   // من المسح / من الخريطة+GPS / محفوظ من قبل
}
```

| المصدر | الشكل |
|---|---|
| `map` | سهم مصمت + شارة صغيرة «حقيقي» |
| `sweep` | سهم مصمت |
| `saved` | سهم مفرّغ (حد بس) + «آخر مرة» |

اللون من جدول الحالات (DESIGN_SPEC §3.3). عند |Δ| ≤ ١٢ يكبر ١٠٪ مرة وحدة.

---

## ٥. `TowerMarker` — علامة برج

**الدور:** نقطة/سهم صغير على حافة القرص لكل برج مكتشف.
**مصدره الحالي:** `SweepArrow` و`ARROW_COLORS` في `src/utils/towerSweepCore.ts`؛ نقطة 🟠 لاتجاه البرج الحقيقي.

```ts
interface TowerMarkerProps {
  bearing: number;
  colorIndex: number;            // فهرس في ARROW_COLORS
  kind: 'map' | 'sweep';         // اتجاه حقيقي / من لف الأنتنا
  serving?: boolean;             // البرج المتصل الحين ← لون hunt.found + حلقة
  label?: string;                // «البرج 110984» أو «خلية 312»
  fresh?: boolean;               // جديد ✨ ← نبض مرة
  onPress?: () => void;          // يفتح تفاصيله في TowerListItem
}
```

- لو برجين بنفس الاتجاه (±٦°) يتراصّون للداخل بدل ما يتراكبون.
- مساحة لمس ٤٤ حتى لو النقطة ١٢.

---

## ٦. `SweepBeam` — شعاع المسح

```ts
interface SweepBeamProps {
  running: boolean;
  durationMs?: number;     // افتراضي 15000 (لفة)
  coverage?: number;       // 0..1 من coverage() — يرسم القطاع اللي غطيناه
}
```

- قطاع متدرّج `#7C5CFF` (٣٥٪ ← ٠٪).
- `coverage` يرسم الأجزاء المغطّاة بلون خفيف عشان العضو يعرف وين باقي يلف.
- يوقف فوراً لما `running=false`؛ مع تقليل الحركة: بدون دوران، القطاع المغطّى بس.

---

## ٧. `SignalArc` — القوس المقطّع (وضع العدّاد)

**الدور:** نصف دائرة مقطّعة: التعبئة = الإشارة الحين، علامة ذهبية = أفضل نقطة مرّت.
**مصدره الحالي:** `AimArc` في `src/ui/AimMeter.tsx` (min −120، max −70، سمك ١٦) — حسن اختار ستايل «مقطع» ٢٨ نوفمبر.

```ts
interface SignalArcProps {
  value?: number;      // RSRP الحين
  best?: number;       // أفضل قراءة بالجلسة
  min?: number;        // −120
  max?: number;        // −70
  segments?: number;   // افتراضي 16 (مثل SignalRing)
  size?: number;
}
```

- ضعيف يسار ← قوي يمين، **ما ينعكس** في RTL.
- لون القطع الفعّالة حسب المرحلة (بارد ← لقيناه).
- يحتوي `SignalReadout` في نصه.

---

## ٨. `SignalReadout` — الرقم الكبير

```ts
interface SignalReadoutProps {
  rsrp?: number;
  sinr?: number;
  rsrq?: number;
  trend?: 'up' | 'down' | 'flat';   // من trendOf() الموجودة
  tech: 'LTE' | 'NR';
  compact?: boolean;                // تحت ٣٤٥: SINR/RSRQ تنزل تحت
}
```

| العنصر | المواصفات |
|---|---|
| RSRP | ٤٤ (٥٢ لو العرض ≥ ٣٧٠)، وزن 800، أرقام جدولية، `‎-95` |
| الوحدة | dBm ١٤ ثانوي |
| السهم | `TrendMark` الموجود |
| SINR / RSRQ | مربعين صغار (`MetricTile` روح) |
| بدون قيمة | «—» مو صفر |

---

## ٩. `GuidanceBanner` — جملة التوجيه

**الدور:** وش يسوي العضو الحين، بجملة وحدة تنقرأ من بعيد.

```ts
interface GuidanceBannerProps {
  stage: 'waiting' | 'cold' | 'warm' | 'hot' | 'found' | 'lost';
  turn?: 'left' | 'right' | null;   // من delta: < −12 يسار، > 12 يمين
  degrees?: number;                 // |delta| مقرّب لأقرب ٥
  dirName?: string;                 // «شمال شرق»
}
```

| المثال | النص |
|---|---|
| cold | «لف الأنتنا ببطء» |
| warm + left | «⟵ لف يسار ٢٠°» |
| hot | «قربت… بشويش» |
| found | «هنا أفضل اتجاه، ثبّتها» |
| lost | «تحرّكت عن الاتجاه — ارجع شوي» |

- **سهم يسار يأشر يسار في العربي** (ما ينعكس) — الأيقونة تنرسم بدون `fx`.
- حجم النص ١٧ عريض، `accessibilityLiveRegion="polite"`.

---

## ١٠. `WarmthBar` — شريط حار ← بارد

```ts
interface WarmthBarProps {
  warm: number;      // 0..1 (calc.warm الموجود)
}
```

شريط أفقي بتدرّج الحالات، ومؤشر يتحرّك. ضعيف يسار ← حار يمين، ما ينعكس. يستخدم في وضع العدّاد وتحت البوصلة لو العرض يسمح.

---

## ١١. `TechSwitch` — 4G | 5G

يبني على `Segmented` من `src/ui/moments`.

```ts
interface TechSwitchProps {
  value: 'LTE' | 'NR';
  onChange: (t: 'LTE' | 'NR') => void;
  nrAvailable: boolean;     // لو الراوتر ما عنده 5G ← الخيار مقفل مع توضيح
}
```

4G = `#2F6BFF`، 5G = `#7C5CFF` (نص أبيض عريض ≥ ١٤ — أو `#6A48F0` لو النص أصغر). التبديل يمسح الحلقة (السلوك الحالي `switchTech`).

---

## ١٢. `TargetCellChip` — خلية مستهدفة (PCI)

**مصدره الحالي:** تنبيه برج معيّن في `app/aim/[id].tsx` (اقتراح عضو ١٥ نوفمبر، `tpci`).

```ts
interface TargetCellChipProps {
  pci?: string;                         // 1–4 أرقام
  enb?: number;                         // رقم البرج لو معروف
  state: 'idle' | 'watching' | 'neighbour' | 'serving';
  onEdit: () => void;
  onClear: () => void;
}
```

| الحالة | الشكل |
|---|---|
| idle | «حدّد خلية تبيها» (حد منقّط) |
| watching | «خلية 312 · ننتظرها» بنفسجي |
| neighbour | «خلية 312 قريبة — كمّل» ذهبي |
| serving | «وصلت لخلية 312 · البرج 110984» أخضر + صوت |

---

## ١٣. `SweepButton` — «اكتشف الأبراج تلقائياً»

**مصدره الحالي:** فكرة حسن ١١ ديسمبر (`towerSweepCore`، `SweepSound`).

```ts
interface SweepButtonProps {
  state: 'idle' | 'running' | 'done' | 'disabled';
  coverage?: number;        // 0..1 أثناء التشغيل (حلقة تقدّم حول الزر)
  found?: number;           // كم برج لقينا
  onPress: () => void;
}
```

- idle: «📡 اكتشف الأبراج» أزرق.
- running: حلقة تقدّم بنفسجية + «لف الجوال مع الأنتنا… ٤٠٪» + زر إيقاف.
- done: «لقينا ٣ أبراج» + «أعد».
- disabled: السبب تحت (ما فيه قراءة / ما فيه حساس).

---

## ١٤. `TowerListItem` — سطر برج

**مصدره الحالي:** `RealTowers.tsx` (يوصل راوترك ← ثبّت / ما يوصل ← صيد).

```ts
interface TowerListItemProps {
  enb?: number;             // رقم البرج (enbOf)
  pci?: number;             // يعرض «خلية N»
  band?: string;            // «700 · يوصل بعيد» (أسماء ودّية)
  km?: number;              // fmtKm
  bearing?: number;         // «شمال شرق»
  colorIndex: number;       // نفس لون علامته على البوصلة
  reach: 'heard' | 'serving' | 'far';
  action?: 'lock' | 'hunt' | null;
  onAction?: () => void;
}
```

| reach | الزر |
|---|---|
| serving | «متصل الحين» (بدون زر) |
| heard | «📌 ثبّت على الخلية» ← القفل الآمن الموجود |
| far | «🎯 صيد» ← `/aim/<id>?tpci=` |

---

## ١٥. `FoundCard` — لقيناه

**مصدره الحالي:** `FoundCard` داخل `app/hunt/[id].tsx` («هنا أفضل اتجاه، ثبّتها» · «الجوال اهتز مرتين · لا تحرّكها بعد»).

```ts
interface FoundCardProps {
  deg: number;               // الاتجاه
  dirName: string;
  start?: { rsrp?: number; sinr?: number };   // قبل الصيد
  now?: { rsrp?: number; sinr?: number };     // الحين
  onSave: () => void;        // يحفظ الاتجاه (bandly.hunt.<id>)
  onRetry: () => void;
}
```

- علامة ✓ (`SuccessCheck`) + توهج أخضر للبطاقة.
- «تحسّنت ٨ dB» لو فيه قراءة بداية.
- الزر الأساسي أخضر `#20D98A` **بنص غامق `#07182F`**.

---

## ١٦. `HuntHeader` و `HuntStateCard`

```ts
interface HuntHeaderProps {
  title: string;                                  // «صيد الإشارة» / «لقينا أفضل اتجاه»
  status?: { text: string; tone: 'idle' | 'warm' | 'found' | 'err' };
  muted: boolean;
  onToggleMute: () => void;
}

interface HuntStateCardProps {
  kind: 'loading' | 'nomod' | 'nosensor' | 'calibrate' | 'nosignal' | 'nolocation' | 'nocells';
  onAction?: () => void;     // حدّث / أعد الاتصال / اسمح بالموقع
}
```

نصوص الحالات في DESIGN_SPEC §8. `loading` = هيكل بشكل القرص، بدون أرقام.

---

## ١٧. علاقة المكونات بالموجود (عشان ما نكرّر)

| الموجود | يصير |
|---|---|
| `AimArc` (AimMeter) | أساس `SignalArc` — نفس الحسبة، ستايل مقطّع |
| `TrendMark` (AimMeter) | يُستخدم كما هو داخل `SignalReadout` |
| svg البوصلة في `hunt/[id].tsx` | يتفكّك لـ `CompassDial` + `HeatRing` + `DirectionArrow` + `TowerMarker` + `SweepBeam` |
| `arrowColor` · `diff` · `norm` · `dirName` · `scoreOf` (داخل الشاشة) | تنتقل لـ `src/utils/huntCore.ts` مع اختبارات |
| `TowerRadar` | يبقى لشاشة الأبراج (اتجاهه توضيحي) — ياخذ رموز الألوان بس |
| `Segmented` · `SuccessCheck` · `PressScale` · `LiveDot` (moments) | تُستخدم داخل المكونات |
| `AimDish` | ما يتلمس في هالمرحلة |

---

## ١٨. قائمة فحص لكل مكون قبل ما ينعرض على حسن

- [ ] فاتح + داكن
- [ ] عربي + إنجليزي (الاتجاهات الفيزيائية ما انعكست)
- [ ] ٣٠٠ · ٣٤٠ · ٣٥٢ · ٣٩٠
- [ ] تكبير الخط ١٫٣
- [ ] تقليل الحركة
- [ ] قارئ الشاشة يقرأ الحالة
- [ ] بدون hex مكتوب داخله، وبدون مكتبة جديدة
- [ ] المنطق في util مع اختبار في `tests/run.cjs`
