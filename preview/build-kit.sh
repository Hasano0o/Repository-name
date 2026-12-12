#!/bin/bash
# ═══════════════════════════════════════════════════════════════════════════════
# «Bandly Kit» — نسخة معاينة لمكتبة الصيد (فرع docs/bandly-ui-kit-foundation) على جوال حقيقي.
#
# تطبيق منفصل (com.hasan.bandly.kit) يتثبّت جنب Bandly المنشور بدون ما يستبدله:
#   • مجلد لحاله /root/bandly-kit — ما يلمس /root/router-manager/mobile ولا build-bandly.sh ولا مفاتيح التوقيع.
#   • الأندرويد: prebuild + gradle محلي (بدون EAS)، موقّع بمفتاح الاختبار الافتراضي (debug) — مو مفتاح 70:F8.
#   • التحديث عن بعد من سيرفرنا (has-host.com/ota) بـruntime 9000.0.0 — منفصل عن الإنتاج (1.0.0):
#     تحديثات الإنتاج ما توصل Kit، وتحديثات Kit ما توصل أي عضو. النشر من الفرع بس.
#
# التشغيل (من الرسيفر):
#   bash /root/bandly-kit.sh            ← يبني APK الأندرويد بالخلفية (~٢٠–٣٠ د) — آمن لو انقطع SSH
#   bash /root/bandly-kit.sh status     ← وين وصل البناء + رابط التحميل
#   bash /root/bandly-kit.sh ios        ← الآيفون (تفاعلي): تسجيل جوالك + بناء EAS سحابي
#   bash /root/bandly-kit.sh update "وصف"  ← تحديث عن بعد لـKit من آخر الفرع (بدون بناء) — يقفل التطبيق ويفتحه مرتين
#   bash /root/bandly-kit.sh ota-status     ← آخر تحديثات Kit
#   bash /root/bandly-kit.sh ota-rollback   ← يرجّع تحديث Kit اللي قبل
#   bash /root/bandly-kit.sh undo       ← يحذف كل شي يخص Bandly Kit من الرسيفر (+ تحديثاته)
# ═══════════════════════════════════════════════════════════════════════════════
set -uo pipefail

BR=docs/bandly-ui-kit-foundation
REPO=https://github.com/Hasano0o/Repository-name.git
K=/root/bandly-kit
SRC=$K/src
LOG=$K/build.log
DL=/var/www/has-host.com/dl
APK=bandly-kit-preview.apk
UNIT=bandly-kit-build
SELF=$(readlink -f "$0")
PKG=com.hasan.bandly.kit
KRT=9000.0.0           # runtime حق Kit — الإنتاج 1.0.0
OTA=/var/www/has-host.com/ota

say() { echo -e "$*"; }
die() { say "✗ $*"; exit 1; }

fetch_src() {
  mkdir -p "$K"
  if [ -d "$SRC/.git" ]; then
    git -C "$SRC" fetch -q --depth 1 origin "$BR" || die "ما قدرت أسحب الفرع $BR"
    git -C "$SRC" reset -q --hard FETCH_HEAD
    git -C "$SRC" clean -qfdx -e node_modules
  else
    git clone -q --depth 1 -b "$BR" "$REPO" "$SRC" || die "ما قدرت أنسخ الفرع $BR"
  fi
  say "• الفرع: $BR @ $(git -C "$SRC" log -1 --format='%h %s' | cut -c1-90)"
}

install_deps() {
  cd "$SRC" || die "ما فيه $SRC"
  say "• npm ci…"
  npm ci --no-audit --no-fund --loglevel=error >"$K/npm.log" 2>&1 || { tail -20 "$K/npm.log"; die "npm ci فشل (السجل: $K/npm.log)"; }
}

guard_busy() {
  if pgrep -f build-bandly.sh >/dev/null || pgrep -f play/build-play.sh >/dev/null || pgrep -f build-windows.sh >/dev/null; then
    die "فيه بناء إنتاج شغال الحين (أندرويد/بلاي/ويندوز) — انتظره يخلص وأعد الأمر"
  fi
}

# ─── الأندرويد: الجزء اللي يشتغل بالخلفية ───
android_job() {
  set -e
  say "═══ Bandly Kit (أندرويد) — $(date '+%F %T') ═══"
  local free; free=$(df -Pk /root | awk 'NR==2{print int($4/1024/1024)}')
  [ "${free:-0}" -ge 6 ] || die "المساحة الفاضية ${free}G — نحتاج ٦G على الأقل"
  fetch_src
  install_deps
  export ANDROID_HOME=${ANDROID_HOME:-/opt/android-sdk} ANDROID_SDK_ROOT=${ANDROID_SDK_ROOT:-/opt/android-sdk}
  if [ -z "${JAVA_HOME:-}" ]; then
    for j in /usr/lib/jvm/java-17* /usr/lib/jvm/temurin-17* /usr/lib/jvm/*17*; do [ -x "$j/bin/java" ] && { export JAVA_HOME=$j; break; }; done
  fi
  export BANDLY_VARIANT=kit CI=1 NODE_ENV=production EXPO_NO_TELEMETRY=1
  cd "$SRC"
  say "• prebuild (android)…"
  npx expo prebuild --platform android --clean --no-install
  grep -q "applicationId ['\"]$PKG['\"]" android/app/build.gradle || die "applicationId مو $PKG — وقفت عشان ما يطلع APK يستبدل Bandly"
  grep -q ">$KRT<" android/app/src/main/res/values/strings.xml \
    || die "runtime مو $KRT — وقفت عشان ما يستقبل OTA الإنتاج"
  say "• gradle assembleRelease…"
  cd android
  nice -n 10 ./gradlew assembleRelease --no-daemon -q
  local out=app/build/outputs/apk/release/app-release.apk
  [ -s "$out" ] || die "ما طلع ملف APK"
  cp -f "$out" "$DL/$APK"
  say "✅ جاهز: https://has-host.com/dl/$APK"
  say "   الحجم $(du -h "$DL/$APK" | cut -f1) · sha256 $(sha256sum "$DL/$APK" | cut -c1-16)…"
}

start_android() {
  guard_busy
  systemctl is-active --quiet "$UNIT" && die "بناء Bandly Kit شغال أصلاً — شيك: bash $SELF status"
  mkdir -p "$K"
  systemd-run --unit="$UNIT" --collect -p Nice=10 /bin/bash -c "bash '$SELF' _android > '$LOG' 2>&1" >/dev/null \
    || die "ما قدرت أشغّل البناء بالخلفية"
  sleep 3
  systemctl is-active --quiet "$UNIT" && say "✓ البناء شغال بالخلفية (~٢٠–٣٠ د، ما يتأثر لو قفلت SSH)\n  شيك عليه: bash $SELF status" \
    || { tail -20 "$LOG"; die "البناء وقف بسرعة — السجل فوق"; }
}

status() {
  if systemctl is-active --quiet "$UNIT"; then say "⏳ لسا يبني…"; else say "• البناء مو شغال"; fi
  [ -f "$LOG" ] && { say "— آخر السجل:"; grep -aE "═══|•|✅|✗|FAILED|error:|BUILD" "$LOG" | tail -8; }
  [ -f "$DL/$APK" ] && say "📦 https://has-host.com/dl/$APK  ($(du -h "$DL/$APK" | cut -f1)، $(date -r "$DL/$APK" '+%d/%m %H:%M'))"
}

# ─── الآيفون: تفاعلي (تسجيل الجهاز + دخول آبل) — البناء نفسه على سيرفرات EAS ───
ios() {
  local EAS; EAS=$(command -v eas || echo "npx --yes eas-cli")
  fetch_src
  install_deps
  cd "$SRC"
  export BANDLY_VARIANT=kit
  $EAS whoami >/dev/null 2>&1 || die "eas مو مسجّل دخول — شغّل: $EAS login (حساب hassan14161) وأعد الأمر"
  say "
══ Bandly Kit للآيفون ══
وش بيصير:
 1) تسجيل آيفونك في حساب المطوّر (EAS يعطيك رابط/QR تفتحه من الآيفون ← يثبّت ملف تعريف ← يرسل رقم الجهاز).
 2) بناء على سيرفرات EAS (ياخذ من رصيد باقتك) بمعرّف جديد $PKG — EAS ينشئ المعرّف وملف التوقيع في حساب آبل
    (لو سألك عن دخول آبل: إيميل حساب المطوّر + كلمته + الرمز اللي يوصل جوالك — تكتبها أنت).
 3) بعد ~٢٠ د تفتح رابط البناء من الآيفون ← Install.
ما يلمس تطبيق App Store ولا TestFlight ولا App Store Connect.
قبل التثبيت: الإعدادات ← الخصوصية والأمان ← وضع المطوّر (Developer Mode) ← شغّله (الآيفون يعيد التشغيل).
"
  read -r -p "نكمّل؟ (y/n) " a; [ "$a" = "y" ] || die "وقفت بطلبك"
  read -r -p "آيفونك مسجّل قبل في EAS؟ (y = تخطّى التسجيل / n = سجّله الحين) " r
  if [ "$r" != "y" ]; then
    $EAS device:create || die "التسجيل ما كمل"
    read -r -p "بعد ما تثبّت ملف التعريف على الآيفون (الإعدادات ← تم تنزيل ملف التعريف ← تثبيت) اضغط Enter… " _
  fi
  $EAS build --platform ios --profile kit-preview --no-wait || die "البناء ما انرسل"
  say "✅ انرسل — الرابط فوق (expo.dev/…/builds/…). افتحه من الآيفون لما يخلص واضغط Install."
}

# ─── تحديث عن بعد لـKit (نفس سيرفرنا، runtime $KRT) ───
kit_runtime() { BANDLY_VARIANT=kit node -p "require('./app.config.js')({config:require('./app.json').expo}).runtimeVersion" 2>/dev/null; }

ota_update() {
  local MSG="${1:-تحديث Bandly Kit}"
  [ -d "$OTA" ] || die "ما فيه $OTA — سيرفر التحديثات مو مركّب (ota-install.sh)"
  fetch_src
  cd "$SRC"
  # المكتبات تغيّرت؟ (package-lock) ← npm ci
  local h; h=$(sha256sum package-lock.json | cut -c1-16)
  if [ ! -d node_modules ] || [ "$(cat "$K/lock.sha" 2>/dev/null)" != "$h" ]; then install_deps; echo "$h" > "$K/lock.sha"; fi
  local rt; rt=$(kit_runtime)
  [ "$rt" = "$KRT" ] || die "runtime طلع «$rt» مو $KRT — وقفت (ما ننشر كود الفرع على runtime الإنتاج أبداً)"
  local T; T=$(mktemp -d /tmp/bandly-kit-ota-XXXX)
  say "📦 تجميع Kit (runtime $KRT)…"
  BANDLY_VARIANT=kit npx expo export --platform android --platform ios --output-dir "$T/dist" >"$T/export.log" 2>&1 \
    || { tail -15 "$T/export.log"; rm -rf "$T"; die "التجميع فشل — ما انتشر شي"; }
  BANDLY_VARIANT=kit npx expo config --type public --json >"$T/config.json" 2>/dev/null || echo '{}' >"$T/config.json"
  python3 "$SRC/live-server/ota_publish.py" --out "$OTA" publish --dist "$T/dist" --config "$T/config.json" --runtime "$KRT" --message "$MSG"
  local rc=$?; rm -rf "$T"
  [ $rc -eq 0 ] || die "النشر فشل"
  local code; code=$(curl -s -o /dev/null -w "%{http_code}" -H "expo-platform: android" -H "expo-runtime-version: $KRT" -H "expo-protocol-version: 1" https://has-host.com/ota/manifest)
  say "✅ تحديث Kit منشور (الفحص: $code). اقفل Bandly Kit وافتحه مرتين.\n  الرجوع: bash $SELF ota-rollback"
}

ota_status() { python3 "$SRC/live-server/ota_publish.py" --out "$OTA" status --runtime "$KRT"; }
ota_rollback() { python3 "$SRC/live-server/ota_publish.py" --out "$OTA" rollback --runtime "$KRT"; }

undo() {
  systemctl stop "$UNIT" 2>/dev/null || true
  rm -f "$DL/$APK"
  # تحديثات Kit بس (مجلد runtime $KRT) — مجلد الإنتاج 1.0.0 والملفات المشتركة ما تنلمس
  [ -n "$KRT" ] && [ "$KRT" != "1.0.0" ] && rm -rf "${OTA:?}/$KRT"
  rm -rf "$K"
  say "✓ انحذف Bandly Kit من الرسيفر ($K والرابط وتحديثاته $OTA/$KRT). Bandly الإنتاج ما انلمس.
  • الجوال: احذف تطبيق «Bandly Kit» (Bandly الأصلي يبقى).
  • آبل (اختياري): المعرّف $PKG يبقى في developer.apple.com بدون ضرر — تقدر تحذفه من Identifiers."
}

case "${1:-android}" in
  android|"") start_android ;;
  _android) android_job ;;
  status) status ;;
  ios) ios ;;
  update) shift; ota_update "${1:-تحديث Bandly Kit}" ;;
  ota-status) ota_status ;;
  ota-rollback) ota_rollback ;;
  undo) undo ;;
  *) say "الأوامر: (بدون) | status | ios | update \"وصف\" | ota-status | ota-rollback | undo" ;;
esac
