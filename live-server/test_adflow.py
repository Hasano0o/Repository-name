"""مسار الإعلان كامل عبر app.py: طلب ← رابط دفع ← webhook ← بطاقة حسن ← قبول/رفض — python3 live-server/test_adflow.py (بدون شبكة)"""
import hashlib, hmac, json, os, pathlib, shutil, sys, tempfile, time
from urllib.parse import urlencode
T = pathlib.Path(tempfile.mkdtemp()); src = pathlib.Path(__file__).parent
os.environ["BANDLY_HUB_IMG"] = str(T / "img" / "hub")
for f in list(src.glob("*.py")) + [src / "viewer.html"]:
    shutil.copy(f, T)
sys.path.insert(0, str(T)); os.chdir(T); (T / "data").mkdir()
for k, v in {"bot_token": "1:a", "hub_secret": "hs", "config.json": '{"owner_id": 5}'}.items(): (T / "data" / k).write_text(v)
import app as A, adbilling as B
from fastapi.testclient import TestClient
sent = []; A._tg = lambda m, d=None, files=None: (sent.append((m, d)) or {"ok": True})
class F(B.Store):
    on = None
    def show(s, ad): s.on = ad; return 77
    def hide(s, i): s.on = None
B.store = F(); B.sp = lambda m, p, b=None: {"id": "P", "url": "https://streampay.sa/ds/x"}
c = TestClient(A.app)
def init(uid=9):
    d = {"user": json.dumps({"id": uid, "first_name": "علي"}), "auth_date": str(int(time.time()))}
    k = hmac.new(b"WebAppData", b"1:a", hashlib.sha256).digest()
    d["hash"] = hmac.new(k, "\n".join(f"{a}={b}" for a, b in sorted(d.items())).encode(), hashlib.sha256).hexdigest(); return urlencode(d)
JPG = b"\xff\xd8\xff" + b"0" * 50
def submit(img=JPG, **k):
    return c.post("/live-api/hub/submit", data={"initData": init(), "type": "ad", "shop": "محل <b>", "whatsapp": "0501112222", **k}, files={"img0": ("a.jpg", img)})
decide = lambda rid, a: c.post(f"/live-api/hub/decide/{rid}", json={"action": a}, headers={"x-hub-secret": "hs"}).json()
def paid(rid):
    raw = json.dumps({"event_type": "PAYMENT_SUCCEEDED", "entity_id": "p" + rid, "event_idempotency_id": rid, "data": {"payment": {"id": "p" + rid}, "metadata": {"bandly_ad": rid}}}).encode()
    t = str(int(time.time())); v = hmac.new(b"s", t.encode() + b"." + raw, hashlib.sha256).hexdigest()
    return c.post("/live-api/ads/hook", content=raw, headers={"X-Webhook-Signature": f"t={t},v1={v}"}).json()["result"]

# الفوترة طافية = مثل أول بالضبط
j = submit(plan="شهر").json(); assert "pay_url" not in j and "hub:ok:" in json.dumps(sent)
r = decide(j["id"], "ok"); assert r["ok"] and r["rec"]["type"] == "ad" and B.store.on is None

(T / "data/streampay_key").write_text("k"); (T / "data/ads_hook_secret").write_text("s"); B.make_products(); assert B.enabled()
assert submit(img=b"just text").status_code == 400 and submit(whatsapp="12").status_code == 400
sent.clear(); j = submit().json(); rid = j["id"]
assert j["price"] == 99 and j["pay_url"].startswith("https://") and "hub:ok" not in json.dumps(sent) and sent[-1][1]["chat_id"] == 9
r = decide(rid, "ok"); assert not r["ok"] and B.store.on is None              # ما ينقبل قبل الدفع
sent.clear(); assert paid(rid) == "paid" and paid(rid) == "duplicate"
cards = [d for m, d in sent if "hub:ok:" + rid in json.dumps(d or {})]; assert len(cards) == 1 and cards[0]["chat_id"] == 5 and "&lt;b&gt;" in cards[0]["text"]
r = decide(rid, "ok"); assert r["ok"] and r["rec"]["type"] == "ad_paid" and "ظاهر" in r["msg"]
assert B.store.on["whatsapp"] == "966501112222" and B.store.on["image_url"].endswith(f"/ads/{rid}-0.jpg") and (T / "img/ads" / f"{rid}-0.jpg").exists()
assert not decide(rid, "no")["ok"]
rid = submit().json()["id"]; paid(rid); r = decide(rid, "no"); assert r["ok"] and "ترجّع" in r["msg"] and B.get(rid)["status"] == "rejected"
assert json.loads((T / "data/hub" / f"{rid}.json").read_text())["type"] == "ad"
# أرقام الصفحة: مجاميع بس، وبنر «أعلن هنا» ما ينحسب
import community as C, stats as S
from datetime import datetime, timedelta
y = (datetime.now(S.RIYADH) - timedelta(days=1)).strftime("%Y-%m-%d"); S.DAYS.mkdir(parents=True, exist_ok=True)
(S.DAYS / f"{y}.json").write_text(json.dumps({f"d{i}": {"os": "ios" if i < 6 else "android", "country": "السعودية", "city": "جدة", "brand": "x"} for i in range(10)}))
S.DEVICES.write_text(json.dumps({f"d{i}": {"first": y} for i in range(40)}))
with C._ad_db() as k: k.executemany("insert into adclicks values(?,?,1)", [(a, f"x{i}") for a, m in ((10, 5), (11, 7), (12, 3), (99, 50)) for i in range(m)])
(T / "data/ads_house.json").write_text('{"id": 99}')
r = c.get("/live-api/promo"); j = r.json(); assert r.headers["access-control-allow-origin"] == "*"
assert (j["week"], j["day"], j["total"], j["sa"], j["ios"], j["cities"], j["clicks"]) == (10, 10, 40, 100, 60, ["جدة"], [3, 7, 5]) and j["price"] == 99 and j["pay"], j
assert not any(w in r.text for w in ("d1", "966", "محل"))
print("✓ adflow")
