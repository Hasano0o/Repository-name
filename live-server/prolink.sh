#!/bin/bash
# «اربط جهاز ثاني» (Bandly Pro) — على الرسيفر:
#   bash prolink.sh        ← تركيب/تحديث + فحص
#   bash prolink.sh --off  ← يوقفه (التراجع) — الروابط تبقى محفوظة
#   bash prolink.sh --gift 30 "اسم العضو"  ← كود تفعيل لجهاز واحد · --gift 30x5 "ليبيا" ← نفس الكود لـ ٥ أجهزة (لو فيه جديد يحدّث prolink.py ويعيد تشغيل bandly-live)
#   bash prolink.sh --gifts · --gift-off <الرقم>
set -e
D=/root/bandly-live; SRC=$(cd "$(dirname "$0")" && pwd); URL=https://has-host.com/live-api/pro/link/check
code() { curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d '{}' "$URL" || true; }
wait_up() { for i in 1 2 3 4 5 6 7 8 9 10; do sleep 1; curl -fsS https://has-host.com/live-api/health >/dev/null 2>&1 && return 0; done; return 1; }
if [ "$1" = "--off" ]; then rm -f $D/prolink.py; systemctl restart bandly-live; wait_up; echo "✓ وقف ربط الأجهزة"; exit 0; fi
PY=$(systemctl show -p ExecStart --value bandly-live | grep -oE '/[^ ;]*/bin/' | head -1)python3
[ -x "$PY" ] || PY=python3
case "$1" in --gift|--gifts|--gift-off)
  [ -f $D/prolink.py ] || { echo "✗ ربط الأجهزة مو مركّب — شغّل أول: bash $SRC/prolink.sh"; exit 1; }
  if ! cmp -s "$SRC/prolink.py" $D/prolink.py; then
    B=/root/bandly-backups/prolink-$(date +%y%m%d-%H%M%S); mkdir -p "$B"; cp -p $D/prolink.py "$B/"
    cp "$SRC/prolink.py" $D/; systemctl restart bandly-live; wait_up || true
    A=$(code)
    [ "$A" = 400 ] || { cp -p "$B/prolink.py" $D/; systemctl restart bandly-live; echo "✗ ما اشتغل (رد=$A) — رجّعت القديم"; exit 1; }
  fi
  C=${1#--}; shift; cd $D; exec "$PY" prolink.py "$C" "$@";;
esac
K=$(cd "$SRC" && "$PY" prolink.py || true)
[ "$K" = OK ] || { echo "✗ RevenueCat ما قبل الفحص ($K) — ما غيّرت شي. أرسل هالسطر لـ Claude"; exit 1; }
B=/root/bandly-backups/prolink-$(date +%y%m%d-%H%M%S); mkdir -p "$B"; cp -p $D/*.py "$B/"
HAD=0; [ -f $D/prolink.py ] && HAD=1
cp "$SRC"/{app,community,stats,esim_report,labfix,towerloc,towerdb,reportstore,techprofile,prosubs,adbilling,insights,prolink}.py $D/
systemctl restart bandly-live; wait_up || true
A=$(code)
if [ "$A" = 400 ]; then echo "✓ ربط الأجهزة شغال · RevenueCat يرد"; else
  echo "✗ ما اشتغل (رد=$A) — أرجّع النسخة القديمة"
  cp -p "$B"/*.py $D/; [ $HAD = 1 ] || rm -f $D/prolink.py; systemctl restart bandly-live; exit 1
fi
