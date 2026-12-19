"""ملف الفني: الصور والتعليقات والدليل — python3 live-server/test_techprofile.py (يحتاج fastapi + httpx)"""
import json, pathlib, sys, tempfile, time
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import app as A
import techprofile as T
from fastapi.testclient import TestClient

tmp = pathlib.Path(tempfile.mkdtemp())
A.DATA = tmp; A.TECHS_FILE = tmp / "techs.json"; A.RATINGS_FILE = tmp / "ratings.json"; A.TECH_LOG = tmp / "log"; A.TECH_LOG.mkdir()
A.HUB = tmp / "hub"; A.HUB.mkdir(); A.HUB_IMG = tmp / "pub" / "hub"; A.HUB_IMG_URL = "https://x/netguide-images/hub"
sent = []
A._tg = lambda m, p=None, files=None: sent.append((m, p, files)) or {"ok": True}
A._owner = lambda: 1
A._bad_try = lambda req: None
A._hub_auth = lambda req: None
K = "TABCDEF12"
A.TECHS_FILE.write_text(json.dumps({K: {"name": "سالم", "phone": "0550000000", "city": "شرورة", "kinds": ["antenna"], "active": True, "listed": True}}, ensure_ascii=False))
A.RATINGS_FILE.write_text(json.dumps({K: [{"stars": 5, "at": 1, "note": "كلمة خاصة قديمة"}, {"stars": 4, "at": 2, "note": ""}]}, ensure_ascii=False))
c = TestClient(A.app)
JPG = b"\xff\xd8\xff" + b"0" * 500
me = lambda: c.get("/live-api/techs").json()["techs"][0]
techs = lambda: json.loads(A.TECHS_FILE.read_text())

t = me()
assert t["dist"] == [0, 0, 0, 1, 1] and t["photo"] is None and t["works"] == [] and t["rating"] == 4.5
assert K not in json.dumps(c.get("/live-api/techs").json()), "المفتاح ما يطلع في الدليل"
rv = f"/live-api/techs/{t['id']}/reviews"
assert c.get(rv).json() == {"reviews": []}, "الكلمات القديمة الخاصة ما تنشر"
assert c.get("/live-api/techs/bad/reviews").status_code == 404

# تقييم جديد عام: ينشال منه الرقم والرابط، والمالك يقدر يخفيه
s = A.Session("111111", "tok", "x"); s.tech_keys[K] = "سالم"; A.SESSIONS["111111"] = s
assert c.post("/live-api/rate/111111", json={"token": "tok", "stars": 5, "note": "ممتاز 0551234567 www.a.com", "pub": True}).json() == {"ok": True}
got = c.get(rv).json()["reviews"]
assert len(got) == 1 and "055" not in got[0]["note"] and "www" not in got[0]["note"] and got[0]["note"].startswith("ممتاز")
rid = sent[-1][1]["reply_markup"]["inline_keyboard"][0][0]["callback_data"].split(":")[2]
assert c.post(f"/live-api/hub/decide/{rid}", json={"action": "no"}).json()["ok"]
assert c.get(rv).json() == {"reviews": []} and me()["rating_n"] == 3
# نسخة قديمة (بدون pub) ← خاص
s = A.Session("222222", "tok", "x"); s.tech_keys[K] = "سالم"; A.SESSIONS["222222"] = s
c.post("/live-api/rate/222222", json={"token": "tok", "stars": 3, "note": "خاص"})
assert c.get(rv).json() == {"reviews": []}

# تقييم الخدمة بعد التواصل من التطبيق
J = f"/live-api/techs/{t['id']}"
tok = c.post(J + "/job").json()["token"]
rt = lambda tk, stars=5, note="": c.post(J + "/rate", json={"token": tk, "stars": stars, "note": note})
assert rt(tok).status_code == 425, "قبل ساعتين"
def old(h):
    ts = str(int(time.time() - h * 3600)); return f"{ts}.ab{h}.{T._job_sig(t['id'], ts, f'ab{h}')}"
assert rt(old(3)[:-1] + "x").status_code == 403 and rt("١.a.ب").status_code == 403 and rt(old(24 * 91)).status_code == 410
assert rt(old(3), 9).status_code == 400 and rt(old(3), True).status_code == 400
n0 = me()["rating_n"]
assert rt(old(3), 4, "شغل نظيف 0551234567").json() == {"ok": True} and rt(old(3), 1).json()["dup"]
assert me()["rating_n"] == n0 + 1 and "055" not in c.get(rv).json()["reviews"][0]["note"]
rid = sent[-1][1]["reply_markup"]["inline_keyboard"][0][0]["callback_data"].split(":")[2]
assert c.post(f"/live-api/hub/decide/{rid}", json={"action": "no"}).json()["msg"] == "انحذف التقييم" and me()["rating_n"] == n0
assert rt(old(3), 1).json()["dup"], "المحذوف ما يتكرر"
assert rt(old(4), 5).json() == {"ok": True} and "طلب خدمة" in sent[-1][1]["text"]
assert rt(old(5), 5).status_code == 429, "مرتين لنفس الفني بالأسبوع"
assert c.post("/live-api/techs/bad/job").status_code == 404

add = lambda slot, data=JPG, key=K: c.post("/live-api/tech/photos/add", data={"key": key, "slot": slot}, files={"img": ("a.jpg", data)})
assert add("photo", key="T00000000").status_code == 404
assert add("photo", b"<svg onload=1>").status_code == 400
assert add("photo", JPG + b"0" * 2_000_000).status_code == 413
r = add("photo"); assert r.status_code == 200 and r.json()["pending"] == ["photo"], r.text
assert me()["photo"] is None, "ما تطلع قبل الموافقة"
first = sorted(A.HUB.glob("techphoto-*.json"))[0].stem
add("photo")
assert json.loads((A.HUB / f"{first}.json").read_text())["status"] == "cancel", "الجديدة تلغي المنتظرة"
def decide(act):
    kb = json.loads(sent[-1][1]["reply_markup"]); rid = kb["inline_keyboard"][0][0]["callback_data"].split(":")[2]
    return c.post(f"/live-api/hub/decide/{rid}", json={"action": act}).json()
assert decide("ok")["msg"].startswith("انقبلت")
assert me()["photo"].startswith("https://x/netguide-images/techs/")
assert (tmp / "pub" / "techs" / techs()[K]["photo"]).is_file()
assert decide("ok")["ok"] is False, "القرار مرة وحدة"
add("work"); decide("no"); assert me()["works"] == []
add("work"); decide("ok"); assert len(me()["works"]) == 1
assert not list((tmp / "tech_pending").iterdir()), "المنتظرة تنحذف بعد القرار"
f = techs()[K]["works"][0]
assert c.post("/live-api/tech/photos/del", json={"key": K, "f": "../techs.json"}).status_code == 404
assert c.post("/live-api/tech/photos/del", json={"key": K, "f": f}).json()["works"] == []
assert not (tmp / "pub" / "techs" / f).exists()

# الخدمات: تنحفظ، والنسخة القديمة اللي ما ترسلها ما تمسحها
up = {"key": K, "name": "سالم", "phone": "0550000000", "city": "شرورة", "kinds": ["antenna"]}
assert c.post("/live-api/app/tech/update", json={**up, "svc": ["perf", "hack", "antenna"]}).json()["tech"]["svc"] == ["antenna", "perf"]
c.post("/live-api/app/tech/update", json={**up, "years": "3"})
assert me()["svc"] == ["antenna", "perf"]
# الحذف يشيل صوره والمنتظرة
add("work"); pub = tmp / "pub" / "techs" / techs()[K]["photo"]; assert pub.is_file()
c.post("/live-api/app/tech/delete", json={"key": K})
assert not pub.exists() and not list((tmp / "tech_pending").iterdir())
assert c.get("/live-api/tech/photos").status_code == 200
print("ok")
