"""
تنبيهات اشتراكات Bandly Pro (١٩ ديسمبر ٢٠٢٦) — RevenueCat ← الرسيفر ← بوت حسن. لآبل وقوقل سوا.

  POST /live-api/pro/hook     ← RevenueCat Webhook (ترويسة Authorization = data/rc_hook_secret)
  python3 prosubs.py --stats  ← كم مشترك الحين

- التركيب: bash live-server/prosubs.sh (يولّد السر ويعيد تشغيل الخدمة) · التراجع: prosubs.sh --off
- ما نحفظ ولا نرسل هوية العضو: رقم العملية محفوظ كبصمة بس.
- RevenueCat يعيد الإرسال لو ما رجعنا 200 (٥ مرات) ← كل حدث له id، وما يوصل حسن مرتين.
- عمليات التجربة (SANDBOX) توصل بعلامة 🧪 وما تدخل في أعداد الملخص اليومي.
"""
import asyncio
import hashlib
import hmac
import html
import json
import sqlite3
import sys
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request

DATA = Path(__file__).resolve().parent / "data"
RIYADH = timezone(timedelta(hours=3))
USD_SAR = 3.75
MAX_BODY = 64_000

router = APIRouter(prefix="/live-api/pro")
_lock = asyncio.Lock()

STORES = {"APP_STORE": "🍎 آيفون", "MAC_APP_STORE": "🍎 ماك", "PLAY_STORE": "🤖 أندرويد"}
COUNTRIES = {"SA": "السعودية", "AE": "الإمارات", "KW": "الكويت", "QA": "قطر", "BH": "البحرين", "OM": "عُمان",
             "YE": "اليمن", "IQ": "العراق", "JO": "الأردن", "EG": "مصر", "MA": "المغرب", "DZ": "الجزائر",
             "TN": "تونس", "LY": "ليبيا", "SD": "السودان", "SY": "سوريا", "LB": "لبنان", "PS": "فلسطين"}
WHY = {"UNSUBSCRIBE": "ألغاه بنفسه", "COMMITMENT_UNSUBSCRIBE": "ألغاه بنفسه", "BILLING_ERROR": "ما انسحب المبلغ",
       "DEVELOPER_INITIATED": "ألغيته أنت", "PRICE_INCREASE": "ما وافق على زيادة السعر",
       "CUSTOMER_SUPPORT": "استرجع المبلغ", "SUBSCRIPTION_PAUSED": "وقّفه مؤقتاً"}


def _secret(name: str) -> str:
    p = DATA / name
    return p.read_text().strip() if p.exists() else ""


def _norm(h: str) -> str:
    """النسخ من شاشة الجوال يكسر السطر أو يطيّح كلمة Bearer ← نقارن السر نفسه بس"""
    h = "".join(h.split())
    return h[6:] if h[:6].lower() == "bearer" else h


def _db() -> sqlite3.Connection:
    DATA.mkdir(exist_ok=True)
    c = sqlite3.connect(DATA / "prosubs.sqlite", timeout=10)
    c.execute("create table if not exists ev(id text primary key, at integer, day text, kind text, sandbox integer, usd real, sent integer)")
    c.execute("create table if not exists sub(k text primary key, at integer, store text, plan text, trial integer, "
              "exp integer, renew integer, sandbox integer)")
    return c


def _num(v) -> float:
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else 0.0


def kind_of(e: dict) -> str:
    """نوع الحدث عندنا ('' = ما يهم حسن)"""
    t = str(e.get("type") or "")
    trial = e.get("period_type") == "TRIAL"
    if t == "INITIAL_PURCHASE":
        return "trial" if trial else "new"
    if t == "RENEWAL":
        return "converted" if e.get("is_trial_conversion") else "renewal"
    if t == "CANCELLATION":
        why = e.get("cancel_reason")
        if why == "CUSTOMER_SUPPORT" or _num(e.get("price")) < 0:
            return "refund"
        return "" if why == "BILLING_ERROR" else "cancel"   # BILLING_ISSUE يوصل لحاله — ما نكرر
    return {"TEST": "test", "UNCANCELLATION": "back", "BILLING_ISSUE": "billing", "EXPIRATION": "expired",
            "PRODUCT_CHANGE": "change", "SUBSCRIPTION_PAUSED": "paused"}.get(t, "")


TITLE = {"trial": "🎁 بدأ تجربة مجانية", "new": "🎉 مشترك جديد", "converted": "💰 التجربة صارت اشتراك مدفوع",
         "renewal": "🔄 تجدد اشتراك", "cancel": "👋 ألغى التجديد", "refund": "↩️ استرجاع مبلغ",
         "back": "💚 رجع عن الإلغاء", "billing": "⚠️ فشل الدفع", "expired": "⌛ انتهى اشتراك",
         "change": "🔁 غيّر باقته", "paused": "⏸️ بيوقف اشتراكه مؤقتاً"}


def plan_of(pid) -> str:
    p = str(pid or "").lower()
    return "سنوي" if "year" in p or "annual" in p else "شهري" if "month" in p else (str(pid or "")[:40] or "—")


def _day(ms) -> str:
    return datetime.fromtimestamp(_num(ms) / 1000, RIYADH).strftime("%Y-%m-%d")


def message(e: dict) -> str:
    k = kind_of(e)
    if k == "test":
        return "✅ <b>Bandly Pro</b>: ربط التنبيهات شغال — أي اشتراك بيوصلك هنا."
    esc = lambda s: html.escape(str(s))
    plan = plan_of(e.get("product_id"))
    if k == "change" and e.get("new_product_id"):
        plan = f"{plan} ← {plan_of(e['new_product_id'])}"
    cc = str(e.get("country_code") or "").upper()
    out = []
    if e.get("environment") == "SANDBOX":
        out.append("🧪 <b>عملية تجربة (مو حقيقية)</b>")
    out.append(f"{TITLE[k]} — <b>Bandly Pro</b>")
    out.append(" · ".join(x for x in [esc(plan), STORES.get(e.get("store"), esc(e.get("store") or "")), esc(COUNTRIES.get(cc, cc))] if x))
    price = _num(e.get("price_in_purchased_currency"))
    if k in ("new", "converted", "renewal", "refund") and price:
        cur = str(e.get("currency") or "")
        out.append(f"💵 {price:g} {'ريال' if cur == 'SAR' else esc(cur)}")
    why = e.get("expiration_reason") if k == "expired" else e.get("cancel_reason") if k == "cancel" else None
    if WHY.get(why):
        out.append(f"السبب: {WHY[why]}")
    exp = e.get("expiration_at_ms")
    if exp and k != "refund":
        lab = {"trial": "تنتهي التجربة", "cancel": "يبقى شغال لين", "expired": "انتهى"}.get(k, "لين")
        if k in ("trial", "new", "converted", "renewal", "cancel", "expired", "back"):
            out.append(f"📅 {lab} {_day(exp)}")
    if e.get("offer_code"):
        out.append(f"🏷️ كود: {esc(str(e['offer_code'])[:40])}")
    return "\n".join(out)


def apply(c: sqlite3.Connection, e: dict, k: str) -> None:
    """يحدّث حالة الاشتراك (الأحداث ممكن توصل مو بالترتيب ← الأقدم ما يغيّر الأحدث)"""
    otx = e.get("original_transaction_id")
    if not otx or k in ("", "test"):
        return
    key = hashlib.sha256(f"{e.get('store')}:{otx}".encode()).hexdigest()[:24]
    at = int(_num(e.get("event_timestamp_ms")))
    old = c.execute("select at from sub where k=?", (key,)).fetchone()
    if old and old[0] > at:
        return
    exp = int(_num(e.get("expiration_at_ms")))
    if k in ("refund", "expired"):
        exp = min(exp or at, at)
    renew = 0 if k in ("cancel", "refund", "expired", "paused") else 1
    c.execute("insert or replace into sub values(?,?,?,?,?,?,?,?)",
              (key, at, str(e.get("store") or ""), plan_of(e.get("product_id")), int(e.get("period_type") == "TRIAL"),
               exp, renew, int(e.get("environment") == "SANDBOX")))


def send_owner(text: str) -> bool:
    tok = _secret("bot_token")
    try:
        owner = int(json.loads((DATA / "config.json").read_text("utf-8")).get("owner_id") or 0)
    except Exception:
        owner = 0
    if not tok or not owner:
        return False
    body = json.dumps({"chat_id": owner, "text": text, "parse_mode": "HTML", "disable_web_page_preview": True}).encode()
    rq = urllib.request.Request(f"https://api.telegram.org/bot{tok}/sendMessage", body, {"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(rq, timeout=15) as r:
            return bool(json.load(r).get("ok"))
    except Exception:
        return False


def handle(e: dict) -> bool:
    """True = خلصنا منه · False = تليجرام ما استقبل (نخلي RevenueCat يعيد)"""
    eid = str(e.get("id") or "")[:80]
    k = kind_of(e)
    if not eid or not k:
        return True
    # عمليات التجربة (SANDBOX): قوقل يجدّد الاشتراك كل ٥ دقايق (لين ٦ مرات) فتنهمر التنبيهات على المالك.
    # نخليه يشوف أول حدث تجربة بس (مشترك جديد/تجربة/اختبار الربط) ونحفظ باقي التجديدات بصمت.
    # الإنتاج الحقيقي ما يتأثر — notify دايماً True له.
    sandbox = e.get("environment") == "SANDBOX"
    notify = (not sandbox) or k in ("new", "trial", "test")
    c = _db()
    try:
        row = c.execute("select sent from ev where id=?", (eid,)).fetchone()
        if row and row[0]:
            return True
        if not row:
            at = int(_num(e.get("event_timestamp_ms"))) or int(time.time() * 1000)
            c.execute("insert into ev values(?,?,?,?,?,?,0)",
                      (eid, at, _day(at), k, int(sandbox), _num(e.get("price"))))
            apply(c, e, k)
            c.commit()
        if notify and not send_owner(message(e)):
            return False
        c.execute("update ev set sent=1 where id=?", (eid,))
        c.commit()
        return True
    finally:
        c.close()


@router.post("/hook")
async def hook(req: Request):
    sec = _secret("rc_hook_secret")
    if not sec:
        raise HTTPException(503)
    got, want = _norm(req.headers.get("authorization", "")), _norm(sec)
    if not want or not hmac.compare_digest(got.encode(), want.encode()):
        # الطول بس (بدون أي حرف من السر) — عشان نعرف من صفحة RevenueCat لو النسخ ناقص
        raise HTTPException(403, f"auth mismatch: got {len(got)} chars, expected {len(want)}")
    raw = await req.body()
    if len(raw) > MAX_BODY:
        raise HTTPException(413)
    try:
        e = json.loads(raw)["event"]
        assert isinstance(e, dict)
    except Exception:
        raise HTTPException(400)
    async with _lock:
        ok = await asyncio.to_thread(handle, e)
    if not ok:
        raise HTTPException(503)
    return {"ok": True}


def summary(day: str | None = None, now_ms: int | None = None) -> str:
    """سطور الملخص اليومي — فاضي لو ما فيه أي عملية حقيقية للحين"""
    if not (DATA / "prosubs.sqlite").exists():
        return ""
    day = day or datetime.now(RIYADH).strftime("%Y-%m-%d")
    now = now_ms or int(time.time() * 1000)
    c = _db()
    try:
        if not c.execute("select 1 from ev where sandbox=0 and kind!='test' limit 1").fetchone():
            return ""
        act = c.execute("select store,plan,trial,renew,exp from sub where sandbox=0 and exp>?", (now,)).fetchall()
        n = dict(c.execute("select kind,count(*) from ev where sandbox=0 and day=? group by kind", (day,)).fetchall())
        usd = lambda w, a: c.execute(f"select coalesce(sum(usd),0) from ev where sandbox=0 and {w}", a).fetchone()[0] * USD_SAR
        today, month = usd("day=?", (day,)), usd("day like ?", (day[:7] + "-%",))
    finally:
        c.close()
    paid = [a for a in act if not a[2]]
    trial = [a for a in act if a[2]]
    going = [a for a in trial if a[3]]                       # ما ألغوا التجديد ← ينخصم منهم آخر التجربة
    soon = sum(1 for a in going if a[4] <= now + 86_400_000)
    ios = sum(1 for a in act if a[0] != "PLAY_STORE")
    out = [f"⭐ <b>Bandly Pro</b>",
           f"  • مشتركين: <b>{len(paid)} مدفوع</b> (شهري {sum(a[1] == 'شهري' for a in paid)} · سنوي {sum(a[1] == 'سنوي' for a in paid)})",
           f"  • {len(trial)} بالتجربة" + (f": {len(going)} مكمّل · {len(trial) - len(going)} ألغى" if trial else "")]
    if soon:
        out.append(f"  • ⏰ <b>{soon}</b> تجربتهم تنتهي خلال 24 ساعة وينخصم منهم")
    out.append(f"  • 🍎 {ios} · 🤖 {len(act) - ios}")
    ev = [(n.get("trial", 0), "تجربة"), (n.get("new", 0) + n.get("converted", 0), "دفع"), (n.get("renewal", 0), "تجديد"),
          (n.get("cancel", 0), "إلغاء"), (n.get("billing", 0), "فشل دفع"), (n.get("refund", 0), "استرجاع")]
    out.append("  • اليوم: " + (" · ".join(f"{v} {t}" for v, t in ev if v) or "ما فيه عمليات"))
    out.append(f"  • المبيعات تقريباً: اليوم {today:.0f} ريال · الشهر {month:.0f} ريال")
    return "\n".join(out)


if __name__ == "__main__" and "--stats" in sys.argv:
    print(summary() or "ما فيه عمليات حقيقية للحين")
