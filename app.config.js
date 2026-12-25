// يقرأ app.json كما هو. ولو البناء من بروفايل preview-arm64 (BANDLY_ARM64=1):
// نسخة صغيرة arm64 فقط + ضغط المكتبات الأصلية — عشان تنرسل كملف من بوت تيليجرام (حد البوت 50 ميقا)
// ولو BANDLY_DESKTOP=1: نسخة ويب صفحة واحدة (SPA) تنلف داخل برنامج الويندوز (desktop/)
module.exports = ({ config }) => {
  // ٢٦ ديسمبر: بناء الآيفون 1.1.6 طلع من EAS مربوط بـ Expo (قناة preview) رغم إن app.json على سيرفرنا، فوقفت تحديثاته.
  // داخل البناء بس (EAS_BUILD) نثبّت رابط الرسيفر مهما كان في app.json المحلي — «eas update» للنسخ القديمة ما يتأثر.
  if (process.env.EAS_BUILD === 'true') config.updates = { ...(config.updates || {}), url: 'https://has-host.com/ota/manifest', requestHeaders: undefined };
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
