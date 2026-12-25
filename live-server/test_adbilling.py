"""فوترة الإعلان — python3 live-server/test_adbilling.py (يحتاج fastapi + httpx، بدون شبكة)"""
import hashlib, hmac, json, pathlib, sys, tempfile, time
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import adbilling as B
from fastapi import FastAPI
from fastapi.testclient import TestClient

B.DATA = pathlib.Path(tempfile.mkdtemp())
D = B.DAY; T = 1_800_000_000
own, usr = [], []

class Fake(B.Store):
    def __init__(s): s.on, s.n, s.down = None, 0, False
    def show(s, ad):
        if s.down: raise OSError
        s.n += 1; s.on = s.n; return s.n
    def hide(s, i):
        if s.down: raise OSError
        if s.on == i: s.on = None
F = Fake()
B.install(F, own.append, lambda u, t: usr.append((u, t)), lambda i: 216)
AD = {"name": "محل", "image_url": "https://x/a.jpg", "whatsapp": "966", "advertiser": 7}
n = [0]
def ev(aid, kind="PAYMENT_SUCCEEDED", ref=None, key=None):
    n[0] += 1
    return {"event_type": kind, "entity_type": "PAYMENT", "entity_id": ref or f"p-{aid}", "event_idempotency_id": key or f"k{n[0]}",
            "data": {"payment": {"id": ref or f"p-{aid}"}, "metadata": {"bandly_ad": aid} if aid else {"user_id": "1"}}}
st = lambda a: B.get(a)["status"]

# الإنشاء والتسعير
a = B.create("A", AD, T); assert (a["price"], a["days"], a["status"]) == (99, 30, "pending")
(B.DATA / "ads_offer_until").write_text("2027-01-31\n")
E = 1801429200                                                         # ٣١ يناير ٢٠٢٧ نهاية اليوم بالرياض
assert B.current_plan(E - 1) == "offer" and B.current_plan(E) == "month"
assert B.create("A", AD, E)["price"] == 99                              # السعر ثابت على الطلب
B.create("B", AD, E); assert B.get("B")["price"] == 499
(B.DATA / "ads_offer_until").write_text("خطأ"); assert B.current_plan(T) == "month"
(B.DATA / "ads_offer_until").unlink(); B.create("C", AD, T)
try: B.create("Z", {"name": "x"}, T); assert 0
except ValueError: pass
b = B.link_body(B.get("B"), "pid"); assert b["max_number_of_payments"] == 1 and b["custom_metadata"] == {"bandly_ad": "B"}

# الدفع: نجاح · تكرار · فشل · مو لنا
assert B.on_event(ev("A", "PAYMENT_FAILED"), T) == "failed" and st("A") == "pending" and F.on is None
e = ev("A"); assert B.on_event(e, T) == "paid" and st("A") == "active" and F.on == 1
assert B.get("A")["paid_until"] == T + 30 * D
k = len(own); assert B.on_event(e, T) == "duplicate" and B.on_event(ev("A", "PAYMENT_MARKED_AS_PAID"), T) == "duplicate" and len(own) == k
assert B.on_event(ev("A", ref="other"), T) == "extra" and "زايدة" in own[-1]
assert B.on_event(ev(""), T) == "ignored" and B.on_event(ev("NOPE"), T) == "unknown"

# الطابور: الثاني ينتظر وما يخسر أيام، والترتيب بالدفع
assert B.on_event(ev("C"), T + D) == "paid" and B.on_event(ev("B"), T + 2 * D) == "paid"
assert st("C") == st("B") == "paid" and F.on == 1
B.tick(T + 26 * D); assert not any("باقي" in x for x in own)
B.tick(T + 27 * D); B.tick(T + 28 * D); assert sum("باقي" in x for x in own) == 1
B.tick(T + 30 * D - 1); assert st("A") == "active"
F.down = True; B.tick(T + 30 * D); assert st("A") == "active" and "⚠️" in own[-1]     # المخزن طايح ← يعيد
F.down = False; B.tick(T + 31 * D)
assert st("A") == "expired" and st("C") == "active" and st("B") == "paid" and F.on == 2
assert B.get("C")["paid_until"] == T + 61 * D and any("216" in t for _, t in usr)

# الاسترجاع يطفي ويطلّع التالي
assert B.on_event(ev("C", "PAYMENT_REFUNDED", ref="other"), T + 32 * D) == "ignored" and st("C") == "active"
assert B.on_event(ev("C", "PAYMENT_REFUNDED"), T + 32 * D) == "refunded" and st("B") == "active" and F.on == 3
assert B.on_event(ev("C"), T + 33 * D) in ("duplicate", "extra") and st("C") == "refunded"     # حدث متأخر ما يرجّعه

# انطفى المخزن وقت الدفع ← الدفعة محفوظة ويشتغل بعدها
B.create("E", AD, T); B.tick(T + 62 * D); F.down = True
assert B.on_event(ev("E"), T + 62 * D) == "paid" and st("E") == "paid"
F.down = False; B.tick(T + 63 * D); assert st("E") == "active" and B.get("E")["paid_until"] == T + 93 * D
B.create("G", AD, T); assert B.cancel("G") and not B.cancel("G") and not B.cancel("E")

# التوقيع عبر HTTP
app = FastAPI(); app.include_router(B.router); c = TestClient(app)
def post(body, sec="s3", t=None, sig=None):
    raw = body if isinstance(body, bytes) else json.dumps(body, ensure_ascii=False).encode(); t = str(t or int(time.time()))
    v = hmac.new(sec.encode(), t.encode() + b"." + raw, hashlib.sha256).hexdigest()
    return c.post("/live-api/ads/hook", content=raw, headers={"X-Webhook-Signature": sig if sig is not None else f"t={t},v1={v}"})
B.create("H", AD)
assert post(ev("H")).status_code == 503                                 # بدون سر = مقفل
(B.DATA / "ads_hook_secret").write_text("s3\n")
for kw in ({"sec": "bad"}, {"sig": ""}, {"sig": "t=x,v1=y"}, {"sig": "zzz"}, {"t": 1000}):
    assert post(ev("H"), **kw).status_code == 403, kw
assert post(b"[]").status_code == 400 and post(b"{x").status_code == 400 and st("H") == "pending"
assert post(ev("H")).json()["result"] == "paid" and st("H") in ("paid", "active")
assert post({"event_type": "PAYMENT_SUCCEEDED", "data": None}).json()["result"] == "ignored"
print("✓ adbilling")
