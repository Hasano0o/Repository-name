#!/usr/bin/env python3
"""
يجمع كود خدمات الإعلان والدفع (قراءة بس) في تقرير واحد تقراه جلسة Claude من موصّل «الرسيفر» (٢٥ ديسمبر ٢٠٢٦).
  python3 billing_scan.py          ← يكتب data/reports/billing-*.txt
  python3 billing_scan.py --clean  ← يحذفها
ما يغيّر ولا يعيد تشغيل أي خدمة. التوكنات والمفاتيح والجوالات تنخفي، والبيانات: أسماء الأعمدة والعدد بس.
"""
import json
import os
import re
import sqlite3
import subprocess
import sys
from pathlib import Path

OUT = Path(os.environ.get("BANDLY_DATA", "/root/bandly-live/data")) / "reports"
ROOT = Path(os.environ.get("BANDLY_ROOT", "/root"))
NGINX = Path(os.environ.get("BANDLY_NGINX", "/etc/nginx"))
SKIP = {"venv", ".venv", "node_modules", "__pycache__", ".git", "backups", "mobile"}
MAX = 400_000

_RULES = [
    (re.compile(r"\b\d{8,12}:[A-Za-z0-9_-]{30,}"), "<TG_TOKEN>"),
    (re.compile(r"(?i)((?:key|secret|token|passw(?:or)?d|pwd|auth\w*)\w*[\"']?\]?\s*(?::\s*\w+\s*)?[:=]\s*[rbf]?)([\"'])[^\"'\n]{8,}\2"), r"\1\2<SECRET>\2"),
    (re.compile(r"(?i)((?:getenv|environ\.get)\([^,()\n]+,\s*)([\"'])[^\"'\n]{8,}\2"), r"\1\2<DEFAULT>\2"),
    (re.compile(r"(?i)(://[^:/\s\"']+:)[^@\s\"']+@"), r"\1<SECRET>@"),
    (re.compile(r"(?i)\b(bearer|basic)\s+[A-Za-z0-9+/=_.-]{12,}"), r"\1 <SECRET>"),
    (re.compile(r"claude-mcp/[^\s/{;\"']+"), "claude-mcp/<SECRET>"),
    (re.compile(r"(?<![\w-])(?!/)[A-Za-z0-9+/_]{40,}={0,2}(?![\w-])"), "<LONG>"),
    (re.compile(r"(?<!\d)(?:\+?9665\d{8}|05\d{8})(?!\d)"), "<PHONE>"),
]


def clean(t: str) -> str:
    for rx, to in _RULES:
        t = rx.sub(to, t)
    return t


def sh(*a) -> str:
    try:
        return subprocess.run(a, capture_output=True, text=True, timeout=15).stdout
    except Exception as e:
        return f"({e})"


def proc_on(port: int):
    m = re.search(r"pid=(\d+)", sh("ss", "-ltnpH", f"sport = :{port}"))
    if not m:
        return None, ""
    pid = m.group(1)
    try:
        cmd = Path(f"/proc/{pid}/cmdline").read_bytes().replace(b"\0", b" ").decode("utf-8", "replace")
        unit = re.search(r"([\w@.-]+\.service)", Path(f"/proc/{pid}/cgroup").read_text())
        return Path(os.readlink(f"/proc/{pid}/cwd")), f"pid {pid} · {unit.group(1) if unit else '?'} · {cmd}"
    except OSError as e:
        return None, str(e)


def files(d: Path, ext: tuple):
    for base, dirs, names in os.walk(d):
        dirs[:] = sorted(x for x in dirs if x not in SKIP and not x.startswith("."))
        if len(Path(base).relative_to(d).parts) >= 3:
            dirs[:] = []
        for n in sorted(names):
            p = Path(base) / n
            if n.endswith(ext) and p.is_file() and p.stat().st_size <= MAX:
                yield p


def shape(d: Path) -> str:
    """شكل البيانات بدون محتواها"""
    out = []
    for p in files(d, (".db", ".sqlite", ".sqlite3")):
        try:
            c = sqlite3.connect(f"file:{p}?mode=ro", uri=True, timeout=5)
            for n, s in c.execute("select name, sql from sqlite_master where type='table'").fetchall():
                k = c.execute(f'select count(*) from "{n}"').fetchone()[0]
                out.append(f"[db] {p} · {n} · {k} صف\n     {s}")
            c.close()
        except sqlite3.Error as e:
            out.append(f"[db] {p}: {e}")
    for p in files(d, (".json",)):
        try:
            j = json.loads(p.read_text("utf-8"))
        except (ValueError, OSError):
            continue
        one = j[0] if isinstance(j, list) and j else j
        if isinstance(one, dict):
            # مفاتيح رقمية (معرّفات أعضاء) ما تنطبع
            ks = {k: type(v).__name__ for k, v in list(one.items())[:25] if not re.search(r"\d{5,}", str(k))}
            out.append(f"[json] {p} · {type(j).__name__}[{len(j)}] {ks}")
    return "\n".join(out)


def around(p: Path, rx: str, n: int) -> str:
    L = p.read_text("utf-8", "replace").splitlines()
    keep = {j for i, x in enumerate(L) if re.search(rx, x, re.I) for j in range(max(0, i - n), min(len(L), i + n + 1))}
    out, last = [], -2
    for i in sorted(keep):
        if i != last + 1:
            out.append("   ⋯")
        out.append(f"{i + 1}: {L[i]}")
        last = i
    return "\n".join(out)


def code(d: Path) -> str:
    return "\n".join(f"\n===== {p} ({p.stat().st_size}) =====\n{p.read_text('utf-8', 'replace')}" for p in files(d, (".py", ".service")))


def main():
    if "--clean" in sys.argv:
        n = [p.unlink() for p in OUT.glob("billing-*.txt")]
        print(f"✓ انحذف {len(n)}")
        return
    OUT.mkdir(parents=True, exist_ok=True)
    rep = {}
    for port in (8096, 8097):
        d, info = proc_on(port)
        t = f"المنفذ {port}: {info or 'ما فيه أحد'}\nالمجلد: {d}\n"
        if d and d not in (Path("/"), ROOT):
            t += shape(d) + "\n" + code(d)
        elif d:  # الخدمة شغالة من /root نفسه — ملفها بس
            for w in info.split():
                f = Path(w) if w.startswith("/") else d / w
                if w.endswith(".py") and f.is_file():
                    t += f"\n===== {f} =====\n" + f.read_text("utf-8", "replace")
        rep[str(port)] = t
    m = ROOT / "mandoubbot"
    rep["mandoub"] = "\n".join(f"\n===== {p} =====\n" + around(p, r"stream_?pay|payment_link", 30)
                               for p in files(m, (".py",)) if re.search(r"stream_?pay|payment_link", p.read_text("utf-8", "replace"), re.I))
    g = ROOT / "netguide"
    rx = r"stores|إعلان|اعلان|hub/|hub:|store_|\bads?\b"
    rep["netguide"] = shape(g) + "\n" + "\n".join(f"\n===== {p} =====\n" + around(p, rx, 12)
                                                  for p in files(g, (".py",)) if ".bak" not in p.name)
    ng = "\n".join(f"\n===== {p} =====\n" + around(p, r"8096|8097|8098|live-api", 6)
                   for p in sorted((NGINX / "sites-enabled").glob("*")) if p.is_file()) if NGINX.is_dir() else ""
    rep["env"] = ng + "\n\n===== cron =====\n" + sh("crontab", "-l")
    for k, t in rep.items():
        p = OUT / f"billing-{k}.txt"
        p.write_text(clean(t), "utf-8")
        p.chmod(0o644)
        print(f"✓ {p.name} · {p.stat().st_size // 1024}KB")
    print("خلاص — ارجع لـ Claude وقل له: تم")


if __name__ == "__main__":
    main()
