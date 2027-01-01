#!/usr/bin/env python3
"""نسخة احتياطية خارج السيرفر (١ يناير ٢٠٢٧): يجمع مجلدات الخدمات الشغالة، يشفّرها، ويرسلها لمالك بوت الإدارة في تليجرام.

    python3 offsite_backup.py          ← يسأل عن كلمة سر (مرتين) ثم يرسل
    python3 offsite_backup.py --dry    ← يعرض وش بيدخل وحجمه بس، بدون إرسال ولا كتابة
    python3 offsite_backup.py --tv-key ← مفتاح توقيع Bandly TV بس، مشفّر بنفس الطريقة

- المجلدات تنعرف من خدمات systemd الشغالة (WorkingDirectory / ExecStart تحت /root أو /opt)، فأي خدمة جديدة تدخل لحالها.
- SQLite تنسخ بأمر backup (نسخة سليمة والخدمة شغالة). ما يوقف ولا يعدّل أي خدمة.
- ما يدخل: venv، node_modules، السجلات، ملفات الأعضاء (dumps)، الملفات فوق ٤٠ ميجا (إلا قواعد SQLite)، ومفاتيح التوقيع (تنذكر في الآخر).
- الاسترجاع مكتوب في رسالة تليجرام نفسها. بدون كلمة السر ما ينفتح.
"""
from __future__ import annotations

import getpass
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.request as ur
import uuid
from pathlib import Path

DATA = Path(os.environ.get("BANDLY_DATA", "/root/bandly-live/data"))
OUT = Path(os.environ.get("OFFSITE_OUT", "/root/backups/offsite"))
API = os.environ.get("OFFSITE_API", "https://api.telegram.org")
BASES = os.environ.get("OFFSITE_BASES", "/root:/opt").split(":")
UNITS = Path(os.environ.get("OFFSITE_UNITS", "/etc/systemd/system"))
NGINX = Path(os.environ.get("OFFSITE_NGINX", "/etc/nginx"))
TV_KEY = Path(os.environ.get("OFFSITE_TV_KEY", "/root/bandly-tv/key"))
MAX_FILE = 40 * 1024 * 1024
PART = 45 * 1024 * 1024  # حد البوت في تليجرام ٥٠ ميجا
SKIP_DIRS = {"venv", ".venv", "env", "node_modules", "__pycache__", ".git", "dumps", "library", "reports", "router-knowledge",
             "backups", ".cache", "cache", "tmp", ".expo", "logs"}
# مستودع التطبيق موجود على GitHub، والباقي ينبني من جديد
SKIP_PATHS = {"router-manager/mobile", "www/has-host.com/dl", "www/has-host.com/ota", "www/bandly-site/dl"}
WWW = Path(os.environ.get("OFFSITE_WWW", "/var/www"))  # واجهات التوصيل والقرآن والمواقع
SKIP_EXT = (".log", ".pyc", ".apk", ".aab", ".exe", ".zip", ".gz", ".tar", ".mp4", ".db-wal", ".db-shm", ".db-journal",
            ".sqlite-wal", ".sqlite-shm")
KEY_EXT = (".jks", ".keystore", ".p8", ".p12")
ENC = ["openssl", "enc", "-aes-256-cbc", "-pbkdf2", "-iter", "300000"]


def units() -> list[str]:
    r = subprocess.run(["systemctl", "list-units", "--type=service", "--state=running", "--no-pager", "--plain", "--no-legend"],
                       capture_output=True, text=True)
    return [l.split()[0] for l in r.stdout.splitlines() if l.strip()]


def unit_text(u: str) -> str:
    return subprocess.run(["systemctl", "cat", "--no-pager", u], capture_output=True, text=True).stdout


def folders(texts: list[str]) -> list[Path]:
    pat = re.compile(r"(%s)/([A-Za-z0-9_.-]+)" % "|".join(re.escape(b) for b in BASES))
    out: set[Path] = set()
    for t in texts:
        for l in t.splitlines():
            if l.startswith(("WorkingDirectory=", "ExecStart=")):
                for b, n in pat.findall(l):
                    p = Path(b) / n
                    if p.is_dir() and n not in SKIP_DIRS:
                        out.add(p)
    return sorted(out)


def is_sqlite(p: Path) -> bool:
    try:
        with open(p, "rb") as f:
            return f.read(16) == b"SQLite format 3\x00"
    except OSError:
        return False


def walk(root: Path):
    """يرجّع (ملف، سبب التخطي أو None)"""
    for d, dirs, files in os.walk(root):
        rel = Path(d).relative_to(root.parent).as_posix()
        dirs[:] = sorted(x for x in dirs if x not in SKIP_DIRS and f"{rel}/{x}" not in SKIP_PATHS
                         and not (root.name == "bandly-tv" and x == "key") and not x.startswith(("bak", "backup")))
        for f in sorted(files):
            p = Path(d) / f
            if p.is_symlink() or not p.is_file():
                continue
            low = f.lower()
            if low.endswith(KEY_EXT):
                yield p, "key"
            elif low.endswith(SKIP_EXT) or ".bak" in low or ".safe-" in low:
                continue
            elif p.stat().st_size > MAX_FILE and not is_sqlite(p):  # قواعد البيانات تدخل مهما كبرت (ads.db ٧٠ ميجا)
                yield p, "big"
            else:
                yield p, None


def copy(p: Path, dst: Path) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    if is_sqlite(p):
        a = sqlite3.connect(f"file:{p}?mode=ro", uri=True, timeout=30)
        b = sqlite3.connect(dst)
        try:
            a.backup(b)
        finally:
            b.close()
            a.close()
    else:
        shutil.copy2(p, dst)


def freeze(root: Path) -> str:
    py = root / "venv/bin/python"
    if not py.exists():
        return ""
    r = subprocess.run([str(py), "-m", "pip", "freeze"], capture_output=True, text=True, timeout=120, cwd="/")
    return r.stdout


def target() -> tuple[str, int]:
    tok = (DATA / "bot_token").read_text().strip()
    owner = int(json.loads((DATA / "config.json").read_text())["owner_id"])
    return tok, owner


def post(tok: str, method: str, fields: dict, doc: Path | None = None) -> bool:
    b = uuid.uuid4().hex
    body = b"".join(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k, v in fields.items())
    if doc:
        body += (f'--{b}\r\nContent-Disposition: form-data; name="document"; filename="{doc.name}"\r\n'
                 "Content-Type: application/octet-stream\r\n\r\n").encode() + doc.read_bytes() + b"\r\n"
    body += f"--{b}--\r\n".encode()
    for i in range(3):  # انقطاعات تليجرام عادية
        try:
            req = ur.Request(f"{API}/bot{tok}/{method}", data=body, headers={"Content-Type": f"multipart/form-data; boundary={b}"})
            with ur.urlopen(req, timeout=300) as r:
                if json.load(r).get("ok"):
                    return True
        except Exception as e:  # الرابط فيه التوكن ← نطبع نوع الخطأ بس
            print(f"  تليجرام: {type(e).__name__} {getattr(e, 'code', '')} — محاولة {i + 1}", file=sys.stderr)
        time.sleep(float(os.environ.get("OFFSITE_WAIT", "10")))
    return False


def ask() -> str:
    a = getpass.getpass("كلمة سر للنسخة (٨ خانات أو أكثر، ما تظهر وأنت تكتب): ")
    if len(a) < 8:
        sys.exit("✗ قصيرة — ما صار شي")
    if a != getpass.getpass("أعدها: "):
        sys.exit("✗ ما تطابقت — ما صار شي")
    return a


def ship(tmp: Path, st: Path, name: str, stamp: str, tok: str, owner: int, env: dict, title: str = "نسخة السيرفر") -> bool:
    """يضغط st ويشفّره ويتأكد إنه ينفتح، ثم يرسله للمالك"""
    tgz = tmp / "b.tgz"
    with tarfile.open(tgz, "w:gz") as t:
        t.add(st, arcname=f"{name}-{stamp}")
    enc = tmp / f"{name}-{stamp}.enc"
    subprocess.run(ENC + ["-salt", "-in", str(tgz), "-out", str(enc), "-pass", "env:OFFSITE_PW"], check=True, env=env)
    # نتأكد إنها تنفتح بنفس كلمة السر قبل الإرسال
    chk = tmp / "chk.tgz"
    subprocess.run(ENC + ["-d", "-in", str(enc), "-out", str(chk), "-pass", "env:OFFSITE_PW"], check=True, env=env)
    with tarfile.open(chk) as t:
        n = sum(1 for m in t if m.isfile())
    print(f"✓ النسخة مشفّرة وتنفتح: {n} ملف، {enc.stat().st_size / 1e6:.2f} ميجا")
    parts = []
    with open(enc, "rb") as f:
        i = 0
        while chunk := f.read(PART):
            i += 1
            q = tmp / f"{name}-{stamp}.enc.{i:02d}"
            q.write_bytes(chunk)
            parts.append(q)
    for i, q in enumerate(parts, 1):
        if not post(tok, "sendDocument", {"chat_id": owner, "caption": f"{title} {stamp} — {i}/{len(parts)}"}, q):
            shutil.move(str(enc), OUT / enc.name)
            print(f"✗ الإرسال وقف عند {i}/{len(parts)}. النسخة المشفّرة محفوظة: {OUT / enc.name}")
            return False
        print(f"  ✓ انرسل {i}/{len(parts)}")
    how = (f"الاسترجاع: حط الأجزاء في مجلد واحد ثم:\ncat {name}-{stamp}.enc.* | {' '.join(ENC)} -d | tar xz\n"
           "يسألك عن كلمة السر. بدونها ما تنفتح النسخة.")
    if not post(tok, "sendMessage", {"chat_id": owner, "text": how}):
        print(how)
    print("✅ وصلتك النسخة في تليجرام")
    return True


def tv_key() -> int:
    """مفتاح توقيع Bandly TV لحاله (موافقة حسن ١ يناير ٢٠٢٧): قراءة بس، المفتاح ما يتغيّر ولا ينتقل"""
    files = [TV_KEY / "key.p12", TV_KEY / "pass"]  # التوقيع بس — مفتاح سحب GitHub (key/git) ينعمل غيره بسهولة
    miss = [p.name for p in files if not p.is_file() or not p.stat().st_size]
    if miss:
        sys.exit(f"✗ ناقص في {TV_KEY}: {', '.join(miss)} — ما انرسل شي")
    print("الملفات:")
    for p in files:
        print(f"  {p.relative_to(TV_KEY)} ({p.stat().st_size} بايت)")
    try:
        tok, owner = target()
    except Exception:
        sys.exit("✗ ما لقيت توكن بوت الإدارة أو رقم المالك")
    env = {**os.environ, "OFFSITE_PW": ask()}
    OUT.mkdir(parents=True, exist_ok=True)
    os.chmod(OUT, 0o700)
    tmp = Path(tempfile.mkdtemp(prefix="tmp-", dir=OUT))
    try:
        st = tmp / "files"
        for p in files:
            copy(p, st / "key" / p.name)
        return 0 if ship(tmp, st, "bandly-tv-key", time.strftime("%Y%m%d-%H%M"), tok, owner, env, "مفتاح توقيع Bandly TV") else 1
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def main() -> int:
    if "--tv-key" in sys.argv:
        return tv_key()
    dry = "--dry" in sys.argv
    us = units()
    texts = [unit_text(u) for u in us]
    dirs = folders(texts)
    if dirs and WWW.is_dir():
        dirs.append(WWW)
    if not dirs:
        sys.exit("✗ ما لقيت مجلدات خدمات")
    keys, big, total = [], [], 0
    plan: list[tuple[Path, str]] = []
    print("المجلدات:")
    for r in dirs:
        n = size = 0
        for p, why in walk(r):
            if why == "key":
                keys.append(p)
            elif why == "big":
                big.append(p)
            else:
                plan.append((p, f"{r.parent.name}/{p.relative_to(r.parent).as_posix()}"))
                n += 1
                size += p.stat().st_size
        total += size
        print(f"  {r}: {n} ملف، {size / 1e6:.1f} ميجا")
    print(f"المجموع قبل الضغط: {total / 1e6:.0f} ميجا")
    for p in big:
        print(f"  ⚠ كبير وما دخل: {p} ({p.stat().st_size / 1e6:.0f} ميجا)")
    for p in keys:
        print(f"  🔑 مفتاح توقيع وما دخل: {p}")
    if dry:
        return 0

    try:
        tok, owner = target()
    except Exception:
        sys.exit("✗ ما لقيت توكن بوت الإدارة أو رقم المالك")
    pw = ask()
    env = {**os.environ, "OFFSITE_PW": pw}
    stamp = time.strftime("%Y%m%d-%H%M")
    OUT.mkdir(parents=True, exist_ok=True)
    os.chmod(OUT, 0o700)
    tmp = Path(tempfile.mkdtemp(prefix="tmp-", dir=OUT))  # 0700
    try:
        st = tmp / "files"
        bad = []
        for p, rel in plan:
            try:
                copy(p, st / rel)
            except FileNotFoundError:
                continue  # ملف مؤقت اختفى
            except Exception as e:
                bad.append(f"{p}: {type(e).__name__}")
        for r in dirs:
            t = freeze(r)
            if t:
                (st / "pip").mkdir(parents=True, exist_ok=True)
                (st / "pip" / f"{r.name}.txt").write_text(t)
        sysd = st / "systemd"
        sysd.mkdir(parents=True, exist_ok=True)
        for u, t in zip(us, texts):
            if folders([t]):
                (sysd / f"{u}.txt").write_text(t)
        if NGINX.is_dir():
            shutil.copytree(NGINX, st / "nginx", symlinks=True, ignore_dangling_symlinks=True)
        (st / "crontab.txt").write_text(subprocess.run(["crontab", "-l"], capture_output=True, text=True).stdout)
        if bad:
            print("✗ ملفات ما انسخت — وقفت قبل الإرسال:\n  " + "\n  ".join(bad))
            return 1
        if not ship(tmp, st, "server", stamp, tok, owner, env):
            return 1
        return 0
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
