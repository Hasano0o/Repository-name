#!/bin/bash
# يركّب «دليل الإشارة» + llms.txt في موقع bandly.store (/var/www/bandly-site) — ما يلمس صفحات الموقع الموجودة إلا:
#  • robots.txt: يضيف سطر Sitemap (نسخة احتياطية قبل)
#  • index.html: يضيف رابط «دليل الإشارة» قبل </body> مرة وحدة (نسخة احتياطية قبل)
# التراجع: bash site/install.sh --undo
set -e
SITE=/var/www/bandly-site
DIR="$(cd "$(dirname "$0")" && pwd)"
BK=/root/bandly-backups/site-guide
MARK='<!-- bandly-guide-link -->'
[ -d "$SITE" ] || { echo "✗ ما لقيت $SITE"; exit 1; }

if [ "$1" = "--undo" ]; then
  rm -rf "$SITE/guide" "$SITE/llms.txt" "$SITE/sitemap-guide.xml"
  [ -f "$BK/index.html" ] && cp -f "$BK/index.html" "$SITE/index.html"
  if [ -f "$BK/robots.txt" ]; then cp -f "$BK/robots.txt" "$SITE/robots.txt"; elif [ -f "$BK/robots.none" ]; then rm -f "$SITE/robots.txt"; fi
  echo "✓ رجع الموقع مثل قبل"; exit 0
fi

python3 "$DIR/build.py" >/dev/null
mkdir -p "$BK"
[ -f "$BK/index.html" ] || cp -f "$SITE/index.html" "$BK/index.html" 2>/dev/null || true
if [ ! -f "$BK/robots.txt" ] && [ ! -f "$BK/robots.none" ]; then
  if [ -f "$SITE/robots.txt" ]; then cp -f "$SITE/robots.txt" "$BK/robots.txt"; else touch "$BK/robots.none"; fi
fi

rm -rf "$SITE/guide"; cp -r "$DIR/out/guide" "$SITE/guide"
cp -f "$DIR/out/llms.txt" "$DIR/out/sitemap-guide.xml" "$SITE/"
[ -f "$SITE/robots.txt" ] || printf 'User-agent: *\nAllow: /\n' > "$SITE/robots.txt"
grep -q 'sitemap-guide.xml' "$SITE/robots.txt" || printf '\nSitemap: https://bandly.store/sitemap-guide.xml\n' >> "$SITE/robots.txt"
if [ -f "$SITE/index.html" ] && ! grep -q "$MARK" "$SITE/index.html"; then
  python3 - "$SITE/index.html" "$MARK" << 'PY'
import sys
p, mark = sys.argv[1], sys.argv[2]
s = open(p, encoding='utf-8').read()
link = f'{mark}<p style="text-align:center;margin:18px 0;font-size:15px"><a href="/guide/" style="color:#2f6bff;font-weight:800;text-decoration:none">📶 دليل إشارة راوتر 4G و5G — Signal guide</a></p>\n'
i = s.rfind('</body>')
if i < 0: sys.exit('no </body>')
open(p, 'w', encoding='utf-8').write(s[:i] + link + s[i:])
PY
fi
chown -R www-data:www-data "$SITE/guide" "$SITE/llms.txt" "$SITE/sitemap-guide.xml" 2>/dev/null || true
for u in guide/ guide/band-lock.html llms.txt robots.txt; do
  printf '%s → ' "$u"; curl -s -o /dev/null -w '%{http_code}\n' "https://bandly.store/$u" || echo "?"
done
echo "✓ الدليل انركّب — التراجع: bash $DIR/install.sh --undo"
