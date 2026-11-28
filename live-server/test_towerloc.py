"""اختبارات towerloc: python3 live-server/test_towerloc.py"""
import tempfile, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import towerloc as t

tmp = pathlib.Path(tempfile.mkdtemp())
t.TL = tmp / "towerloc"
t.CACHE = t.TL / "cache.json"

assert t.nums("173634354") == [173634354]
assert t.nums("A597D32") == [0xA597D32]
assert t.nums("2301") == [2301, 0x2301]
assert t.nums("") == [] and t.nums("zz") == []

calls = []
def fake(mnc, lac, cell):
    calls.append((mnc, lac, cell))
    # البرج مسجّل بالقطاع ٢ بس، والـ TAC هكس
    if lac == 0x2301 and cell == 678259 * 256 + 2:
        return {"lat": 17.48, "lon": 47.12, "range": 900, "samples": 12}
    return None

r = t.lookup(4, "2301", str(678259 * 256 + 1), fetch=fake)
assert r["lat"] == 17.48 and r["sector"] is True, r
n = len(calls)
r2 = t.lookup(4, "2301", str(678259 * 256 + 1), fetch=fake)  # من الكاش
assert r2 == r and len(calls) == n
assert len(calls) <= 8
assert t.lookup(4, "1", "999", fetch=lambda *a: None) == {"error": "notfound"}
assert t.lookup(9, "1", "999", fetch=fake) == {"error": "bad"}
assert t.lookup(4, "", "999", fetch=fake) == {"error": "bad"}
assert all(t.rate_ok("x", limit=3) for _ in range(3)) and not t.rate_ok("x", limit=3)
print("towerloc OK")
