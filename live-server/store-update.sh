#!/bin/bash
# «فيه تحديث في المتجر» (٦ ديسمبر) — يكتب https://has-host.com/dl/bandly-store.json اللي يقرأه التطبيق أول ما ينفتح.
# شغّله بس بعد ما المتجر يوافق وينزل البناء للكل (وإلا العضو يروح للمتجر وما يلقى تحديث).
#
#   bash store-update.sh android 17                 ← أندرويد: بناء 17 في بلاي (اللي أقل يطلع لهم «حدّث»)
#   bash store-update.sh ios 14                     ← آيفون: البناء 14 في App Store
#   bash store-update.sh android 17 --force 15      ← إجباري لأقل من 15 (بدون «بعدين»)
#   bash store-update.sh --title "ويدجت جديد" --body "…" --note "سطر" --note "سطر"
#   bash store-update.sh --show · --off (يوقف النافذة للكل) · --on
set -e
F=/var/www/has-host.com/dl/bandly-store.json
[ "$1" = "--show" ] && { cat "$F" 2>/dev/null || echo "ما فيه ملف — النافذة طافية"; exit 0; }
python3 - "$F" "$@" <<'PY'
import json, sys, os
f, args = sys.argv[1], sys.argv[2:]
try: c = json.load(open(f))
except Exception: c = {}
notes = None
i = 0
while i < len(args):
    a = args[i]
    if a in ("android", "ios"):
        c.setdefault(a, {})["latest"] = int(args[i + 1]); i += 2
        if i < len(args) and args[i] == "--force":
            c[a]["min"] = int(args[i + 1]); i += 2
        continue
    if a == "--title": c["title"] = args[i + 1]; i += 2; continue
    if a == "--body": c["body"] = args[i + 1]; i += 2; continue
    if a == "--note":
        notes = (notes or []) + [args[i + 1]]; i += 2; continue
    if a == "--off": c["on"] = False; i += 1; continue
    if a == "--on": c["on"] = True; i += 1; continue
    sys.exit(f"✗ ما فهمت: {a}")
if notes is not None: c["notes"] = notes
tmp = f + ".tmp"
json.dump(c, open(tmp, "w"), ensure_ascii=False, indent=1)
os.replace(tmp, f)
os.chmod(f, 0o644)
print("✓ bandly-store.json:")
print(json.dumps(c, ensure_ascii=False, indent=1))
PY
