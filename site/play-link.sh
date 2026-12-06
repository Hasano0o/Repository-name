#!/bin/bash
# bandly.store: زر «للأندرويد» يحوّل لجوجل بلاي بدل تحميل APK مباشر (٦ ديسمبر — طلب حسن)
# يبدّل كل رابط has-host.com/dl/bandly.apk في صفحات الموقع (ما عدا guide/) برابط بلاي — نسخة احتياطية قبل.
# التراجع: bash site/play-link.sh --undo
set -e
SITE=${SITE:-/var/www/bandly-site}
BK=${BK:-/root/bandly-backups/site-play}
PLAY='https://play.google.com/store/apps/details?id=com.hasan.bandly'
[ -d "$SITE" ] || { echo "✗ ما لقيت $SITE"; exit 1; }

if [ "$1" = "--undo" ]; then
  [ -d "$BK/files" ] || { echo "✗ ما فيه نسخة احتياطية"; exit 1; }
  (cd "$BK/files" && find . -type f) | while read -r f; do cp -f "$BK/files/$f" "$SITE/$f"; done
  echo "✓ رجع زر الأندرويد للـAPK مثل قبل"; exit 0
fi

FILES=$(grep -rlE 'dl/bandly\.apk|ملف التطبيق مباشرة|app file directly' "$SITE" --include='*.html' --include='*.js' --include='*.json' --include='*.txt' 2>/dev/null | grep -v "^$SITE/guide/" || true)
[ -n "$FILES" ] || { echo "✓ ما فيه أي رابط APK — الموقع أصلاً على المتجر"; exit 0; }

for f in $FILES; do
  rel=${f#$SITE/}
  [ -f "$BK/files/$rel" ] || { mkdir -p "$BK/files/$(dirname "$rel")"; cp -p "$f" "$BK/files/$rel"; }
  n=$(grep -oE 'https?://(www\.)?has-host\.com/dl/bandly\.apk|/dl/bandly\.apk' "$f" | wc -l)
  sed -i -E "s#https?://(www\.)?has-host\.com/dl/bandly\.apk#$PLAY#g; s#([\"'])/dl/bandly\.apk#\1$PLAY#g" "$f"
  sed -i 's#حمّل ملف التطبيق مباشرة\.#حمّله من متجر Google Play.#g; s#Download the app file directly\.#Get it on Google Play.#g' "$f"
  echo "• $rel ← $n رابط"
done

left=$(grep -rlE 'dl/bandly\.apk' "$SITE" 2>/dev/null | grep -v "^$SITE/guide/" || true)
[ -z "$left" ] && echo "✓ ما بقى رابط APK" || { echo "⚠️ باقي في:"; echo "$left"; }
printf 'الموقع الحين → '; curl -s https://bandly.store/ | grep -c 'play.google.com/store/apps/details?id=com.hasan.bandly' | sed 's/$/ رابط بلاي/'
echo "التراجع: bash $(cd "$(dirname "$0")" && pwd)/play-link.sh --undo"
