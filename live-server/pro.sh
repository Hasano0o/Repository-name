#!/bin/bash
# Bandly Pro (١٣ ديسمبر ٢٠٢٦) — يكتب https://has-host.com/dl/bandly-pro.json اللي يقرأه التطبيق (كل ٦ ساعات).
# ما فيه ملف / --off ← كل المزايا مجانية للكل (هذا التراجع — بدون تحديث للتطبيق).
#
#   bash pro.sh --show
#   bash pro.sh --keys appl_XXXX goog_XXXX          ← مفاتيح RevenueCat العامة (Public SDK keys)
#   bash pro.sh --launch "2026-12-20T00:00:00+03:00" ← بداية الاشتراكات (اللي ثبّت قبلها ياخذ الهدية)
#   bash pro.sh --gift 14                            ← أيام هدية الأعضاء الحاليين
#   bash pro.sh --on   ·   bash pro.sh --off
set -e
F=/var/www/has-host.com/dl/bandly-pro.json
[ "$1" = "--show" ] && { cat "$F" 2>/dev/null || echo "ما فيه ملف — الاشتراكات طافية (كل شي مجاني)"; exit 0; }
python3 - "$F" "$@" <<'PY'
import json, sys, os, re
f, args = sys.argv[1], sys.argv[2:]
try: c = json.load(open(f))
except Exception: c = {"on": False, "giftDays": 14}
i = 0
while i < len(args):
    a = args[i]
    if a == "--keys":
        ios, andr = args[i + 1], args[i + 2]
        for k, p in ((ios, "appl_"), (andr, "goog_")):
            if not re.fullmatch(p + r"[A-Za-z0-9]{8,}", k): sys.exit(f"✗ المفتاح غلط: {k} (لازم يبدأ بـ {p})")
        c["rc"] = {"ios": ios, "android": andr}; i += 3; continue
    if a == "--launch": c["launchAt"] = args[i + 1]; i += 2; continue
    if a == "--gift": c["giftDays"] = int(args[i + 1]); i += 2; continue
    if a == "--on": c["on"] = True; i += 1; continue
    if a == "--off": c["on"] = False; i += 1; continue
    sys.exit(f"✗ ما فهمت: {a}")
if c.get("on") and (not c.get("rc") or not c.get("launchAt")):
    sys.exit("✗ قبل --on لازم --keys و --launch")
tmp = f + ".tmp"
json.dump(c, open(tmp, "w"), ensure_ascii=False, indent=1)
os.replace(tmp, f)
os.chmod(f, 0o644)
print("✓ bandly-pro.json:")
print(json.dumps(c, ensure_ascii=False, indent=1))
PY
