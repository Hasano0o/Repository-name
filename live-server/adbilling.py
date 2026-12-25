"""
فوترة الإعلان المميز في Bandly (٢٥ ديسمبر ٢٠٢٦) — StreamPay ← الرسيفر ← موافقة حسن ← الإعلان يشتغل وينتهي لحاله.

الدورة:  pending (ينتظر الدفع) → paid (مدفوع، ينتظر موافقة حسن) → approved (ينتظر دوره) → active → expired
         وجانبي: rejected (مدفوع وانرفض — لازم يرجع المبلغ) · refunded
  POST /live-api/ads/hook    ← StreamPay Webhook (التوقيع بـ data/ads_hook_secret)
  GET  /live-api/ads/price   ← السعر الحالي ومتى يفضى المكان (نموذج «اطلب إعلان»)

- الموافقة بعد الدفع (قرار حسن). بطاقة الإعلان بأزرار القبول/الرفض توصله لما ينجح الدفع بس.
- المدة تبدأ من لحظة ظهور الإعلان — المنتظر ما يخسر أيام. SLOTS = 1: حصري والباقي طابور بترتيب الدفع.
- StreamPay يعيد الإرسال وممكن يلخبط الترتيب ← كل حدث مرة وحدة، والحالات ما ترجع لورا.
- أحداث الدفع اللي ما عليها metadata.bandly_ad (مثل اشتراكات يوصّلك) نتجاهلها.
- مطفي لين يكتمل الإعداد (المفتاح + المنتجات + سر الـ webhook) — وقتها النموذج يشتغل مثل أول.
- التركيب والإيقاف: bash live-server/adbilling.sh   ( --off يوقف الطلبات الجديدة بس، والمدفوع يكمل )
"""
import asyncio
import calendar
import hashlib
import hmac
import json
import sqlite3
import time
import urllib.error
import urllib.request
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request, Response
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

router = APIRouter(prefix="/live-api")


API = "https://stream-app-service.streampay.sa/api/v2"
STORES = "http://127.0.0.1:8096/stores"


def _http(method: str, url: str, body=None, headers=None, timeout=15):
    req = urllib.request.Request(url, method=method, data=None if body is None else json.dumps(body, ensure_ascii=False).encode(),
                                 headers={"Content-Type": "application/json", "Accept": "application/json",
                                          "User-Agent": "Bandly-Ads/1.0 (+https://bandly.store)", **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as x:
        return json.load(x)


PROMO = "https://bandly.store/promo/"


class Store:
    """مخزن الإعلانات اللي يقراه التطبيق (router-manager-api على :8096)"""

    def show(self, ad: dict) -> int:
        """يضيفه مفعّل — الخدمة تطفي غيره بنفسها"""
        return int(_http("POST", STORES + "/", {"name": ad["name"], "image_url": ad["image_url"], "location_url": ad["location_url"],
                                                "whatsapp": ad["whatsapp"], "active": True})["id"])

    def hide(self, store_id: int) -> None:
        try:
            _http("POST", f"{STORES}/{int(store_id)}/deactivate", {})
        except urllib.error.HTTPError as e:
            if e.code != 404:      # محذوف من اللوحة = طافي أصلاً
                raise


    def current(self) -> int:
        """رقم الإعلان الظاهر الحين (0 = المكان فاضي)"""
        r = _http("GET", STORES + "/active")
        return int(r[0]["id"]) if r else 0

    def house(self, sid: int, image: str) -> int:
        """بنر «أعلن هنا» في القائمة وهو طافي — يحدّث الموجود أو يضيف واحد"""
        b = {"name": "أعلن في Bandly", "image_url": image, "location_url": PROMO, "whatsapp": "", "active": False}
        if sid:
            try:
                return int(_http("PUT", f"{STORES}/{sid}", b)["id"])
            except urllib.error.HTTPError as e:
                if e.code != 404:
                    raise
        return int(_http("POST", STORES + "/", b)["id"])

    def activate(self, sid: int) -> None:
        _http("POST", f"{STORES}/{sid}/activate", {})


store = Store()
# تنربط من app.py (install) — وفي الاختبار بدوال وهمية
notify_owner = lambda text: None                 # noqa: E731
notify_user = lambda uid, text, url="": None     # noqa: E731
clicks = lambda store_id: 0                      # noqa: E731
card = lambda aid: True                          # noqa: E731  بطاقة الموافقة لحسن؛ False = ما وصلت (نعيد)


def install(owner, user, count, review):
    global notify_owner, notify_user, clicks, card
    notify_owner, notify_user, clicks, card = owner, user, count, review


def _read(name: str) -> str:
    p = DATA / name
    return p.read_text("utf-8").strip() if p.exists() else ""


def products() -> dict:
    try:
        return json.loads(_read("ads_products.json") or "{}")
    except ValueError:
        return {}


def enabled() -> bool:
    return not (DATA / "ads_off").exists() and bool(_read("streampay_key") and _read("ads_hook_secret")
                                                    and all(products().get(k) for k in PLANS))


def sp(method: str, path: str, body=None):
    return _http(method, API + path, body, {"x-api-key": _read("streampay_key")}, 25)


def make_products() -> dict:
    """ينشئ منتجات الأسعار الناقصة في StreamPay (مرة وحدة)"""
    have = products()
    for k, p in PLANS.items():
        if not have.get(k):
            have[k] = sp("POST", "/products", {"name": p["name"], "type": "ONE_OFF",
                                               "prices": [{"currency": "SAR", "amount": p["price"]}]})["id"]
            (DATA / "ads_products.json").write_text(json.dumps(have), "utf-8")
    return have


def _db() -> sqlite3.Connection:
    DATA.mkdir(exist_ok=True)
    c = sqlite3.connect(DATA / "adbilling.sqlite", timeout=10, isolation_level=None)
    c.row_factory = sqlite3.Row
    c.execute("create table if not exists ev(id text primary key, at integer)")
    c.execute("""create table if not exists ad(
        id text primary key, name text, image_url text, location_url text, whatsapp text, advertiser integer,
        plan text, price integer, days integer, status text, link_url text, payment_ref text,
        store_id integer, created integer, paid_at integer, starts integer, paid_until integer, reminded integer default 0, carded integer default 0)""")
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


def wa(v: str) -> str:
    """05… ← 9665… (رابط wa.me ما يشتغل بالصفر)"""
    d = "".join(ch for ch in str(v or "") if ch.isdigit())
    d = d[2:] if d.startswith("00") else d
    return "966" + d[1:] if len(d) == 10 and d.startswith("05") else "966" + d if len(d) == 9 and d.startswith("5") else d


def link_ok(v: str) -> str:
    v = str(v or "").strip()
    return v if v.lower().startswith("https://") and len(v) <= 500 and not any(c.isspace() for c in v) else ""


def create(aid: str, ad: dict, now: float | None = None) -> dict:
    """طلب جديد بانتظار الدفع. تكرار نفس الطلب يرجّع الموجود. السعر يثبت هنا."""
    old = get(aid)
    if old:
        return old
    plan = current_plan(now)
    p, num = PLANS[plan], wa(ad.get("whatsapp"))
    if not str(ad.get("name") or "").strip() or not 10 <= len(num) <= 15:
        raise ValueError("اكتب الاسم ورقم واتساب صحيح")
    with _Tx() as c:
        c.execute("insert into ad(id,name,location_url,whatsapp,advertiser,plan,price,days,status,created) values(?,?,?,?,?,?,?,?,'pending',?)",
                  (aid, ad["name"].strip()[:60], link_ok(ad.get("location_url")), num, ad.get("advertiser"), plan, p["price"], p["days"],
                   int(now or time.time())))
    return get(aid)


def send_link(aid: str) -> str:
    """ينشئ رابط الدفع ويرسله للمعلن. "" = StreamPay ما رد (الدورة الجاية تعيد)"""
    a = get(aid)
    if not a or a["status"] != "pending":
        return ""
    if a["link_url"]:
        return a["link_url"]
    try:
        url = str(sp("POST", "/payment_links", link_body(a, products()[a["plan"]]))["url"])
        if not url.startswith("https://"):
            raise ValueError("رابط غريب")
    except Exception as e:
        print(f"[ads] link {aid}: {type(e).__name__} {getattr(e, 'code', '')}", flush=True)
        return ""
    with _Tx() as c:
        c.execute("update ad set link_url=? where id=? and link_url is null", (url, aid))
    notify_user(a["advertiser"], f"📢 طلب إعلانك «{a['name']}» جاهز للدفع: {a['price']} ريال لمدة {a['days']} يوم.\n\n"
                "بعد الدفع نراجع الإعلان وننشره، ولو ما انقبل يرجع لك المبلغ كامل.", url)
    return url


def decide(aid: str, ok: bool, image_url: str = "", now: float | None = None) -> tuple[bool, str]:
    """قرار حسن بعد الدفع"""
    if ok and not link_ok(image_url):
        return False, "الإعلان بدون صورة — ما يطلع في التطبيق"
    with _Tx() as c:
        n = c.execute("update ad set status=?, image_url=? where id=? and status='paid'",
                      ("approved" if ok else "rejected", image_url, aid)).rowcount
    a = get(aid)
    if not n:
        return False, f"ما ينفع: حالة الطلب «{a['status'] if a else 'غير موجود'}»"
    if not ok:
        notify_user(a["advertiser"], f"نعتذر، ما قدرنا ننشر إعلانك «{a['name']}».\nمبلغك {a['price']} ريال يرجع لك كامل. للتفاصيل: @hasa_n20")
        return True, f"⚠️ لازم ترجّع له {a['price']} ريال من لوحة StreamPay\nرقم الدفعة: {a['payment_ref']}"
    tick(now)
    a = get(aid)
    if a["status"] == "active":
        return True, "الإعلان صار ظاهر في التطبيق"
    notify_user(a["advertiser"], f"✅ انقبل إعلانك «{a['name']}» وصار في الطابور — يطلع أول ما يفضى المكان، ومدتك كاملة من وقتها.")
    return True, "انقبل وصار في الطابور — يشتغل لحاله أول ما يفضى المكان"


def free_at(now: float | None = None) -> int:
    """متى يبدأ إعلان جديد لو اندفع الحين (تقريبي)"""
    now = int(now or time.time())
    c = _db()
    try:
        end = c.execute("select max(paid_until) from ad where status='active'").fetchone()[0] or now
        q = c.execute("select coalesce(sum(days),0) from ad where status in ('paid','approved')").fetchone()[0]
        return max(now, end) + q * DAY
    finally:
        c.close()


def link_body(ad: dict, product_id: str) -> dict:
    """جسم POST /api/v2/payment_links — دفعة وحدة بس، ورقم الإعلان يرجع لنا في webhook"""
    return {"name": PLANS[ad["plan"]]["name"], "description": f"إعلان: {ad['name']}"[:200],
            "items": [{"product_id": product_id, "quantity": 1}], "currency": "SAR",
            "contact_information_type": "PHONE", "max_number_of_payments": 1,
            "custom_metadata": {"bandly_ad": ad["id"]}}


def house_id() -> int:
    try:
        return int(json.loads(_read("ads_house.json") or "{}").get("id") or 0)
    except ValueError:
        return 0


def house(force: bool = False, now: float | None = None) -> bool:
    """بنر «أعلن هنا»: يطلع لما المكان فاضي بس، وما يشيل إعلان أحد (إلا force = أمر حسن).
    الصورة تتبع السعر: بنر الـ٩٩ يختفي لما ينتهي العرض."""
    f = DATA / "ads_house.json"
    if not f.exists():
        return False
    c = _db()
    try:
        if c.execute("select 1 from ad where status in ('active','approved')").fetchone():
            return False            # إعلان مدفوع — ما ينلمس حتى مع force
    finally:
        c.close()
    h, plan, cur = json.loads(f.read_text() or "{}"), current_plan(now), store.current()
    if cur and cur != h.get("id") and not force:
        return False
    if cur == h.get("id") and cur and h.get("plan") == plan:
        return True
    sid = store.house(h.get("id") or 0, f"{PROMO}banner-{plan}.jpg")
    f.write_text(json.dumps({"id": sid, "plan": plan}))
    store.activate(sid)
    return True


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
        for a in c.execute("select * from ad where status='approved' order by paid_at, rowid limit ?", (max(0, free),)).fetchall():
            try:
                sid = int(store.show(dict(a)))
            except Exception as e:
                owner.append(f"⚠️ إعلان «{a['name']}» مقبول بس ما قدرت أشغّله: {type(e).__name__}")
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
    # بطاقة الموافقة اللي ما وصلت حسن، وروابط الدفع اللي ما انشأت
    c = _db()
    try:
        cards = [x[0] for x in c.execute("select id from ad where status='paid' and carded=0").fetchall()]
        links = [x[0] for x in c.execute("select id from ad where status='pending' and link_url is null and created>? and created<=?", (now - DAY, now - 60)).fetchall()]
    finally:
        c.close()
    for aid in cards:
        if card(aid):
            with _Tx() as c:
                c.execute("update ad set carded=1 where id=?", (aid,))
    for aid in links:
        send_link(aid)
    try:
        house(now=now)
    except Exception as e:
        print(f"[ads] house: {type(e).__name__}", flush=True)
    return owner


async def loop():
    while True:
        await asyncio.sleep(600)
        try:
            await run_in_threadpool(tick)
        except Exception as e:
            print(f"[ads] tick: {type(e).__name__}: {e}", flush=True)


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
    msg, user = "", None
    with _Tx() as c:
        if c.execute("select 1 from ev where id=?", (key,)).fetchone():
            return "duplicate"
        a = c.execute("select * from ad where id=?", (aid,)).fetchone()
        if not a:
            msg, res = f"⚠️ وصل حدث {kind} لإعلان ما أعرفه ({aid[:40]})", "unknown"
        elif kind in PAID_EVENTS:
            if a["status"] == "pending":
                c.execute("update ad set status='paid', paid_at=?, payment_ref=? where id=?", (now, ref, aid))
                user = (a["advertiser"], f"✅ وصل دفعك لإعلان «{a['name']}». نراجعه وننشره قريب.")
                msg, res = f"💵 اندفع إعلان «{a['name']}» · {a['price']} ريال — راجعه تحت 👇", "paid"
            elif a["payment_ref"] == ref:
                res = "duplicate"       # نفس الدفعة بحدث ثاني
            else:
                msg, res = f"⚠️ دفعة زايدة على إعلان «{a['name']}» (حالته {a['status']}) — راجعها في StreamPay", "extra"
        elif kind == "PAYMENT_REFUNDED" and a["status"] in ("paid", "approved", "active", "rejected") and a["payment_ref"] == ref:
            if a["status"] == "active":
                store.hide(a["store_id"])   # لو فشل: rollback و500 ← StreamPay يعيد
            c.execute("update ad set status='refunded' where id=?", (aid,))
            msg, res = f"↩️ استُرجع مبلغ إعلان «{a['name']}» ", "refunded"
        elif kind == "PAYMENT_PARTIALLY_REFUNDED":
            msg, res = f"↩️ استرجاع جزئي لإعلان «{a['name']}» — الإعلان باقي شغال", "partial"
        elif kind in ("PAYMENT_FAILED", "PAYMENT_LINK_PAY_ATTEMPT_FAILED"):
            res = "failed"              # يقدر يعيد من نفس الرابط
        else:
            res = "ignored"
        c.execute("insert into ev values(?,?)", (key, now))
    if msg:
        notify_owner(msg)
    if user:
        notify_user(*user)
    if res in ("paid", "refunded"):
        tick(now)
    return res


@router.post("/ads/hook")
async def hook(req: Request):
    secret = _read("ads_hook_secret")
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


@router.get("/ads/price")
def price():
    if not enabled():
        return {"on": False}
    k = current_plan()
    at = free_at()
    return {"on": True, "price": PLANS[k]["price"], "days": PLANS[k]["days"], "offer": k == "offer", "until": _read("ads_offer_until"),
            "starts": at if at > time.time() + 3600 else 0}


_promo = {"at": 0.0, "d": {}}


def ad_clicks_last(n: int = 3) -> list[int]:
    """ضغطات آخر n إعلانات (أجهزة مختلفة) — بدون بنر «أعلن هنا» نفسه"""
    from community import _ad_db
    c = _ad_db()
    try:
        return [x[0] for x in c.execute("select count(*) from adclicks where ad<>? group by ad order by ad desc limit ?", (house_id(), n))]
    finally:
        c.close()


def numbers() -> dict:
    """أرقام التطبيق للمعلن: مجاميع بس. «اليوم» ناقص لين آخر الليل ← نعرض أمس"""
    import stats
    day = stats._history(stats._today(), {}, 1)
    s = stats.build_summary(day[0]["day"] if day else None)
    act = s["active_today"] or 1
    return {"week": s["active_7d"], "day": s["active_today"], "total": s["total_devices"],
            "sa": round(100 * dict(s["countries"]).get("السعودية", 0) / act), "ios": round(100 * s["os"]["ios"] / act),
            "cities": [k for k, v in s["cities"] if k != "غير محدد" and v >= 5][:6]}


def promo_data() -> dict:
    if time.time() - _promo["at"] > 1800:
        d = {}
        for f in (numbers, lambda: {"clicks": ad_clicks_last()}):
            try:
                d.update(f())
            except Exception as e:
                print(f"[ads] promo: {type(e).__name__}: {e}", flush=True)
        _promo.update(at=time.time(), d=d)
    return _promo["d"]


@router.get("/promo")
async def promo(resp: Response):
    """صفحة bandly.store/promo/ (نطاق ثاني ← CORS). الاسم مو «ads» عشان مانع الإعلانات"""
    resp.headers["Access-Control-Allow-Origin"] = "*"
    k = current_plan()
    return {**await run_in_threadpool(promo_data), "price": PLANS[k]["price"], "days": PLANS[k]["days"], "offer": k == "offer",
            "until": _read("ads_offer_until"), "full": PLANS["month"]["price"], "pay": enabled(),
            "starts": at if (at := free_at()) > time.time() + 3600 else 0}


if __name__ == "__main__":
    import sys
    if "--products" in sys.argv:
        try:
            make_products()
        except urllib.error.HTTPError as e:      # سبب الرفض بدل تتبع الأخطاء (المفتاح ما ينطبع)
            why = " ".join(e.read(600).decode("utf-8", "replace").split())
            print(f"✗ StreamPay رفض: {e.code} · {e.headers.get('server', '')} · {why[:400]}")
            sys.exit(1)
        except OSError as e:
            print(f"✗ StreamPay ما رد: {type(e).__name__}")
            sys.exit(1)
        print("✓ منتجات StreamPay:", ", ".join(f"{PLANS[k]['price']} ريال" for k in make_products() if k in PLANS))
    elif "--house" in sys.argv:
        (DATA / "ads_house.json").exists() or (DATA / "ads_house.json").write_text("{}")
        ok, cur = house(force="now" in sys.argv), store.current()
        print("✓ البنر ظاهر في التطبيق" if ok and cur == house_id() else f"✓ البنر جاهز، ويطلع لحاله لما يفضى المكان (الظاهر الحين إعلان رقم {cur})")
    elif "--house-off" in sys.argv:
        if house_id():
            store.hide(house_id())
        (DATA / "ads_house.json").unlink(missing_ok=True)
        print("✓ انطفى البنر")
    else:
        con = _db()
        for x in con.execute("select * from ad order by created desc limit 20"):
            print(f"{x['status']:9} · {x['price']} ريال · {x['name']} · {x['id']}")
        print("الفوترة:", "شغالة" if enabled() else "طافية", "· السعر الحالي:", PLANS[current_plan()]["price"], "ريال")
