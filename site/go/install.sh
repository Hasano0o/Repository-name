#!/bin/bash
# صفحة حملات Bandly Pro ← bandly.store/go/ (مجلد جديد، ما يلمس أي صفحة موجودة)
# التراجع: bash site/go/install.sh --undo
set -e
SITE=${SITE:-/var/www/bandly-site}; DIR="$(cd "$(dirname "$0")" && pwd)"
[ -d "$SITE" ] || { echo "✗ ما لقيت $SITE"; exit 1; }
if [ "$1" = "--undo" ]; then rm -rf "$SITE/go"; echo "✓ انشالت صفحة الحملة"; exit 0; fi
mkdir -p "$SITE/go"; cp -f "$DIR"/{index.html,shot.jpg,icon.png} "$SITE/go/"
chown -R www-data:www-data "$SITE/go" 2>/dev/null || true
printf 'bandly.store/go/ → '; curl -s -o /dev/null -w '%{http_code}\n' https://bandly.store/go/ || echo "?"
grep -q "CODE = ''" "$DIR/index.html" && echo "⚠️ كود عرض الآيفون فاضي: الزر يفتح المتجر بدون كود" || true
