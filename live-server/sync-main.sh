#!/usr/bin/env bash
# السيرفر عليه commits مو في GitHub فيفشل السحب («Diverging branches») — نحفظ نسخة ونركّب تعديلاته فوق آخر GitHub.
# ما يحذف شي: لو تعارضت يرجع كل شي مثل ما كان. التراجع: الأمر اللي يطلع بالآخر.
set -uo pipefail
cd "${BANDLY_APP:-/root/router-manager/mobile}" || exit 1
[ "$(git rev-parse --abbrev-ref HEAD)" = main ] || { echo "✗ السيرفر مو على فرع main — ما لمست شي"; exit 1; }
git fetch -q origin main || { echo "✗ ما قدرت أوصل GitHub — ما تغيّر شي"; exit 1; }
if git merge-base --is-ancestor origin/main HEAD; then echo "✅ السيرفر فيه آخر كود أصلاً"; exit 0; fi
B="server-backup-$(date +%m%d-%H%M%S)"; git branch "$B"
echo "تعديلات على السيرفر مو في GitHub:"; git --no-pager log --format='  %h %ad %s' --date=format:'%m-%d %H:%M' origin/main..HEAD | cut -c1-110
# --github: نسخة GitHub كما هي (تعديلات السيرفر تبقى في فرع النسخة). --keep يوقف لو فيه ملف معدّل غير محفوظ بيضيع
if [ "${1:-}" = "--github" ]; then
  git reset -q --keep origin/main || { echo "✗ فيه ملفات معدّلة على السيرفر — ما تغيّر شي:"; git status --short --untracked-files=no; exit 1; }
  echo "✅ صار فيه آخر كود: $(git log -1 --format='%h %s' | cut -c1-70)"; echo "   التراجع: cd $PWD && git reset --keep $B"; exit 0
fi
if git -c user.name=Hasano0o -c user.email=sham3a.com3@gmail.com rebase -q --autostash origin/main >/tmp/bandly-sync.log 2>&1; then
  if [ -n "$(git diff --name-only --diff-filter=U)" ]; then echo "⚠ تعديلات غير محفوظة تعارضت — أرسل هذا للمبرمج"; git diff --name-only --diff-filter=U; exit 1; fi
  echo "✅ صار فيه آخر كود: $(git log -1 --format='%h %s' origin/main | cut -c1-70)"
  echo "   التراجع: cd $PWD && git reset --keep $B"
else
  git diff --name-only --diff-filter=U | sed 's/^/  تعارض: /'
  git rebase --abort 2>/dev/null; echo "✗ تعارض — رجّعت كل شي مثل ما كان. أرسل هذا الناتج."; exit 1
fi
