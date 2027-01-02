#!/usr/bin/env python3
"""ota-publish.sh: يرجّع app.json بعد أداة Expo، ويتأكد إن سيرفرنا يرد بالتحديث الجديد (npx و curl وهميين)"""
import json, os, subprocess, tempfile
from pathlib import Path

SH = Path(__file__).with_name("ota-publish.sh")
OURS = "https://has-host.com/ota/manifest"
FAKE_NPX = '''#!/usr/bin/env bash
if [ "$2" = export ]; then
  while [ $# -gt 0 ]; do [ "$1" = --output-dir ] && D="$2"; shift; done
  mkdir -p "$D"; echo a >"$D/a.hbc"; echo i >"$D/i.hbc"
  echo '{"fileMetadata":{"android":{"bundle":"a.hbc","assets":[]},"ios":{"bundle":"i.hbc","assets":[]}}}' >"$D/metadata.json"
else cat app.json; fi
'''
FAKE_CURL = '''#!/usr/bin/env bash
[ -n "$STALE" ] && { echo '{"id":"old"}'; exit 0; }
for a in "$@"; do case "$a" in "expo-platform: "*) P="${a#expo-platform: }";; esac; done
cat "$BANDLY_OTA_DIR/1.0.0/manifest-$P.json"
'''


def run():
    with tempfile.TemporaryDirectory() as t:
        t = Path(t); app = t / "app"; b = t / "bin"; b.mkdir()
        for n, c in (("npx", FAKE_NPX), ("curl", FAKE_CURL)):
            (b / n).write_text(c); (b / n).chmod(0o755)
        git = lambda *a, cwd=app: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *a], cwd=cwd, check=True, capture_output=True, text=True).stdout
        subprocess.run(["git", "init", "-q", "--bare", "-b", "main", str(t / "o.git")], check=True)
        subprocess.run(["git", "init", "-q", "-b", "main", str(app)], check=True)
        cfg = {"expo": {"runtimeVersion": "1.0.0", "updates": {"url": OURS}}}
        (app / "app.json").write_text(json.dumps(cfg))
        git("add", "."); git("commit", "-qm", "x"); git("remote", "add", "origin", str(t / "o.git")); git("push", "-q", "origin", "main")
        env = {**os.environ, "PATH": f"{b}:{os.environ['PATH']}", "BANDLY_OTA_NOSETUP": "1", "BANDLY_APP": str(app), "BANDLY_BK": str(t / "bk"), "BANDLY_OTA_DIR": str(t / "ota")}
        go = lambda **e: subprocess.run(["bash", str(SH), "t"], env={**env, **e}, capture_output=True, text=True)
        # أداة Expo غيّرت الرابط ← يرجع، والنسخة محفوظة، والتحديث واصل للمنصتين
        cfg["expo"]["updates"]["url"] = "https://u.expo.dev/x"; (app / "app.json").write_text(json.dumps(cfg))
        r = go(); assert r.returncode == 0, r.stdout + r.stderr
        assert git("status", "--porcelain") == "" and "u.expo.dev" in (t / "bk/appjson-last.diff").read_text()
        assert r.stdout.count("✅") == 2, r.stdout
        # السيرفر يرد بتحديث قديم ← خطأ واضح
        r = go(STALE="1"); assert r.returncode == 1 and r.stdout.count("بدل") == 2, r.stdout
        # الرابط الغلط داخل GitHub نفسه ← ما ينشر
        n = len(list((t / "ota/1.0.0/updates").iterdir()))
        (app / "app.json").write_text(json.dumps(cfg)); git("commit", "-qam", "bad"); git("push", "-q", "origin", "main")
        r = go(); assert r.returncode == 1 and "مو سيرفرنا" in r.stdout
        assert len(list((t / "ota/1.0.0/updates").iterdir())) == n
    print("ok test_ota_publish_sh")


if __name__ == "__main__":
    run()
