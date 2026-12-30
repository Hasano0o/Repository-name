#!/usr/bin/env python3
"""deploy.sh: ينفّذ الطلب الجديد مرة وحدة، يرفض الخطوات الغريبة، ويكتب النتيجة (سكربتات وهمية، بدون تليجرام)"""
import json, os, shutil, subprocess, tempfile
from pathlib import Path

HERE = Path(__file__).parent


def run():
    with tempfile.TemporaryDirectory() as t:
        t = Path(t); app = t / "app"; src = t / "src"; env = {**os.environ, "BANDLY_APP": str(app), "BANDLY_LIVE": str(t / "live"), "BANDLY_UPD": str(t / "upd.sh"),
            "BANDLY_DEPLOY_LAST": str(t / "last"), "BANDLY_DEPLOY_LOG": str(t / "log"), "BANDLY_DEPLOY_LOCK": str(t / "lock"), "BANDLY_DEPLOY_NOTG": "1", "BANDLY_BK": str(t / "bk")}
        git = lambda cwd, *a: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *a], cwd=cwd, check=True, capture_output=True, text=True).stdout
        subprocess.run(["git", "init", "-q", "--bare", "-b", "main", str(t / "o.git")], check=True)
        subprocess.run(["git", "clone", "-q", str(t / "o.git"), str(src)], check=True, capture_output=True)
        git(src, "checkout", "-qB", "main"); (src / "live-server").mkdir()
        shutil.copy(HERE / "deploy.sh", src / "live-server/deploy.sh")
        (src / "live-server/intelligence.sh").write_text(f"echo intel >>{t}/ran\n")
        (src / "app.json").write_text("{}"); (src / "package-lock.json").write_text("{}")
        def ask(**k):
            (src / "live-server/deploy.json").write_text(json.dumps(k, ensure_ascii=False)); git(src, "add", "."); git(src, "commit", "-qm", "x"); git(src, "push", "-q", "origin", "main")
        ran = lambda: (t / "ran").read_text().split() if (t / "ran").exists() else []
        rep = lambda: (t / "live/data/reports/deploy-last.txt").read_text()
        go = lambda: subprocess.run(["bash", str(app / "live-server/deploy.sh")], env=env, capture_output=True, text=True)
        (t / "upd.sh").write_text(f'echo "upd:$1" | tr " " _ >>{t}/ran\necho "  ✅ ios: واصل"; echo "  ✅ android: واصل"\n')
        ask(id="1230-0001", do=["intel", "update"], msg="$(touch hacked) جديد")
        subprocess.run(["git", "clone", "-q", str(t / "o.git"), str(app)], check=True, capture_output=True)
        (app / "app.json").write_text('{"expo":1}')   # أداة Expo غيّرته ← ما يوقف السحب
        r = go(); assert ran() == ["intel", "upd:$(touch_hacked)_جديد"], (ran(), r)
        assert rep().startswith("✅ تم التحديث") and git(app, "status", "--porcelain") == "" and not (app / "hacked").exists()
        go(); assert len(ran()) == 2                    # نفس الطلب ما يتكرر
        ask(id="1230-0002", do=["rm -rf /", "update"], msg="x"); go()
        assert len(ran()) == 2 and rep().startswith("✗")  # خطوة برا القائمة
        (t / "upd.sh").write_text('echo "  ✅ android: واصل"; echo "  ✗ ios"\n')
        ask(id="1230-0003", do=["update"], msg="x"); go(); assert "وقف عند «update»" in rep()
        go(); assert (t / "last").read_text().strip() == "1230-0003"
        ask(id="../x", do=["intel"], msg="x"); go(); assert len(ran()) == 2
    print("ok test_deploy")


if __name__ == "__main__":
    run()
