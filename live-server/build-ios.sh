#!/usr/bin/env bash
# بناء آيفون للمتجر (٢٦ ديسمبر ٢٠٢٦): يبني في EAS ← يفتح الـ ipa ويتأكد إن التحديثات من الرسيفر ← بعدها بس يرفعه لـ App Store Connect.
# (1.1.6 طلع مربوط بـ Expo وما انتبهنا.) الرفع = TestFlight، مو إرسال للمراجعة.
#   bash build-ios.sh            ← يشتغل بالخلفية (تقدر تقفل SSH)
#   bash build-ios.sh --status   ← وين وصل
set -uo pipefail
APP="${BANDLY_APP:-/root/router-manager/mobile}"; LOG="${BANDLY_IOS_LOG:-/root/bandly-ios.log}"; BK="${BANDLY_BK:-/root/bandly-backups}"
WANT="https://has-host.com/ota/manifest"; UNIT=bandly-ios-build
EAS="${BANDLY_EAS:-npx --yes eas-cli}"
case "${1:-}" in
  --status)
    systemctl is-active -q "$UNIT" 2>/dev/null && echo "⏳ لسا يبني"
    grep -aE "✅|✗|▶" "$LOG" 2>/dev/null | tail -6; exit 0;;
  --run) ;;
  *)
    systemctl is-active -q "$UNIT" 2>/dev/null && { echo "⏳ فيه بناء شغّال أصلاً"; exit 1; }
    pgrep -f build-bandly.sh >/dev/null && { echo "✗ بناء الأندرويد شغّال — انتظره يخلص"; exit 1; }
    systemd-run --unit="$UNIT" --collect --setenv=HOME="$HOME" --setenv=PATH="$PATH" /bin/bash -c "bash '$APP/live-server/build-ios.sh' --run > '$LOG' 2>&1" >/dev/null 2>&1 \
      && echo "✓ البناء بدأ (٢٠–٤٠ دقيقة). شيّك: bash $APP/live-server/build-ios.sh --status" || { echo "✗ ما بدأ"; exit 1; }
    exit 0;;
esac
die() { echo "✗ $*"; exit 1; }
cd "$APP" || die "ما لقيت $APP"
# تعديلات محلية على ملفات البناء (سبب مرجّح لمشكلة 1.1.6): ننسخها ونرجع لنسخة GitHub
if ! git diff --quiet HEAD -- app.json app.config.js eas.json package.json package-lock.json; then
  mkdir -p "$BK"; git diff HEAD -- app.json app.config.js eas.json package.json package-lock.json > "$BK/ios-local-$(date +%m%d-%H%M).diff"
  git checkout HEAD -- app.json app.config.js eas.json package.json package-lock.json; echo "▶ كان فيه تعديل محلي — انحفظ في $BK"
fi
git pull -q --ff-only origin main || die "السحب من GitHub فشل"
echo "▶ $(git log --oneline -1 | cut -c1-70)"
npm ci --no-audit --no-fund >/dev/null 2>&1 || die "npm ci فشل"
echo "▶ البناء في EAS…"
OUT="$(mktemp)"; IPA="$(mktemp)"; trap 'rm -f "$OUT" "$IPA"' EXIT
$EAS build -p ios --profile ios-store --non-interactive --wait --json >"$OUT" || { tail -20 "$OUT"; die "البناء فشل — السبب فوق في $LOG"; }
read -r ID URL VER NUM < <(python3 -I - "$OUT" <<'PY'
import json, sys
s = open(sys.argv[1], encoding="utf8").read()
b = json.loads(s[s.index("["):])[0]
a = b.get("artifacts") or {}
print(b["id"], a.get("applicationArchiveUrl") or a.get("buildUrl") or "-", b.get("appVersion") or "?", b.get("appBuildVersion") or "?")
PY
) || true
[[ "${ID:-}" =~ ^[0-9a-f-]{36}$ && "${URL:-}" == https://* ]] || die "ما قدرت أقرا رقم البناء أو رابطه"
curl -fsSL -o "$IPA" "$URL" || die "ما نزل ملف البناء $ID — ما رفعناه لآبل"
GOT="$(python3 -I - "$IPA" <<'PY'
import plistlib, re, sys, zipfile
z = zipfile.ZipFile(sys.argv[1])
n = [x for x in z.namelist() if re.fullmatch(r"Payload/[^/]+\.app/Expo\.plist", x)]
print(plistlib.loads(z.read(n[0])).get("EXUpdatesURL", "") if n else "")
PY
)"
[ "$GOT" = "$WANT" ] || die "رابط التحديثات في البناء «${GOT:-فاضي}» مو الرسيفر — ما رفعناه لآبل (البناء $ID)"
echo "✅ التحديثات من الرسيفر · النسخة $VER ($NUM)"
$EAS submit -p ios --profile ios-store --id "$ID" --non-interactive || die "الرفع لآبل فشل — البناء سليم ($ID)"
echo "✅ انرفع لـ App Store Connect: $VER ($NUM)"
