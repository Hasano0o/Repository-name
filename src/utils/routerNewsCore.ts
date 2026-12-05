/**
 * «جديد لراوترك» (٥ ديسمبر — طلب حسن: لكل راوتر ندعمه نكتب وش انضاف له) — منطق صافي (tests/routerNews.test.ts).
 * كل سطر: تاريخ النزول + الدرايفرات (id الدرايفر، أو '*' للكل) + جملة للعضو.
 * البطاقة في صفحة الراوتر تعرض الجديد بعد آخر مرة قفلها العضو (bandly.routerNews.<routerId>)، وآخر ٣٠ يوم بس.
 * إضافة: سطر هنا مع نفس الـ commit اللي نزّل الميزة (الأحدث فوق)، ونص إنجليزي في src/i18n/en.ts.
 */
export interface RouterNews { at: string; drivers: string[] | '*'; text: string }

export const ROUTER_NEWS: RouterNews[] = [
  { at: '2026-12-05', drivers: ['srt'], text: 'تثبيت ترددات 4G و5G (من صفحة راوترك المخفية)' },
  { at: '2026-12-05', drivers: ['srt'], text: 'تغيير وضع الشبكة، وشاشة «الأساسي والثانوي»' },
  { at: '2026-12-05', drivers: ['srt'], text: 'آي بي جديد بضغطة، والأجهزة المتصلة ومعلومات الاتصال' },
  { at: '2026-12-05', drivers: ['srt'], text: 'مزايا تجريبية: تثبيت الخلية الحالية، تسريع الألعاب، التجوال' },
  { at: '2026-12-05', drivers: ['nokia-fwa'], text: 'انصلحت مشكلة «منقطع» — قراءات الإشارة صارت تطلع' },
  { at: '2026-12-05', drivers: ['zte'], text: 'البحث عن الشبكات صار يصبر لين يخلص الراوتر (حتى ٥ دقايق)' },
  { at: '2026-12-05', drivers: '*', text: 'حارس الدمج: يصحّي دمج الترددات بالخلفية حتى والتطبيق مقفل' },
  { at: '2026-12-05', drivers: '*', text: 'سمِّ أجهزتك المتصلة واختر لها أيقونة' },
  { at: '2026-12-05', drivers: '*', text: '«شارك قراءتي»: صورة إشارتك ترسلها لربعك' },
  { at: '2026-12-04', drivers: ['luci'], text: 'أنتينا «ماكس سيقنال»: أرقام 4G تطلع مع 5G' },
  { at: '2026-12-04', drivers: ['luci'], text: 'الأساسي والثانوي، الأجهزة المتصلة والسرعة الحية' },
  { at: '2026-12-04', drivers: ['luci'], text: 'مزايا تجريبية: حارس النت وبنق من الراوتر' },
  { at: '2026-12-04', drivers: ['hwwifi'], text: 'دعم هواوي WiFi BE3: الدخول والأجهزة المتصلة' },
  { at: '2026-12-04', drivers: ['hwwifi'], text: 'يعرف الأنتينا اللي جاي منها النت ويعرض إشارتها' },
  { at: '2026-12-04', drivers: ['srt'], text: 'فحص قناة الواي فاي وتغييرها' },
];

const DAY = 86_400_000;
const ts = (d: string) => Date.parse(d + 'T00:00:00+03:00');

/** الجديد لهالدرايفر: بعد آخر مرة شافها (seenAt = تاريخ YYYY-MM-DD أو null) وخلال ٣٠ يوم، الأحدث أول، ٤ بالكثير */
export function newsFor(driverId: string, seenAt: string | null, now: number, list = ROUTER_NEWS, max = 4): RouterNews[] {
  const seen = seenAt ? ts(seenAt) : -Infinity;
  return list
    .filter(n => n.drivers === '*' || n.drivers.includes(driverId))
    .filter(n => ts(n.at) > seen && now - ts(n.at) <= 30 * DAY)
    .sort((a, b) => ts(b.at) - ts(a.at))
    .slice(0, max);
}

/** نعرض البطاقة بس لو فيه شي يخص الدرايفر نفسه (مو العام بس) — عشان ما تطلع لكل راوتر بنفس الكلام */
export function hasOwnNews(driverId: string, items: RouterNews[]): boolean {
  return items.some(n => n.drivers !== '*' && n.drivers.includes(driverId));
}

/** أحدث تاريخ في القائمة — ينحفظ لما يقفل البطاقة */
export const latestAt = (items: RouterNews[]) => items.reduce((m, n) => (n.at > m ? n.at : m), '');
