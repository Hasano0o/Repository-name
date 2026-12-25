"""الفني يعدّل/يحذف بياناته بمفتاحه (٦ ديسمبر): python3 live-server/test_techself.py  (يحتاج fastapi + httpx)"""
import json, pathlib, sys, tempfile, time
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import app as A
from fastapi.testclient import TestClient

tmp = pathlib.Path(tempfile.mkdtemp())
A.DATA = tmp; A.TECHS_FILE = tmp / "techs.json"; A.HUB = tmp / "hub"; A.HUB.mkdir()
sent = []
A._tg = lambda m, p: sent.append(p) or {"ok": True}
A._owner = lambda: 1
A._bad_try = lambda req: None
key = "TABCDEF12"
A.TECHS_FILE.write_text(json.dumps({key: {"name": "أبو فهد", "phone": "0550000000", "city": "شرورة", "note": "أنتنا", "kinds": ["antenna"],
                                          "active": True, "listed": True, "expires": int(time.time()) + 9999}}, ensure_ascii=False))
c = TestClient(A.app)

r = c.post("/live-api/app/tech/me", json={"key": "tabcdef12"})
assert r.status_code == 200 and r.json()["name"] == "أبو فهد", r.text
assert c.post("/live-api/app/tech/me", json={"key": "T00000000"}).status_code == 404

body = {"key": key, "name": "أبو فهد للأنتنا", "phone": "0551111111", "city": "شرورة", "areas": "الوديعة",
        "services": "تركيب", "years": "5", "kinds": ["antenna", "repair"], "listed": False}
r = c.post("/live-api/app/tech/update", json=body)
assert r.status_code == 200, r.text
t = json.loads(A.TECHS_FILE.read_text())[key]
assert t["name"] == "أبو فهد للأنتنا" and t["note"] == "تركيب" and t["kinds"] == ["antenna", "repair"] and t["listed"] is False
assert t["active"] and t["expires"], "التعديل ما يلمس التفعيل والانتهاء"
assert any("عدّل" in p.get("text", "") for p in sent)
assert c.get("/live-api/techs").json()["techs"] == [], "المخفي ما يطلع في الدليل"
assert c.post("/live-api/app/tech/update", json={**body, "phone": "123"}).status_code == 400

r = c.post("/live-api/app/tech/delete", json={"key": key})
assert r.status_code == 200 and key not in json.loads(A.TECHS_FILE.read_text())
assert c.post("/live-api/app/tech/me", json={"key": key}).status_code == 404

# إلغاء تسجيل لسا عند المراجعة
r = c.post("/live-api/app/techsignup", json={"name": "سعد", "phone": "0552222222", "city": "نجران", "kinds": ["repair"]})
rid, tok = r.json()["id"], r.json()["token"]
assert c.post(f"/live-api/app/techsignup/{rid}/cancel?token=bad").status_code == 403
assert c.post(f"/live-api/app/techsignup/{rid}/cancel?token={tok}").status_code == 200
rec = json.loads((A.HUB / f"{rid}.json").read_text())
assert rec["status"] == "cancel" and "phone" not in rec["fields"] and "name" not in rec["fields"]
assert c.get(f"/live-api/app/techsignup/{rid}?token={tok}").json()["status"] == "cancel"
# نسيت المفتاح: يوصل التليجرام حقه بس، والرد ما فيه المفتاح
A.TECHS_FILE.write_text(json.dumps({"T11112222": {"name": "عمر", "phone": "0553333333", "city": "الجبيل", "tg": 77}}, ensure_ascii=False))
sent.clear()
r = c.post("/live-api/app/tech/forgot", json={"phone": "+966553333333"})
assert r.status_code == 200 and "T11112222" not in r.text
assert any(p.get("chat_id") == 77 and "T11112222" in p["text"] for p in sent)
assert c.post("/live-api/app/tech/forgot", json={"phone": "12"}).status_code == 400

# أرقام خارج السعودية (٢٥ ديسمبر)
assert [A.norm_phone(v) for v in ("0512345678", "+966 51 234 5678", "٠٥١٢٣٤٥٦٧٨", "00966512345678")] == ["0512345678"] * 4
assert A.norm_phone("218910000000") == A.norm_phone("00218910000000") == "+218910000000"
assert [A.norm_phone(v) for v in ("0910000000", "9661234567", "1234567890", "", "²²²")] == [None] * 5
print("ok")
