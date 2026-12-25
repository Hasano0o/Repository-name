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
    def current(s): return s.on or 0
    def house(s, sid, img): s.img = img; return sid or 900
    def activate(s, i): s.on = i
    def show(s, ad):
        if s.down: raise OSError
        s.n += 1; s.on = s.n; return s.n
    def hide(s, i):
        if s.down: raise OSError
        if s.on == i: s.on = None
F = Fake()
B.store = F; cards, up = [], [True]
B.install(own.append, lambda u, t, url="": usr.append((u, t)), lambda i: 216, lambda a: (cards.append(a) or True) if up[0] else False)
IMG = "https://x/a.jpg"
AD = {"name": "محل", "whatsapp": "0501112222", "advertiser": 7}
yes = lambda a, t: B.decide(a, True, IMG, t)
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

# الدفع أول، والموافقة بعده
assert not yes("A", T)[0] and st("A") == "pending"                       # قبول قبل الدفع ممنوع
assert B.on_event(ev("A", "PAYMENT_FAILED"), T) == "failed" and st("A") == "pending"
up[0] = False; e = ev("A"); assert B.on_event(e, T) == "paid" and st("A") == "paid" and F.on is None and not cards
up[0] = True; B.tick(T); B.tick(T); assert cards == ["A"]                 # بطاقة ما وصلت ← تنعاد مرة وحدة
k = len(own); assert B.on_event(e, T) == "duplicate" and B.on_event(ev("A", "PAYMENT_MARKED_AS_PAID"), T) == "duplicate" and len(own) == k
assert B.on_event(ev("A", ref="other"), T) == "extra" and "زايدة" in own[-1]
assert B.on_event(ev(""), T) == "ignored" and B.on_event(ev("NOPE"), T) == "unknown"
assert not B.decide("A", True, "", T)[0] and st("A") == "paid"            # بدون صورة
assert yes("A", T) == (True, "الإعلان صار ظاهر في التطبيق") and F.on == 1 and B.get("A")["paid_until"] == T + 30 * D
assert not yes("A", T)[0] and not B.decide("A", False)[0]                 # ضغطتين

# الطابور: ما يدخله إلا المقبول، وما يخسر أيام، والترتيب بالدفع
assert B.on_event(ev("C"), T + D) == "paid" and B.on_event(ev("B"), T + 2 * D) == "paid"
assert B.free_at(T + 2 * D) == T + 90 * D
assert "الطابور" in yes("B", T + 3 * D)[1] and "الطابور" in yes("C", T + 4 * D)[1] and F.on == 1
B.tick(T + 26 * D); assert not any("باقي" in x for x in own)
B.tick(T + 27 * D); B.tick(T + 28 * D); assert sum("باقي" in x for x in own) == 1
B.tick(T + 30 * D - 1); assert st("A") == "active"
F.down = True; B.tick(T + 30 * D); assert st("A") == "active" and "⚠️" in own[-1]
F.down = False; B.tick(T + 31 * D)
assert st("A") == "expired" and st("C") == "active" and st("B") == "approved" and F.on == 2
assert B.get("C")["paid_until"] == T + 61 * D and any("216" in t for _, t in usr)

# الاسترجاع يطفي ويطلّع التالي
assert B.on_event(ev("C", "PAYMENT_REFUNDED", ref="other"), T + 32 * D) == "ignored" and st("C") == "active"
assert B.on_event(ev("C", "PAYMENT_REFUNDED"), T + 32 * D) == "refunded" and st("B") == "active" and F.on == 3
assert B.on_event(ev("C"), T + 33 * D) in ("duplicate", "extra") and st("C") == "refunded"

# الرفض بعد الدفع: تنبيه الاسترجاع لحسن والمعلن، وما يطلع أبداً
B.create("R", AD, T); B.on_event(ev("R"), T + 33 * D); ok, m = B.decide("R", False)
assert ok and "99" in m and "p-R" in m and "يرجع لك" in usr[-1][1] and st("R") == "rejected"
B.tick(T + 62 * D); assert st("R") == "rejected" and F.on is None
assert B.on_event(ev("R", "PAYMENT_REFUNDED"), T + 62 * D) == "refunded" and st("R") == "refunded"

# انطفى المخزن وقت القبول ← يشتغل بعدها
B.create("E", AD, T); B.on_event(ev("E"), T + 62 * D); F.down = True
assert yes("E", T + 62 * D)[0] and st("E") == "approved"
F.down = False; B.tick(T + 63 * D); assert st("E") == "active" and B.get("E")["paid_until"] == T + 93 * D

# الواتساب والروابط
assert [B.wa(x) for x in ("0501112222", "501112222", "+966 50 111 2222", "00966501112222", "967712345678")] == ["966501112222"] * 4 + ["967712345678"]
assert B.link_ok("https://a.b/c") and not any(B.link_ok(x) for x in ("http://a", "javascript:x", "https://a b", "", None))

# الإعداد ورابط الدفع
assert not B.enabled(); calls = []
def fake(m, path, body=None):
    calls.append((m, path, body))
    if up[0]: return {"id": f"prod{len(calls)}", "url": "https://streampay.sa/ds/1"}
    raise OSError
B.sp = fake; B.make_products(); B.make_products(); assert len(calls) == 2 and calls[0][2]["prices"] == [{"currency": "SAR", "amount": 99}]
(B.DATA / "streampay_key").write_text("x")
up[0] = False; B.create("L", AD, T); assert B.send_link("L") == ""; up[0] = True; k = len(usr)
B.tick(T + 120); assert B.get("L")["link_url"] and len(usr) == k + 1 and calls[-1][2]["items"][0]["product_id"] == "prod1"
assert B.send_link("L") and len(usr) == k + 1

# بنر «أعلن هنا»
F.on = 12; assert not B.house(True) and not (B.DATA / "ads_house.json").exists()      # ما ينشغل بدون أمر
(B.DATA / "ads_house.json").write_text("{}"); L = T + 63 * D
assert st("E") == "active" and not B.house(True, L) and F.on == 12                       # مدفوع ← ما ينلمس حتى بالأمر
F.on = 5; B.tick(T + 93 * D); assert st("E") == "expired" and F.on == 5; F.on = 12       # إعلان مجاني يدوي ← يبقى
B.tick(T + 94 * D); assert F.on == 12
assert B.house(True, T + 94 * D) and F.on == 900 and "offer" in F.img and B.house_id() == 900
F.on = None; (B.DATA / "ads_offer_until").write_text("2027-01-31"); B.tick(E + D); assert F.on == 900 and "month" in F.img   # انتهى العرض ← بنر بدون سعر
(B.DATA / "ads_offer_until").unlink()
B.create("Q", AD, T); B.on_event(ev("Q"), T + 95 * D); yes("Q", T + 95 * D); assert F.on not in (900, None) and st("Q") == "active"
B.tick(T + 125 * D); assert st("Q") == "expired" and F.on == 900                         # يرجع بعد المدفوع

# التوقيع عبر HTTP
app = FastAPI(); app.include_router(B.router); c = TestClient(app)
def post(body, sec="s3", t=None, sig=None):
    raw = body if isinstance(body, bytes) else json.dumps(body, ensure_ascii=False).encode(); t = str(t or int(time.time()))
    v = hmac.new(sec.encode(), t.encode() + b"." + raw, hashlib.sha256).hexdigest()
    return c.post("/live-api/ads/hook", content=raw, headers={"X-Webhook-Signature": sig if sig is not None else f"t={t},v1={v}"})
B.create("H", AD)
assert c.get("/live-api/ads/price").json() == {"on": False}
assert post(ev("H")).status_code == 503                                 # بدون سر = مقفل
(B.DATA / "ads_hook_secret").write_text("s3\n")
for kw in ({"sec": "bad"}, {"sig": ""}, {"sig": "t=x,v1=y"}, {"sig": "zzz"}, {"t": 1000}):
    assert post(ev("H"), **kw).status_code == 403, kw
assert post(b"[]").status_code == 400 and post(b"{x").status_code == 400 and st("H") == "pending"
assert post(ev("H")).json()["result"] == "paid" and st("H") == "paid"
assert post({"event_type": "PAYMENT_SUCCEEDED", "data": None}).json()["result"] == "ignored"
p = c.get("/live-api/ads/price").json(); assert p["on"] and p["price"] == 99 and p["offer"] and p["starts"] > time.time()
(B.DATA / "ads_off").touch(); assert not B.enabled() and post({"event_type": "X"}).status_code == 200      # الإيقاف ما يضيّع دفعات
print("✓ adbilling")
