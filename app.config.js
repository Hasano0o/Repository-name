// يقرأ app.json كما هو. ولو البناء من بروفايل preview-arm64 (BANDLY_ARM64=1):
// نسخة صغيرة arm64 فقط + ضغط المكتبات الأصلية — عشان تنرسل كملف من بوت تيليجرام (حد البوت 50 ميقا)
// ولو BANDLY_DESKTOP=1: نسخة ويب صفحة واحدة (SPA) تنلف داخل برنامج الويندوز (desktop/)
module.exports = ({ config }) => {
  // خريطة الأبراج في الأندرويد تحتاج مفتاح Google Maps (plugins/withGoogleMapsKey.js) — بدونه نخلي الرادار
  try {
    const fs = require('fs');
    const hasKey = !!process.env.BANDLY_MAPS_KEY || ['/root/bandly-maps.key', require('path').join(__dirname, '.maps-key')].some(f => { try { return fs.readFileSync(f, 'utf8').trim().length > 10; } catch { return false; } });
    config.extra = { ...(config.extra || {}), androidMaps: hasKey };
  } catch {}
  if (process.env.BANDLY_DESKTOP === '1') {
    config.web = { ...(config.web || {}), output: 'single' };
    return config;
  }
  // تحديث صامت (BANDLY_SILENT=1): ما تطلع نافذة «تحديث جديد» — يتطبّق لحاله لما المستخدم يقفل التطبيق ويفتحه
  if (process.env.BANDLY_SILENT === '1') config.extra = { ...(config.extra || {}), silentUpdate: true };
  // نسخة قوقل بلاي (BANDLY_PLAY=1 — بروفايل play في eas.json): نفس الحزمة com.hasan.bandly (تطبيق بلاي سجّلها ١٧ نوفمبر
  // بمفتاح 70:F8 — عشان أصحاب الـAPK يحدّثون من بلاي). كان store.bandly.app وانشال على السيرفر بس، وكل git pull يرجّعه.
  // نسخة معاينة «Bandly Kit» (BANDLY_VARIANT=kit — preview/build-kit.sh وبروفايل kit-preview): تطبيق منفصل
  // يتثبّت جنب Bandly المنشور بدون ما يستبدله، وما يستقبل تحديثات الإنتاج (OTA) أبداً.
  if (process.env.BANDLY_VARIANT === 'kit') applyKitVariant(config);
  // الجوال بس — بدونها «eas update --platform all» يحاول يصدّر نسخة ويب ويفشل
  config.platforms = ['ios', 'android'];
  if (process.env.BANDLY_ARM64 !== '1') return config;
  config.plugins = (config.plugins || []).map(p => {
    if (!Array.isArray(p) || p[0] !== 'expo-build-properties') return p;
    const opts = p[1] || {};
    return [p[0], { ...opts, android: { ...(opts.android || {}), buildArchs: ['arm64-v8a'], useLegacyPackaging: true } }];
  });
  return config;
};

/**
 * «Bandly Kit» — معاينة مكتبة الصيد (فرع docs/bandly-ui-kit-foundation) على جوال حقيقي.
 *  • حزمة/معرّف مختلف (com.hasan.bandly.kit) ← يتثبّت جنب Bandly ولا يلمس نسخة المتاجر ولا بياناتها.
 *  • التحديث عن بعد (١٢ ديسمبر — طلب حسن «خله يقبل التحديث مثل أول»): نفس سيرفرنا has-host.com/ota بس بـruntime
 *    9000.0.0 — nginx يختار الملف حسب الـruntime، فجوالات الإنتاج (1.0.0) ما تشوف تحديثات Kit، وKit ما يشوف تحديثات
 *    الإنتاج. النشر لـKit: «bash /root/bandly-kit.sh update» (من الفرع بس، ويرفض لو الـruntime طلع 1.0.0).
 *  • versionCode/buildNumber 9000 ← نافذة «فيه تحديث في المتجر» ما تطلع له (تقارن برقم البناء).
 *  • بدون ويدجت الآيفون (يحتاج App Group ومعرّف إضافة جديدين).
 */
const KIT_RUNTIME = '9000.0.0'; // أرقام بس — قاعدة nginx وota_publish.py ما تقبل غيرها
function applyKitVariant(config) {
  config.name = 'Bandly Kit';
  config.scheme = 'bandlykit';
  config.runtimeVersion = KIT_RUNTIME;
  config.updates = { ...(config.updates || {}), enabled: true, url: 'https://has-host.com/ota/manifest', checkAutomatically: 'ON_LOAD', fallbackToCacheTimeout: 0 };
  config.android = { ...(config.android || {}), package: 'com.hasan.bandly.kit', versionCode: 9000 };
  config.ios = { ...(config.ios || {}), bundleIdentifier: 'com.hasan.bandly.kit', buildNumber: '9000' };
  config.plugins = (config.plugins || []).filter(p => (Array.isArray(p) ? p[0] : p) !== 'expo-widgets');
  config.extra = { ...(config.extra || {}), kitPreview: true };
  return config;
}
