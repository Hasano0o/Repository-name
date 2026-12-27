"""
إحصائيات استخدام Bandly — كم جهاز فتح التطبيق، ومن أي مدينة، وأي جوالات وراوترات.

  POST /live-api/stats/ping      ← التطبيق يرسلها مرة باليوم
  GET  /live-api/stats/summary   ← ملخص (يحتاج x-hub-secret)
  GET  /live-api/stats/report    ← نفس الملخص كنص جاهز (أمر /stats في البوت)

ما نستقبل اسم ولا رقم ولا موقع GPS، والآي بي ما ينحفظ (نطلع منه الدولة بس): معرّف عشوائي للتطبيق + المدينة اللي اختارها
المستخدم بنفسه + نوع الجوال ونوع النظام ونسخته ونسخة التطبيق + نوع الراوتر.
وكل يوم الساعة ١١:٥٠ مساءً (توقيت الرياض) يوصل للمالك ملخص اليوم في البوت.
"""
import asyncio
import html
import json
import re
import subprocess
from functools import lru_cache
import time
import urllib.error
import urllib.request
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request

DATA = Path(__file__).resolve().parent / "data"
ST = DATA / "stats"
DAYS = ST / "days"
DEVICES = ST / "devices.json"
RIYADH = timezone(timedelta(hours=3))
KEEP_DAYS = 120

router = APIRouter(prefix="/live-api/stats")
_hits: dict[str, list[float]] = {}
_lock = asyncio.Lock()


def _today() -> str:
    return datetime.now(RIYADH).strftime("%Y-%m-%d")


def _load(p: Path, default):
    try:
        return json.loads(p.read_text("utf-8"))
    except Exception:
        return default


def _save(p: Path, obj) -> None:
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False), "utf-8")
    tmp.replace(p)


def _clean(v, n: int = 40) -> str:
    """نص قصير بدون رموز تحكم أو HTML."""
    s = re.sub(r"[\x00-\x1f<>]", "", str(v or "")).strip()
    return s[:n]


def _ip(req: Request) -> str:
    # نثق فقط بعنوان X-Real-IP الذي يضعه Nginx من $remote_addr.
    # لا نستخدم X-Forwarded-For لأن العميل يستطيع إرساله بنفسه.
    real = (req.headers.get("x-real-ip") or "").strip()
    if real:
        return real
    return req.client.host if req.client else "?"


COUNTRY_AR = {
    "SA": "السعودية", "AE": "الإمارات", "KW": "الكويت", "QA": "قطر", "BH": "البحرين",
    "OM": "عُمان", "YE": "اليمن", "EG": "مصر", "JO": "الأردن", "IQ": "العراق",
    "SY": "سوريا", "LB": "لبنان", "SD": "السودان", "MA": "المغرب", "DZ": "الجزائر",
    "TN": "تونس", "LY": "ليبيا", "US": "أمريكا", "GB": "بريطانيا", "DE": "ألمانيا",
    "FR": "فرنسا", "NL": "هولندا", "IE": "أيرلندا", "TR": "تركيا", "IN": "الهند", "PK": "باكستان",
}


@lru_cache(maxsize=4096)
def _country(ip: str) -> str:
    """الدولة فقط من الآي بي (قاعدة محلية، بدون اتصال خارجي). الآي بي نفسه ما ينحفظ."""
    if not ip or ip == "?" or ip.startswith(("127.", "10.", "192.168.")) or ip == "::1":
        return ""
    try:
        cmd = ["geoiplookup6" if ":" in ip else "geoiplookup", ip]
        out = subprocess.run(cmd, capture_output=True, text=True, timeout=3).stdout
        m = re.search(r":\s*([A-Z]{2}),\s*([^\n]+)", out)
        if not m:
            return ""
        return COUNTRY_AR.get(m.group(1), m.group(2).strip()[:24])
    except Exception:
        return ""


@router.post("/ping")
async def ping(req: Request):
    # إحصائية صغيرة جدًا؛ لا يوجد سبب لقبول body كبير.
    # نرفض قبل req.json() لتجنب قراءة payload ضخم إلى الذاكرة.
    MAX_BODY = 64 * 1024
    raw_len = (req.headers.get("content-length") or "").strip()
    if raw_len:
        try:
            if int(raw_len) > MAX_BODY:
                raise HTTPException(413, "الطلب كبير جدًا")
        except ValueError:
            raise HTTPException(400, "حجم طلب غير صالح")

    ip = _ip(req)
    now = time.time()
    lst = [t for t in _hits.get(ip, []) if now - t < 3600]
    if len(lst) >= 30:
        raise HTTPException(429)
    lst.append(now)
    _hits[ip] = lst
    try:
        b = await req.json()
    except Exception:
        raise HTTPException(400)
    did = _clean(b.get("id"), 32)
    if not re.fullmatch(r"[a-z0-9]{12,32}", did):
        raise HTTPException(400)
    routers = [_clean(x, 24) for x in (b.get("routers") or [])[:6] if isinstance(x, str)]
    logins = [_clean(x, 24) for x in (b.get("logins") or [])[:6] if isinstance(x, str)]
    screens: dict[str, int] = {}
    raw_sc = b.get("screens")
    if isinstance(raw_sc, dict):
        for k, v in list(raw_sc.items())[:60]:
            name = _clean(k, 30)
            if name and isinstance(v, (int, float)) and v > 0:
                screens[name] = min(int(v), 500)
    country = await asyncio.to_thread(_country, ip)
    rec = {
        "country": country,
        "city": _clean(b.get("city"), 30),
        "brand": _clean(b.get("brand"), 24),
        "model": _clean(b.get("model"), 40),
        "android": _clean(b.get("android"), 10),
        "os": _clean(b.get("os"), 8).lower(),
        "app": _clean(b.get("app"), 16),
        "update": _clean(b.get("update"), 24),
        "routers": routers,
        "logins": logins,
        "login_ever": bool(b.get("loginEver")),
        "new_app": "logins" in b,
        "screens": screens,
        "blocker": _clean(b.get("blocker"), 16),
        "blocker_note": _clean(b.get("blockerNote"), 40),
        "add_step": _clean(b.get("addStep"), 10),
        "at": int(now),
    }
    day = _today()
    async with _lock:
        dp = DAYS / f"{day}.json"
        d = _load(dp, {})
        # لو الجهاز أرسل مرتين بنفس اليوم نجمع العدادات بدل ما نمسح الأولى
        prev = (d.get(did) or {}).get("screens") or {}
        for k, v in prev.items():
            rec["screens"][k] = min(rec["screens"].get(k, 0) + int(v), 1000)
        d[did] = rec
        _save(dp, d)
        devs = _load(DEVICES, {})
        old = devs.get(did) or {}
        devs[did] = {"first": old.get("first") or day, "last": day, "city": rec["city"] or old.get("city", "")}
        _save(DEVICES, devs)
    return {"ok": True}


def _os(r: dict) -> str:
    """آيفون ولا أندرويد — النسخ القديمة من التطبيق ما ترسل النوع، فنستنتجه:
    الآيفون يرسل الشركة فاضية ونسخة فيها نقطة (18.3.1 / 26.5)."""
    o = (r.get("os") or "").lower()
    if o in ("ios", "android"):
        return o
    v = r.get("android") or ""
    return "ios" if not r.get("brand") and "." in v else "android"


# شاشات ما لها عنوان في SCREENS بالتطبيق — تنرسل باسم المسار
# والأسماء القديمة (قبل ٢٧ ديسمبر) تنجمع مع الجديدة عشان الأداة ما تطلع مرتين
_SCREEN_FIX = {"details": "التفاصيل", "hunt": "صيد الإشارة",
               "الأساسي والثانوي": "غيّر التردد", "الترددات": "تثبيت الترددات"}


def build_summary(day: str | None = None) -> dict:
    day = day or _today()
    d = _load(DAYS / f"{day}.json", {})
    devs = _load(DEVICES, {})
    week_ago = (datetime.now(RIYADH) - timedelta(days=6)).strftime("%Y-%m-%d")
    week = set()
    blockers: dict[str, tuple[str, str, str, bool]] = {}  # جهاز ← (الجواب، الملاحظة، اليوم، دخل راوتره؟)
    opens: Counter = Counter()
    users: dict[str, set] = {}
    for p in DAYS.glob("*.json"):
        if p.stem >= week_ago:
            wd = _load(p, {})
            week |= set(wd.keys())
            for did_, r in wd.items():
                if r.get("blocker") and (did_ not in blockers or blockers[did_][2] < p.stem):
                    blockers[did_] = (r["blocker"], r.get("blocker_note") or "", p.stem, bool(r.get("login_ever")))
                for k, v in (r.get("screens") or {}).items():
                    k = _SCREEN_FIX.get(k, k)
                    opens[k] += int(v)
                    users.setdefault(k, set()).add(did_)
    recs = list(d.values())
    for r in recs:
        r["os"] = _os(r)
        if r["os"] == "ios" and not r.get("brand"):
            r["brand"] = "Apple"
    top = lambda key, n=6, rs=None: Counter((r.get(key) or "غير محدد") for r in (recs if rs is None else rs)).most_common(n)
    ios = [r for r in recs if r["os"] == "ios"]
    andr = [r for r in recs if r["os"] != "ios"]
    return {
        "day": day,
        "active_today": len(d),
        "new_today": sum(1 for v in devs.values() if v.get("first") == day),
        "active_7d": len(week),
        "total_devices": len(devs),
        "countries": top("country", 8),
        "cities": top("city", 8),
        "brands": top("brand"),
        "os": {"ios": len(ios), "android": len(andr)},
        "ios_ver": top("android", 6, ios),
        "android": top("android", 6, andr),
        "app": top("update", 4),
        "routers": Counter(x for r in recs for x in (r.get("routers") or [])).most_common(6),
        "funnel": _funnel(recs),
        "screens": [(k, v, len(users.get(k, ()))) for k, v in opens.most_common(25)],
        # «ليش ما أضافوا» = اللي لسا ما دخلوا راوترهم بس · واللي حلّوها بعدين ينعدّون لحالهم
        "blockers": Counter(b for b, _, _, ok in blockers.values() if not ok).most_common(),
        "blockers_solved": Counter(b for b, _, _, ok in blockers.values() if ok).most_common(),
        "blocker_notes": Counter(n for b, n, _, ok in blockers.values() if n and not ok).most_common(8),
        "history": _history(day, devs),
    }


DEMO_NAMES = {"راوتر تجريبي", "Demo", "demo"}


def _funnel(recs: list[dict]) -> dict:
    """الدخول الحقيقي للراوتر — بس من الأجهزة اللي عندها النسخة الجديدة (ترسل logins)."""
    rs = [r for r in recs if r.get("new_app")]
    real = lambda r: [x for x in (r.get("routers") or []) if x not in DEMO_NAMES]
    logged_today = [r for r in rs if r.get("logins")]
    return {
        "tracked": len(rs),
        "logged_today": len(logged_today),
        "logged_ever": sum(1 for r in rs if r.get("login_ever")),
        "by_router": Counter(x for r in logged_today for x in r["logins"]).most_common(6),
        "added_no_login": sum(1 for r in rs if real(r) and not r.get("login_ever")),
        "demo_only": sum(1 for r in rs if (r.get("routers") or []) and not real(r)),
        "none": sum(1 for r in rs if not (r.get("routers") or [])),
        # وين وقفوا في «إضافة راوتر» — اللي ما دخلوا راوترهم أبداً
        "steps": Counter(r.get("add_step") or "never" for r in rs if not r.get("login_ever")).most_common(),
    }


WD_AR = ["الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت", "الأحد"]


def _history(day: str, devs: dict, n: int = 7) -> list[dict]:
    """الأيام اللي قبل اليوم (الأحدث أول): كم نشط وكم جديد في كل يوم."""
    base = datetime.strptime(day, "%Y-%m-%d")
    firsts = Counter(v.get("first") for v in devs.values())
    out = []
    for i in range(1, n + 1):
        dt = base - timedelta(days=i)
        k = dt.strftime("%Y-%m-%d")
        p = DAYS / f"{k}.json"
        if not p.exists():
            continue
        out.append({"day": k, "wd": WD_AR[dt.weekday()], "active": len(_load(p, {})), "new": firsts.get(k, 0)})
    return out


def _secret(name: str) -> str:
    p = DATA / name
    return p.read_text().strip() if p.exists() else ""


@router.get("/summary")
async def summary(req: Request, day: str | None = None):
    sec = _secret("hub_secret")
    import secrets as _s
    if not sec or not _s.compare_digest(req.headers.get("x-hub-secret", ""), sec):
        raise HTTPException(403)
    if day and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", day):
        raise HTTPException(400)
    return build_summary(day)


MONTH_AR = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"]
STEP_AR = {"never": "ما فتح «إضافة راوتر»", "opened": "فتحها وطلع", "notfound": "مو على واي فاي الراوتر",
           "found": "لقينا راوتره وما ضغط «اتصل»", "tried": "طلع قبل النتيجة", "failed": "فشل الدخول"}
BLOCK_AR = {"none": "ما عنده راوتر الحين", "unsupported": "راوتره مو موجود", "howto": "ما عرف كيف يضيفه", "browsing": "يتفرج بس"}


def _pct(a: int, b: int) -> str:
    return f"{round(a / b * 100)}%" if b else "—"


def _fold(title: str, rows: list[str]) -> str:
    """قسم مطوي في تيليجرام — تطلع أول ثلاث سطور والباقي بضغطة"""
    return f"<blockquote expandable><b>{title}</b>\n" + "\n".join(rows) + "</blockquote>" if rows else ""


def _fmt(s: dict) -> str:
    """التقرير اليومي (ترتيب ٢٧ ديسمبر، طلب حسن): الخلاصة فوق، والتفاصيل أقسام مطوية.
    الاشتراكات تنحط بعد العنوان مباشرة (_with_pro). حد تيليجرام ٤٠٩٦ حرف."""
    e = lambda x: html.escape(str(x), quote=False)
    pairs = lambda ps: [f"{e(k)}: {v}" for k, v in ps or []]
    dt = datetime.strptime(s["day"], "%Y-%m-%d")
    hist = s.get("history") or []
    y = hist[0] if hist and hist[0]["day"] == (dt - timedelta(days=1)).strftime("%Y-%m-%d") else None

    # اليوم لسا ما خلص (/stats بالنهار) ← ما نقارنه بأمس كامل، كان يطلع «↓922» بعد نص الليل
    clock = datetime.now(RIYADH)
    partial = s["day"] == clock.strftime("%Y-%m-%d") and clock.hour < 23

    def diff(now: int, key: str) -> str:
        if not y or partial:
            return ""
        d = now - y[key]
        return f" ({'↑' if d > 0 else '↓'}{abs(d)})" if d else " (=)"

    act = s["active_today"]
    os_ = s["os"]
    out = [f"📊 <b>Bandly — {WD_AR[dt.weekday()]} {dt.day} {MONTH_AR[dt.month - 1]}</b>" + (f" · لين {clock:%H:%M}" if partial else ""),
           f"👥 <b>الأعضاء</b>\n"
           f"  • نشط اليوم: <b>{act}</b>{diff(act, 'active')}\n"
           f"  • جديد اليوم: <b>{s['new_today']}</b>{diff(s['new_today'], 'new')}\n"
           f"  • آخر 7 أيام: {s['active_7d']} · الكل: {s['total_devices']}\n"
           f"  • 🍎 {os_['ios']} ({_pct(os_['ios'], act)}) · 🤖 {os_['android']} ({_pct(os_['android'], act)})"]

    fu = s.get("funnel") or {}
    steps = dict(fu.get("steps") or [])
    n = fu.get("tracked") or 0
    if n:
        out.append(f"🔐 <b>دخول الراوتر</b>\n"
                   f"  • دخلوا اليوم: <b>{fu['logged_today']}</b> من {n} ({_pct(fu['logged_today'], n)})\n"
                   f"  • دخلوا ولو مرة: {fu['logged_ever']} ({_pct(fu['logged_ever'], n)})\n"
                   f"  • ما دخلوا أبداً: <b>{n - fu['logged_ever']}</b>")

    sc = s.get("screens") or []
    if sc:
        out.append("🧭 <b>أكثر 5 أدوات</b> (آخر 7 أيام)\n" + "\n".join(
            f"  {i}. {e(k)} — {u} جهاز" for i, (k, _v, u) in enumerate(sorted(sc, key=lambda x: -x[2])[:5], 1)))

    # ═══ التفاصيل ═══
    det = []
    if steps:
        rows = [f"{STEP_AR.get(k, e(k))}: {v}" for k, v in fu["steps"]]
        bl = s.get("blockers") or []
        if bl:
            rows.append("السبب بكلامهم (آخر 7 أيام):")
            rows += [f"  {BLOCK_AR.get(k, e(k))}: {v}" for k, v in bl]
        solved = sum(v for _, v in s.get("blockers_solved") or [])
        if solved:
            rows.append(f"✅ جاوبوا وبعدين دخلوا: {solved}")
        notes = s.get("blocker_notes") or []
        if notes:
            rows.append("طلبوا: " + "، ".join(f"{e(t)} ({c})" for t, c in notes))
        det.append(_fold("🪜 ليش ما دخلوا؟", rows))
    det.append(_fold("📶 الراوترات", pairs(s.get("routers")) + (
        ["دخلوا فعلاً اليوم:"] + ["  " + x for x in pairs(fu.get("by_router"))] if fu.get("by_router") else [])))
    det.append(_fold("🌍 الدول والمدن", pairs(s.get("countries")) + ["المدن:"] + ["  " + x for x in pairs(s.get("cities"))]
                     if s.get("countries") or s.get("cities") else []))
    det.append(_fold("🧭 كل الأدوات (أجهزة · فتحات)", [f"{i}. {e(k)}: {u} · {v}" for i, (k, v, u) in enumerate(sorted(sc, key=lambda x: -x[2]), 1)]))
    j = lambda ps: " · ".join(f"{e(k)} ({v})" for k, v in ps or []) or "—"
    det.append(_fold("📱 الجوالات والنسخ", [f"الشركات: {j(s.get('brands'))}", f"🍎 {j(s.get('ios_ver'))}", f"🤖 {j(s.get('android'))}"]))
    if hist:
        avg = round(sum(h["active"] for h in hist) / len(hist))
        det.append(_fold(f"📈 آخر {len(hist)} أيام (متوسط {avg})",
                         [f"{h['wd']} {int(h['day'][8:])}/{int(h['day'][5:7])}: {h['active']} نشط · {h['new']} جديد" for h in hist]))
    det = [x for x in det if x]
    text = "\n\n".join(out)
    # لو طال (نادر) ننقص من الأقسام الأخيرة بدل ما يرفض تيليجرام الرسالة كلها — نخلي مكان للاشتراكات
    while det and len(re.sub(r"<[^>]+>", "", text + "\n".join(det))) > 3500:
        det.pop()
    return text + ("\n\n" + "\n".join(det) if det else "")


def _with_pro(text: str, day: str | None) -> str:
    """يضيف سطور الاشتراكات (prosubs) — أي خطأ فيها ما يوقف التقرير"""
    try:
        from prosubs import summary
        x = summary(day)
        if not x:
            return text
        # بعد العنوان على طول (الاشتراكات أهم سطر) — ولو النص غير التقرير تنضاف في الآخر
        head, sep, rest = text.partition("\n\n")
        return f"{head}\n\n{x}\n\n{rest}" if sep and head.startswith("📊") else f"{text}\n\n{x}"
    except Exception:
        return text


@router.get("/report")
async def report(req: Request, day: str | None = None):
    """التقرير جاهز كنص — يطلبه البوت بأمر /stats أي وقت."""
    sec = _secret("hub_secret")
    import secrets as _s
    if not sec or not _s.compare_digest(req.headers.get("x-hub-secret", ""), sec):
        raise HTTPException(403)
    if day and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", day):
        raise HTTPException(400)
    return {"text": _with_pro(_fmt(build_summary(day)), day)}


def _send_owner(text: str, kb: list | None = None) -> None:
    tok = _secret("bot_token")
    owner = int((_load(DATA / "config.json", {}) or {}).get("owner_id") or 0)
    if not tok or not owner:
        return
    # الأزرار (bi:…) يستقبلها البوت نفسه — miniapp/netguide_intel.py
    mk = {"reply_markup": {"inline_keyboard": [[{"text": b["t"], "callback_data": b["c"]} for b in r] for r in kb]}} if kb else {}
    body = json.dumps({"chat_id": owner, "text": text, "parse_mode": "HTML", **mk}).encode()
    rq = urllib.request.Request(f"https://api.telegram.org/bot{tok}/sendMessage", body,
                                {"Content-Type": "application/json"})
    try:
        urllib.request.urlopen(rq, timeout=15).read()
        return
    except urllib.error.HTTPError as ex:
        if ex.code != 400:
            return
    except Exception:
        return
    # تيليجرام رفض التنسيق ← نرسله نص عادي بدل ما يضيع تقرير اليوم
    plain = html.unescape(re.sub(r"<[^>]+>", "", text))[:4000]
    rq = urllib.request.Request(f"https://api.telegram.org/bot{tok}/sendMessage", json.dumps({"chat_id": owner, "text": plain, **mk}).encode(),
                                {"Content-Type": "application/json"})
    try:
        urllib.request.urlopen(rq, timeout=15).read()
    except Exception:
        pass


def _prune() -> None:
    cut = (datetime.now(RIYADH) - timedelta(days=KEEP_DAYS)).strftime("%Y-%m-%d")
    for p in DAYS.glob("*.json"):
        if p.stem < cut:
            p.unlink(missing_ok=True)


async def daily_loop() -> None:
    """يرسل ملخص اليوم للمالك الساعة ١١:٥٠ مساءً بتوقيت الرياض."""
    sent = ""
    while True:
        await asyncio.sleep(60)
        now = datetime.now(RIYADH)
        day = now.strftime("%Y-%m-%d")
        if now.hour == 23 and now.minute >= 50 and sent != day:
            sent = day
            try:
                text = _with_pro(_fmt(build_summary(day)), day)
                await asyncio.to_thread(_send_owner, text, _intel.daily_kb() if _intel else None)
                # الأسبوعي ليلة الأحد، والشهري آخر يوم في الشهر
                for d in ([7] if now.weekday() == 5 else []) + ([30] if (now + timedelta(days=1)).day == 1 else []):
                    if _intel:
                        x = await asyncio.to_thread(_intel.page, "smart", d)
                        await asyncio.to_thread(_send_owner, x["text"], x["kb"])
                await asyncio.to_thread(_prune)
            except Exception:
                pass


# Bandly Intelligence (/live-api/stats/insights) — لو ملفها مو موجود التقرير يكمل بدونها
try:
    import insights as _intel
    router.include_router(_intel.router)
except Exception as _ex:
    _intel = None
    print(f"[stats] insights: {_ex}", flush=True)
