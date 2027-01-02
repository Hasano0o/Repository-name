"""تنبيهات الاشتراكات — python3 live-server/test_prosubs.py (يحتاج fastapi + httpx)"""
import pathlib, sys, tempfile
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import prosubs as P
import stats as S
from fastapi import FastAPI
from fastapi.testclient import TestClient

P.DATA = pathlib.Path(tempfile.mkdtemp())
sent, up = [], [True]
P.send_owner = lambda t: (sent.append(t) or True) if up[0] else False
app = FastAPI(); app.include_router(P.router); c = TestClient(app)
H = {"Authorization": "Bearer s3cret"}
T0 = 1797670000000; D = 86400000
n = [0]
def ev(type_, otx="A", at=T0, **k):
    n[0] += 1
    return {"id": f"e{n[0]}", "type": type_, "event_timestamp_ms": at, "environment": "PRODUCTION", "store": "PLAY_STORE",
            "period_type": "NORMAL", "product_id": "bandly_pro_monthly:monthly", "original_transaction_id": otx,
            "country_code": "SA", "currency": "SAR", "app_user_id": "$RCAnonymousID:secretuser", "expiration_at_ms": at + 30 * D, **k}
post = lambda e, h=H: c.post("/live-api/pro/hook", json={"event": e, "api_version": "1.0"}, headers=h).status_code

assert post(ev("TEST")) == 503                                   # بدون سر = مقفل
(P.DATA / "rc_hook_secret").write_text("Bearer s3cret\n")
assert post(ev("TEST"), {}) == 403 and post(ev("TEST"), {"Authorization": "Bearer x"}) == 403
assert c.post("/live-api/pro/hook", content=b"{}", headers=H).status_code == 400
assert post(ev("TEST")) == 200 and "شغال" in sent[-1]
for h in ("s3cret", "bearer  s3cret ", "Bearer s3 cret"):                # نسخ الجوال
    assert post(ev("TEST"), {"Authorization": h}) == 200, h
for h in ("", "Bearer", "Bearer s3cre", "Bearer S3cret"):
    r = c.post("/live-api/pro/hook", json={"event": ev("TEST")}, headers={"Authorization": h}); assert r.status_code == 403 and "s3cret" not in r.text
assert P.facts() is None

# آبل + قوقل
t = ev("INITIAL_PURCHASE", period_type="TRIAL", price=0, price_in_purchased_currency=0, expiration_at_ms=T0 + 7 * D)
assert post(t) == 200 and "تجربة مجانية" in sent[-1] and "أندرويد" in sent[-1] and "السعودية" in sent[-1]
assert "✅" not in sent[-1] and "secretuser" not in sent[-1] and "💵" not in sent[-1]
k = len(sent); assert post(t) == 200 and len(sent) == k           # إعادة الإرسال ما تتكرر
assert post(ev("INITIAL_PURCHASE", "B", store="APP_STORE", product_id="bandly_pro_yearly", price=21.33,
               price_in_purchased_currency=79.99)) == 200
assert "آيفون" in sent[-1] and "سنوي" in sent[-1] and "79.99 ريال" in sent[-1] and sent[-1].startswith("✅ 🎉 مشترك جديد")
day = P._day(T0)
s = P.facts(day, T0 + D); assert (s["paid"], s["yearly"], s["trial"], round(s["today"]), s["ios"], s["android"]) == (1, 1, 1, 80, 1, 1), s

# تليجرام طايح ← 503 ويعيد، وبعدها يوصل مرة وحدة
up[0] = False; r = ev("RENEWAL", at=T0 + 7 * D, is_trial_conversion=True, price=2.66, price_in_purchased_currency=9.99)
assert post(r) == 503; up[0] = True; k = len(sent)
assert post(r) == 200 and post(r) == 200 and len(sent) == k + 1 and sent[-1].startswith("✅ 💰 التجربة صارت اشتراك مدفوع")
x = P.facts(day, T0 + 8 * D); assert (x["paid"], x["paid_ios"], x["paid_going"], x["all"]["paid"], x["all"]["trial"], round(x["total"])) == (2, 1, 2, 2, 1, 90), x

# إلغاء ← يبقى شغال · حدث أقدم متأخر ما يخرّب · انتهاء/استرجاع ← ينشال
assert post(ev("CANCELLATION", at=T0 + 9 * D, cancel_reason="UNSUBSCRIBE", expiration_at_ms=T0 + 37 * D)) == 200 and "ألغاه بنفسه" in sent[-1]
assert P.facts(day, T0 + 10 * D)["paid"] == 2
assert post(ev("EXPIRATION", at=T0 + 37 * D, expiration_reason="UNSUBSCRIBE", expiration_at_ms=T0 + 37 * D)) == 200
assert post(ev("RENEWAL", at=T0 + 8 * D, expiration_at_ms=T0 + 99 * D)) == 200
assert P.facts(day, T0 + 38 * D)["paid"] == 0   # الاثنين منتهين، والتجديد المتأخر ما رجّع A
assert post(ev("CANCELLATION", "B", at=T0 + 10 * D, store="APP_STORE", cancel_reason="CUSTOMER_SUPPORT", price=-21.33, price_in_purchased_currency=-79.99)) == 200
assert "استرجاع" in sent[-1] and P.facts(day, T0 + 38 * D)["paid"] == 0

# فشل الدفع مرة وحدة · تجربة المطوّر ما تنحسب · نوع غير معروف ينقبل بصمت
k = len(sent); post(ev("CANCELLATION", "C", cancel_reason="BILLING_ERROR")); post(ev("BILLING_ISSUE", "C")); assert len(sent) == k + 1
b = P.facts(day, T0 + D); assert post(ev("INITIAL_PURCHASE", "Z", environment="SANDBOX", price=2.66)) == 200
assert "🧪" in sent[-1] and "✅" not in sent[-1] and P.facts(day, T0 + D) == b
sb = len(sent)  # تجديد عملية تجربة ما يزعج المالك (قوقل يجدّد الساندبوكس كل ٥ دقايق)
assert post(ev("RENEWAL", "Z", environment="SANDBOX", at=T0 + 300000, expiration_at_ms=T0 + 300000, price=2.66, price_in_purchased_currency=9.99)) == 200 and len(sent) == sb
k = len(sent); assert post(ev("TRANSFER")) == 200 and post(ev("NEW_THING")) == 200 and len(sent) == k
assert post(ev("INITIAL_PURCHASE", "Y", product_id="<b>x", country_code=None, currency=None, price=None, store=None, expiration_at_ms=None)) == 200
assert "&lt;b&gt;" in sent[-1]
# التجربة: مين مكمّل (ينخصم منه) ومين ألغى، وكم تنتهي خلال ٢٤ ساعة
for o in ("T1", "T2", "T3"):
    assert post(ev("INITIAL_PURCHASE", o, at=T0 + 50 * D, period_type="TRIAL", price=0, expiration_at_ms=T0 + 57 * D)) == 200
assert post(ev("CANCELLATION", "T3", at=T0 + 51 * D, period_type="TRIAL", cancel_reason="UNSUBSCRIBE", expiration_at_ms=T0 + 57 * D)) == 200
x = P.facts(P._day(T0 + 51 * D), T0 + 52 * D); assert (x["trial"], x["going"], x["soon"], x["ev"]["cancel"]) == (3, 2, 0, 1), x
x = P.facts(P._day(T0 + 56 * D), T0 + 56.5 * D); assert x["soon"] == 2 and not any(x["ev"].values()), x
assert S._pro(day)["trial"] >= 0
# كود الحملة: يبقى مع الاشتراك لين يدفع حتى لو حدث التحويل وصل بدون كود، والاختبار (SANDBOX) ما ينحسب
Q = dict(period_type="TRIAL", price=0, store="APP_STORE")
for o in ("X1", "X2"):
    assert post(ev("INITIAL_PURCHASE", o, at=T0 + 60 * D, offer_code="X-JAN27", **Q)) == 200 and "كود: X-JAN27" in sent[-1]
assert post(ev("RENEWAL", "X1", at=T0 + 67 * D, is_trial_conversion=True, price=2.66, store="APP_STORE")) == 200
assert post(ev("INITIAL_PURCHASE", "X3", at=T0 + 60 * D, offer_code="X-JAN27", environment="SANDBOX", **Q)) == 200
assert post(ev("RENEWAL", "X4", at=T0 + 67 * D, price=2.66, store="APP_STORE")) == 200                  # وصل قبل حدث الكود
assert post(ev("INITIAL_PURCHASE", "X4", at=T0 + 60 * D, offer_code="X-JAN27", **Q)) == 200
assert P.by_code(P._db()) == [("X-JAN27", 3, 2, 0)], P.by_code(P._db())
assert "X-JAN27: بدأ 3 · دفع 2" in P.listing(T0 + 68 * D)
# قاعدة قديمة بدون عمود الكود تترقى بدون ما تضيع صفوفها
import sqlite3
new, P.DATA = P.DATA, pathlib.Path(tempfile.mkdtemp())
o = sqlite3.connect(P.DATA / "prosubs.sqlite"); o.execute("create table sub(k text primary key, at integer, store text, plan text, trial integer, exp integer, renew integer, sandbox integer)")
o.execute("insert into sub values('k',1,'APP_STORE','شهري',1,2,1,0)"); o.commit(); o.close()
assert P._db().execute("select k,code from sub").fetchall() == [("k", None)] and P.by_code(P._db()) == []
P.DATA = new
print("ok prosubs"); print(next(x for x in sent if "تجربة مجانية" in x)); print(); print(P.facts(day, T0 + D))
