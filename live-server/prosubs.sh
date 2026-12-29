#!/bin/bash
# تنبيهات اشتراكات Bandly Pro للبوت (RevenueCat Webhook) — على الرسيفر:
#   bash prosubs.sh            ← تركيب/تحديث + يطبع الرابط والسر
#   bash prosubs.sh --secret   ← يطبع السر مرة ثانية
#   bash prosubs.sh --list     ← المشتركين الحين: آيفون وأندرويد (قراءة بس)
#   bash prosubs.sh --off      ← يوقف الاستقبال (التراجع)
set -e
D=/root/bandly-live; S=$D/data/rc_hook_secret; SRC=$(cd "$(dirname "$0")" && pwd)
URL=https://has-host.com/live-api/pro/hook
case "$1" in
  --list)
    PY=$(systemctl show -p ExecStart --value bandly-live | grep -oE '/[^ ;]*/bin/' | head -1)python3; [ -x "$PY" ] || PY=python3
    BANDLY_DATA=$D/data exec "$PY" "$SRC/prosubs.py" --list;;
  --secret) cat "$S"; exit 0;;
  --off) rm -f "$S"; echo "✓ وقفت تنبيهات الاشتراكات (احذف الـ Webhook من RevenueCat بعد)"; exit 0;;
esac
B=/root/bandly-backups/prosubs-$(date +%y%m%d-%H%M%S); mkdir -p "$B"; cp -p $D/*.py "$B/"
cp "$SRC"/{app,community,stats,esim_report,labfix,towerloc,towerdb,reportstore,techprofile,prosubs,adbilling,insights,prolink}.py $D/
[ -s "$S" ] || (umask 077; python3 -c "import secrets;print('Bearer '+secrets.token_urlsafe(32))" > "$S")
systemctl restart bandly-live
for i in 1 2 3 4 5 6 7 8 9 10; do sleep 1; curl -fsS https://has-host.com/live-api/health >/dev/null 2>&1 && break; done
code() { curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d '{}' "$@" "$URL"; }
A=$(code || true); R=$(code -H "Authorization: $(cat "$S")" || true)
if [ "$A" = 403 ] && [ "$R" = 400 ]; then
  echo "✓ شغال"; echo; echo "الرابط: $URL"; echo "Authorization (سر — لا ترسله لأحد):"; cat "$S"
else
  echo "✗ ما اشتغل (بدون سر=$A · بالسر=$R) — أرجّع النسخة القديمة"
  cp -p "$B"/*.py $D/; systemctl restart bandly-live; exit 1
fi
