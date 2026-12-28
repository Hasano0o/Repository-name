"""ربط جهاز ثاني — python3 live-server/test_prolink.py (يحتاج fastapi + httpx)"""
import pathlib, sys, tempfile, time
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import prolink as P
from fastapi import FastAPI
from fastapi.testclient import TestClient

P.DATA = pathlib.Path(tempfile.mkdtemp()); P.CFG = P.DATA / "cfg.json"
P.CFG.write_text('{"rc":{"ios":"appl_abcdefgh12"}}')
A, B = "$RCAnonymousID:" + "a" * 32, "$RCAnonymousID:" + "b" * 32
state = {A: 30, B: None}; up = [True]; calls = []
iso = lambda d: time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() + d * 86400))
def fake(uid, key):
    assert key == "appl_abcdefgh12"; calls.append(uid)
    if not up[0]: raise P.Upstream("down")
    d = state.get(uid)
    return {"subscriber": {"entitlements": {} if d is None else {"pro": {"expires_date": iso(d)}}}}
P.rc_get = fake
app = FastAPI(); app.include_router(P.router); c = TestClient(app)
def go(p, ip="1.1.1.1", **b): return c.post("/live-api/pro/link/" + p, json=b, headers={"x-real-ip": ip})

now = int(time.time() * 1000)
E = lambda **k: {"subscriber": {"entitlements": {"pro": k}}}
assert P.pro_until({}, "pro", now) == 0 and P.pro_until(E(expires_date=iso(-1)), "pro", now) == 0
assert P.pro_until(E(expires_date=iso(-1), grace_period_expires_date=iso(2)), "pro", now) > now
assert P.pro_until(E(expires_date=None), "pro", now) > now and P.pro_until(E(expires_date=iso(1)), "other", now) == 0

assert go("code", uid="x").status_code == 400 and go("code", uid="$RCAnonymousID:../../x").status_code == 400
assert go("code", uid=B).status_code == 402                       # مو مشترك ما يطلع له كود
r = go("code", uid=A).json(); k1 = r["code"]; assert len(k1) == 6 and r["devices"] == []
k2 = go("code", uid=A).json()["code"]
if k1 != k2: assert go("use", code=k1, name="x").status_code == 404   # الجديد يلغي القديم
t1 = go("use", code=k2, name="Galaxy <b>").json(); assert t1["until"] > now
assert go("use", code=k2, name="y").status_code == 404            # مرة وحدة
assert go("check", token=t1["token"]).json()["linked"]
d = go("list", uid=A).json()["devices"]; assert len(d) == 1 and d[0]["name"] == "Galaxy b"
assert t1["token"].encode() not in (P.DATA / "prolink.sqlite").read_bytes()

# نفس الجهاز يعيد الربط = واحد · الثالث مرفوض والكود يبقى لين يفك واحد
t1b = go("use", code=go("code", uid=A).json()["code"], name="Galaxy", token=t1["token"]).json()
assert not go("check", token=t1["token"]).json()["linked"] and len(go("list", uid=A).json()["devices"]) == 1
t2 = go("use", code=go("code", uid=A).json()["code"], name="iPad").json()
k = go("code", uid=A).json()["code"]; assert go("use", code=k, name="3").status_code == 409
ids = go("list", uid=A).json()["devices"]
go("remove", uid=B, id=ids[0]["id"]); assert len(go("list", uid=A).json()["devices"]) == 2   # غيره ما يفك أجهزته
assert len(go("remove", uid=A, id=ids[0]["id"]).json()["devices"]) == 1
assert not go("check", token=t1b["token"]).json()["linked"] and go("use", code=k, name="3").status_code == 200

# انتهى الاشتراك ← يقفل، رجع ← يفتح بدون ربط جديد · RevenueCat طايح ← 503 (التطبيق يكمّل على المحفوظ)
P._cache.clear(); state[A] = None; r = go("check", token=t2["token"]).json(); assert r == {"linked": True, "until": 0}
P._cache.clear(); state[A] = 5; assert go("check", token=t2["token"]).json()["until"] > now
n = len(calls); go("check", token=t2["token"]); assert len(calls) == n
P._cache.clear(); up[0] = False; assert go("check", token=t2["token"]).status_code == 503; up[0] = True
assert go("remove", token=t2["token"]).json()["ok"] and not go("check", token=t2["token"]).json()["linked"]

# انتهاء الكود · التخمين ينقفل
k = go("code", uid=A).json()["code"]; db = P._db(); db.execute("update code set exp=1"); db.commit(); db.close()
assert go("use", code=k, name="z").status_code == 404
for _ in range(P.FAILS_IP): r = go("use", ip="9.9.9.9", code="000000", name="z")
assert go("use", ip="9.9.9.9", code="000000", name="z").status_code == 429
for _ in range(P.CALLS_IP): go("list", ip="7.7.7.7", uid=A)
assert go("list", ip="7.7.7.7", uid=A).status_code == 429
print("✓ prolink")
