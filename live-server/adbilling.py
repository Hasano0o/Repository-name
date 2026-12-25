"""
فوترة الإعلان المميز في Bandly (٢٥ ديسمبر ٢٠٢٦) — StreamPay ← الرسيفر ← الإعلان يشتغل وينتهي لحاله.

الدورة:  pending (قبله حسن، ينتظر الدفع) → paid (مدفوع، ينتظر دوره) → active → expired
         وجانبي: canceled · refunded
  POST /live-api/ads/hook   ← StreamPay Webhook (التوقيع بـ data/ads_hook_secret)

- الموافقة على المحتوى قبل الدفع: ما ينرسل رابط دفع لإعلان مرفوض، فما نحتاج استرجاع.
- المدة تبدأ من لحظة ظهور الإعلان مو من الدفع — المنتظر في الطابور ما يخسر أيام.
- SLOTS = 1: حصري. الثاني ينتظر في الطابور بترتيب الدفع.
- StreamPay يعيد الإرسال وممكن يلخبط الترتيب ← كل حدث مرة وحدة، والحالات ما ترجع لورا.
- أحداث الدفع اللي ما عليها metadata.bandly_ad (مثل اشتراكات يوصّلك) نتجاهلها.
"""
import calendar
import hashlib
import hmac
import json
import sqlite3
import time
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request
from starlette.concurrency import run_in_threadpool

DATA = Path(__file__).resolve().parent / "data"
DAY = 86400
SLOTS = 1
REMIND = 3 * DAY
MAX_BODY = 256_000
SKEW = 13 * 3600   # أطول إعادة إرسال عندهم ١٢ ساعة

# السعر بالريال (قرار حسن ٢٥ ديسمبر): شهر بـ٩٩ عرض لمدة محدودة، وبعده ٤٩٩. ما فيه أسبوعين.
# إيقاف العرض: ملف data/ads_offer_until فيه تاريخ الانتهاء بتوقيت الرياض (2027-01-31 = آخر يوم). بدون الملف: العرض شغال.
PLANS = {
    "offer": {"price": 99, "days": 30, "name": "إعلان Bandly — شهر (عرض لمدة محدودة)"},
    "month": {"price": 499, "days": 30, "name": "إعلان Bandly — شهر"},
}
PAID_EVENTS = {"PAYMENT_SUCCEEDED", "PAYMENT_MARKED_AS_PAID"}

router = APIRouter(prefix="/live-api/ads")


class Store:
    """مخزن الإعلانات اللي يقراه التطبيق (خدمة :8096) — ينربط في install()."""

    def show(self, ad: dict) -> int:
        """يحط الإعلان ويفعّله لحاله (ويطفي غيره)، ويرجّع رقمه"""
        raise NotImplementedError

    def hide(self, store_id: int) -> None:
        raise NotImplementedError


store = Store()
notify_owner = lambda text: None                 # noqa: E731
notify_user = lambda uid, text: None             # noqa: E731
clicks = lambda store_id: 0                      # noqa: E731


def install(st, owner, user, count):
    global store, notify_owner, notify_user, clicks
    store, notify_owner, notify_user, clicks = st, owner, user, count


def _db() -> sqlite3.Connection:
    DATA.mkdir(exist_ok=True)
    c = sqlite3.connect(DATA / "adbilling.sqlite", timeout=10, isolation_level=None)
    c.row_factory = sqlite3.Row
    c.execute("create table if not exists ev(id text primary key, at integer)")
    c.execute("""create table if not exists ad(
        id text primary key, name text, image_url text, location_url text, whatsapp text, advertiser integer,
        plan text, price integer, days integer, status text, link_url text, payment_ref text,
        store_id integer, created integer, paid_at integer, starts integer, paid_until integer, reminded integer default 0)""")
    return c


class _Tx:
    """قفل كتابة واحد لكل عملية — webhook والمهمة اليومية ما يتداخلون"""

    def __enter__(self):
        self.c = _db()
        self.c.execute("begin immediate")
        return self.c

    def __exit__(self, t, *_):
        self.c.execute("rollback" if t else "commit")
        self.c.close()


def get(aid: str):
    c = _db()
    try:
        r = c.execute("select * from ad where id=?", (aid,)).fetchone()
        return dict(r) if r else None
    finally:
        c.close()


def current_plan(now: float | None = None) -> str:
    """السعر المعمول فيه الحين. السعر يثبت على الطلب وقت قبوله. تاريخ مكتوب غلط ← العرض يوقف (ما نبيع بالغلط بـ٩٩)."""
    p = DATA / "ads_offer_until"
    if not p.exists():
        return "offer"
    try:
        end = calendar.timegm(time.strptime(p.read_text().strip(), "%Y-%m-%d")) - 3 * 3600 + DAY
    except ValueError:
        return "month"
    return "offer" if (now or time.time()) < end else "month"


def create(aid: str, ad: dict, now: float | None = None) -> dict:
    """بعد موافقة حسن على المحتوى. تكرار نفس الطلب يرجّع الموجود."""
    plan = current_plan(now)
    p = PLANS[plan]
    old = get(aid)
    if old:
        return old
    if not (ad.get("name") and ad.get("image_url") and (ad.get("location_url") or ad.get("whatsapp"))):
        raise ValueError("ناقص: الاسم والصورة ورابط أو واتساب")
    with _Tx() as c:
        c.execute("insert into ad(id,name,image_url,location_url,whatsapp,advertiser,plan,price,days,status,created) "
                  "values(?,?,?,?,?,?,?,?,?,'pending',?)",
                  (aid, ad["name"], ad["image_url"], ad.get("location_url", ""), ad.get("whatsapp", ""),
                   ad.get("advertiser"), plan, p["price"], p["days"], int(now or time.time())))
    return get(aid)


def set_link(aid: str, url: str):
    with _Tx() as c:
        c.execute("update ad set link_url=? where id=? and status='pending'", (url, aid))


def cancel(aid: str) -> bool:
    with _Tx() as c:
        return c.execute("update ad set status='canceled' where id=? and status='pending'", (aid,)).rowcount > 0


def link_body(ad: dict, product_id: str) -> dict:
    """جسم POST /api/v2/payment_links — دفعة وحدة بس، ورقم الإعلان يرجع لنا في webhook"""
    return {"name": PLANS[ad["plan"]]["name"], "description": f"إعلان: {ad['name']}"[:200],
            "items": [{"product_id": product_id, "quantity": 1}], "currency": "SAR",
            "contact_information_type": "PHONE", "max_number_of_payments": 1,
            "custom_metadata": {"bandly_ad": ad["id"]}}


def tick(now: float | None = None) -> list[str]:
    """ينهي المنتهي، ويطلّع التالي في الطابور. آمن لو انطلب كل دقيقة."""
    now = int(now or time.time())
    owner, users = [], []
    with _Tx() as c:
        for a in c.execute("select * from ad where status='active' and paid_until<=?", (now,)).fetchall():
            try:
                store.hide(a["store_id"])
            except Exception as e:   # يبقى active ويعيد المحاولة الدورة الجاية
                owner.append(f"⚠️ ما قدرت أطفي إعلان «{a['name']}»: {type(e).__name__}")
                continue
            c.execute("update ad set status='expired' where id=?", (a["id"],))
            n = clicks(a["store_id"])
            owner.append(f"⏹️ انتهى إعلان «{a['name']}» · {n} ضغطة")
            users.append((a["advertiser"], f"انتهت مدة إعلانك «{a['name']}» في Bandly.\nعدد اللي ضغطوا عليه: {n} عضو.\nتبي تجدد؟ أرسل طلب إعلان جديد من البوت."))
        free = SLOTS - c.execute("select count(*) from ad where status='active'").fetchone()[0]
        for a in c.execute("select * from ad where status='paid' order by paid_at, rowid limit ?", (max(0, free),)).fetchall():
            try:
                sid = int(store.show(dict(a)))
            except Exception as e:
                owner.append(f"⚠️ إعلان «{a['name']}» مدفوع بس ما قدرت أشغّله: {type(e).__name__}")
                continue
            end = now + a["days"] * DAY
            c.execute("update ad set status='active', store_id=?, starts=?, paid_until=? where id=?", (sid, now, end, a["id"]))
            till = time.strftime("%Y-%m-%d", time.gmtime(end + 3 * 3600))
            owner.append(f"🟢 اشتغل إعلان «{a['name']}» لين {till}")
            users.append((a["advertiser"], f"🎉 إعلانك «{a['name']}» صار ظاهر في Bandly لين {till}."))
        for a in c.execute("select * from ad where status='active' and reminded=0 and paid_until-?<=? and days*?>?",
                           (now, REMIND, DAY, REMIND)).fetchall():
            c.execute("update ad set reminded=1 where id=?", (a["id"],))
            owner.append(f"⏳ باقي ٣ أيام أو أقل على إعلان «{a['name']}»")
            users.append((a["advertiser"], f"⏳ باقي ٣ أيام أو أقل على انتهاء إعلانك «{a['name']}» · {clicks(a['store_id'])} ضغطة لين الحين."))
    for t in owner:
        notify_owner(t)
    for uid, t in users:
        if uid:
            notify_user(uid, t)
    return owner


def verify(raw: bytes, header: str, secret: str, now: float | None = None) -> bool:
    """X-Webhook-Signature: t=…,v1=… · HMAC-SHA256 على «t.الجسم» كما وصل"""
    parts = dict(x.strip().split("=", 1) for x in (header or "").split(",") if "=" in x)
    t, v = parts.get("t", ""), parts.get("v1", "")
    if not secret or not v or not (t.isascii() and t.isdigit()) or abs((now or time.time()) - int(t)) > SKEW:
        return False
    want = hmac.new(secret.encode(), t.encode() + b"." + raw, hashlib.sha256).hexdigest()
    return hmac.compare_digest(want.encode(), v.encode())


def on_event(e: dict, now: float | None = None) -> str:
    now = int(now or time.time())
    d = e.get("data") if isinstance(e.get("data"), dict) else {}
    meta = d.get("metadata") if isinstance(d.get("metadata"), dict) else {}
    aid, kind = str(meta.get("bandly_ad") or ""), str(e.get("event_type") or "")
    if not aid:
        return "ignored"
    pay = d.get("payment") if isinstance(d.get("payment"), dict) else {}
    ref = str(pay.get("id") or e.get("entity_id") or "")
    key = str(e.get("event_idempotency_id") or f"{kind}:{e.get('entity_id')}")
    msg, off = "", None
    with _Tx() as c:
        if c.execute("select 1 from ev where id=?", (key,)).fetchone():
            return "duplicate"
        a = c.execute("select * from ad where id=?", (aid,)).fetchone()
        if not a:
            msg, res = f"⚠️ وصل حدث {kind} لإعلان ما أعرفه ({aid[:40]})", "unknown"
        elif kind in PAID_EVENTS:
            if a["status"] == "pending":
                c.execute("update ad set status='paid', paid_at=?, payment_ref=? where id=?", (now, ref, aid))
                msg, res = f"💵 اندفع إعلان «{a['name']}» · {a['price']} ريال", "paid"
            elif a["payment_ref"] == ref:
                res = "duplicate"       # نفس الدفعة بحدث ثاني
            else:
                msg, res = f"⚠️ دفعة زايدة على إعلان «{a['name']}» (حالته {a['status']}) — راجعها في StreamPay", "extra"
        elif kind == "PAYMENT_REFUNDED" and a["status"] in ("paid", "active") and a["payment_ref"] == ref:
            if a["status"] == "active":
                store.hide(a["store_id"])   # لو فشل: rollback و500 ← StreamPay يعيد
            c.execute("update ad set status='refunded' where id=?", (aid,))
            msg, res = f"↩️ استُرجع مبلغ إعلان «{a['name']}» وانطفى", "refunded"
        elif kind == "PAYMENT_PARTIALLY_REFUNDED":
            msg, res = f"↩️ استرجاع جزئي لإعلان «{a['name']}» — الإعلان باقي شغال", "partial"
        elif kind in ("PAYMENT_FAILED", "PAYMENT_LINK_PAY_ATTEMPT_FAILED"):
            res = "failed"              # يقدر يعيد من نفس الرابط
        else:
            res = "ignored"
        c.execute("insert into ev values(?,?)", (key, now))
    if msg:
        notify_owner(msg)
    if res in ("paid", "refunded"):
        tick(now)
    return res


@router.post("/hook")
async def hook(req: Request):
    p = DATA / "ads_hook_secret"
    secret = p.read_text().strip() if p.exists() else ""
    if not secret:
        raise HTTPException(503, "off")
    raw = await req.body()
    if len(raw) > MAX_BODY:
        raise HTTPException(413)
    if not verify(raw, req.headers.get("x-webhook-signature", ""), secret):
        raise HTTPException(403)
    try:
        e = json.loads(raw)
    except ValueError:
        raise HTTPException(400)
    if not isinstance(e, dict):
        raise HTTPException(400)
    return {"ok": True, "result": await run_in_threadpool(on_event, e)}
