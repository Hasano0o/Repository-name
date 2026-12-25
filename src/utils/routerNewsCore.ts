/**
 * «جديد لراوترك» (٥ ديسمبر — طلب حسن: لكل راوتر ندعمه نكتب وش انضاف له) — منطق صافي (tests/routerNews.test.ts).
 * كل سطر: تاريخ النزول + الدرايفرات (id الدرايفر، أو '*' للكل) + جملة للعضو.
 * البطاقة في صفحة الراوتر تعرض الجديد بعد آخر مرة قفلها العضو (bandly.routerNews.<routerId>)، وآخر ٣٠ يوم بس.
 * إضافة: سطر هنا مع نفس الـ commit اللي نزّل الميزة (الأحدث فوق)، ونص إنجليزي في src/i18n/en.ts.
 */
export interface RouterNews {
  at: string; drivers: string[] | '*'; text: string;
  /** للعام ('*') في نافذة «وش الجديد»: عنوان قصير + أيقونة + وين يودّي «جرّب» */
  title?: string; icon?: string; go?: NewsGo;
}
/** وين يودّي «جرّب» في نافذة «وش الجديد» (يحتاج راوتر محفوظ إلا settings) */
export type NewsGo = 'router' | 'device' | 'labs' | 'settings' | 'pro';

export const ROUTER_NEWS: RouterNews[] = [
  { at: '2026-12-25', drivers: '*', title: 'صفحة قراءة جديدة', icon: '✨', go: 'router', text: 'شكل جديد لـ 4G و5G. تبي القديم؟ زر «التصميم القديم» تحت «كل المزايا»' },
  { at: '2026-12-25', drivers: '*', title: 'رتّب صفحتك على كيفك', icon: '🎨', go: 'router', text: 'من «رتّب صفحتي»: اسحب البطاقات، لوّنها، وأضف أي ميزة تبيها' },
  { at: '2026-12-25', drivers: '*', title: '«نشّط الدمج»: بدون قطع زايد', icon: '⚡', go: 'router', text: 'لو 4G و5G شغالين مع بعض، ما نطلب منك إعادة اتصال ولا تشغيل' },
  { at: '2026-12-25', drivers: '*', title: 'طلب فني من أي دولة', icon: '🛠️', text: 'اكتب رقمك بمفتاح دولتك، وطلبك يوصلنا حتى لو أنت خارج السعودية' },
  { at: '2026-12-25', drivers: ['hgont'], text: 'HG8245X6-8Ne: الواي فاي، القناة، حظر الأجهزة، وإعادة التشغيل' },
  { at: '2026-12-25', drivers: ['hgont'], text: 'شاشة قراءة جديدة للألياف: قوة الضوء وخط القراءات وتنبيه النزول' },
  { at: '2026-12-25', drivers: ['tplink-su'], text: 'حظر الأجهزة، اسم الواي فاي وقناته، الضيوف، DNS، وإعادة التشغيل' },
  { at: '2026-12-25', drivers: ['tplink-su'], text: 'لو راوترك يدعمها: تحديد سرعة كل جهاز بالميجا، من صفحة الأجهزة' },
  { at: '2026-12-25', drivers: ['tplink-su'], text: 'دعم جديد: TP-Link Archer بالواجهة الجديدة — الدخول والأجهزة المتصلة' },
  { at: '2026-12-25', drivers: ['tplink-mr'], text: 'راوترات TP-Link الواي فاي: رسالة أوضح لو راوترك بدون شريحة' },
  { at: '2026-12-25', drivers: ['tplink-mr'], text: 'إصلاح الدخول: Archer C20 وC55 وTL-WR840N وTL-WR845N' },
  { at: '2026-12-25', drivers: ['aurora'], text: 'تسجيل صفحة الراوتر: لو منعها الآيفون نوجّهك لإضافة راوترك' },
  { at: '2026-12-22', drivers: ['huawei-lte'], text: 'المُحسّن وفحص البنق: إصلاح بقاء الراوتر على 4G فقط بعد الفحص' },
  { at: '2026-12-22', drivers: '*', title: 'دمج 4G المزدوج: الاثنين مع بعض', icon: '🚀', go: 'router', text: 'لو برجك يدعم ترددين، نجرّبهم مع بعض ونقيس السرعة ونقول لك الأفضل' },
  { at: '2026-12-20', drivers: '*', title: 'Bandly Pro وصل', icon: '👑', go: 'pro', text: 'التثبيت والدمج بالخلفية وأدوات الألعاب — جرّبه أسبوع مجاناً' },
  { at: '2026-12-20', drivers: ['hwwifi'], text: 'هواوي واي فاي: إصلاح «كلمة المرور رفضها الراوتر قبل» وهو متصل' },
  { at: '2026-12-20', drivers: ['hwwifi'], text: 'هواوي واي فاي: تقرير استهلاك كل جهاز — اليوم والأسبوع والشهر' },
  { at: '2026-12-20', drivers: ['hgont'], text: 'HG8145X6-10: تشغيل، واي فاي، قناة، حظر أجهزة، أنوار' },
  { at: '2026-12-21', drivers: '*', title: 'إعداداتي الممتازة: احفظ بضغطة', icon: '💾', go: 'router', text: 'زر «احفظ إعدادي الحين» يحفظ التثبيت اللي عاجبك، وترجّعه بعدين بضغطة' },
  { at: '2026-12-19', drivers: ['zte'], text: 'الضبط الشامل: مفتاح تجربة الأبراج والتوليفات، وزر يرجّع كل شي' },
  { at: '2026-12-19', drivers: ['zte'], text: 'تثبيت الترددات: تنبيه لو الراوتر مثبّت على خلية بتردد ثاني' },
  { at: '2026-12-19', drivers: ['zte'], text: 'إصلاح الدخول بعد القفل المؤقت: ما نطلب الكلمة من جديد' },
  { at: '2026-12-19', drivers: '*', title: 'شاشة الترددات: علامة الدور', icon: '🏷️', go: 'router', text: 'كل تردد شغّال عليه علامته: أساسي أو ثانوي، لـ 4G و5G' },
  { at: '2026-12-19', drivers: ['aurora'], text: 'إصلاح إضافة الراوتر لو كتبت عنوانه my.5g.device' },
  { at: '2026-12-19', drivers: ['zte'], text: 'ZTE G5C (Ooredoo): إصلاح الدخول باسم المستخدم وكلمة المرور' },
  { at: '2026-12-19', drivers: ['zte'], text: 'ZTE G5C (Ooredoo): إيقاف جهاز، لمبات الليل، إعادة تشغيل مجدولة' },
  { at: '2026-12-19', drivers: ['srt', 'zte', 'zyxel'], text: 'الأساسي والثانوي: ثانوي 4G صار ظاهر، اختر أكثر من تردد' },
  { at: '2026-12-19', drivers: '*', title: 'إعداداتي الممتازة: جديد', icon: '⭐', go: 'router', text: 'يلقى لك أقوى تردد وتثبّته بضغطة، وحدد مكانه: الصالة أو الدوام' },
  { at: '2026-12-19', drivers: '*', title: 'تقييد السرعة: تقرير ينشارك', icon: '🚦', go: 'router', text: 'المتوسط وأعلى سرعة جنب بعض، وحكم أدق' },
  { at: '2026-12-19', drivers: ['huawei-lte'], text: 'خيارات المطوّر: إصلاح اختفاء تثبيت 5G، وفحص صفحة المطوّر' },
  { at: '2026-12-19', drivers: ['huawei-lte'], text: 'قفل 5G: لو راوترك ما يدعمه، نعطيك قفل 4G والخلية بوضوح' },
  { at: '2026-12-19', drivers: ['ztlua'], text: 'ZTE H288A: إصلاح حالة الخط والأجهزة، وقناة الواي فاي' },
  { at: '2026-12-19', drivers: ['huawei-lte'], text: 'إصلاح 5G CPE Pro 2: الموافقة على بيان الخصوصية بعد ضبط المصنع' },
  { at: '2026-12-19', drivers: ['zte'], text: 'MU5001: العائلة ← أوقف النت عن جهاز معيّن بمدة' },
  { at: '2026-12-19', drivers: '*', title: 'كاشف تقييد السرعة', icon: '🚦', go: 'router', text: 'كل المزايا ← تقييد السرعة: هل الشركة خفّضت سرعتك؟' },
  { at: '2026-12-19', drivers: '*', title: 'الدمج بالخلفية مع 5G', icon: '⚡', go: 'settings', text: 'حارس الدمج صار يصحّي الثانوي حتى لو 5G شغال' },
  { at: '2026-12-19', drivers: ['zte'], text: 'إصلاح رقم الخلية (PCI) في «قراءة كل تردد»' },
  { at: '2026-12-19', drivers: ['fiberhome'], text: 'إصلاح الدمج: الثانوي ينعرض مع 5G، والنايم يطلع باسمه' },
  { at: '2026-12-19', drivers: ['huawei-lte', 'zte-ufi', 'netgear', 'zyxel', 'dlink', 'oppo', 'greenpacket', 'aurora', 'm2a'], title: 'وقت النت للعائلة', icon: '🕌', go: 'router', text: 'العائلة: أوقف النت عن أجهزة عيالك بمدة، مع تذكير لأوقات الصلوات والنوم' },
  { at: '2026-12-19', drivers: ['huawei-lte'], text: 'مزايا تجريبية: تسريع الألعاب لجهازك (للراوترات اللي تدعمه)' },
  { at: '2026-12-19', drivers: ['huawei-lte'], text: 'كلمة صفحة المطوّر لو تختلف عن كلمة الراوتر — من تعديل الراوتر' },
  { at: '2026-12-19', drivers: ['zte', 'srt', 'huawei-lte'], text: '5G فقط: ياخذ وقته يتصل، ويقول لك السبب لو ما نجح' },
  { at: '2026-12-19', drivers: ['netgear'], text: 'نتقير: إصلاح الدخول من الآيفون، وقراءة 5G لأجهزة M5' },
  { at: '2026-12-19', drivers: ['zte'], text: 'U30 Pro و U30 Air: قراءة الإشارة والترددات والدمج والبطارية' },
  { at: '2026-12-19', drivers: ['huawei-lte'], text: 'إصلاح عدد نواقل 5G: كان ينحسب ناقل مرتين في بعض الراوترات' },
  { at: '2026-12-19', drivers: '*', title: 'تقييم خدمة الفني', icon: '⭐', go: 'router', text: 'بعد طلبك من التطبيق قيّم الفني من «طلباتي»، وقسم الفنيين صار واحد' },
  { at: '2026-12-19', drivers: ['huawei-lte', 'zte'], title: 'حجب التطبيقات للعائلة', icon: '👨‍👩‍👧', go: 'router', text: 'العائلة: احجب التطبيقات عن أجهزة عيالك (هواوي وبعض ZTE)' },
  { at: '2026-12-19', drivers: ['huawei-lte', 'srt', 'oppo', 'greenpacket', 'dlink', 'netgear', 'zte-reqproc'], title: 'العائلة لراوترات أكثر', icon: '👨‍👩‍👧', go: 'router', text: 'العائلة: حجب التطبيقات صار لراوترات أكثر، وإصلاح هواوي القديم' },
  { at: '2026-12-19', drivers: '*', title: 'قسم الفنيين الجديد', icon: '🛠️', go: 'router', text: 'قسم الفنيين: التقييمات ووزن الإشارة وتقرير PDF للعميل' },
  { at: '2026-12-19', drivers: '*', title: 'دليل الفنيين وملف الفني', icon: '👷', go: 'router', text: 'الفنيين: دليل جديد وملف لكل فني بتقييماته وأعماله' },
  { at: '2026-12-13', drivers: '*', title: 'منافذ الألعاب الرسمية', icon: '🔌', go: 'router', text: 'في «تعزيز اللعب»: منافذ ألعابك من مواقعها الرسمية، انسخها لراوترك' },
  { at: '2026-12-12', drivers: '*', title: 'إعداداتي الممتازة', icon: '⭐', go: 'router', text: 'التثبيت اللي يثبت ممتاز ينحفظ لحاله، وترجّعه بضغطة من صفحة الراوتر' },
  { at: '2026-12-12', drivers: ['netgear'], text: 'نتقير: مركز التحكم (UPnP · DMZ · الأنوار) ومدى الواي فاي' },
  { at: '2026-12-12', drivers: ['netgear'], text: 'نتقير: قراءة أثبت (طلب واحد بالمرة) وتغيير اسم الواي فاي صار يشتغل' },
  { at: '2026-12-12', drivers: ['asr-mifi'], text: 'إصلاح الدخول لجيب SAM M50 (كان «ما عطانا رمز الدخول»)' },
  { at: '2026-12-12', drivers: ['netgear'], text: 'دعم جديد: نتقير MR1100/MR2100 — الإشارة والدمج والأجهزة والرسائل' },
  { at: '2026-12-12', drivers: ['netgear'], text: 'نتقير: آي بي جديد، حظر الأجهزة، وتغيير اسم وكلمة الواي فاي' },
  { at: '2026-12-12', drivers: ['netgear'], text: 'باقات الترددات واختيار الشركة يدوي في المزايا التجريبية' },
  { at: '2026-12-12', drivers: ['atel-oam', 'atel'], text: 'سلام HomeFi Max بالتحديث الجديد: الدخول والإشارة والدمج و5G' },
  { at: '2026-12-12', drivers: ['inseego'], text: 'MONDO الجديد: إصلاح رمز الشاشة — التثبيت والترددات ترجع تشتغل' },
  { at: '2026-12-12', drivers: ['inseego'], text: 'الأبراج المجاورة من جهازك + «بحث الترددات» في المزايا التجريبية' },
  { at: '2026-12-12', drivers: ['ztlua'], text: 'دعم جديد: ZTE H188A (مودم DSL مصر) — الدخول، والباقي بعد ملفات راوترك' },
  { at: '2026-12-12', drivers: ['ztlua'], text: 'ZTE H188A: حالة خط الإنترنت والأجهزة المتصلة وتنبيه وضع الواي فاي' },
  { at: '2026-12-12', drivers: '*', text: 'كاشف اللاق: الجلسة ما تضيع لو جوالك قفل التطبيق وقت اللعب', title: 'كاشف اللاق يكمّل', icon: 'check', go: 'router' },
  { at: '2026-12-12', drivers: '*', text: 'صيد الإشارة: التثبيت يتأكد إن الراوتر شبك على الخلية وإلا يرجّع', title: 'التثبيت أدق', icon: 'check', go: 'router' },
  { at: '2026-12-12', drivers: '*', text: 'الترددات على واي فاي 5GHz: ما يرجّعك للسابق لو جوالك انفصل لحظات', title: 'الترددات على 5GHz', icon: 'wifi', go: 'router' },
  { at: '2026-12-12', drivers: '*', text: 'الحارس يشيّك كل ما تفتح التطبيق ويبين «آخر فحص»', title: 'الحارس أوضح', icon: 'check', go: 'router' },
  { at: '2026-12-12', drivers: ['atel'], text: 'سلام HomeFi Max: قراءة الإشارة لما ينزل الراوتر 3G (كانت تطلع 0)' },
  { at: '2026-12-12', drivers: '*', text: 'سجّل صفحة راوترك: يلقى عنوان راوترك ونوعه لحاله — ما تحتاج تكتبه', title: 'العنوان لحاله', icon: 'globe', go: 'router' },
  { at: '2026-12-12', drivers: ['fiberhome'], text: 'الدمج يعرض كل الترددات الثانوية (مثل B20 و B3) مو بس الأساسي و 5G' },
  { at: '2026-12-11', drivers: '*', text: 'صيد الإشارة: سهم لكل برج حولك ويوجّهك له', title: 'اكتشف الأبراج', icon: 'tower', go: 'router' },
  { at: '2026-12-11', drivers: ['asr-mifi'], text: 'دعم جديد: جيب 4G بإطار ASR (SAM 4G) — الدخول والشبكة (تجريبي)' },
  { at: '2026-12-11', drivers: ['zte-ufi'], text: 'إصلاح «كلمة المرور غلط» في بعض راوترات الجيب 4G (XFNJ وغيره)' },
  { at: '2026-12-11', drivers: ['zte-reqproc'], text: 'دعم جديد: Cool4G — الدخول وقراءة إشارة 4G (تجريبي)' },
  { at: '2026-12-11', drivers: ['tplink-mr'], text: 'Archer C50: إصلاح الدخول (كان HTTP 500)' },
  { at: '2026-12-11', drivers: ['tplink-mr'], text: 'إصلاح «الدخول فشل (HTTP 500)» في راوترات TP-Link 4G' },
  { at: '2026-12-11', drivers: ['luci'], text: 'راوتر سلام (Digitech S1): قوة الإشارة والتردد والشركة صارت تطلع' },
  { at: '2026-12-11', drivers: ['luci'], text: 'راوتر سلام (Digitech S1): الأجهزة المتصلة والسرعة الحية وآي بي الشريحة' },
  { at: '2026-12-11', drivers: ['luci'], text: 'راوتر سلام (Digitech S1): تثبيت على الخلية الحالية (مزايا تجريبية)' },
  { at: '2026-12-06', drivers: ['zlt'], text: 'الأساسي والثانوي ودمج الترددات صار يطلع لراوترك (X16 وغيره)' },
  { at: '2026-12-06', drivers: ['aurora'], text: 'دعم جديد: الإشارة 4G/5G والدمج والأجهزة والاستهلاك من صفحة راوترك' },
  { at: '2026-12-06', drivers: ['aurora'], text: 'تثبيت ترددات 4G و5G، قناة الواي فاي، الرسائل، وآي بي جديد (تجريبي)' },
  { at: '2026-12-06', drivers: ['zte'], text: 'يكشف مشكلة الشريحة أو قفل الشركة، مع خانة كود الفك' },
  { at: '2026-12-06', drivers: ['srt'], text: 'انصلح «ما قبل التثبيت/وضع الشبكة» لما الراوتر يطرد الجلسة' },
  { at: '2026-12-06', drivers: '*', text: 'زر «حظر» صار ظاهر جنب القلم في الأجهزة المتصلة', title: 'حظر أسهل', icon: 'lock', go: 'device' },
  { at: '2026-12-05', drivers: ['srt'], text: 'تثبيت ترددات 4G و5G (من صفحة راوترك المخفية)' },
  { at: '2026-12-05', drivers: ['srt'], text: 'تغيير وضع الشبكة، وشاشة «الأساسي والثانوي»' },
  { at: '2026-12-05', drivers: ['srt'], text: 'آي بي جديد بضغطة، والأجهزة المتصلة ومعلومات الاتصال' },
  { at: '2026-12-05', drivers: ['srt'], text: 'مزايا تجريبية: تثبيت الخلية الحالية، تسريع الألعاب، التجوال' },
  { at: '2026-12-05', drivers: ['nokia-fwa'], text: 'انصلحت مشكلة «منقطع» — قراءات الإشارة صارت تطلع' },
  { at: '2026-12-06', drivers: ['zte'], text: 'U30 Pro و U30 Air: البحث عن الشبكات واختيارها يدوي (مزايا تجريبية)' },
  { at: '2026-12-05', drivers: ['zte'], text: 'البحث عن الشبكات صار يصبر لين يخلص الراوتر (حتى ٥ دقايق)' },
  { at: '2026-12-05', drivers: '*', text: 'يصحّي دمج الترددات بالخلفية حتى والتطبيق مقفل', title: 'حارس الدمج', icon: 'layers', go: 'settings' },
  { at: '2026-12-05', drivers: '*', text: 'سمِّ أجهزتك المتصلة واختر لها أيقونة', title: 'أسماء أجهزتك', icon: 'phone', go: 'device' },
  { at: '2026-12-05', drivers: '*', text: 'صورة إشارتك ترسلها لربعك', title: 'شارك قراءتي', icon: 'share', go: 'router' },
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

/**
 * نافذة «وش الجديد» (٥ ديسمبر — حسن: «أوضح ومرتب للكل» بدل البطاقة داخل صفحة الراوتر):
 * العام لكل الأعضاء + لكل راوتر محفوظ جديد درايفره. الجديد بعد آخر مرة قفلها (seenAt) وخلال ٣٠ يوم.
 */
export interface PopupNews {
  general: RouterNews[];
  routers: { id: string; name: string; driverId: string; items: RouterNews[] }[];
  latest: string;
}
export function popupNews(
  routers: { id: string; name: string; driverId: string }[], seenAt: string | null, now: number,
  list = ROUTER_NEWS, perRouter = 4,
): PopupNews {
  const general = newsFor('', seenAt, now, list, 6).filter(n => n.drivers === '*');
  const done = new Set<string>();
  const out: PopupNews['routers'] = [];
  for (const r of routers) {
    if (done.has(r.driverId)) continue; // راوترين بنفس الدرايفر = قسم واحد
    const items = newsFor(r.driverId, seenAt, now, list, 99).filter(n => n.drivers !== '*').slice(0, perRouter);
    if (!items.length) continue;
    done.add(r.driverId);
    out.push({ id: r.id, name: r.name, driverId: r.driverId, items });
  }
  return { general, routers: out, latest: latestAt([...general, ...out.flatMap(r => r.items)]) };
}
