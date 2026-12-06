#!/bin/bash
# بناء نسخة قوقل بلاي (ملف AAB) على الرسيفر — com.hasan.bandly، قناة preview، وبعده يتوقّع بمفتاح 70:F8 (resign_aab.sh)
# شغّله منفصل عن SSH (EAS ينقتل مع Hangup):  systemd-run --unit=bandly-play-build --collect --working-directory=/root/router-manager/mobile /bin/bash -c 'bash play/build-play.sh > /root/bandly-play/build.log 2>&1'
# التشغيل: bash play/build-play.sh   (من /root/router-manager/mobile)
set -e
cd /root/router-manager/mobile
K=/root/bandly-play
[ -f $K/upload.jks ] || { echo "✗ ما فيه مفتاح — شغّل: bash play/make-key.sh"; exit 1; }
. $K/key.env
export ANDROID_HOME=${ANDROID_HOME:-/opt/android-sdk} ANDROID_SDK_ROOT=${ANDROID_SDK_ROOT:-/opt/android-sdk}
cat > credentials.json << CRED
{ "android": { "keystore": { "keystorePath": "$K/upload.jks", "keystorePassword": "$STORE_PASS", "keyAlias": "upload", "keyPassword": "$STORE_PASS" } } }
CRED
trap 'rm -f /root/router-manager/mobile/credentials.json' EXIT
EAS=$(command -v eas || echo "npx --yes eas-cli")
rm -f $K/bandly.aab
$EAS build --local --platform android --profile play --non-interactive --output $K/bandly.aab
[ -s $K/bandly.aab ] || { echo "✗ ما طلع الملف"; exit 1; }
# التوقيع بمفتاح التطبيق 70:F8 (نفس build 8) — السكربت على الرسيفر بس، ويطبع رابط «✅ حمّله» للملف الموقّع.
# ٦ ديسمبر: الملف قبل التوقيع (مفتاح upload.jks — SHA1 C3:76…) ما عاد ينحط برابط — بلاي رفضه («مفتاح غير صحيح»).
if [ -x /root/bandly-adi/resign_aab.sh ]; then
  rm -f /var/www/has-host.com/dl/$(cat $K/dlname 2>/dev/null || echo none)
  /root/bandly-adi/resign_aab.sh
  echo "👆 ارفع الملف اللي رابطه فيه «70f8» بس"
else
  echo "✗ ما فيه /root/bandly-adi/resign_aab.sh — الملف مو موقّع بمفتاح التطبيق، لا ترفعه لبلاي"
fi
