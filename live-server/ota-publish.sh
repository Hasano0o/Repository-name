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
APP="${BANDLY_APP:-/root/router-manager/mobile}"
BK="${BANDLY_BK:-/root/bandly-backups}"
WANT="https://has-host.com/ota/manifest"
HERE="$(cd "$(dirname "$0")" && pwd)"
TMP="$(mktemp -d /tmp/bandly-ota-XXXX)"
trap 'rm -rf "$TMP"' EXIT
cd "$APP" || { echo "  ✗ OTA: ما لقيت $APP"; exit 1; }
# ٢٩ ديسمبر: نشر Expo (يشتغل قبلنا) يغيّر app.json المحلي: رابط التحديثات لـ u.expo.dev + صلاحيات مكررة.
# هذا اللي ربط آيفون 1.1.6 بـ Expo، ويوقف git pull. نحفظ نسخة ونرجّع ملف GitHub بعد كل نشر.
if ! git diff --quiet HEAD -- app.json; then
  mkdir -p "$BK" && git diff HEAD -- app.json >"$BK/appjson-last.diff"
  git checkout -q HEAD -- app.json && echo "  ✓ app.json رجع لنسخة GitHub (أداة Expo كانت مغيّرته)"
fi
URL_NOW="$(node -p "require('./app.json').expo.updates.url" 2>/dev/null)"
[ "$URL_NOW" = "$WANT" ] || { echo "  ✗ OTA: رابط التحديثات «${URL_NOW:-فاضي}» مو سيرفرنا — ما نشرت شي"; exit 1; }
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
# «إرسال الفرق بس» (٢ يناير): الأداة + قاعدة nginx v4 + نسخ المتجر — أي فشل هنا ما يوقف النشر (التحديث يوصل كامل مثل قبل)
if [ -z "${BANDLY_OTA_NOSETUP:-}" ]; then
  command -v bsdiff >/dev/null && command -v bspatch >/dev/null || DEBIAN_FRONTEND=noninteractive timeout 180 apt-get install -y -q bsdiff </dev/null >/dev/null 2>&1 || echo "  ⚠ bsdiff ما تركّب"
  grep -Rqs "bandly-ota-begin v4" /etc/nginx/sites-enabled/ || bash "$HERE/ota-install.sh" --nginx || echo "  ⚠ قاعدة الفروق ما تركّبت — التحديثات شغّالة مثل قبل"
  find /root /var/www/has-host.com/dl -maxdepth 3 -not -path '*/node_modules*' \( -name '*.aab' -o -name '*.apk' \) -size +5M -print0 2>/dev/null \
    | xargs -0 -r python3 "$HERE/ota_publish.py" add-store || true
fi
python3 "$HERE/ota_publish.py" publish --dist "$TMP/dist" --config "$TMP/config.json" --runtime "$RT" --message "$MSG" || { echo "  ✗ OTA: النشر على سيرفرنا فشل"; exit 1; }
# نسأل سيرفرنا مثل ما يسأل الجوال: لازم يرد بنفس التحديث اللي نشرناه الحين
OTA="${BANDLY_OTA_DIR:-/var/www/has-host.com/ota}/$RT"; BAD=0
for P in ios android; do
  ID="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["id"])' "$OTA/manifest-$P.json" 2>/dev/null)"
  LIVE="$(curl -fsS -m 20 -H "expo-platform: $P" -H "expo-runtime-version: $RT" -H "expo-protocol-version: 1" "$WANT" 2>/dev/null | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])' 2>/dev/null)"
  if [ -n "$ID" ] && [ "$ID" = "$LIVE" ]; then echo "  ✅ $P: التحديث واصل من سيرفرنا (${ID:0:8})"; else echo "  ✗ $P: سيرفرنا رد «${LIVE:0:8}» بدل «${ID:0:8}»"; BAD=1; fi
done
# الفرق واصل فعلاً؟ نطلبه مثل جوال على آخر تحديث قبل هذا (تنبيه بس)
python3 - "$OTA" <<'PY' || true
import json, sys, urllib.request
from pathlib import Path
rt = Path(sys.argv[1])
for p in ("android", "ios"):
    try:
        url = json.loads((rt / f"manifest-{p}.json").read_text())["launchAsset"]["url"]
        f = next((rt.parent / "patches" / url.rsplit("/", 1)[1]).iterdir(), None)
        if f is None:
            continue
        q = urllib.request.Request(url, headers={"A-IM": "bsdiff", "Expo-Current-Update-ID": f.name})
        with urllib.request.urlopen(q, timeout=30) as r:
            ok = r.headers.get("im") == "bsdiff" and r.headers.get("expo-base-update-id") == f.name and r.read() == f.read_bytes()
        print(f"  {'✓' if ok else '⚠'} {p}: " + ("السيرفر يرسل الفرق بس" if ok else "السيرفر يرسل الحزمة كاملة، مو الفرق"))
    except Exception as e:
        print(f"  ⚠ {p}: فحص الفرق — {type(e).__name__}")
PY
L=/var/log/nginx/bandly-ota-patch.log
[ -s "$L" ] && echo "  ✓ جوالات أخذت الفرق بس (من آخر تدوير للسجل): $(grep -c '" 200 ' "$L")"
exit $BAD
