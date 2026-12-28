#!/usr/bin/env bash
# ينشر تحديث عن بعد على سيرفرنا (/ota) — نفس الكود اللي ينرسل لـ Expo.
# يشتغل لحاله من آخر /root/bandly-update.sh (ota-install.sh يضيف السطر)، أو يدوي:
#   bash /root/router-manager/mobile/live-server/ota-publish.sh "وصف"
# الرجوع للتحديث اللي قبل:  python3 /root/router-manager/mobile/live-server/ota_publish.py rollback
# الحالة:                    python3 /root/router-manager/mobile/live-server/ota_publish.py status
set -uo pipefail
# التجميع ثقيل على المعالج والقرص ← أولوية أقل عشان nginx يرد على الأعضاء وقت النشر (٢٨ ديسمبر)
renice -n 15 -p $$ >/dev/null 2>&1 || true
ionice -c2 -n7 -p $$ >/dev/null 2>&1 || true
MSG="${1:-تحديث}"
APP=/root/router-manager/mobile
HERE="$(cd "$(dirname "$0")" && pwd)"
TMP="$(mktemp -d /tmp/bandly-ota-XXXX)"
trap 'rm -rf "$TMP"' EXIT
cd "$APP" || { echo "  ✗ OTA: ما لقيت $APP"; exit 1; }
# ٢٦ ديسمبر: السحب من GitHub كان يفشل (Diverging branches) وهذا السكربت ينشر الكود القديم بتاريخ جديد ويقول ✓ — فما وصل شي للأعضاء.
if [ "${BANDLY_OTA_FORCE:-}" != 1 ]; then
  git fetch -q origin main || { echo "  ✗ OTA: ما قدرت أوصل GitHub — ما نشرت شي"; exit 1; }
  if ! git merge-base --is-ancestor origin/main HEAD; then
    echo "  ✗ OTA: كود السيرفر ناقص عن GitHub بـ $(git rev-list --count HEAD..origin/main) تعديل — ما نشرت القديم."
    echo "     الحل: bash $HERE/sync-main.sh"; exit 1
  fi
fi
RT="$(node -p "require('./app.json').expo.runtimeVersion" 2>/dev/null)"
[ -n "$RT" ] || { echo "  ✗ OTA: ما قدرت أقرا runtimeVersion"; exit 1; }
echo "📦 OTA (سيرفرنا): تجميع الحزمة لـ runtime $RT…"
if ! npx expo export --platform android --platform ios --output-dir "$TMP/dist" >"$TMP/export.log" 2>&1; then
  tail -15 "$TMP/export.log"; echo "  ✗ OTA: التجميع فشل — Expo ما تأثر"; exit 1
fi
npx expo config --type public --json >"$TMP/config.json" 2>/dev/null || echo '{}' >"$TMP/config.json"
python3 "$HERE/ota_publish.py" publish --dist "$TMP/dist" --config "$TMP/config.json" --runtime "$RT" --message "$MSG"
