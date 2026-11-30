"""اختبارات زوار الإعلان: python3 live-server/test_adclicks.py"""
import tempfile, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import community as c

c.DB = pathlib.Path(tempfile.mkdtemp()) / "community.db"
from fastapi import HTTPException

assert c.ad_count(7) == 0
r = c.ad_click(7, "device-aaaaaaaa")
assert r == {"count": 1, "new": True}, r
r = c.ad_click(7, "device-aaaaaaaa")        # نفس العضو ← ما يتكرر
assert r == {"count": 1, "new": False}, r
assert c.ad_click(7, "device-bbbbbbbb")["count"] == 2
assert c.ad_click(8, "device-aaaaaaaa")["count"] == 1  # كل إعلان لحاله
assert c.ad_count(7) == 2 and c.ad_count(8) == 1
for bad in ((0, "device-aaaaaaaa"), (7, "x")):
    try:
        c.ad_click(*bad); raise SystemExit("لازم يرفض " + repr(bad))
    except HTTPException:
        pass
print("ok")
