# Bandly Kit — نسخة معاينة مكتبة الصيد

تطبيق منفصل لتجربة «مختبر الصيد» (`app/hunt-kit.tsx` + `src/ui/hunt/`) على جوال حقيقي **قبل** دمج المكتبة في أي شاشة إنتاج.

| | Bandly (المنشور) | Bandly Kit (المعاينة) |
|---|---|---|
| الحزمة / المعرّف | `com.hasan.bandly` | `com.hasan.bandly.kit` (يتثبّت جنبه) |
| الفرع | `main` | `docs/bandly-ui-kit-foundation` |
| التحديث عن بعد | `has-host.com/ota` · runtime `1.0.0` · عند الفتح | نفس السيرفر · runtime **`9000.0.0`** · عند الفتح — من الفرع بس |
| توقيع الأندرويد | 70:F8 / EAS | مفتاح الاختبار (debug) — بناء محلي بدون EAS |
| الآيفون | App Store | EAS internal (ad hoc) — بدون App Store Connect/TestFlight |
| رقم البناء | 17 / 14 | 9000 (نافذة «تحديث المتجر» ما تطلع) |
| ويدجت الآيفون | موجود | مشال (يحتاج App Group جديد) |

الإعداد كله في `applyKitVariant` داخل `app.config.js` (يشتغل بس مع `BANDLY_VARIANT=kit`) وبروفايل `kit-preview` في `eas.json`.
بدون المتغير، إعداد الإنتاج نفسه حرفياً (انفحص لكل الأوضاع: عادي · play · arm64 · desktop).

## على الرسيفر

```bash
curl -fsSL https://raw.githubusercontent.com/Hasano0o/Repository-name/docs/bandly-ui-kit-foundation/preview/build-kit.sh -o /root/bandly-kit.sh && bash /root/bandly-kit.sh
bash /root/bandly-kit.sh status   # الحالة + الرابط https://has-host.com/dl/bandly-kit-preview.apk
bash /root/bandly-kit.sh ios      # الآيفون (تفاعلي)
bash /root/bandly-kit.sh update "وصف"   # تحديث عن بعد لـKit من آخر الفرع (بدون بناء)
bash /root/bandly-kit.sh ota-status     # آخر تحديثات Kit
bash /root/bandly-kit.sh ota-rollback   # يرجّع تحديث Kit اللي قبل
bash /root/bandly-kit.sh undo     # يحذف كل شي يخص Kit من الرسيفر
```

**فصل التحديثات:** nginx يختار ملف التحديث حسب الـruntime اللي يرسله الجوال — الإنتاج `ota/1.0.0/` وKit `ota/9000.0.0/`.
`update` يرفض ينشر لو الـruntime طلع غير `9000.0.0`، وتنظيف الملفات القديمة (`prune`) يحسب تحديثات كل الـruntimes
(محاكاة ١٢ ديسمبر: نشر إنتاج + Kit مرتين + رجوع ← ملف الإنتاج ما تغيّر ولا نقص منه ملف).

المجلد `/root/bandly-kit` لحاله — ما يلمس `/root/router-manager/mobile`. السكربت يرفض يشتغل وقت بناء إنتاج، ويوقف لو
`applicationId` طلع غير `com.hasan.bandly.kit` أو runtime غير `kit-preview`.

## في الجوال

الإعدادات ← اضغط ٥ مرات على «نسخة التطبيق» ← «مختبر الحركات» ← «مختبر الصيد».
شغّل «البوصلة الحقيقية» وحط الجوال مسطّح وأعلاه باتجاه الأنتنا. الإشارة والأبراج في المعرض تجريبية.
