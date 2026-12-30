#!/bin/bash
# النشر عن بعد (٣٠ ديسمبر ٢٠٢٦، طلب حسن): Claude يكتب الطلب في live-server/deploy.json على GitHub، والرسيفر ينفّذه لحاله.
# بدون كلمة سر ولا فتح منفذ: الرسيفر هو اللي يسأل GitHub كل دقيقتين. الأوامر محصورة في القائمة اللي في do_step بس.
#   bash deploy.sh --install    ← تشغيل (مرة وحدة) — ينفّذ آخر طلب موجود على طول
#   bash deploy.sh --status     ← وش آخر نشر
#   bash deploy.sh --off        ← إيقاف
# النتيجة: رسالة تليجرام للمالك + data/reports/deploy-last.txt (يقراها Claude من الموصّل).
set -uo pipefail
APP="${BANDLY_APP:-/root/router-manager/mobile}"; D="${BANDLY_LIVE:-/root/bandly-live}"; UPD="${BANDLY_UPD:-/root/bandly-update.sh}"
BK="${BANDLY_BK:-/root/bandly-backups}"
LAST="${BANDLY_DEPLOY_LAST:-/root/bandly-deploy.last}"; LOG="${BANDLY_DEPLOY_LOG:-/root/bandly-deploy.log}"; LOCK="${BANDLY_DEPLOY_LOCK:-/tmp/bandly-deploy.lock}"
REP="$D/data/reports/deploy-last.txt"; TAG='# bandly-deploy'

field() { python3 -I -c 'import json,sys
d=json.load(sys.stdin); v=d.get(sys.argv[1],"")
print(" ".join(map(str,v)) if isinstance(v,list) else str(v).replace("\n"," ")[:120])' "$1"; }

report() {  # العنوان ← تليجرام، والتفاصيل ← ملف التقرير
  mkdir -p "$(dirname "$REP")"
  { echo "$1"; echo "الوقت: $(date '+%Y-%m-%d %H:%M')"; echo "الكود: $(git -C "$APP" log -1 --format='%h %s' 2>/dev/null)"; echo '— السجل —'; tail -c 6000 "$LOG"; } >"$REP.tmp" && mv "$REP.tmp" "$REP"
  [ -n "${BANDLY_DEPLOY_NOTG:-}" ] || ( cd "$APP/live-server" && python3 -c 'import sys, pathlib, dump_digest as d; d.DATA = pathlib.Path(sys.argv[2]); sys.exit(0 if d.send(sys.argv[1]) else 1)' "$1" "$D/data" ) >>"$LOG" 2>&1 || echo "⚠ تليجرام ما وصل" >>"$LOG"
}

do_step() {
  case "$1" in
    update)  # تحديث الجوالات: Expo + سيرفرنا. النجاح = سيرفرنا رد بالتحديث الجديد للمنصتين
      local o; o="$(mktemp)"
      timeout 2400 bash "$UPD" "$MSG" </dev/null 2>&1 | tee "$o" >>"$LOG"
      local ok=1; grep -q '✅ ios' "$o" && grep -q '✅ android' "$o" && ok=0
      rm -f "$o"; return $ok;;
    npm) (cd "$APP" && timeout 900 npm ci --no-audit --no-fund </dev/null) >>"$LOG" 2>&1;;   # بعد إضافة مكتبة
    intel) timeout 600 bash "$APP/live-server/intelligence.sh" </dev/null >>"$LOG" 2>&1;;
    *) echo "✗ خطوة مو معروفة: $1" >>"$LOG"; return 1;;
  esac
}

main() {
  case "${1:-}" in
    --install)
      mkdir -p "$BK" && crontab -l >"$BK/crontab-$(date +%y%m%d-%H%M%S).txt" 2>/dev/null
      ( crontab -l 2>/dev/null | grep -v "$TAG"; echo "*/2 * * * * HOME=$HOME PATH=$PATH bash $APP/live-server/deploy.sh >/dev/null 2>&1 $TAG" ) | crontab - || { echo "✗ ما انضاف"; exit 1; }
      echo "✓ النشر عن بعد شغّال (الرسيفر يشيّك كل دقيقتين). الإيقاف: bash $APP/live-server/deploy.sh --off"; exit 0;;
    --off) crontab -l 2>/dev/null | grep -v "$TAG" | crontab -; echo "✓ وقّفته"; exit 0;;
    --status)
      crontab -l 2>/dev/null | grep -q "$TAG" && echo "النشر عن بعد: شغّال" || echo "النشر عن بعد: موقف"
      flock -n "$LOCK" true 2>/dev/null || echo "⏳ فيه نشر شغّال الحين"
      head -3 "$REP" 2>/dev/null || echo "ما فيه نشر للحين"; exit 0;;
    "") ;;
    *) echo "✗ ما فهمت: $1"; exit 1;;
  esac
  exec 9>"$LOCK"; flock -n 9 || exit 0
  cd "$APP" || exit 1
  git fetch -q origin main 2>/dev/null || exit 0
  local J ID STEPS; J="$(git show origin/main:live-server/deploy.json 2>/dev/null)" || exit 0
  ID="$(field id <<<"$J" 2>/dev/null)" || exit 0
  [[ "$ID" =~ ^[0-9-]{4,20}$ ]] || exit 0
  [ "$ID" = "$(cat "$LAST" 2>/dev/null)" ] && exit 0
  # بناء شغّال أو أحد ينشر يدوي ← ننتظر الدورة الجاية
  { pgrep -f 'build-bandly\.sh|build-ios\.sh --run|build-windows\.sh' || pgrep -f "bash $UPD"; } >/dev/null && exit 0
  STEPS="$(field do <<<"$J")"; MSG="$(field msg <<<"$J")"
  echo "$ID" >"$LAST"   # قبل التنفيذ: لو فشل ما يعيد لحاله كل دقيقتين
  echo "▶ $(date '+%d/%m %H:%M') طلب $ID: $STEPS — $MSG" >"$LOG"
  git diff --quiet HEAD -- app.json package-lock.json || git checkout -q HEAD -- app.json package-lock.json
  if ! git pull -q --ff-only origin main >>"$LOG" 2>&1; then report "✗ ما تم التحديث: السحب من GitHub فشل — $MSG"; exit 1; fi
  local s
  for s in $STEPS; do
    echo "▶ $s" >>"$LOG"
    if ! do_step "$s" 9>&-; then report "✗ ما تم التحديث: وقف عند «$s» — $MSG"; exit 1; fi
  done
  report "✅ تم التحديث، جرّب الآن — $MSG"
}
main "$@"; exit
