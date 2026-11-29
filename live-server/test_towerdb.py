"""اختبارات towerdb: python3 live-server/test_towerdb.py"""
import tempfile, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import towerdb as t

tmp = pathlib.Path(tempfile.mkdtemp())
t.DATA = tmp
t.DB = tmp / "towerdb.sqlite"
t.OCID_DIR = tmp / "ocid"
t._ocid = None

assert t.grid(17.46731) == 17.468 and t.grid(47.1161) == 47.116

# برج 5000 حقيقي عند (17.50, 47.10) — ٣ أعضاء من ٣ أماكن، الأقرب أقوى
T = (17.50, 47.10)
def ob(dev, lat, lon, rsrp, enb=5000, pci="20"):
    return {"device": dev, "mnc": 4, "lat": lat, "lon": lon,
            "cells": [{"tech": "LTE", "earfcn": "1300", "pci": pci, "enb": enb, "rsrp": rsrp}]}
assert t.add_obs(ob("a", 17.51, 47.10, -80)) == 1
assert t.add_obs(ob("b", 17.48, 47.12, -95)) == 1
assert t.add_obs(ob("c", 17.50, 47.13, -100)) == 1
assert t.add_obs(ob("c", 17.50, 47.13, -90)) == 1        # نفس اليوم/المكان ← أقوى قراءة
# مجاورة بدون رقم برج — تنربط بالبرج من PCI/EARFCN
assert t.add_obs({"device": "d", "mnc": 4, "lat": 17.49, "lon": 47.09, "cells": [{"tech": "LTE", "earfcn": "1300", "pci": "20", "rsrp": -85}]}) == 1
# مرفوضة: خارج السعودية · شبكة غلط · بدون جهاز
assert t.add_obs({**ob("x", 40, 10, -80)}) == 0
assert t.add_obs({**ob("x", 17.5, 47.1, -80), "mnc": 9}) == 0
assert t.add_obs({**ob("", 17.5, 47.1, -80)}) == 0

res = t.near(17.47, 47.12, 10, 4)
assert len(res) == 1, res
tw = res[0]
assert tw["enb"] == 5000 and tw["located"] and tw["points"] == 4 and tw["devs"] == 4 and tw["conf"] == "mid", tw
assert t._km(tw["lat"], tw["lon"], *T) < 2.0, tw          # قريب من الحقيقي
assert tw["cells"] == [{"earfcn": "1300", "pci": "20"}]
assert 0 <= tw["bearing"] < 360 and tw["km"] < 10
assert t.near(17.47, 47.12, 10, 1) == []                     # شركة ثانية

# مكان واحد ← located=False
t.add_obs(ob("z", 17.60, 47.30, -70, enb=7777, pci="99"))
r2 = [x for x in t.near(17.60, 47.30, 5, 4) if x["enb"] == 7777][0]
assert r2["located"] is False

# احتياط OpenCelliD
import gzip
t.OCID_DIR.mkdir()
with gzip.open(t.OCID_DIR / "420.csv.gz", "wt") as f:
    f.write("LTE,420,4,1,%d,0,47.11,17.47,500,5,1,0,0,0\n" % (8888 * 256 + 1))
    f.write("LTE,420,4,1,%d,0,47.10,17.50,500,5,1,0,0,0\n" % (5000 * 256 + 2))  # نفس برجنا — ما يتكرر
t._ocid = None
r3 = t.near(17.47, 47.12, 10, 4)
assert {x["enb"] for x in r3} == {5000, 8888}, r3
assert [x for x in r3 if x["enb"] == 5000][0]["src"] == "bandly"
# by_enb: موقع البرج برقمه (للراوترات بدون TAC)
b = t.by_enb(4, "LTE", 5000)
assert b and b["src"] == "bandly" and t._km(b["lat"], b["lon"], *T) < 2.0, b
assert t.by_enb(4, "LTE", 7777) is None or t.by_enb(4, "LTE", 7777)["src"] == "ocid"  # مكان واحد ما يكفي
assert t.by_enb(4, "LTE", 8888)["src"] == "ocid"
assert t.by_enb(4, "LTE", 4242) is None
print("towerdb OK")
