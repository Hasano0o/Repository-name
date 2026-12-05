"""اختبارات بوت الدعم — python3 support-bot/test_core.py"""
import json, os, sqlite3, sys, tempfile, time, zipfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import core

tmp = Path(tempfile.mkdtemp())
dumps = tmp / "dumps"; dumps.mkdir()
reports = tmp / "reports"; reports.mkdir()
with zipfile.ZipFile(dumps / "router-ZLT-FULL-1205.zip", "w") as z:
    z.writestr("x/_bandly/router.txt", "model: X300A\nbrand: ZLT")
with zipfile.ZipFile(dumps / "router-FULL-abc.zip", "w") as z:
    z.writestr("x/_bandly/router.txt", "model: H155-381")
(dumps / "huawei-e5172-add-error").mkdir()
(reports / "bandly-add-login-1.txt").write_text("model X300A login failed")
c = core.db(tmp / "t.db")
KB = (Path(__file__).parent / "knowledge.md").read_text(encoding="utf-8")
ok = 0

def check(cond, name):
    global ok
    assert cond, name
    ok += 1

# البحث: بالاسم وبمحتوى router.txt وبالتقارير، الأحدث أول
f = core.find_files("X300A", [dumps], reports)
check({x["kind"] for x in f} == {"full", "report"}, "find X300A")
check(core.find_files("h155", [dumps], None)[0]["name"] == "router-FULL-abc.zip", "find by router.txt")
check(core.find_files("ab", [dumps], reports) == [], "short query ignored")

# الحدود
for i in range(core.MAX_MSGS_DAY):
    assert core.allow(c, 1, False) is None
check(core.allow(c, 1, False) is not None, "msg limit")
check(core.allow(c, 1, False, owner=True) is None, "owner no limit")

# المحادثة تبدأ بعضو وتدمج الأدوار المتكررة
core.add_msg(c, 2, "assistant", "قديم")
core.add_msg(c, 2, "user", "هلا"); core.add_msg(c, 2, "user", "الراوتر فاصل")
core.add_msg(c, 2, "assistant", "جرّب كذا")
h = core.history(c, 2)
check([m["role"] for m in h] == ["user", "assistant"], "history roles")
core.reset(c, 2); check(core.history(c, 2) == [], "reset")

# أدوات Claude
out, esc = core.run_tool(c, 3, "device_support", {"model": "ZLT X300A"}, KB, [dumps], reports)
j = json.loads(out); check("ZLT" in j["match"] and j["member_files_on_server"] == 1, "device_support")
out, _ = core.run_tool(c, 3, "find_member_files", {"query": "X300A"}, KB, [dumps], reports)
j = json.loads(out); check(j["count"] == 2 and j["files"][0]["ref"] == "f1" and "path" not in json.dumps(j), "refs only, no paths")
out, esc = core.run_tool(c, 3, "escalate", {"summary": "ما يدخل", "kind": "خطأ", "model": "ZLT X300A", "refs": ["f1", "f2", "f9"]}, KB, [dumps], reports)
check(esc and len(esc["paths"]) == 2 and json.loads(out)["ok"], "escalate maps refs")
t = core.owner_text(esc, {"id": 3, "first_name": "أبو <x>", "username": "m1"})
check("طلب #" in t and "&lt;x&gt;" in t and "dumps-link.sh ZLT X300A" in t and str(dumps) in t, "owner text")
for _ in range(2): core.run_tool(c, 3, "escalate", {"summary": "s", "kind": "سؤال"}, KB)
out, esc = core.run_tool(c, 3, "escalate", {"summary": "s", "kind": "سؤال"}, KB)
check(esc is None and not json.loads(out)["ok"], "3 tickets/day")

check(core.mask("IMEI 861234567890123 mac AA:BB:CC:DD:EE:FF") == "IMEI ••• mac ••:••", "mask")
check(core.support_line("H155-381", KB).startswith("هواوي"), "support line")
check(core.help_fixes(Path("/nonexistent")) == "", "fixes missing ok")
fx = core.help_fixes(Path(__file__).parent.parent / "miniapp" / "netguide_help.py")
check("النت فصل" in fx, "fixes from netguide_help")
print(f"✓ {ok} اختبار")
