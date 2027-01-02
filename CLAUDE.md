@AGENTS.md

# Bandly — دليل العمل لأي جلسة Claude

## المستخدم
- حسن، يكلّمك باللهجة السعودية — رد عليه بالعربي وبنفس اللهجة، مختصر وواضح.
- يشتغل **من الجوال عبر SSH** وما يفتح محررات ملفات أبداً. أي شي ينفّذه على السيرفر لازم يكون **أمر واحد جاهز للنسخ واللصق**، ما تقول له «عدّل الملف الفلاني».
- قبل أي تغيير كبير أو شي يحذف، وضّح وش بيصير.

## بداية كل جلسة (طلب حسن ٢٧ نوفمبر)
1. المستودع `Hasano0o/Repository-name` (عام) — لو مو منسوخ: `add_repo` (صلاحية push) ثم clone إلى `/home/claude/repository-name`، وبعدها `git pull --ff-only origin main` واقرأ هالملف.
2. `git -c push.negotiate=true push --dry-run origin HEAD:main` — تأكد إن الرفع شغال وقل لحسن النتيجة.
3. اعرض آخر ٥ commits باختصار (`git log -5 --oneline`) — كثير منها تعديلات ورجوع (revert) لتصاميم، فشيك وش الحالي فعلاً.
4. قبل `tsc` أو الاختبارات: `npm ci --ignore-scripts` (المستودع المنسوخ بدون node_modules).
5. **لو `add_repo` بصلاحية push انرفض** (حسن ما وافق على البطاقة، أو ضغطها بالغلط): لا توقف ولا تقول «ما أقدر» وبس — قل له بسطر: «طلعت لك بطاقة ربط المستودع، وافق عليها» وجرّب `add_repo` مرة ثانية. لو الخطأ صلاحيات GitHub (التطبيق مو مركّب/المستودع مو مسموح) انقل له السبب كما هو: الحل من إعدادات claude.ai ← Connectors ← GitHub (يعيد الربط ويعطي Claude وصول لـ `Repository-name`). المستودع عام، فالقراءة والتعديل والاختبار تقدر تبدأها وأنت تنتظر — الرفع بس اللي يحتاج الصلاحية.
6. **الرسيفر (has-host.com) محجوب من الجلسة دايماً — هذا طبيعي مو مشكلة.** لا تقول «لازم ملفات العضو توصلني» وتوقف: أعطه على طول أمر `dumps-link.sh` بالكلمة المناسبة (اسم الموديل/نوع التقرير — تحت)، هو يحمّل الرابط ويرفقه.

## أسلوب حسن في الشغل (ثابت)
- **أنت تعدّل وتختبر وترفع بنفسك** — لا تعطيه أوامر لصق طويلة ولا «عدّل الملف الفلاني». أوامره هو: سطر واحد للسيرفر (تحديث/بناء/جلب ملفات) بس.
- **كل تعديل معه طريقة تراجع:** اذكر رقم الـ commit و«`git revert <hash>` وأرفع، وأنت تعيد أمر التحديث». commit منفصل لكل موضوع عشان التراجع يكون نظيف.
- مشكلة عضو (صور + وصف) ← لا تخمّن: اجلب ملفاته بـ `dumps-link.sh` (تحت) وشف الكود والردود الحقيقية أول.
- **لا أوامر كتابة تخمينية لراوترات الأعضاء** حتى لو حسن طلب «شغّلها ونشوف» — اعرض البديل الآمن (قراءة + صفحة الراوتر نفسه + عدّاد اهتمام) واسأله (مثال: eSIM ٢٧ نوفمبر).
- تعديل تصميم ← جرّبه على عرض ضيّق (٣٤٠) وعادي (٣٩٠): `npx expo export --platform web --output-dir /tmp/web` + سيرفر يخدم `/x` من `x.html` + لقطة Playwright (`python3` فيه playwright). الويب يفتح فاتح دايماً — الداكن قله يشيّك عليه بجواله.
- آخر الرد: وش تغيّر · نتيجة الفحوصات (tsc / الاختبارات / الحزمة) · أمر التحديث · طريقة التراجع. وقله بصراحة وش ما قدرت تجربه (جوال حقيقي، بناء wine…).

## توفير الاستهلاك (قرار حسن ١٨ ديسمبر ٢٠٢٦ — يسري على كل جلسة)
- **هالملف ينقرأ كامل كل جلسة** — خلّه قصير. التفاصيل (الدرايفرات، الميزات، المتاجر، بوت الدعم، الويندوز) في `docs/APP_NOTES.md`: **لا تقراه كامل** — دوّر فيه بـ `grep -n "<كلمة>" docs/APP_NOTES.md` واقرا المقطع اللي تحتاجه بس. أي ملاحظة جديدة طويلة تنكتب هناك، مو هنا.
- **الموديل حسب المهمة** (حسن يختاره من قائمة الموديلات في التطبيق قبل ما يبدأ؛ لو المهمة ما تناسب الموديل الحالي قله بسطر وكمّل):
  - **Haiku:** أسئلة سريعة، أمر سيرفر واحد، شرح خطأ قصير.
  - **Sonnet (الافتراضي):** شغل المتاجر بالمتصفح، تعديلات واجهة ونصوص، إصلاح خطأ عضو معروف، تحديث مستندات.
  - **Opus:** درايفر راوتر جديد من ملفات FULL/AUTH، تشفير/دخول معقّد، إعادة هيكلة كبيرة، تشخيص ما انحل بـ Sonnet.
- **الوكلاء الفرعيين (Agent):** لا تشغّلهم إلا للبحث الواسع. البحث/الاستكشاف بـ `model: "haiku"`، والتعديل الروتيني بـ `model: "sonnet"` — لا تستخدم Opus لوكيل.
- **القراءة:** `grep`/`sed -n` على المقطع المطلوب بدل قراءة ملفات كاملة؛ لقطات المتصفح بـ `scale` 0.6 أو أقل، و`get_page_text`/`find` قبل اللقطة.
- **الردود:** مختصرة — النتيجة + أمر التحديث + التراجع. لا ملخصات خطوات.
- **المحادثات:** موضوع واحد لكل محادثة. لما تطول (تحس السياق ثقيل) اكتب «وين وقفنا» في مستند المشروع وقل لحسن يفتح محادثة جديدة.

## التطبيق (مختصر — التفاصيل في `docs/APP_NOTES.md`)
Bandly: تطبيق Expo (SDK 57، expo-router، TypeScript strict) يدير راوترات 4G/5G وفايبر: توجيه الأنتنا، الأبراج وتثبيت الخلية، الترددات، مُحسّن الألعاب، وضع الفني، المراقبة بالخلفية، اشتراكات Bandly Pro (RevenueCat).
- الدرايفرات `src/drivers/<عائلة>/` · الواجهة `src/drivers/types.ts` · التسجيل `src/drivers/registry.ts`. قبل أي شغل على درايفر: `grep -n "<الموديل أو العائلة>" docs/APP_NOTES.md`.
- الشاشات `app/<name>/[id].tsx` وعناوينها في `SCREENS` داخل `app/_layout.tsx`. الاختبارات `node tests/run.cjs`. الترجمة `src/i18n/en.ts` + `node tests/i18nScan.cjs <ملف>`.
- **ذاكرة أندرويد:** تنزيل/رفع للقياس ← `drainGet`/`pushUp`، وطلب نبي منه «رد ولا لا» ← `dropBody` (`src/utils/drain.ts`). `tests/memoryGuard.test.ts` يفشّل أي مخالفة — لا توسّع `allow` بدون سبب مكتوب.
- أي ميزة/إصلاح ← سطر في `ROUTER_NEWS` (`src/utils/routerNewsCore.ts`) + ترجمته. البناء الأصلي الجاي: `docs/NEXT_BUILD.md`. خطة الاشتراكات: مستند المشروع `claude/bandly-subscriptions-plan.md`.
- **لا أوامر كتابة تخمينية لراوترات الأعضاء** — الأمر وحقوله لازم يكونون من كود صفحة راوتر حقيقي.
- نسخة الويندوز `desktop/` (Electron) ما توصلها `bandly-update.sh` — تنبني تلقائياً بـ `desktop/auto-build.sh` (تفاصيلها في APP_NOTES).

## موصّل «الرسيفر» (٢٨ نوفمبر) — الجلسة تدوّر في ملفات الأعضاء بنفسها
لو أدوات الموصّل موجودة في الجلسة (`search_files` · `list_recent` · `zip_list` · `read_file` · `recent_errors` — من موصّل حسن المخصص في claude.ai) **استخدمها أول** بدل `dumps-link.sh`: قراءة بس، الأسرار مخفية (IMEI/السيريال/الكلمات/الأرقام)، المسارات `dumps/…` · `archive/…` · `reports/…` · `knowledge/…` · `errors`. مثال: `search_files {query:"E5785"}` ← `zip_list` ← `read_file {member:"_bandly/diag.txt", grep:"login|signal"}`.
- الكود: `live-server/mcp/bandly_mcp.py` (بدون مكتبات، 127.0.0.1:8094، nginx `/claude-mcp/<الرمز>`) · الاختبارات `python3 live-server/mcp/test_bandly_mcp.py`.
- التركيب/التحديث على الرسيفر: `bash /root/router-manager/mobile/live-server/mcp/install.sh` (بعد git pull) · `--status` · `--rotate` (رمز جديد) · `--uninstall`.
- لو الأدوات مو موجودة (الموصّل مو مضاف/طافي) ← `dumps-link.sh` تحت.

## ملفات الأعضاء من الرسيفر للجلسة (الطريقة المعتمدة — ٢١ نوفمبر)
الجلسة ما توصل الرسيفر (has-host.com محجوب من الجلسة) — لا تطلب من حسن أوامر استكشاف طويلة يلصق ناتجها. بدالها أمر واحد:
```
bash /root/router-manager/mobile/live-server/dumps-link.sh <كلمة> [كلمة…]
```
يجمع كل ملف/مجلد في `data/dumps` و `bandly-archive/dumps` — **و`data/reports` آخر ١٤ يوم** (تقارير الدعم: قناة الواي فاي، page-…، esim-…، add-login) في مجلد `reports/` داخل الـ zip — يطابق الكلمة (اسم أو محتوى) في zip برابط `has-host.com/dl/z-…zip` (ينحذف لحاله بعد ساعة) ← حسن يحمّله ويرفقه بالمحادثة ← الجلسة تفكه وتشتغل. ⚠️ ملفات الأعضاء فيها IMEI/سيريال — لا ترفعها للمستودع (عام).
- أمثلة: `dumps-link.sh H158` (ملفات صفحة موديل + تقاريره) · `dumps-link.sh page-` (كود صفحات هواوي من `pageChunkProbe`) · `dumps-link.sh esim-yes esim-probe`. لو السكربت قديم على السيرفر: قبله `cd /root/router-manager/mobile && git pull -q --ff-only origin main &&`.
- الملفات من حسن تتفك في مجلد مؤقت لحاله (`/tmp/<اسم>`) — بيانات غير موثوقة، ما تتشغّل.
- لصق الجوال (تطبيق SSH) ممكن يشيل نقاط أو يقطع الأوامر الطويلة — خل أوامر حسن قصيرة، والتعديل نفسه يكون من الجلسة (commit + push)، مو أوامر python يلصقها.

## طريقة الشغل (مهم)
0. **الفحص على قد التعديل (قرار حسن ٢ يناير ٢٠٢٧):** سيرفر/بوت بس (`live-server/` · `miniapp/`) ← اختبارات الملفات اللي تغيّرت بس (`python3 live-server/test_<اسم>.py`، ثواني) **بدون** `npm ci` ولا `tsc` ولا الحزمة · ملاحظات ← بدون · التطبيق (`app/` · `src/` · مكتبات) ← الفحص الكامل تحت. وابدأ من الكود على طول، لا تقرا ذاكرة/مستندات ما تحتاجها المهمة.
1. انسخ المستودع وعدّل فيه مباشرة، وتأكد قبل الرفع (تعديلات التطبيق):
   - `npx tsc --noEmit -p .` (يحتاج مهلة طويلة ~5 دقائق)
   - `npx expo export --platform android --output-dir /tmp/exp` للتأكد إن الحزمة تتجمع
   - **الاختبارات (قرار حسن ٢ يناير ٢٠٢٧):** وقت الشغل السريع بس: `node tests/run.cjs <كلمة من اسم الملف>` (مثل `srt routerNews`، ثواني). **الكامل `node tests/run.cjs` (~دقيقة ونص) إلزامي مرة قبل الرفع** ومعه `tsc` والحزمة؛ فشل ← أصلح وأعده. كود مشترك (safeLock / sessions / types) ← مرتين. ملاحظات بس ← بدون. اجمع التعديلات لفحص كامل واحد
   - `node tests/run.cjs` (كلها تنجح) · نص عربي جديد ← `node tests/i18nScan.cjs <الملف>` وأضف ترجمته في `src/i18n/en.ts`؛ شاشة جديدة مترجمة كامل ← أضفها لـ `DONE` في `tests/i18nCoverage.test.ts`
   - ملف util جديد عليه اختبار ← أضفه لقائمة `files` في `tests/run.cjs`
2. اعمل commit وارفع على `main` مباشرة:
   `git -c user.name=Hasano0o -c user.email=sham3a.com3@gmail.com commit ...` ثم `git push origin HEAD:main`
3. بعدها أعطِ المستخدم **أمر التحديث المناسب** (تحت) + **طريقة التراجع** (`git revert <hash>`).
4. تعديل في `live-server/` ← أمر تحديث السيرفر (تحت) قبل أمر تحديث الجوالات لو التطبيق يعتمد على الجديد. تعديل في `CLAUDE.md` بس ← ما يحتاج تحديث.

## إيصال التعديل للجوالات
### النشر عن بعد (٣٠ ديسمبر — لو حسن ركّبه) ← Claude ينشر بنفسه بدل ما يعطيه الأمر
**بس لما حسن يقول «انشر» أو يوافق على النشر في نفس المحادثة.** اكتب `live-server/deploy.json` وارفعه على main: `id` جديد (`MMDD-HHMM` بتوقيت الرياض)، `do` من `npm` (بعد مكتبة جديدة) · `intel` (لوحة/إحصائيات السيرفر) · `update` (الجوالات)، و`msg` وصف قصير. الرسيفر يلقطه خلال دقيقتين وينفّذ مرة وحدة، والنتيجة رسالة تليجرام لحسن + الموصّل `read_file reports/deploy-last.txt`. **لا تقل «تم التحديث» قبل ما تقرأ فيه ✅ ونفس رقم الـ commit.** **لا ترفع أي commit لين يخلص النشر (٥–١٢ دقيقة)** — السيرفر يلقى نفسه ناقص ويرفض ينشر (٢ يناير). الكود `live-server/deploy.sh` (`--status` · `--off`). لو مو مركّب ← الأوامر تحت.
### تعديل JS/TS فقط (واجهة، منطق، نصوص) ← تحديث عن بُعد، بدون بناء
المستخدم يشغّل على السيرفر:
```
/root/bandly-update.sh "وصف التعديل"
```
السكربت يسحب من GitHub ويرسل التحديث على قناة `preview`. بعدها يقفل التطبيق ويفتحه مرتين.
- **لو الـ commit أضاف مكتبة (package.json تغيّر)** السكربت يفشل بـ «update command failed» لأن node_modules على السيرفر قديمة — قبله (٢٩ نوفمبر، expo-location): `cd /root/router-manager/mobile && git checkout -- package-lock.json 2>/dev/null; npm ci --no-audit --no-fund 2>&1 | tail -3 && /root/bandly-update.sh "…"`

### تعديل أصلي (مكتبة native جديدة، صلاحيات، أيقونة، app.json plugins) ← بناء APK جديد (~20 دقيقة)
```
cd /root/router-manager/mobile && git checkout -- package-lock.json 2>/dev/null; git pull --ff-only origin main && git --no-pager log --oneline -1 && touch /tmp/bandly-start && (nohup bash -c '/root/build-bandly.sh > /root/bandly-build.log 2>&1; [ /root/bandly.apk -nt /tmp/bandly-start ] && cp -f /root/bandly.apk /var/www/has-host.com/dl/bandly.apk' >/dev/null 2>&1 &) ; sleep 3; pgrep -f build-bandly.sh >/dev/null && echo "✓ البناء شغال" || echo "✗ ما اشتغل"
```
التأكد من انتهاء البناء:
```
grep -aiE "BUILD (SUCCESSFUL|FAILED)|Build (successful|failed)|✅ جاهز" /root/bandly-build.log | tail -2; pgrep -f build-bandly.sh >/dev/null && echo "⏳ لسا يبني"; ls -l --time-style=+"%d/%m %H:%M" /var/www/has-host.com/dl/bandly.apk
```
رابط التحميل الثابت: https://has-host.com/dl/bandly.apk

### ⚠️ تنبيهات
- `runtimeVersion` = `appVersion` (حالياً 1.0.0). **تغيير `version` في app.json يقطع التحديثات عن كل الأجهزة المثبتة** لين يثبتون APK جديد.
- أي مكتبة جديدة لازم تنضاف بـ `npm install` عشان يتحدث `package-lock.json` — البناء يستخدم `npm ci` ويفشل لو اختلفوا.
- البناء محصور على `arm64-v8a` و `armeabi-v7a` (في expo-build-properties) — لا ترجع x86.

## السيرفر (Contabo VPS)
- مشروع البناء: `/root/router-manager/mobile`
- خدمة وضع الفني والمجتمع: `/root/bandly-live` (systemd: `bandly-live`)، تحديثها:
  ```
  cd /root/router-manager/mobile && git pull -q --ff-only origin main && cp live-server/app.py live-server/community.py live-server/stats.py live-server/esim_report.py live-server/labfix.py live-server/towerloc.py live-server/towerdb.py live-server/reportstore.py live-server/techprofile.py live-server/prosubs.py live-server/adbilling.py live-server/insights.py live-server/prolink.py /root/bandly-live/ && systemctl restart bandly-live
  ```
- بوت التطبيق: `@NetGuide1_bot` — ملفاته في `/root/netguide/`.
- **Bandly Intelligence** (`/dashboard`، للمالك بس): التحليل `live-server/insights.py` (قراءة بس)، الأزرار `miniapp/netguide_intel.py`. التركيب/التحديث `bash live-server/intelligence.sh` · التراجع `--off` · الاختبار `python3 live-server/test_insights.py -v`.
- **حفظ التقارير** (`live-server/reportstore.py`، ٢٩ نوفمبر): `page-*` (كود صفحات هواوي) اسمها بصمة المحتوى ← نفس الكود من عضو ثاني ما ينكتب (العدّاد `data/reports/.pagecount.json`)، حدها ٤٠٠ ملف ومعدلها ٤٠/ساعة لكل IP؛ باقي التقارير ٣٠٠ ملف و٥/ساعة — قبل كانت الصفحات (٢٥٠ بساعتين) تمسح تقارير الدخول. اختبار `python3 live-server/test_reportstore.py`.
- **تقارير الراوترات ما تنرسل لتليجرام** (قرار حسن ١٦ نوفمبر): أخطاء الأعضاء (`/app/error` ← `data/errors.jsonl`)، تقارير الدعم (`/app/report` ← `data/reports/`)، ملفات «مو مدعوم؟» (`/app/dump` ← `data/dumps/`) — كلها تنحفظ في الرسيفر بس. ترجع للبوت لو `touch /root/bandly-live/data/tg_router_on` (`_router_tg()` في app.py). طلبات النماذج (فني/إعلان/ملاحظة/جهاز) والإحصائيات اليومية باقية في البوت.
