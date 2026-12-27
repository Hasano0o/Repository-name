#!/bin/bash
# Bandly Intelligence — لوحة التحليل في بوت الإدارة. على الرسيفر:
#   bash intelligence.sh         ← تركيب/تحديث (نسخة احتياطية + يرجع لحاله لو فشل)
#   bash intelligence.sh --off   ← التراجع: يشيل اللوحة، والتقرير اليومي و/stats يكملون
set -e
D=${D:-/root/bandly-live}; N=${N:-/root/netguide}; BK=${BK:-/root/bandly-backups}
SRC=$(cd "$(dirname "$0")" && pwd)
PY=$N/venv/bin/python; LPY=$D/venv/bin/python; [ -x "$LPY" ] || LPY=$PY
B=$BK/intel-$(date +%y%m%d-%H%M%S); mkdir -p "$B"
for f in stats prosubs insights; do [ ! -f $D/$f.py ] || cp -p $D/$f.py "$B/"; done
for f in bot intel; do [ ! -f $N/$f.py ] || cp -p $N/$f.py "$B/"; done

block() { "$PY" - "$N/bot.py" "$1" <<'PY'
import re, sys
p, mode = sys.argv[1:]
s = open(p, encoding="utf-8").read()
s2 = re.sub(r"^[ \t]*# >>> intel\n.*?# <<< intel\n", "", s, flags=re.M | re.S)
if mode == "on":
    m = re.findall(r"^[ \t]*hub\.register\(.*\)[ \t]*(?:#.*)?$", s2, flags=re.M)
    if len(m) != 1:
        sys.exit(f"✗ توقعت سطر hub.register واحد في bot.py ولقيت {len(m)}")
    i = re.match(r"[ \t]*", m[0]).group()
    add = [f"{i}# >>> intel", f"{i}try:", f"{i}    import intel", f"{i}    intel.register(bot, is_owner=is_owner)",
           f"{i}except Exception as _ie:", f"{i}    print('[intel]', _ie, flush=True)", f"{i}# <<< intel"]
    s2 = s2.replace(m[0] + "\n", m[0] + "\n" + "\n".join(add) + "\n", 1)
if s2 != s:
    open(p, "w", encoding="utf-8").write(s2)
PY
}
live() { systemctl restart bandly-live; for i in 1 2 3 4 5 6 7 8 9 10; do sleep 1; systemctl is-active -q bandly-live && probe && return 0; done; return 1; }
probe() { P=$(grep -oE -- '--port [0-9]+' /etc/systemd/system/bandly-live.service 2>/dev/null | grep -oE '[0-9]+' || true)
  curl -s -m 60 -o /dev/null -w '%{http_code}' -H "x-hub-secret: $(cat $D/data/hub_secret)" "http://127.0.0.1:${P:-8098}/live-api/stats/insights?p=${1:-home}" | grep -q "${2:-200}"; }
back() { echo "✗ $1 — أرجّع القديم"; for f in stats prosubs insights; do if [ -f "$B/$f.py" ]; then cp -p "$B/$f.py" $D/; else rm -f $D/$f.py; fi; done
  cp -p "$B/bot.py" $N/; if [ -f "$B/intel.py" ]; then cp -p "$B/intel.py" $N/; else rm -f $N/intel.py; fi; systemctl restart bandly-live; [ -z "$BOT" ] || systemctl restart netguide; exit 1; }

if [ "$1" = --off ]; then
  block off; rm -f $N/intel.py $D/insights.py; systemctl restart bandly-live netguide; sleep 4
  systemctl is-active -q netguide && systemctl is-active -q bandly-live && echo "✓ انشالت اللوحة — /stats والتقرير اليومي باقيين (النسخة: $B)"; exit
fi

BOT=
cp "$SRC"/{insights,stats,prosubs}.py $D/
"$LPY" -m py_compile $D/insights.py $D/stats.py $D/prosubs.py || back "خطأ في ملفات السيرفر"
live || back "لوحة السيرفر ما ردّت"
echo "✓ التحليل شغال على السيرفر"
# البوت ينعاد تشغيله بس لو تغيّر فيه شي (تليجرام يحظر الإعادة المتكررة)
cp "$SRC/../miniapp/netguide_intel.py" $N/intel.py
block on || back "ما قدرت أربط البوت"
"$PY" -m py_compile $N/bot.py $N/intel.py || back "خطأ في ملفات البوت"
if cmp -s $N/bot.py "$B/bot.py" && cmp -s $N/intel.py "$B/intel.py"; then echo "✓ البوت ما تغيّر — بدون إعادة تشغيل"
else BOT=1; systemctl restart netguide; sleep 6; systemctl is-active -q netguide || back "البوت ما اشتغل"; echo "✓ البوت شغال"; fi
echo "✅ أرسل /dashboard للبوت  (التراجع: bash $SRC/intelligence.sh --off)"
