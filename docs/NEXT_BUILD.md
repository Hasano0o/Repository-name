# النسخة الجاية (تحتاج بناء جديد للمتجر — ما توصل بالتحديث العادي)

أي ميزة تحتاج مكتبة أصلية (native) جديدة تنحط هنا، ونرفعها كلها مرة وحدة
(App Store + APK/Google Play) بدل نسخة لكل ميزة.

> **⏸️ قرار حسن (٢٩ نوفمبر ٢٠٢٦): البناء الجاي مؤجّل لين يعتمد قوقل بلاي التطبيق** (الإنتاج — بعد ١٤ يوم الاختبار المغلق).
> لين ذاك الوقت: تحديثات JS عن بُعد بس. وأي ميزة تحتاج مكتبة أصلية تنضاف هنا وتنتظر — منها **اتجاه البرج في الرادار** (من موقع البرج بالـGPS + البوصلة، وبالتدوير على الأنتنا الخارجية).

## للبناء الجاي — 5G على الجوال نفسه («هذا الجهاز» و«فحص شريحتي»، ٢ يناير ٢٠٢٧)
- `BandlyCellModule.kt`: قوة 5G من `signalStrength.getCellSignalStrengths(CellSignalStrengthNr)` (أندرويد 10+) — الحين نقرا 4G بس منه · `cellConnectionStatus` لكل خلية (ثانوية = 5G في NSA) · علامة 5G من `TelephonyDisplayInfo` (أندرويد 11+، READ_PHONE_STATE).
- بعده: `src/drivers/device/nr.ts` يعتمد `cellConnectionStatus` بدل شرط «خلية 5G وحدة».
- دائرة البنق فوق الألعاب (أندرويد): تحتاج `SYSTEM_ALERT_WINDOW` (الحين في `blockedPermissions`).

## ⚠️ قبل أبريل ٢٠٢٧ — iOS لازم ينبني بـ Xcode 27 (تنبيه آبل ITMS-90725، ١٣ ديسمبر ٢٠٢٦)
- آبل نبّهت على 1.1.6 (البناء 15): انبنى بـ iOS 26.5 SDK. **تحذير بس** — البناء انقبل والي على المتجر ما يتأثر.
- **من أبريل ٢٠٢٧** أي بناء iOS جديد ينرفض لو مو مبني بـ iOS 27 SDK (Xcode 27) أو أحدث. التحديثات عن بعد (OTA) ما تتأثر.
- السبب: بروفايل `ios-store` في `eas.json` ما يحدد `image`، فـ EAS ياخذ الصورة الافتراضية لـ SDK 57 (Xcode 26).
- **المطلوب في أول بناء iOS بعد ما EAS يوفّر Xcode 27:**
  1. شيك صور EAS المتاحة (docs.expo.dev ← build-reference/infrastructure) وإن Expo SDK 57 يدعم Xcode 27؛ لو ما يدعمه ← ترقية Expo SDK (فرع لحاله + اختبار كامل: الويدجت، صيد الإشارة، bandly-tls، bandly-cell، react-native-purchases).
  2. حط في `eas.json` تحت `ios-store`: `"ios": { "image": "<صورة فيها Xcode 27>" }` (أو `"latest"`).
  3. بعد الرفع تأكد إن إيميل آبل ما يرجع فيه ITMS-90725.
- **٢٩ ديسمبر ٢٠٢٦ — EAS وفّر Xcode 27** (docs.expo.dev ← infrastructure): `macos-tahoe-26.6-xcode-27.2` · `…-27.0` · `latest` = 27.1 RC. `sdk-57` باقي على Xcode 26.6.
  ⚠️ على SDK 57 لا تغيّر الصورة لحالها: التطبيق ما يفتح على iOS 27 إلا بدورة حياة UIKit scene ← `ios.enableSceneSupport` في `expo-build-properties` (تأكد إن النسخة المركبة تدعمه)، أو ترقية SDK 58. لازم تجربة TestFlight على آيفون حقيقي قبل المراجعة.
- آخر موعد آمن: بناء iOS واحد على الأقل بـ Xcode 27 **قبل نهاية مارس ٢٠٢٧**.

## ⚠️ البناء الجاي للآيفون — يرجع للرسيفر (٢٦ ديسمبر ٢٠٢٦)
- من `errors.jsonl`: الآيفون 1.1.6 (نسخة المتجر بدون أي تحديث) يقول «قناة preview» ومعرّف تحديثه `01a…` = **Expo**، وواقف على ٢٥ ديسمبر 09:39. الآيفون 1.1.5 والأندرويد (قناة فاضية) على الرسيفر وتوصلهم.
- ✅ السبب تأكد ٢٩ ديسمبر: `app.json` المحلي على الرسيفر كان رابطه `u.expo.dev` (شكله من أداة eas وقت النشر). `ota-publish.sh` صار يرجّعه لنسخة GitHub بعد كل `bandly-update.sh`، وما ينشر لو الرابط مو سيرفرنا، ويتأكد إن السيرفر يرد بالتحديث الجديد للمنصتين (`test_ota_publish_sh.py`). الحماية: `app.config.js` يثبّت رابط الرسيفر داخل EAS.
- **الأمر:** `bash live-server/build-ios.sh` (`--status`) (قبله ارفع `version` في app.json فوق نسخة المتجر؛ runtimeVersion ثابت 1.0.0): يبني، يفتح الـ ipa ويتأكد `EXUpdatesURL` = الرسيفر، وبعدها بس يرفعه لـ App Store Connect (مو للمراجعة). بعد النزول: `store-update.sh ios <رقم البناء>`.
- لين ينزل: 1.1.6 ما توصله تحديثات إلا عن طريق Expo.

## بناء 1.1.6 — فرع `build-1.1.6`: اشتراكات Bandly Pro (١٣ ديسمبر ٢٠٢٦)
> الخطة والقرارات: مستند المشروع `claude/bandly-subscriptions-plan.md`. أوراق آبل خلصت ١٣ ديسمبر (البنك تحت المعالجة)، وملف الدفع في قوقل انربط (…7419).
- **المكتبة:** `react-native-purchases@~11.1.1` (آخر نسخة تقبل RN 0.86 — نسخة 12 تبي 0.88). بدون config plugin؛ صلاحية BILLING تجي من مكتبة قوقل.
- **الإعداد من الرسيفر:** `https://has-host.com/dl/bandly-pro.json` يكتبه `bash live-server/pro.sh` (`--keys appl_… goog_…` · `--launch <ISO>` · `--gift 14` · `--on` / `--off` · `--show`). بدون ملف أو `--off` = كل شي مجاني (التراجع بدون تحديث).
- **المنطق:** `src/utils/proCore.ts` (+ `tests/proCore.test.ts`) · الخدمة `src/services/pro.ts` (RevenueCat، `require` داخل try و`NativeModules.RNPurchases` — النسخ القديمة = ما نقفل عليها شي) · البوابة `src/ui/proGate.ts` · الشاشة `app/pro.tsx` (شهري/سنوي، تجربة أسبوع من المتجر، «استعادة المشتريات»، «عندي كود»، روابط الخصوصية وEULA آبل) · سطر «Bandly Pro» في الإعدادات.
- **وين القفل:** `safeApply` (كل تثبيت — عبر `setLockGate` من `_layout`؛ الفك والإرجاع ما يمرون منه) · شاشات `ping`/`gameboost` (`PRO_ROUTES`) · `runCaGuard` · `runLockWatch` (حارس التثبيت + إعداداتي الممتازة) · `runAutomation` (الوضع الذكي + الصيانة الليلية = «آي بي جديد المجدول») · `pushWidget` · طلب كاميرا العميل في وضع الفني.
- **الهدية:** أي جهاز شفناه قبل `launchAt` (`bandly.pro.firstSeen`) ← Pro مجاناً ٧ أيام من الإطلاق (حسن ٢٠ ديسمبر: عدّلها من ١٤ إلى ٧). الجدد: أسبوع تجربة من المتجر (عرض تمهيدي).
- **المتاجر (بنفس المعرّفات):** مجموعة «Bandly Pro» · `bandly_pro_monthly` 9.99 ريال · `bandly_pro_yearly` 79.99 ريال · أسبوع مجاني · RevenueCat: entitlement `pro` + offering `default` (Monthly/Annual).
- **قبل --on:** جرّب الشراء Sandbox (آبل) + License testers (قوقل)، وتأكد إن الهدية تطلع للقدامى.

## للبناء الجاي — اسم `my.5g.device` (STC Aurora، ١٩ ديسمبر)
- انضاف في app.json (ATS) و`LanTls.kt` و`BandlyLanTrust.m`. بالتحديث العادي نستخدم 192.168.8.1 بداله.

## للبناء الجاي — عنوان الراوتر الحقيقي من الجوال (١٢ ديسمبر، حسن: «أي راوتر أو جهاز يتعرّف على الآيبي»)
- الحين (تحديث عن بعد، `src/services/routerScan.ts`): نسأل العناوين الشائعة (`ROUTER_HOSTS` — ٢٤ عنوان). راوتر على عنوان مو في القائمة (مثل 192.168.12.1) ما ينلقى.
- البناء الجاي: دالة أصلية في `modules/bandly-cell` ترجّع **بوابة الواي فاي الحالية** — أندرويد `ConnectivityManager.getLinkProperties(activeNetwork).routes` (البوابة الافتراضية) واحتياط `WifiManager.dhcpInfo.gateway` · آيفون `getifaddrs` (عنوان en0 + القناع) + جدول التوجيه `sysctl(NET_RT_FLAGS, RTF_GATEWAY)`. بعدها `scanRouters` يجرّب البوابة أول (prefer) قبل القائمة — في «سجّل صفحة راوترك» و«إضافة راوتر» و`findGateway`.

## بناء 1.1.5 — فرع `build-1.1.5` (١٢ ديسمبر ٢٠٢٦، طلب حسن «نعم»)
> ✅ **١٢ ديسمبر ٣:٥٠ ص:** اندمج في main (`43e9a6b`) · سيرفر التحديثات مركّب ومنشور على الرسيفر · **آبل 1.1.5 البناء 14 انرسل للمراجعة** · **بلاي إنتاج AAB 18 (1.1.5) انرسل للمراجعة** (طرح ١٠٠٪). بعد الموافقة: `store-update.sh ios 14` · `store-update.sh android 18`.
> main يبقى للتحديثات عن بعد. وقت البناء: `git merge build-1.1.5` في main ← على السيرفر `git checkout -- package-lock.json; npm ci --no-audit --no-fund` ← APK/AAB + iOS.
> ⚠️ **قبل البناء لازم سيرفر التحديثات يكون مركّب ومنشور عليه** (الخطوة ٢ تحت) — وإلا النسخة الجديدة ما تلقى تحديثات لين ينركّب.

- **🌐 «سجّل صفحة راوترك»** (`ab5feb7`) — `react-native-webview@13.16.1` · `app/record.tsx` · المنطق `src/utils/pageRecorderCore.ts` + `tests/pageRecorder.test.ts`.
  - المدخل: «مو مدعوم؟» ← «سجّل صفحة راوترك (الأدق)». العضو يفتح صفحة راوتره داخل التطبيق، يدخل ويتنقّل، ثم «أرسل للمبرمج».
  - السكربت المحقون (كل الإطارات، قبل تحميل الصفحة) يلف XHR + fetch + submit، ويرسل HTML الصفحة وسكربتاتها (نفس الأصل). التكرار ينعد (×N) بدل ما ينحفظ.
  - الحذف قبل الإرسال: الكلمة اللي انكتبت في خانة password (نصاً/base64/مرمّزة) + أي قيمة اسمها pass/pwd/token/session/sid/csrf/key/imei/iccid/mac/ssid/serial… (JSON/XML/form/خانات HTML).
  - الوصول: نفس `/live-api/app/dump` — الموديل ينكتب «… (تسجيل الصفحة)»، الملفات `/_bandly/rec/NNN-<نوع>-<طريقة>-<مسار>.txt` + `index.txt`.
  - النسخ القديمة: `TurboModuleRegistry.get('RNCWebViewModule')` = null ← «تحتاج آخر نسخة» (المكتبة ما تنطلب أبداً).
  - حدود: ٢٠٠ ك لكل رد · ٨ ميقا · ٨٠٠ طلب. صفحات https بشهادة ذاتية: الـ WebView يرفضها (ما فيه خيار تجاوز في المكتبة) — نادر، والجامع العادي يغطيها.
  - بعد البناء: جرّبه على MU5001 (دخول + صفحة الإشارة) وشيك إن الكلمة مو موجودة في الـ zip.
- **🔁 سيرفر التحديثات الخاص بدل Expo** — `live-server/ota_publish.py` + `ota-publish.sh` + `ota-install.sh` + `test_ota_publish.py`؛ `app.json` → `updates.url = https://has-host.com/ota/manifest`.
  - ملفات ثابتة يخدمها nginx (بدون خدمة بايثون): `/ota/manifest` ← `/var/www/has-host.com/ota/<runtime>/manifest-<ios|android>.json` حسب ترويسات الجوال (map في `/etc/nginx/conf.d/bandly-ota-map.conf`، قيم معروفة بس) · `/ota/assets/<sha256>` (immutable).
  - **الخطوة ٢ (مرة وحدة على الرسيفر):** `bash /root/router-manager/mobile/live-server/ota-install.sh` — نسخة احتياطية + `nginx -t` (يرجّع لو فشل) + سطر في آخر `/root/bandly-update.sh` + أول نشر + فحص 200. التراجع: `--uninstall`.
  - بعدها كل `bandly-update.sh` ينشر لـ Expo (النسخ القديمة) **و**سيرفرنا (1.1.5+). رجوع تحديث: `python3 live-server/ota_publish.py rollback` · الحالة: `… status`.
  - الرسيفر طاح؟ النسخة الجديدة تشتغل بآخر تحديث نزل عندها — بس ما ياخذ جديد لين يرجع.
  - ⚠️ بعد البناء تأكد إن الرابط ما تغيّر: `grep -c "GET /ota/manifest" /var/log/nginx/access.log` يزيد لما تفتح النسخة الجديدة. لو EAS رجّع رابط Expo بالبناء (ما يفترض)، النسخة تكمل على Expo وما يضيع شي.
  - إلغاء اشتراك Expo Starter: بس بعد ما أغلب الأعضاء يحدّثون للبناء الجديد (شوف الإحصائيات).
- `app.json` version ← 1.1.5 (runtimeVersion ثابت 1.0.0).

## مؤكدة
- **🎨 ويدجت الأندرويد «مرسوم من التطبيق» (1.1.4 — طلب حسن ٥ ديسمبر: تعديل تصميم الويدجت بدون بناء، نفس الآيفون)**
  - المكتبة: `com.caverock:androidsvg-aar:1.4` في `modules/bandly-cell/android/build.gradle` + `res/layout/bw_svg.xml` (صورة + ٣ مناطق ضغط للشريط السفلي، ارتفاع ٤٠ وهامش ١٠ = `BOTTOM_H`/`PAD`).
  - التطبيق يرسم كل حجم SVG بمقاس الويدجت الحقيقي (`src/utils/widgetSvg.ts`، المقاسات من `BandlyCell.widgetSizes()`) ويحفظه `art_<kind>`؛ `BandlyWidgets.art()` يحوّله صورة. أي خطأ ← التصميم الأصلي XML.
  - النسخ القديمة: ما فيها `widgetSizes` ← التطبيق ما يرسل رسمة (يكمل XML).
  - إيقاف الرسم بالتحديث عن بعد: `ART_ON = false` في `src/services/widget.ts` (يمسح `art_*` ← يرجع XML).
  - بعد البناء: جرّب الأحجام الأربعة + تكبير/تصغير الويدجت + النص العربي (اتجاهه) + أزرار «تفاصيل متقدمة».
  - ✅ **٦ ديسمبر ٣:٥٠ ص: APK 1.1.4 (versionCode 16) — حسن ثبّته والرسمة ظاهرة** (تأكدنا بعلامة «SVG ✓» مؤقتة — `ART_PROBE` في widgetSvg.ts). الشكل نفس XML لأن الرسمة على نفس التصميم. فشل setWidget ← `widget-diag` في errors.jsonl.
  - ⚠️ عدّاد بروفايل preview (APK) وصل 16 وبلاي 14 ← قبل AAB الجاي: `eas build:version:set -p android --profile play` = 16 (يطلع 17) عشان اللي عندهم الـAPK يتحدّثون من بلاي.
- **📍 المسافة الحقيقية لبرجك** — بالكود (28 نوفمبر 2026): مربع «المسافة الحقيقية» في نظرة سريعة بشاشة الأبراج.
  - المكتبة: `expo-location@~57.0.24` + plugin في `app.json` (`locationWhenInUsePermission`) — إذن الموقع وقت الضغط بس.
  - موقع البرج من OpenCelliD عبر الرسيفر (`live-server/towerloc.py` — أرقام البرج بس: MNC/TAC/Cell ID)، وموقع الجوال ما يطلع من الجوال؛ المسافة والاتجاه تنحسب فيه (`src/services/towerLoc.ts`).
  - النسخ القديمة: `requireOptionalNativeModule('ExpoLocation')` ← رسالة «تحتاج آخر نسخة» بدل ما تطيح.
  - App Privacy (آيفون): Location — «App Functionality»، غير مرتبط بالهوية، ما ينجمع (ما ينرسل للسيرفر).

- **🎯 صيد الإشارة** — ✅ انبنت بالكود (13 أكتوبر 2026): `app/hunt/[id].tsx` + بطاقة دخول في «مساعد التوجيه».
  - حلقة مقسّمة ٢٤ جهة تتلوّن من بارد لحار حسب القراءة في كل اتجاه، سهم يأشر لأقوى اتجاه، جملة واضحة («لف الأنتينا يمين شوي»)، شريط حرارة + اهتزاز.
  - شاشة «لقينا أفضل اتجاه»: علامة صح، وش تحسّن من البداية (القوة/الصفاء/الاتجاه)، «احفظ هذا الاتجاه» (نقطة بيضاء على الحلقة بعدين).
  - الأبراج بأسماء مفهومة بدل PCI.
  - المكتبة: `expo-sensors` (البوصلة). الاهتزاز بـ Vibration — `expo-haptics` لسا مقترحة.
  - النسخ القديمة اللي توصلها الشاشة بالتحديث عن بُعد تعرض «حدّث التطبيق» بدل ما تطيح.
  - ✅ **انشحنت:** APK جديد + نسخة المتجر iOS 1.1.0 (أكتوبر 2026).

- **🎙️ مساعد Bandly بالصوت** — ✅ انبنى بالكود (23 أكتوبر 2026): `src/assistant/voice.ts` + زر المايك في `app/assistant/[id].tsx`.
  - المكتبات: `expo-speech-recognition@~57.1.1` (السماع على الجهاز، `ar-SA`) و`expo-speech@~57.0.3` (الرد بالصوت).
  - `app.json`: إضافة plugin `expo-speech-recognition` + `NSSpeechRecognitionUsageDescription` + تحديث نص الميكروفون.
  - النسخ القديمة: المكتبات تنطلب «اختيارياً» — زر المايك ما يظهر وكل شي ثاني يشتغل.
  - App Privacy: الصوت يروح لمحرك أبل/قوقل للتحويل لنص بس، وBandly ما يحفظه ولا يرسله لسيرفره.
  - ✅ **دخلت مع نسخة 1.1.1** (APK 31 أكتوبر + iOS 1.1.1) — المكتبات والصلاحيات كانت في app.json من قبل.

- **🔒 راوترات https بشهادة ذاتية** — ✅ انبنى بالكود (31 أكتوبر 2026). السبب: Huawei H112-370 (Three) يحوّل صفحاته وstate-login لـ https بشهادة ذاتية، والآيفون يرفض («A TLS error caused the secure connection to fail»).
  - **أندرويد:** `modules/bandly-cell/.../LanTls.kt` — في نفس مصنع OkHttp حق `WifiRoute` (fetch كله): فحص النظام أول، ولو رفض **والسوكت متصل بعنوان محلي فعلاً** (192.168/10/172.16-31/169.254) نقبل. الاسم: نفس الفكرة. علامة للـ JS: `BandlyCell.lanTls()`.
  - **آيفون:** موديول جديد `modules/bandly-tls` — `BandlyLanTrust.m` يضيف لـ `RCTHTTPRequestHandler` (وقت +load) دالة تحدي الشهادة: يقبل بس للعناوين المحلية (IP خاص أو .local/.lan/.home/.internal أو اسم بدون نقطة)، والباقي PerformDefaultHandling. علامة: `BandlyTls.lanTls()`.
  - **JS:** `src/drivers/http.ts` (`TLS_ERR` + `setLanTlsFlag` من `app/_layout.tsx`): النسخ القديمة تشوف «يحتاج آخر نسخة من Bandly من المتجر» بدل «تعذر الاتصال». اختبار `tests/lanTls.test.ts`.
  - **أي اتصال غير محلي (السيرفر، التحديثات، Cloudflare) ما يتغيّر عليه شي.**
  - ما انضاف للويندوز (Electron) — لو احتجناه: undici Agent بـ rejectUnauthorized:false للعناوين المحلية بس في `desktop/main.js`.
  - ✅ **انبنت:** APK 1.1.1 (31 أكتوبر 9:13 م، BUILD SUCCESSFUL) + iOS 1.1.1 (8) انرسل للمراجعة 8:53 م (بناء 7 انرفض: 90683 ← أضفنا NSPhotoLibraryUsageDescription). بعد الموافقة: صاحب H112-370 يجرّب الدخول.

- **🔒 آيفون: قبول شهادة الراوتر على fetch حق Expo** — ✅ بالكود (1 نوفمبر 2026)، **نسخة 1.1.2**.
  - السبب: في Expo SDK 57 الـ fetch العام هو `ExpoFetchModule` (URLSession مندوبه `URLSessionSessionDelegateProxy`، والطلب `ExpoURLSessionTask`) — مو `RCTHTTPRequestHandler`. بناء 1.1.1 ركّب المعالج على RN بس ← H112-370 على الآيفون «الاتصال المشفّر فشل». (الأندرويد شغال: Expo fetch يبني OkHttp من `OkHttpClientProvider.createClient` ← مصنعنا.)
  - `BandlyLanTrust.m` يركّب دالتي التحدي على الثلاثة (+load وبعد إقلاع التطبيق). العلامة `BandlyTls.lanTls()` تفحص مندوب Expo.
  - `app.json`: `NSExceptionDomains` لأسماء صفحات الراوترات (hirouter.net …) — ATS ما يسمح بشهادة ذاتية لاسم غير محلي بدونها.
  - ⏳ **ينتظر:** iOS 1.1.2 (APK ما يحتاج — بس لو تبي ROUTER_NAMES الأصلية).

- **📍 اتجاه البرج الحقيقي بالـGPS** — ⏳ مؤكدة للبناء الجاي (قرار حسن 21 نوفمبر 2026: «نجمعها» مع النسخة الجاية بدل بناء لحالها).
  - الأساس جاهز في فرع **`feature/tower-distance`** (35b6638): `live-server/towers.py` (`POST /live-api/app/cellobs` · `GET /live-api/app/cellpos` · `data/towers.db` · موقع البرج = متوسط موزون بـ RSRP · بس بعد ٣ أعضاء مختلفين ومتباعدين ≥150م · رقم الجهاز hash) + `src/services/towerGeo.ts` + `towerMap.ts` + كرت `src/ui/TowerDistance.tsx`.
  - المكتبة: `expo-location ~57.0.22` (مقدمة بس — بدون خلفية). `app.json`: `NSLocationWhenInUseUsageDescription` بسبب واضح لأبل: «نحدد اتجاه البرج عشان توجّه الأنتنا».
  - **الجديد على الفرع:** في «صيد الإشارة» (`app/hunt/[id].tsx`) لو موقع البرج معروف ← علامة 🗼 والسهم على **الاتجاه الجغرافي** (bearing من موقع الجوال للبرج) + البعد بالكيلو؛ لو مو معروف ← نفس اليوم: أقوى إشارة من المسح (ebb5c40). الموقع يُطلب بس داخل صيد الإشارة/الأبراج، واللي يرفض تشتغل له الطريقة الحالية.
  - **الخطوات:** دمج الفرع (تعارضات متوقعة مع شغل نوفمبر) ← `npm ci` على السيرفر قبل bandly-update ← ربط towers.py بسطر في app.py الحي ← APK + iOS (مراجعة الموقع عند أبل).
  - ملاحظة: OpenCelliD فاضي لأبراج شرورة 4G/5G — القاعدة كلها من الأعضاء، وتاخذ وقت تتعبّى في المدن الصغيرة.

## بناء 1.1.3 — ✅ اندمج في main وانبنى (٥ ديسمبر ٢٠٢٦): APK (versionCode 12) + iOS build 13 — التفاصيل والمعلّق في CLAUDE.md «بناء 1.1.3»
> كل هذا على فرع **next-build** مو main — main يبقى للتحديثات عن بُعد (OTA) لأن package.json تغيّر.
> وقت البناء: `git merge next-build` في main ← `npm ci` على السيرفر ← بناء APK + iOS (EAS).
> App Store Connect: نسخة **1.1.3** جاهزة كمسودة (العنوان والكلمات والوصف الجديد) — تنتظر البناء.

- **🧭 اتجاه برجك الحقيقي في «صيد الإشارة»** — `app/hunt/[id].tsx`: لو إذن الموقع معطى من قبل ← نقطة 🟠 على الحلقة بالاتجاه الجغرافي للبرج (towerDistance: GPS + موقع البرج من الرسيفر) + «X كم جهة …»؛ غيره زر «📍 اعرض اتجاه برجك الحقيقي». (فرع `feature/tower-distance` القديم ما ينفع يندمج — towerloc/towerdb أخذوا مكانه.)
- **🗺️ خريطة الأبراج** — `react-native-maps@1.27.2` · `src/ui/TowerMapView.tsx` داخل «الأبراج الحقيقية حولك» (زر 🗺️ خريطة / 📡 رادار): موقعك + الأبراج (سماوي يوصل · برتقالي ما يوصل · رمادي OpenCelliD) + خط منقّط لبرجك + دائرة المدى. آيفون = خرائط آبل. **أندرويد يحتاج مفتاح Google Maps** (Maps SDK for Android مجاني): `echo AIza... > /root/bandly-maps.key` قبل البناء (`plugins/withGoogleMapsKey.js` يقراه؛ بدونه البناء يمشي والخريطة فاضية). قيّد المفتاح على الحزمة + SHA-1 حق مفتاح التوقيع. النسخ القديمة: `mapsAvailable()` = false ← الرادار.
- **📱 ويدجت الشاشة الرئيسية «إشارة راوترك»** — آخر قراءة (التردد · RSRP · الحكم · الشركة · وقت القراءة)، تتحدث من صفحة الراوتر والمراقبة بالخلفية (`src/services/widget.ts` ← `utils/widgetProps.ts` + اختبارات):
  - **أندرويد:** ويدجت أصلي في `modules/bandly-cell` (`SignalWidgetProvider.kt` + `res/layout/bandly_widget.xml`) ← `BandlyCell.setWidget()` (SharedPreferences). الضغط يفتح التطبيق.
  - **آيفون:** `expo-widgets@~57.0.20` + `@expo/ui` — `src/widgets/SignalWidget.tsx` (صغير/متوسط). App Group `group.com.hasan.bandly` + هدف `com.hasan.bandly.ExpoWidgetsTarget` — **EAS بيطلب ينشئ بروفايل للامتداد أول مرة** (تسجيل دخول آبل). android: null في الإعداد + `expo.autolinking.android.exclude` (ما ينبني جزء أندرويد حقها).
  - النسخ القديمة: ما يصير شي.
- **📳 اهتزاز أدق** — `expo-haptics@~57.0.3` · `src/utils/haptic.ts` (رجوع لـ Vibration): صيد الإشارة + بيب مسح الأبراج. توجيه الأنتنا كان جاهز له.
- `app.json` version ← 1.1.3 (runtimeVersion ثابت 1.0.0 — التحديثات ما تنقطع).

## مقترحة (تنتظر قرار)
- **الاشتراك المدفوع** (أسبوع مجاني ثم ١٠ ريال بالشهر) — مشتريات داخل التطبيق من أبل وقوقل. **مؤجل** (17 أكتوبر 2026): لين ينتشر التطبيق.

## عنوان الراوتر من الجوال (٢٤ أكتوبر ٢٠٢٦)
- `expo-network` (`getIpAddressAsync`) ← آي بي الجوال ← نجرّب x.y.z.1 و x.y.z.254 من نفس الشبكة قبل القائمة الثابتة (`src/utils/routerHosts.ts`).
- السبب: مستخدم H158 من طهران ما لقاه التطبيق (غالباً VPN، بس لو عنوانه غريب ما نوصله بدون هذي).
- لازم استدعاء اختياري (requireOptionalNativeModule) عشان النسخ القديمة ما تطيح.

## قوة الواي فاي من الجوال — «الواي فاي بالغرف» (٢٣ نوفمبر ٢٠٢٦)
- الحين (OTA) كل غرفة تنقاس ببنق الجوال↔الراوتر + تنزيل قصير — بدون dBm.
- ✅ **انضاف في الكود (٢٣ نوفمبر)** — يحتاج بناء APK: `wifiInfo()` في `bandly-cell` (rssi · linkSpeed · rx/tx · frequency · standard) ← `readWifi()` في `modules/bandly-cell/src`. يستخدمه «الواي فاي بالغرف» (بطاقة dBm مباشرة + الدرجة + نصيحة 2.4) و«سرعتك مقابل باقتك» (حكم «جوالك على 2.4»). النسخ القديمة: `readWifi()` يرجع null وكل شي يمشي مثل قبل.
- آيفون: ما يعطي RSSI للتطبيقات — يبقى على البنق والسرعة.
- استدعاء اختياري عشان النسخ القديمة ما تطيح.
