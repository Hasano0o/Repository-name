#!/bin/bash
# فوترة الإعلان المميز (StreamPay) — على الرسيفر:
#   bash adbilling.sh          ← تركيب/تحديث، ويسألك عن سر الـ webhook أول مرة
#   bash adbilling.sh --list   ← آخر الطلبات والحالة
#   bash adbilling.sh --until 2027-01-31  ← آخر يوم لعرض الـ٩٩ (بعده ٤٩٩) · --until off = مفتوح
#   bash adbilling.sh --house [now]  ← بنر «أعلن هنا»: يطلع لما يفضى المكان · now = الحين بدل الإعلان المجاني الظاهر
#   bash adbilling.sh --house off    ← يطفيه
#   bash adbilling.sh --off    ← يوقف الطلبات الجديدة (المدفوع يكمل مدته) · --on يرجّعها
#   bash adbilling.sh --undo   ← يرجّع ملفات ما قبل التركيب
# ما ينسخ app.py فوق الحي: يدمج تعديل الإعلان بس، لأن الحي فيه تعديلات مو في المستودع.
set -e
R=${BANDLY_ROOT:-/root}; D=$R/bandly-live; W=${BANDLY_WEB:-/var/www/has-host.com/bandly-app}/index.html
P=${BANDLY_PROMO:-/var/www/bandly-site/promo}; N=$R/netguide
BK=$R/bandly-backups; ENVF=$R/mandoubbot/.env; HOST=${BANDLY_HOST:-https://has-host.com}; URL=$HOST/live-api/ads/hook
SRC=$(cd "$(dirname "$0")" && pwd); BASE=30cea37; PY=$D/venv/bin/python
restart() { systemctl restart bandly-live; for i in $(seq 15); do sleep 1; curl -fsS "$HOST/live-api/health" >/dev/null 2>&1 && return 0; done; return 1; }
restore() { cp -p "$1/app.py" $D/app.py; cp -p "$1/index.html" "$W"; if [ -f "$1/adbilling.py" ]; then cp -p "$1/adbilling.py" $D/; fi; }
hubrestore() { [ ! -f "$1/hub.py" ] || { cp -p "$1/hub.py" $N/hub.py; systemctl restart netguide; }; }
case "$1" in
  --list) cd $D && exec $PY adbilling.py;;
  --house)
    curl -fsS -o /dev/null "${BANDLY_PROMO_URL:-https://bandly.store/promo/}" || { echo "✗ الصفحة ما فتحت — ركّب أول: bash adbilling.sh"; exit 1; }
    cd $D; case "$2" in off) exec $PY adbilling.py --house-off;; *) exec $PY adbilling.py --house $2;; esac;;
  --off) touch $D/data/ads_off; echo "✓ وقفت الطلبات الجديدة (المدفوع يكمل مدته)"; exit;;
  --on) rm -f $D/data/ads_off; echo "✓ رجعت"; exit;;
  --until)
    if [ "$2" = off ]; then rm -f $D/data/ads_offer_until; echo "✓ العرض مفتوح"; exit; fi
    [ "$(date -d "$2" +%F 2>/dev/null)" = "$2" ] || { echo "✗ اكتب التاريخ كذا: 2027-01-31"; exit 1; }
    echo "$2" > $D/data/ads_offer_until; echo "✓ العرض ينتهي نهاية يوم $2"; exit;;
  --undo)
    B=$(ls -d $BK/adbilling-* 2>/dev/null | head -1); [ -n "$B" ] || { echo "✗ ما فيه نسخة"; exit 1; }
    # أي تعديل ثاني صار بعد التركيب يضيع — نحفظ الحالي قبل
    mkdir -p $BK/before-undo; cp -p $D/app.py "$W" $BK/before-undo/
    (cd $D && $PY adbilling.py --house-off) || true
    restore "$B"; H=$(ls $BK/adbilling-*/hub.py 2>/dev/null | head -1); [ -z "$H" ] || hubrestore "$(dirname "$H")"; rm -rf "$P" $D/data/adbase; restart && echo "✓ رجع اللي قبل الفوترة ($B) — البيانات باقية"; exit;;
esac

[ -x "$PY" ] || { echo "✗ ما لقيت $PY"; exit 1; }
T=$(mktemp -d); trap 'rm -rf $T' EXIT
# الأصل اللي ندمج عليه = آخر نسخة ركّبناها (محفوظة)، وإلا حسب علامة الفوترة في الملف الحي
SB=$D/data/adbase
base() { if [ -s "$SB/$1" ]; then cat "$SB/$1"; elif grep -q "$4" "$3"; then git -C "$SRC" show 650b7b8:"$2"; else git -C "$SRC" show $BASE:"$2"; fi; }
base app.py live-server/app.py $D/app.py 'adbilling.router' > $T/base.py; base index.html miniapp/index.html "$W" 'adPrice' > $T/base.html
cp $D/app.py $T/app.py; cp "$W" $T/index.html
git merge-file -q $T/app.py $T/base.py "$SRC/app.py" || { echo "✗ app.py الحي يتعارض مع التعديل — ما غيّرت شي. ارجع لـ Claude"; exit 1; }
git merge-file -q $T/index.html $T/base.html "$SRC/../miniapp/index.html" || { echo "✗ التطبيق المصغر يتعارض — ما غيّرت شي. ارجع لـ Claude"; exit 1; }
cp "$SRC/adbilling.py" $T/; $PY -m py_compile $T/app.py $T/adbilling.py

umask 077
if [ ! -s $D/data/streampay_key ]; then
  K=$(sed -n 's/^STREAMPAY_X_API_KEY *= *//p' "$ENVF" | tail -1 | tr -d "\"' \r"); [ -n "$K" ] || { echo "✗ ما لقيت مفتاح StreamPay في mandoubbot/.env — ما غيّرت شي"; exit 1; }
  printf %s "$K" > $D/data/streampay_key
fi
B=$BK/adbilling-$(date +%y%m%d-%H%M%S); mkdir -p "$B"; cp -p $D/app.py "$B/"; cp -p "$W" "$B/index.html"; [ ! -f $D/adbilling.py ] || cp -p $D/adbilling.py "$B/"
cp $T/adbilling.py $D/; cat $T/app.py > $D/app.py; cat $T/index.html > "$W"
chmod 644 "$W"
# صفحة bandly.store/promo/ والبنر
(umask 022; mkdir -p "$P"; cp "$SRC"/../site/promo/{index.html,banner-offer.jpg,banner-month.jpg} "$P/"); chmod 755 "$P"; chmod 644 "$P"/*
# زر «اطلب إعلانك» من الصفحة يفتح النموذج مباشرة (تعارض = نتركه، والقائمة العادية فيها نفس الزر)
if [ -f $N/hub.py ]; then
  cp $N/hub.py $T/hub.py; base hub.py miniapp/netguide_hub.py $N/hub.py '"ad": (' > $T/base_hub.py
  if git merge-file -q $T/hub.py $T/base_hub.py "$SRC/../miniapp/netguide_hub.py" && $PY -m py_compile $T/hub.py; then
    if ! cmp -s $T/hub.py $N/hub.py; then
      cp -p $N/hub.py "$B/"; cat $T/hub.py > $N/hub.py; systemctl restart netguide; sleep 4
      if systemctl is-active -q netguide; then echo "✓ البوت"; else hubrestore "$B"; echo "⚠ رجّعت ملف البوت القديم — الباقي مركّب"; fi
    fi
  else echo "⚠ ملف البوت مختلف — تركته مثل ما هو"; fi
fi
(cd $D && $PY adbilling.py --products) || echo "⚠ منتجات StreamPay ما انشأت — الفوترة تبقى طافية. أعد الأمر بعد شوي"

if [ ! -s $D/data/ads_hook_secret ] && [ -t 0 ]; then
  echo; echo "افتح app.streampay.sa/settings/webhooks وأضف webhook جديد (لا تلمس القديم حق يوصّلك):"
  echo "  الرابط:  $URL"
  echo "  الأحداث: PAYMENT_SUCCEEDED · PAYMENT_MARKED_AS_PAID · PAYMENT_REFUNDED · PAYMENT_PARTIALLY_REFUNDED"
  echo; read -rsp "الصق الـ secret حقه هنا واضغط Enter (ما يظهر على الشاشة · فاضي = بعدين): " S || true; echo
  S=$(printf %s "$S" | tr -d '[:space:]'); [ -z "$S" ] || printf %s "$S" > $D/data/ads_hook_secret
fi
OK=0
if restart; then
  C=$(curl -s -o /dev/null -w '%{http_code}' -X POST -d '{}' "$URL" || true)
  if [ -s $D/data/ads_hook_secret ]; then [ "$C" = 403 ] && OK=1; else [ "$C" = 503 ] && OK=1; fi
fi
if [ $OK = 1 ]; then
  mkdir -p $SB; cp "$SRC/app.py" $SB/app.py; cp "$SRC/../miniapp/index.html" $SB/index.html
  if [ -f $N/hub.py ] && grep -q '"ad": (' $N/hub.py; then cp "$SRC/../miniapp/netguide_hub.py" $SB/hub.py; fi
  echo "✓ الخدمة سليمة"; (cd $D && $PY adbilling.py | tail -1)
else echo "✗ ما اشتغل (الرد: ${C:-ما فيه}) — أرجّع النسخة القديمة"; restore "$B"; rm -rf "$B"; restart || true; exit 1; fi
