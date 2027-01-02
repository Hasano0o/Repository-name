#!/usr/bin/env bash
# تركيب سيرفر التحديثات الخاص (مرة وحدة، آمن للتكرار) — ١٢ ديسمبر.
#   bash /root/router-manager/mobile/live-server/ota-install.sh
# يسوي:
#   ١. /etc/nginx/conf.d/bandly-ota-map.conf  ← يحوّل ترويسات الجوال (المنصة + runtime) لاسم ملف آمن
#   ٢. قاعدة /ota/ داخل إعداد has-host.com (نسخة احتياطية + nginx -t، ولو فشل يرجّع كل شي)
#   ٣. سطر في آخر /root/bandly-update.sh ينشر على سيرفرنا بعد Expo (نسخة احتياطية)
#   ٤. أول نشر — عشان البناء الجديد يلقى تحديث من أول يوم
#   bash ota-install.sh --nginx   ← قاعدة nginx بس (١ و٢) بدون نشر — ota-publish.sh يشغّلها لحاله لو القاعدة قديمة
# التراجع الكامل:  bash /root/router-manager/mobile/live-server/ota-install.sh --uninstall
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
WEB=/var/www/has-host.com
OUT=$WEB/ota
MAP=/etc/nginx/conf.d/bandly-ota-map.conf
UPD=/root/bandly-update.sh
MARK="# bandly-ota"
ok(){ echo "  ✓ $*"; }
die(){ echo "  ✗ $*"; exit 1; }

CONF=$(grep -lE "server_name[^;]*[[:space:]]has-host\.com([[:space:];]|$)" /etc/nginx/sites-enabled/* 2>/dev/null | head -1)
CONF=$(readlink -f "$CONF" 2>/dev/null || echo "$CONF")

if [ "${1:-}" = "--uninstall" ]; then
  [ -n "$CONF" ] && python3 - "$CONF" <<'PY'
import re, sys
p = sys.argv[1]; s = open(p).read()
s2 = re.sub(r"\n?[ \t]*# bandly-ota-begin.*?# bandly-ota-end[ \t]*\n?", "\n", s, flags=re.S)
open(p, "w").write(s2)
PY
  rm -f "$MAP"
  [ -f "$UPD" ] && sed -i "/$MARK/d" "$UPD"
  nginx -t >/dev/null 2>&1 && systemctl reload nginx && ok "انشال (الملفات في $OUT باقية — احذفها لو تبي)"
  exit 0
fi

[ -n "$CONF" ] || die "ما لقيت إعداد nginx حق has-host.com"
mkdir -p "$OUT"
TS=$(date +%m%d-%H%M)
BK=/root/bandly-backups/nginx-has-host-$TS.conf
MAP_BK=/root/bandly-backups/bandly-ota-map-$TS.conf
# رجوع لما كان قبل: إعداد الموقع + ملف الـ map (لازم الاثنين سوا)
restore(){ cp "$BK" "$CONF"; if [ -f "$MAP_BK" ]; then cp "$MAP_BK" "$MAP"; else rm -f "$MAP"; fi; }
mkdir -p /root/bandly-backups && cp "$CONF" "$BK" && ok "نسخة احتياطية: $BK"

[ -f "$MAP" ] && cp "$MAP" "$MAP_BK" || rm -f "$MAP_BK"
cat >"$MAP" <<'NG'
# Bandly OTA — ترويسات expo-updates ← اسم ملف (قيم معروفة بس، أي شي ثاني = none)
map $http_expo_platform $bandly_ota_plat { ios ios; android android; default none; }
map $http_expo_runtime_version $bandly_ota_rt { "~^[0-9]+(\.[0-9]+){0,3}$" $http_expo_runtime_version; default none; }
# إرسال الفرق بس: المعرّف اللي بالجوال + بصمة الملف المطلوب (صيغة محددة بس، أي شي ثاني = none)
map "$http_a_im:$http_expo_current_update_id" $bandly_ota_base { "~^bsdiff:(?<bandly_bid>[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$" $bandly_bid; default none; }
map $uri $bandly_ota_asset { "~^/ota/assets/(?<bandly_ah>[0-9a-f]{64})$" $bandly_ah; default none; }
NG
ok "$MAP"

# النسخة القديمة من القاعدة (v3 بدون فروق · v2 بدون ضغط · قبلها بدون etag off) ← نشيلها ونركّب الجديدة
if grep -q "bandly-ota-begin" "$CONF" && ! grep -q "bandly-ota-begin v4" "$CONF"; then
  python3 - "$CONF" <<'PY'
import re, sys
p = sys.argv[1]; s = open(p).read()
open(p, "w").write(re.sub(r"\n?[ \t]*# bandly-ota-begin.*?# bandly-ota-end[ \t]*\n?", "\n", s, flags=re.S))
PY
  ok "شلت قاعدة /ota/ القديمة"
fi
if ! grep -q "bandly-ota-begin" "$CONF"; then
  python3 - "$CONF" "$OUT" <<'PY'
import sys
p, out = sys.argv[1], sys.argv[2]
s = open(p).read()
block = f"""
    # bandly-ota-begin v4 — سيرفر التحديثات الخاص (ota-install.sh)
    location = /ota/manifest {{
        types {{ }}
        default_type application/expo+json;
        add_header expo-protocol-version 1 always;
        add_header expo-sfv-version 0 always;
        # ٢١ ديسمبر: بدون ETag/Last-Modified — رد 304 يكسر expo-updates بالأندرويد («Failed to check for update»)
        etag off;
        if_modified_since off;
        add_header Last-Modified "" always;
        add_header Cache-Control "no-cache, no-store, must-revalidate" always;
        alias {out}/$bandly_ota_rt/manifest-$bandly_ota_plat.json;
    }}
    location /ota/assets/ {{
        alias {out}/assets/;
        default_type application/octet-stream;
        # ٢٥ ديسمبر: الحزمة ١٤ ميقا كانت تنرسل بدون ضغط — النسخة المضغوطة <بصمة>.gz من ota_publish.py (الجوال اللي ما يقبل gzip ياخذ الأصل)
        gzip_static on;
        gzip_vary on;
        # ٢ يناير: الجوال عنده تحديث نعرفه وله فرق جاهز ← نرسل الفرق (١٫٥ ميقا) بدل الحزمة (٧)
        if (-f {out}/patches/$bandly_ota_asset/$bandly_ota_base) {{ rewrite ^ /ota/patches/$bandly_ota_asset/$bandly_ota_base last; }}
        add_header Cache-Control "public, max-age=31536000, immutable" always;
    }}
    location /ota/patches/ {{
        internal;
        alias {out}/patches/;
        types {{ }}
        default_type application/octet-stream;
        gzip off;
        add_header im bsdiff;
        add_header expo-base-update-id $bandly_ota_base;
        add_header Cache-Control "no-store";
        access_log /var/log/nginx/bandly-ota-patch.log;
    }}
    location /ota/ {{ return 404; }}
    # bandly-ota-end
"""
# داخل server{} اللي فيه has-host.com و listen 443 — قبل أول location
import re
servers = [m for m in re.finditer(r"server\s*\{", s)]
idx = None
for m in servers:
    seg = s[m.end(): m.end() + 4000]
    if re.search(r"server_name[^;]*\shas-host\.com[\s;]", seg) and "443" in seg.split("server {")[0]:
        loc = s.find("location", m.end())
        idx = loc if loc != -1 else m.end()
        break
if idx is None:
    sys.exit("no-443-server")
s = s[:idx] + block.lstrip("\n") + "\n    " + s[idx:]
open(p, "w").write(s)
PY
  [ $? -eq 0 ] || { restore; die "ما لقيت server 443 حق has-host.com — ما تغيّر شي"; }
fi
if nginx -t >/dev/null 2>&1; then
  systemctl reload nginx && ok "nginx: /ota/ شغّال"
else
  nginx -t 2>&1 | tail -3
  restore; nginx -t >/dev/null 2>&1 && systemctl reload nginx
  die "nginx رفض الإعداد — رجّعت النسخة الاحتياطية، ما تغيّر شي"
fi

[ "${1:-}" = "--nginx" ] && exit 0

# ١٢ ديسمبر: السطر كان ينضاف بآخر bandly-update.sh — والسكربت يطلع (exit) قبل آخره، فما كان ينشر أبداً.
# الحين: trap EXIT بعد سطر #! — ينشر لما bandly-update يخلص مهما طلع (حتى لو Expo فشل). إعادة التركيب تصلّح القديم.
if [ -f "$UPD" ] && ! grep -q "bandly-ota-trap" "$UPD"; then
  mkdir -p /root/bandly-backups && cp "$UPD" "/root/bandly-backups/bandly-update-$TS.sh"
  python3 - "$UPD" "$HERE" "$MARK" <<'PY'
import sys
p, here, mark = sys.argv[1:4]
lines = [l for l in open(p).read().split("\n") if mark not in l]
hook = [
    f'BANDLY_OTA_MSG="${{1:-تحديث}}" {mark}',
    f"trap 'bash {here}/ota-publish.sh \"$BANDLY_OTA_MSG\" || echo \"  ⚠ OTA سيرفرنا فشل — Expo ما تأثر\"' EXIT {mark} bandly-ota-trap",
]
at = 1 if lines and lines[0].startswith("#!") else 0
open(p, "w").write("\n".join(lines[:at] + hook + lines[at:]))
PY
  bash -n "$UPD" || { cp "/root/bandly-backups/bandly-update-$TS.sh" "$UPD"; die "bandly-update.sh انكسر — رجّعته كما كان"; }
  grep -qE "^[^#]*trap .*EXIT" <(grep -v "$MARK" "$UPD") && echo "  ⚠ bandly-update.sh فيه trap EXIT خاص فيه — شيك إنه ما يلغي حقنا"
  ok "bandly-update.sh صار ينشر على سيرفرنا لما يخلص (نسخة: /root/bandly-backups/bandly-update-$TS.sh)"
fi

echo "🚀 أول نشر…"
bash "$HERE/ota-publish.sh" "أول نشر على سيرفرنا" || die "النشر الأول فشل — شوف السطور فوق"

CODE=$(curl -s -o /tmp/ota-check.json -w "%{http_code}" -H "expo-platform: android" -H "expo-runtime-version: 1.0.0" -H "expo-protocol-version: 1" https://has-host.com/ota/manifest)
if [ "$CODE" = "200" ] && python3 -c "import json;m=json.load(open('/tmp/ota-check.json'));assert m['launchAsset']['url']" 2>/dev/null; then
  URL=$(python3 -c "import json;print(json.load(open('/tmp/ota-check.json'))['launchAsset']['url'])")
  C2=$(curl -s -o /dev/null -w "%{http_code}" "$URL")
  [ "$C2" = "200" ] && ok "المانيفست 200 والحزمة 200" || die "المانيفست شغّال بس الحزمة ردت $C2"
  # الضغط: الحجم المرسل + بصمة الملف بعد الفك لازم تساوي اسمه
  Z=$(curl -s --compressed -o /tmp/ota-bundle -w "%{size_download}" "$URL"); S=$(stat -c %s /tmp/ota-bundle)
  [ "$(sha256sum /tmp/ota-bundle | cut -d' ' -f1)" = "${URL##*/}" ] || { rm -f /tmp/ota-bundle; die "الحزمة المضغوطة ما طابقت بصمتها"; }
  rm -f /tmp/ota-bundle
  [ "$Z" -lt "$S" ] && ok "الضغط شغّال: $((S/1048576)) ميقا ← $((Z/1048576)) ميقا" || echo "  ⚠ الضغط ما اشتغل — التحديثات شغّالة مثل قبل"
else
  die "المانيفست رد $CODE"
fi
