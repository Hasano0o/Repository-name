"""python3 live-server/test_reportstore.py"""
import os, sys, tempfile, time
from pathlib import Path
sys.path.insert(0, os.path.dirname(__file__))
import reportstore as rs

def run():
    d = Path(tempfile.mkdtemp())
    t1 = "صفحة: onekey\nالسبب: x\ndriver: A\n\nCODE" * 1
    t2 = "صفحة: onekey\nالسبب: y\ndriver: B\n\nCODE"
    n1, dup1 = rs.save_report(d, "page-onekey", "cap", t1)
    n2, dup2 = rs.save_report(d, "page-onekey", "cap", t2)
    assert n1 == n2 and not dup1 and dup2, (n1, n2, dup1, dup2)
    n3, dup3 = rs.save_report(d, "page-onekey", "cap", "h\n\nOTHER")
    assert n3 != n1 and not dup3
    assert len(list(d.glob("bandly-page-*.txt"))) == 2
    # غير الصفحات: كل تقرير ملف لحاله بالوقت
    a, _ = rs.save_report(d, "add-login", "cap", "x", now=time.time())
    assert a.startswith("bandly-add-login-") and (d / a).exists()
    # الحدود منفصلة: صفحات كثيرة ما تمسح add-login
    rs.KEEP_PAGES = 3
    for i in range(10):
        rs.save_report(d, "page-p%d" % i, "cap", "h\n\nC%d" % i)
    assert (d / a).exists()
    assert len(list(d.glob("bandly-page-*.txt"))) == 3
    print("ok reportstore")

run()
