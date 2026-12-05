"""
بوت دعم Bandly بالخاص — المنطق الصافي (بدون شبكة): المعرفة، البحث في ملفات الأعضاء، الحدود، المحادثات، أدوات Claude.
اختبار: python3 support-bot/test_core.py
"""
from __future__ import annotations

import ast
import json
import os
import re
import sqlite3
import time
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
BASE = Path(os.environ.get("BANDLY_SUPPORT_HOME", "/root/bandly-support"))
DATA = BASE / "data"
DUMP_DIRS = [Path("/root/bandly-live/data/dumps"), Path("/root/bandly-archive/dumps")]
REPORTS = Path("/root/bandly-live/data/reports")
ERRORS = Path("/root/bandly-live/data/errors.jsonl")
HELP_PY = Path("/root/router-manager/mobile/miniapp/netguide_help.py")
LIVE_CONFIG = Path("/root/bandly-live/data/config.json")

MAX_MSGS_DAY = 40
MAX_PHOTOS_DAY = 10
HISTORY = 16  # آخر رسائل نرسلها لـ Claude


# ═══ المعرفة ═══
def help_fixes(path: Path = HELP_PY) -> str:
    """حلول «حلول المشاكل» من بوت NetGuide (نفس النص — يتحدث معه). نقرأ FIXES بـ ast بدون تشغيل الملف."""
    try:
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in tree.body:
            if isinstance(node, ast.Assign) and any(getattr(t, "id", "") == "FIXES" for t in node.targets):
                fixes = ast.literal_eval(node.value)
                out = []
                for v in fixes.values():
                    body = re.sub(r"<[^>]+>", "", str(v.get("b", "")))
                    out.append(f"### {v.get('t', '')}\n{v.get('s', '')}\n{body}")
                return "\n\n".join(out)
    except Exception:
        pass
    return ""


def knowledge() -> str:
    k = (HERE / "knowledge.md").read_text(encoding="utf-8")
    fx = help_fixes()
    return k + ("\n\n## حلول بوت الدعم (مفصّلة)\n" + fx if fx else "")


SYSTEM = """أنت «مساعد Bandly» في تليجرام — دعم فني لأعضاء تطبيق Bandly (راوترات 4G/5G).
- تكلّم باللهجة السعودية، قصير وواضح وودود. بدون مصطلحات صعبة إلا مع شرح بسيط.
- العضو ممكن يرسل صورة شاشة من التطبيق أو من صفحة الراوتر: اقرأ الأرقام (RSRP/SINR/RSRQ، التردد، الخلية، رسالة الخطأ) واشرح وش تعني وش الحل.
- اسأل سؤال واحد بس لو ناقصك شي مهم (موديل الراوتر، الشركة، وش يطلع له بالضبط).
- استخدم الأدوات: device_support لما يذكر موديل · find_member_files للبحث عن ملفات راوتره عندنا · recent_errors لأخطاء التطبيق الأخيرة لهالموديل.
- حوّل للمبرمج بأداة escalate لما: الراوتر مو مدعوم أو تجريبي وفيه خلل، أو خطأ ما له حل معروف، أو العضو يطلب ميزة/دعم جهاز. قبلها جرّب الحلول المعروفة.
  في escalate اكتب ملخص واضح للمبرمج (الموديل، الشركة، المشكلة، اللي جرّبه العضو، أرقام الصورة) ومرّر مراجع الملفات (f1، f2…) اللي لقيتها.
- لا تعطي العضو مسارات ملفات ولا أرقام مراجع ولا أي بيانات أعضاء ثانيين. لا تطلب كلمات مرور ولا IMEI.
- لا تخترع ميزة أو دعم مو موجود في المعرفة. لو ما تعرف قل «بحوّل سؤالك للمبرمج».
- لا تعطي أوامر تغيّر إعدادات خطيرة (رسيت مصنع، فيرموير) إلا كآخر حل ومع تنبيه.
- لو الموضوع ما له علاقة بالنت والراوترات، رجّعه بلطف.

"""


# ═══ قاعدة البيانات ═══
def db(path: Path | None = None) -> sqlite3.Connection:
    p = path or DATA / "support.db"
    p.parent.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(str(p), timeout=10)
    c.execute("create table if not exists msgs(uid int, at real, role text, content text)")
    c.execute("create table if not exists usage(uid int, day text, msgs int default 0, photos int default 0, primary key(uid, day))")
    c.execute("create table if not exists tickets(id integer primary key, uid int, at real, model text, summary text, files text, status text default 'open')")
    c.execute("create table if not exists refs(uid int, ref text, path text, primary key(uid, ref))")
    c.execute("create table if not exists uploads(uid int, at real, path text, kind text)")
    return c


def today(t: float | None = None) -> str:
    return time.strftime("%Y-%m-%d", time.localtime(t or time.time()))


def allow(c: sqlite3.Connection, uid: int, photo: bool, owner: bool = False, t: float | None = None) -> str | None:
    """None = مسموح، غيره = سبب الرفض (ونحسب الاستخدام لو مسموح)"""
    d = today(t)
    row = c.execute("select msgs, photos from usage where uid=? and day=?", (uid, d)).fetchone() or (0, 0)
    if not owner:
        if row[0] >= MAX_MSGS_DAY:
            return "وصلت حد الرسائل اليوم 🙏 كمّل بكرة، أو اسأل في قروب الدعم t.me/BandlyHelp"
        if photo and row[1] >= MAX_PHOTOS_DAY:
            return "وصلت حد الصور اليوم — اكتب لي المشكلة بالكلام وأساعدك"
    c.execute("insert into usage(uid, day, msgs, photos) values(?,?,?,?) on conflict(uid, day) do update set msgs=msgs+1, photos=photos+?",
              (uid, d, 1, 1 if photo else 0, 1 if photo else 0))
    c.commit()
    return None


def add_msg(c: sqlite3.Connection, uid: int, role: str, content) -> None:
    c.execute("insert into msgs values(?,?,?,?)", (uid, time.time(), role, json.dumps(content, ensure_ascii=False)))
    c.execute("delete from msgs where uid=? and rowid not in (select rowid from msgs where uid=? order by at desc limit 60)", (uid, uid))
    c.commit()


def history(c: sqlite3.Connection, uid: int, n: int = HISTORY) -> list[dict]:
    """آخر n رسائل (المحادثة تبدأ برسالة عضو، والأدوار تتبادل) — أقدم من ٦ ساعات تنسى"""
    rows = c.execute("select role, content from msgs where uid=? and at>? order by at desc limit ?", (uid, time.time() - 6 * 3600, n)).fetchall()
    out: list[dict] = []
    for role, content in reversed(rows):
        v = json.loads(content)
        if out and out[-1]["role"] == role:
            prev = out[-1]["content"]
            out[-1]["content"] = (prev if isinstance(prev, list) else [{"type": "text", "text": prev}]) + (v if isinstance(v, list) else [{"type": "text", "text": v}])
        else:
            out.append({"role": role, "content": v})
    while out and out[0]["role"] != "user":
        out.pop(0)
    return out


def reset(c: sqlite3.Connection, uid: int) -> None:
    c.execute("delete from msgs where uid=?", (uid,))
    c.execute("delete from refs where uid=?", (uid,))
    c.commit()


# ═══ ملفات الأعضاء ═══
def _zip_router(p: Path) -> str:
    try:
        with zipfile.ZipFile(p) as z:
            for n in z.namelist():
                if n.endswith("_bandly/router.txt"):
                    return z.read(n)[:4000].decode("utf-8", "replace")
    except Exception:
        pass
    return ""


def _kind(name: str) -> str:
    u = name.upper()
    for k in ("FULL", "AUTH", "ADD-ERROR", "NEWDEVICE"):
        if k in u:
            return k.lower()
    return "dump"


def find_files(query: str, dirs: list[Path] | None = None, reports: Path | None = REPORTS, limit: int = 12) -> list[dict]:
    """ملفات صفحات الراوترات (zip/مجلد) + تقارير الدعم آخر ١٤ يوم — بالاسم أو router.txt. الأحدث أول."""
    words = [w.lower() for w in re.split(r"[\s,]+", query or "") if len(w) >= 3][:4]
    if not words:
        return []
    found: list[dict] = []
    for d in dirs if dirs is not None else DUMP_DIRS:
        if not d.is_dir():
            continue
        for f in d.iterdir():
            name = f.name.lower()
            hit = any(w in name for w in words)
            if not hit and f.suffix == ".zip":
                rt = _zip_router(f).lower()
                hit = any(w in rt for w in words)
            if hit:
                found.append({"path": str(f), "name": f.name, "at": f.stat().st_mtime, "kind": _kind(f.name)})
    if reports and reports.is_dir():
        cut = time.time() - 14 * 86400
        for f in reports.iterdir():
            if not f.is_file() or f.stat().st_mtime < cut:
                continue
            name = f.name.lower()
            hit = any(w in name for w in words)
            if not hit:
                try:
                    txt = f.read_text("utf-8", "replace")[:20000].lower()
                    hit = any(w in txt for w in words)
                except Exception:
                    pass
            if hit:
                found.append({"path": str(f), "name": f.name, "at": f.stat().st_mtime, "kind": "report"})
    found.sort(key=lambda x: -x["at"])
    return found[:limit]


def recent_errors(query: str, path: Path = ERRORS, days: int = 7, limit: int = 8) -> list[str]:
    words = [w.lower() for w in re.split(r"[\s,]+", query or "") if len(w) >= 3][:4]
    if not words or not path.exists():
        return []
    cut = time.time() - days * 86400
    out: list[str] = []
    try:
        with path.open("rb") as fh:
            fh.seek(max(0, path.stat().st_size - 3_000_000))
            lines = fh.read().decode("utf-8", "replace").splitlines()
    except Exception:
        return []
    for ln in reversed(lines):
        if not any(w in ln.lower() for w in words):
            continue
        try:
            j = json.loads(ln)
        except Exception:
            continue
        at = j.get("at") or j.get("ts") or 0
        if isinstance(at, (int, float)) and at > 1e12:
            at /= 1000
        if isinstance(at, (int, float)) and at and at < cut:
            continue
        txt = f"{j.get('kind') or j.get('where') or ''}: {str(j.get('message') or j.get('msg') or j.get('error') or '')[:160]}"
        out.append(mask(txt))
        if len(out) >= limit:
            break
    return out


def mask(s: str) -> str:
    """أرقام طويلة (IMEI/سيريال/جوال) + MAC ما تطلع"""
    s = re.sub(r"\b\d{8,}\b", "•••", s)
    return re.sub(r"\b([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}\b", "••:••", s)


# ═══ أدوات Claude ═══
TOOLS = [
    {"name": "device_support", "description": "مستوى دعم Bandly لموديل راوتر + كم ملف صفحة عندنا له من الأعضاء.",
     "input_schema": {"type": "object", "properties": {"model": {"type": "string", "description": "اسم الموديل مثل H155-381 أو MU5001 أو X300A"}}, "required": ["model"]}},
    {"name": "find_member_files", "description": "يدوّر ملفات صفحات الراوترات وتقارير الدعم على السيرفر (من «مو مدعوم؟» وتقارير الأخطاء). يرجع مراجع (f1…) تمررها لـ escalate — لا تعطيها للعضو.",
     "input_schema": {"type": "object", "properties": {"query": {"type": "string", "description": "كلمات: الموديل/الماركة، مثل «ZLT X300A»"}}, "required": ["query"]}},
    {"name": "recent_errors", "description": "آخر أخطاء التطبيق المسجلة لموديل أو ميزة (آخر ٧ أيام، بدون بيانات شخصية).",
     "input_schema": {"type": "object", "properties": {"query": {"type": "string"}}, "required": ["query"]}},
    {"name": "escalate", "description": "يرسل طلب العضو للمبرمج مع ملخص ومراجع الملفات وصوره، والعضو يوصله تأكيد. مرة وحدة لكل مشكلة.",
     "input_schema": {"type": "object", "properties": {
         "summary": {"type": "string", "description": "ملخص للمبرمج: الموديل، الشركة، المشكلة، اللي انجرّب، أرقام الصورة"},
         "model": {"type": "string"},
         "kind": {"type": "string", "enum": ["مو مدعوم", "خطأ", "طلب ميزة", "سؤال"]},
         "refs": {"type": "array", "items": {"type": "string"}, "description": "مراجع find_member_files (f1، f2…)"}},
         "required": ["summary", "kind"]}},
]


def support_line(model: str, kb: str) -> str:
    """السطر من «الرواترات المدعومة» اللي يطابق الموديل"""
    m = (model or "").lower()
    toks = [t for t in re.split(r"[\s\-_/]+", m) if len(t) >= 2]
    best, score = "", 0
    for ln in kb.splitlines():
        if not ln.startswith("- "):
            continue
        l = ln.lower()
        s = sum(2 if re.search(r"\d", t) else 1 for t in toks if t in l)
        if s > score:
            best, score = ln[2:], s
    return best


def run_tool(c: sqlite3.Connection, uid: int, name: str, inp: dict, kb: str, dirs=None, reports=REPORTS) -> tuple[str, dict | None]:
    """يرجع (نتيجة للـ Claude، طلب تحويل لو escalate)"""
    if name == "device_support":
        model = str(inp.get("model", ""))[:60]
        ln = support_line(model, kb)
        n = len(find_files(model, dirs, None, limit=50))
        return json.dumps({"match": ln or "ما لقيناه في قائمة المدعوم", "member_files_on_server": n}, ensure_ascii=False), None
    if name == "find_member_files":
        files = find_files(str(inp.get("query", ""))[:80], dirs, reports)
        out = []
        for i, f in enumerate(files, 1):
            ref = f"f{i}"
            c.execute("insert or replace into refs values(?,?,?)", (uid, ref, f["path"]))
            out.append({"ref": ref, "kind": f["kind"], "date": time.strftime("%Y-%m-%d", time.localtime(f["at"]))})
        for row in c.execute("select path from uploads where uid=? and kind='file' order by at desc limit 3", (uid,)).fetchall():
            ref = f"u{len(out) + 1}"
            c.execute("insert or replace into refs values(?,?,?)", (uid, ref, row[0]))
            out.append({"ref": ref, "kind": "ملف من العضو", "date": ""})
        c.commit()
        return json.dumps({"count": len(out), "files": out} if out else {"count": 0, "note": "ما فيه ملفات — اطلب منه «مو مدعوم؟» في التطبيق"}, ensure_ascii=False), None
    if name == "recent_errors":
        return json.dumps({"errors": recent_errors(str(inp.get("query", ""))[:80])}, ensure_ascii=False), None
    if name == "escalate":
        refs = [str(r) for r in (inp.get("refs") or [])][:15]
        paths = []
        for r in refs:
            row = c.execute("select path from refs where uid=? and ref=?", (uid, r)).fetchone()
            if row:
                paths.append(row[0])
        for row in c.execute("select path from uploads where uid=? and kind='file' and at>? order by at desc limit 5", (uid, time.time() - 86400)).fetchall():
            if row[0] not in paths:
                paths.append(row[0])
        # نفس العضو ما يفتح أكثر من ٣ طلبات باليوم
        n = c.execute("select count(*) from tickets where uid=? and at>?", (uid, time.time() - 86400)).fetchone()[0]
        if n >= 3:
            return json.dumps({"ok": False, "note": "العضو عنده ٣ طلبات اليوم — قل له طلبه وصل والمبرمج بيرد"}, ensure_ascii=False), None
        cur = c.execute("insert into tickets(uid, at, model, summary, files) values(?,?,?,?,?)",
                        (uid, time.time(), str(inp.get("model", ""))[:60], str(inp.get("summary", ""))[:3000], json.dumps(paths, ensure_ascii=False)))
        c.commit()
        tid = cur.lastrowid
        esc = {"id": tid, "kind": str(inp.get("kind", "")), "model": str(inp.get("model", "")), "summary": str(inp.get("summary", "")), "paths": paths}
        return json.dumps({"ok": True, "ticket": tid, "note": "انرسل — قل للعضو إن طلبه وصل للمبرمج برقم الطلب"}, ensure_ascii=False), esc
    return json.dumps({"error": "أداة مو معروفة"}), None


def owner_text(esc: dict, user: dict) -> str:
    """رسالة المبرمج (HTML)"""
    def h(s):
        return str(s).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    who = h(user.get("first_name") or "") + (f" @{h(user['username'])}" if user.get("username") else "") + f" · <code>{user.get('id')}</code>"
    lines = [f"🎫 <b>طلب #{esc['id']}</b> · {h(esc.get('kind') or '')}", f"👤 {who}"]
    if esc.get("model"):
        lines.append(f"📟 {h(esc['model'])}")
    lines += ["", h(esc.get("summary", ""))[:2500]]
    if esc.get("paths"):
        lines += ["", "📂 <b>الملفات:</b>"] + [f"<code>{h(p)}</code>" for p in esc["paths"][:15]]
        words = " ".join(re.findall(r"[A-Za-z0-9]{3,}", esc.get("model") or ""))[:40]
        if words:
            lines.append(f"\n⬇️ <code>bash /root/router-manager/mobile/live-server/dumps-link.sh {h(words)}</code>")
    else:
        lines += ["", "📂 ما فيه ملفات للحين"]
    return "\n".join(lines)[:4000]


def owner_id() -> int:
    v = os.environ.get("OWNER_ID") or ""
    if not v and (BASE / "secrets" / "owner_id").exists():
        v = (BASE / "secrets" / "owner_id").read_text().strip()
    if not v:
        try:
            v = str(json.loads(LIVE_CONFIG.read_text()).get("owner_id") or "")
        except Exception:
            v = ""
    try:
        return int(v)
    except ValueError:
        return 0
