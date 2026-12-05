/**
 * مفتاح خرائط جوجل للأندرويد (خريطة الأبراج — بناء ١.١.٣) بدون ما ينحط في المستودع (عام).
 * المفتاح من: متغيّر BANDLY_MAPS_KEY أو ملف /root/bandly-maps.key على الرسيفر (أو .maps-key في المشروع).
 * بدون مفتاح: البناء يمشي عادي والخريطة في الأندرويد تطلع فاضية (التطبيق يعرض الرادار بدالها).
 * الآيفون يستخدم خرائط آبل — ما يحتاج مفتاح.
 */
const { withAndroidManifest, AndroidConfig } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

function readKey(projectRoot) {
  if (process.env.BANDLY_MAPS_KEY) return process.env.BANDLY_MAPS_KEY.trim();
  for (const f of ['/root/bandly-maps.key', path.join(projectRoot || process.cwd(), '.maps-key')]) {
    try { const k = fs.readFileSync(f, 'utf8').trim(); if (k) return k; } catch {}
  }
  return '';
}

module.exports = function withGoogleMapsKey(config) {
  return withAndroidManifest(config, cfg => {
    const key = readKey(cfg.modRequest.projectRoot);
    if (!key) return cfg;
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    app['meta-data'] = (app['meta-data'] || []).filter(m => m.$['android:name'] !== 'com.google.android.geo.API_KEY');
    app['meta-data'].push({ $: { 'android:name': 'com.google.android.geo.API_KEY', 'android:value': key } });
    return cfg;
  });
};
