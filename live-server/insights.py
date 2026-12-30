"""
Bandly Intelligence (٢٨ ديسمبر ٢٠٢٦، طلب حسن) — لوحة تحليل داخل بوت الإدارة، للمالك بس.

  GET /live-api/stats/insights?p=<صفحة>&d=7|30|90   (x-hub-secret) ← {"text": HTML, "kb": [[{"t","c"}]]}

- قراءة بس: data/stats/days/*.json + devices.json + prosubs.sqlite + errors.jsonl. ما تكتب ولا تغيّر شي.
- المدة = الأيام المكتملة (تنتهي أمس، وبعد ١١ مساءً تدخل اليوم) ومقارنتها بنفس المدة اللي قبلها ← ما نقارن يوم ناقص بكامل.
- التحليل قواعد حسابية واضحة (مو نموذج ذكاء) — كل جملة وراها رقم من البيانات، والتوقع مكتوب إنه تقدير.
- تنربط من آخر stats.py (بدون لمس app.py). الأزرار: miniapp/netguide_intel.py. التركيب: bash live-server/intelligence.sh
"""
import html
import json
import os
import sqlite3
import statistics
import time
from collections import Counter
from datetime import datetime, timedelta

from fastapi import APIRouter, HTTPException, Request

import stats as S

router = APIRouter()
DAY = 86_400
SPANS = (7, 30, 90)
PRICE = {"شهري": 9.99, "سنوي": 79.99}
USD_SAR = 3.75
MIN_CMP = 0.8   # أقل نسبة أيام موجودة في المدة السابقة عشان نقارن

e = lambda x: html.escape(str(x), quote=False)


# ═══════════════ الأدوات ═══════════════
def _now() -> datetime:
    return datetime.now(S.RIYADH)


def _k(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%d")


def _dt(day: str) -> datetime:
    return datetime.strptime(day, "%Y-%m-%d")


def _shift(day: str, n: int) -> str:
    return _k(_dt(day) + timedelta(days=n))


def _end() -> str:
    """آخر يوم مكتمل"""
    n = _now()
    return _k(n if n.hour >= 23 else n - timedelta(days=1))


def _days(end: str, d: int) -> list[str]:
    return [_shift(end, -i) for i in range(d - 1, -1, -1)]


def _nice(day: str) -> str:
    x = _dt(day)
    return f"{x.day}/{x.month}"


def pct(a: float, b: float) -> str:
    return f"{round(a / b * 100)}%" if b else "—"


def chg(now: float, before: float | None) -> str:
    """التغير بالنسبة — فاضي لو ما فيه شي نقارن فيه"""
    if not before:
        return ""
    p = round((now - before) / before * 100)
    return f" ▲{p}%" if p > 0 else f" ▼{-p}%" if p < 0 else " ＝"


def bar(v: float, top: float, w: int = 8) -> str:
    return "▇" * max(1, round(v / top * w)) if v and top else "·"


def num(v: float) -> str:
    return f"{v:,.0f}"


# ═══════════════ تجميع الأيام ═══════════════
_cache: dict = {}


def _memo(key, ttl: float, fn):
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < ttl:
        return hit[1]
    v = fn()
    if len(_cache) > 60:
        for k in sorted(_cache, key=lambda k: _cache[k][0])[:20]:
            _cache.pop(k, None)
    _cache[key] = (time.time(), v)
    return v


def _have() -> list[str]:
    return sorted(p.stem for p in S.DAYS.glob("*.json"))


_ids: dict[str, frozenset] = {}


def ids(day: str) -> frozenset:
    """الأجهزة النشطة في يوم (الأيام المكتملة تنحفظ في الذاكرة)"""
    if day in _ids:
        return _ids[day]
    v = frozenset(S._load(S.DAYS / f"{day}.json", {}))
    if v and day < _k(_now()):
        _ids[day] = v
    return v


def devices() -> dict:
    return _memo("devices", 300, lambda: S._load(S.DEVICES, {}))


def agg(days: list[str]) -> dict:
    """ملخص مدة: كل جهاز ينعد مرة وحدة (آخر حالة له)"""
    return _memo(("agg", days[0], days[-1]), 600, lambda: _agg(days))


def _agg(days: list[str]) -> dict:
    last: dict[str, dict] = {}
    logged: dict[str, set] = {}
    daily, opens, users = [], Counter(), {}
    ok: set = set()
    for day in days:
        d = S._load(S.DAYS / f"{day}.json", None)
        if d is None:
            continue
        daily.append((day, len(d), sum(1 for r in d.values() if r.get("logins"))))
        for i, r in d.items():
            for x in r.get("logins") or []:
                logged.setdefault(x, set()).add(i)
            if r.get("logins") or r.get("login_ever"):
                ok.add(i)
            for k, v in (r.get("screens") or {}).items():
                k = S._SCREEN_FIX.get(k, k)
                opens[k] += int(v)
                users.setdefault(k, set()).add(i)
            keep = {f: r.get(f) for f in ("country", "city", "brand", "android", "update", "build", "routers", "blocker", "blocker_note", "add_step", "new_app")}
            keep["os"] = S._os(r)
            old = last.get(i)
            if old:  # المدينة والسبب ممكن يوصلون مرة وحدة بس
                for f in ("city", "blocker", "blocker_note"):
                    keep[f] = keep[f] or old[f]
            last[i] = keep
    recs = list(last.values())
    c = lambda f: Counter((r[f] or "غير محدد") for r in recs)
    track = [(i, r) for i, r in last.items() if r["new_app"]]
    stuck = [r for i, r in track if i not in ok]
    return {
        "days": len(daily), "daily": daily, "uniq": len(last),
        "avg": sum(x[1] for x in daily) / len(daily) if daily else 0,
        "os": c("os"), "countries": c("country"), "cities": c("city"),
        "brands": Counter("Apple" if r["os"] == "ios" and not r["brand"] else r["brand"] or "غير محدد" for r in recs),
        "ver": {o: Counter(r["android"] or "غير محدد" for r in recs if r["os"] == o) for o in ("ios", "android")},
        "update": c("update"),
        "build": {o: Counter(r["build"] or "" for r in recs if r["os"] == o) for o in ("ios", "android")},
        "routers": Counter(x for r in recs for x in set(r["routers"] or []) if x not in S.DEMO_NAMES),
        "demo": sum(1 for r in recs if set(r["routers"] or []) & S.DEMO_NAMES),
        "logins": Counter({k: len(v) for k, v in logged.items()}),
        "tracked": len(track), "ok": len(track) - len(stuck),
        "steps": Counter(r["add_step"] or "never" for r in stuck),
        "blockers": Counter(r["blocker"] for r in stuck if r["blocker"]),
        "notes": Counter(r["blocker_note"] for r in stuck if r["blocker_note"]),
        "opens": opens, "users": Counter({k: len(v) for k, v in users.items()}),
    }


def period(d: int) -> tuple[dict, dict | None, list[str]]:
    """(المدة، السابقة أو None لو بياناتها ناقصة، أيام المدة)"""
    days = _days(_end(), d)
    have = set(_have())
    before = _days(_shift(days[0], -1), d)
    prev = agg(before) if sum(x in have for x in before) >= d * MIN_CMP and sum(x in have for x in days) >= d * MIN_CMP else None
    return agg(days), prev, days


def news(days: list[str]) -> int:
    s = set(days)
    return sum(1 for v in devices().values() if v.get("first") in s)


def _nocmp(d: int, cur: dict) -> str:
    return "" if cur["days"] >= d else f"\nℹ️ المتوفر {cur['days']} يوم بس من {d}"


# ═══════════════ الاشتراكات ═══════════════
def pro_data(days: list[str] | None = None, now_ms: int | None = None) -> dict | None:
    import prosubs as P
    db = P.DATA / "prosubs.sqlite"
    if not db.exists():
        return None
    now = now_ms or int(time.time() * 1000)
    c = sqlite3.connect(db, timeout=10)
    try:
        subs = c.execute("select store,plan,trial,exp,renew from sub where sandbox=0").fetchall()
        ev = c.execute("select day,kind,usd,at from ev where sandbox=0 and kind!='test'").fetchall()
    except sqlite3.Error:
        return None
    finally:
        c.close()
    if not ev:
        return None
    act = [s for s in subs if s[3] > now]
    paid, trial = [s for s in act if not s[2]], [s for s in act if s[2]]
    going = [s for s in trial if s[4]]
    conv = sum(1 for x in ev if x[1] == "converted")
    lost = sum(1 for s in subs if s[2] and s[3] <= now)
    dd = set(days or [])
    inn = [x for x in ev if x[0] in dd]
    return {
        "paid": paid, "trial": trial, "going": going, "conv": conv, "lost": lost,
        "soon": sum(1 for s in going if s[3] <= now + DAY * 1000),
        "kinds": Counter(x[1] for x in inn), "all": Counter(x[1] for x in ev),
        "sar": sum(x[2] for x in inn) * USD_SAR, "total": sum(x[2] for x in ev) * USD_SAR,
        "by_day": {k: (sum(x[2] for x in ev if x[0] == k) * USD_SAR, Counter(x[1] for x in ev if x[0] == k)) for k in {x[0] for x in ev}},
        "first": min(x[0] for x in ev), "last_at": max(x[3] for x in ev),
        "today": Counter(x[1] for x in ev if x[0] == _k(_now())), "today_sar": sum(x[2] for x in ev if x[0] == _k(_now())) * USD_SAR,
    }


def pro_page(days: list[str], p: dict) -> tuple[int, int]:
    """(الأجهزة النشطة، اللي فتحت صفحة Pro) من يوم أول تجربة — قبلها ما كان فيه شي يشترونه، فالنسبة تطلع غلط"""
    x = [k for k in days if k >= p["first"]]
    if not x:
        return 0, 0
    a = agg(x)
    return a["uniq"], a["users"].get("Bandly Pro", 0)


def _plans(rows) -> str:
    return " · ".join(f"{v} {k}" for k, v in Counter(s[1] for s in rows).most_common()) or "0"


def _value(rows) -> float:
    return sum(PRICE.get(s[1], 0) for s in rows)


def _monthly(rows) -> float:
    return sum(PRICE["شهري"] if s[1] == "شهري" else PRICE["سنوي"] / 12 if s[1] == "سنوي" else 0 for s in rows)


# ═══════════════ الأخطاء ═══════════════
ERR_AR = {"add-login": "دخول راوتر جديد", "login": "دخول الراوتر", "setup-login": "دخول أثناء الإضافة", "session": "طرد من الراوتر",
          "lock": "تثبيت برج/تردد", "auto-revert": "تثبيت انرجع تلقائياً", "ota-auto": "تحقق التحديث", "ota-check": "تحقق التحديث",
          "ota-fetch": "تنزيل التحديث", "newip": "آي بي جديد", "nrdual": "دمج 5G", "nsacombo": "دمج 4G+5G", "netmode": "وضع الشبكة",
          "control": "مركز التحكم", "wifich": "قناة الواي فاي", "devices": "الأجهزة المتصلة", "newdevice": "طلب جهاز جديد"}
ERR_SKIP = ("hw-dev", "guide", "mod", "setup", "hw-newpass", "diag", "newdevice", "srt-band")   # معلومات مو أعطال


def errors() -> dict:
    return _memo("errors", 300, _errors)


def _errors() -> dict:
    p = S.DATA / "errors.jsonl"
    now = time.time()
    day, week, pro, oldest = Counter(), Counter(), Counter(), now
    routers: dict[str, Counter] = {}
    try:
        with p.open("rb") as f:
            f.seek(max(0, os.path.getsize(p) - 12_000_000))
            for line in f:
                try:
                    r = json.loads(line)
                    at = float(r["at"])
                except Exception:
                    continue
                if now - at > 8 * DAY:
                    continue
                feat = str(r.get("feature") or "")
                b = feat.split(":")[0]
                if "من مزايا Bandly Pro" in str(r.get("msg")):
                    pro["day" if now - at < DAY else "week"] += 1
                    continue
                if feat.endswith(":ok") or b in ERR_SKIP:
                    continue
                oldest = min(oldest, at)
                b = "lock" if b.startswith("lock") else b
                b = "ota-auto" if b == "ota-check" else b
                if now - at < DAY:
                    day[b] += 1
                    routers.setdefault(b, Counter())[r.get("router") or "—"] += 1
                else:
                    week[b] += 1
    except OSError:
        pass
    n = max(1.0, min(7.0, (now - oldest) / DAY - 1))
    return {"day": day, "avg": {k: v / n for k, v in week.items()}, "routers": routers, "pro_day": pro["day"], "ok": now - oldest > 2 * DAY}


# ═══════════════ التوقع والتنبيهات والتحليل ═══════════════
def forecast() -> dict | None:
    """متوسط الأسبوع الجاي = آخر أسبوع × تغيّره عن اللي قبله (محدود ±٢٠٪) — تقدير"""
    end = _end()
    a, b = [[len(ids(x)) for x in _days(end if i == 0 else _shift(end, -7), 7)] for i in (0, 1)]
    if min(a + b) == 0:
        return None
    r = max(0.8, min(1.2, sum(a) / sum(b)))
    mid = sum(a) / 7 * r
    sd = statistics.pstdev(a + b)
    new = news(_days(end, 7)) / 7
    return {"mid": mid, "lo": max(0, mid - sd), "hi": mid + sd, "new": new, "total30": len(devices()) + new * 30, "ratio": r}


def alerts() -> list[tuple[int, str]]:
    """(الأهمية ٣=عاجل ٢=راقبه ١=للعلم، النص)"""
    out: list[tuple[int, str]] = []
    end = _end()
    past = [len(ids(x)) for x in _days(_shift(end, -1), 7)]
    past = [x for x in past if x]
    cur = len(ids(end))
    if len(past) >= 5:
        m = sum(past) / len(past)
        if cur < m * 0.85:
            out.append((3 if cur < m * 0.7 else 2, f"النشاط نزل يوم {_nice(end)}: {num(cur)} والمتوسط {num(m)} ({chg(cur, m).strip()})"))
        elif cur > m * 1.15:
            out.append((1, f"النشاط طلع يوم {_nice(end)}: {num(cur)} والمتوسط {num(m)} ({chg(cur, m).strip()})"))
        ne, nm = news([end]), news(_days(_shift(end, -1), 7)) / 7
        if nm >= 10 and ne < nm * 0.7:
            out.append((2, f"الأعضاء الجدد أقل من العادة: {ne} والمتوسط {num(nm)}"))
    p = pro_data(_days(end, 7))
    if p:
        t = p["today"]
        if t["billing"]:
            out.append((3, f"{t['billing']} عمليات دفع فشلت اليوم"))
        if t["refund"]:
            out.append((3, f"{t['refund']} استرجاع مبلغ اليوم"))
        if p["soon"]:
            out.append((1, f"{p['soon']} تجربتهم تنتهي خلال 24 ساعة وما ألغوا"))
        ntr = len(p["trial"])
        if ntr >= 20 and (ntr - len(p["going"])) / ntr > 0.5:
            out.append((2, f"أكثر من نصف التجارب ملغية: {ntr - len(p['going'])} من {ntr}"))
        done = p["conv"] + p["lost"]
        if done >= 20 and p["conv"] / done < 0.2:
            out.append((3, f"التحويل للمدفوع ضعيف: {p['conv']} دفعوا من {done} خلصت تجربتهم"))
        h = (time.time() - p["last_at"] / 1000) / 3600
        if h > 48 and ntr:
            out.append((2, f"ما وصل أي حدث من المتاجر من {num(h)} ساعة — شيّك ربط RevenueCat"))
    er = errors()
    if er["ok"]:
        for k, v in er["day"].most_common():
            a = er["avg"].get(k, 0)
            if v >= 10 and v > a * 2:
                out.append((3 if v > a * 4 and v >= 30 else 2, f"أخطاء «{e(ERR_AR.get(k, k))}» زادت: {v} في 24 ساعة، والعادة {num(a)}"))
    return sorted(out, key=lambda x: -x[0])


def analyse(d: int) -> dict:
    cur, prev, days = period(d)
    good, bad, do = [], [], []
    new = news(days)
    if prev:
        a = round((cur["avg"] / prev["avg"] - 1) * 100) if prev["avg"] else 0
        if abs(a) >= 3:
            (good if a > 0 else bad).append(f"متوسط النشاط اليومي {'زاد' if a > 0 else 'نزل'} {abs(a)}%: من {num(prev['avg'])} إلى {num(cur['avg'])}")
        n0 = news(_days(_shift(days[0], -1), d))
        if n0 >= 20:
            b = round((new / n0 - 1) * 100)
            if abs(b) >= 5:
                (good if b > 0 else bad).append(f"الأعضاء الجدد {'زادوا' if b > 0 else 'قلّوا'} {abs(b)}%: من {num(n0)} إلى {num(new)}")
        mv = movers(cur, prev)
        if mv and mv[0][1] >= 2:
            good.append(f"أكثر أداة صعدت: «{e(mv[0][0])}» (نسبة مستخدميها زادت {mv[0][1]:.0f} نقطة)")
        if mv and mv[-1][1] <= -2:
            bad.append(f"أكثر أداة نزلت: «{e(mv[-1][0])}» (نسبة مستخدميها نقصت {-mv[-1][1]:.0f} نقطة)")
    if cur["tracked"]:
        out = cur["tracked"] - cur["ok"]
        r = cur["ok"] / cur["tracked"]
        (good if r >= 0.85 else bad).append(f"{pct(cur['ok'], cur['tracked'])} من الأجهزة دخلت راوترها ({num(out)} لسا ما دخلوا)")
        st = cur["steps"].most_common(1)
        if out >= 20 and st:
            do.append(f"أكبر توقف قبل الدخول: «{S.STEP_AR.get(st[0][0], st[0][0])}» — {num(st[0][1])} جهاز. تحسين هالخطوة أسرع مكسب.")
        if cur["blockers"].get("howto", 0) >= 10:
            do.append(f"{cur['blockers']['howto']} قالوا «ما عرفت كيف أضيفه» — فيديو قصير أو رسالة في القروب تفيدهم.")
    ret = retention(d)
    if ret["n7"] >= 30:
        r7 = ret["w"] / ret["n7"]
        (good if r7 >= 0.4 else bad).append(f"{round(r7 * 100)}% من الجدد رجعوا خلال أسبوعهم الأول")
    p = pro_data(days)
    if p:
        saw = pro_page(days, p)[1]
        tr = p["kinds"]["trial"]
        if saw >= 50:
            do.append(f"{num(saw)} جهاز فتح صفحة Pro وبدأ {num(tr)} تجربة ({pct(tr, saw)}) — نص الصفحة وعرض السعر أول شي تختبره.")
        nt = len(p["trial"])
        if nt >= 20:
            c = nt - len(p["going"])
            (bad if c / nt > 0.4 else good).append(f"{pct(len(p['going']), nt)} من التجارب الشغالة ما ألغت ({c} ألغوا من {nt})")
        done = p["conv"] + p["lost"]
        if done >= 10:
            (good if p["conv"] / done >= 0.3 else bad).append(f"{pct(p['conv'], done)} من اللي خلصت تجربتهم دفعوا ({p['conv']} من {done})")
        else:
            do.append("نسبة الدفع بعد التجربة لسا ما تنقاس (أقل من 10 خلصت تجربتهم) — لا تغيّر السعر قبلها.")
    unk = cur["cities"].get("غير محدد", 0)
    if cur["uniq"] and unk / cur["uniq"] > 0.4:
        do.append(f"{pct(unk, cur['uniq'])} من الأجهزة بدون مدينة — ترتيب المدن تقريبي بس.")
    return {"cur": cur, "prev": prev, "days": days, "new": new, "good": good, "bad": bad, "do": do}


def movers(cur: dict, prev: dict) -> list[tuple[str, float]]:
    """تغيّر نسبة الأجهزة اللي تستخدم الأداة (نقاط مئوية) — الأعلى صعوداً أول"""
    if not cur["uniq"] or not prev["uniq"]:
        return []
    ks = {k for k, v in (cur["users"] + prev["users"]).items() if v >= 30}
    return sorted(((k, 100 * cur["users"][k] / cur["uniq"] - 100 * prev["users"][k] / prev["uniq"]) for k in ks), key=lambda x: -x[1])


def retention(d: int) -> dict:
    """رجوع الجدد: في اليوم الأول/السابع/الثلاثين بعد أول فتحة، وأي يوم خلال أول أسبوع"""
    return _memo(("ret", d, _end()), 1800, lambda: _retention(d))


def _retention(d: int) -> dict:
    end = _end()
    have = _have()
    start = have[0] if have else end
    by: dict[str, list] = {}
    for i, v in devices().items():
        if v.get("first", "") > start:      # أول يوم تتبّع = أعضاء قدامى طلعوا «جدد»
            by.setdefault(v["first"], []).append(i)
    got = {}
    for k in (1, 7, 30):
        n = r = 0
        for day in _days(_shift(end, -k), d):
            co = by.get(day)
            if co and _shift(day, k) in have:
                n += len(co)
                r += len(ids(_shift(day, k)).intersection(co))
        got[k] = (r, n)
    n7 = w = 0
    weeks = []
    for day in _days(_shift(end, -7), d):
        co = by.get(day)
        if co:
            back = set().union(*(ids(_shift(day, j)) for j in range(1, 8))).intersection(co)
            n7 += len(co)
            w += len(back)
            weeks.append((day, len(back), len(co)))
    return {"k": got, "n7": n7, "w": w, "weeks": weeks}


# ═══════════════ الصفحات ═══════════════
NAMES = {"home": "الملخص", "users": "👥 المستخدمون", "growth": "📈 النمو", "retention": "🔁 الاحتفاظ", "pro": "⭐ Bandly Pro", "revenue": "💰 الإيرادات",
         "routers": "📶 الراوترات", "features": "🧭 الأدوات", "places": "🌍 الدول والمدن", "devices": "📱 الأجهزة", "alerts": "⚠️ التنبيهات",
         "smart": "🧠 التقرير الذكي", "stuck": "🪜 ليش ما دخلوا؟", "allfeatures": "🧭 كل الأدوات", "errors": "🩺 الأخطاء", "daily": "🗓 تقرير اليوم", "yesterday": "🗓 تقرير أمس"}
NO_SPAN = {"home", "alerts", "errors", "daily", "yesterday"}
SPAN_AR = {7: "7 أيام", 30: "30 يوم", 90: "90 يوم"}


def head(p: str, d: int, days: list[str]) -> str:
    return f"<b>{NAMES[p]}</b>\n{_nice(days[0])} ← {_nice(days[-1])}\n\n"


def p_home(d):
    now = _now()
    today = _k(now)
    end = _end()
    cur = S._load(S.DAYS / f"{today}.json", {})
    a, prev, days = period(7)
    p = pro_data(days)
    al = alerts()
    t = (f"<b>Bandly Intelligence</b>\nلوحة ذكاء وتحليل أداء التطبيق\n🟢 مباشر · {now:%H:%M}\n\n"
         f"<b>اليوم لين الحين</b>\n  • نشط: <b>{num(len(cur))}</b> · جديد: <b>{news([today])}</b>\n"
         f"  • دخلوا راوترهم: {sum(1 for r in cur.values() if r.get('logins'))}\n\n"
         f"<b>آخر 7 أيام</b>\n  • المتوسط اليومي: <b>{num(a['avg'])}</b>{chg(a['avg'], prev and prev['avg'])}\n"
         f"  • أجهزة مختلفة: {num(a['uniq'])}{chg(a['uniq'], prev and prev['uniq'])}\n"
         f"  • جدد: {num(news(days))} · كل الأجهزة: {num(len(devices()))}\n")
    if p:
        t += (f"\n<b>Bandly Pro</b>\n  • مدفوع: <b>{len(p['paid'])}</b> · تجربة: {len(p['trial'])} ({len(p['going'])} مكمّل)\n"
              f"  • المبيعات اليوم: {p['today_sar']:.0f} ريال\n")
    hot = [x for x in al if x[0] >= 2]
    t += f"\n⚠️ <b>يحتاج انتباهك ({len(hot)})</b>\n" + "\n".join(f"  • {x}" for _, x in hot[:3]) if hot else "\n✅ ما فيه تنبيهات مهمة"
    return t, [["users", "growth"], ["pro", "revenue"], ["routers", "features"], ["places", "devices"], ["retention", "alerts"], ["smart", "daily"]]


def p_users(d):
    a, b, days = period(d)
    t = head("users", d, days)
    t += (f"  • أجهزة مختلفة: <b>{num(a['uniq'])}</b>{chg(a['uniq'], b and b['uniq'])}\n"
          f"  • المتوسط اليومي: <b>{num(a['avg'])}</b>{chg(a['avg'], b and b['avg'])}\n"
          f"  • جدد: <b>{num(news(days))}</b>\n"
          f"  • يفتحونه يومياً: {pct(a['avg'], a['uniq'])} من أجهزة المدة\n\n"
          f"🔐 <b>الدخول للراوتر</b>\n  • دخلوا ولو مرة: {num(a['ok'])} من {num(a['tracked'])} ({pct(a['ok'], a['tracked'])})\n"
          f"  • ما دخلوا أبداً: <b>{num(a['tracked'] - a['ok'])}</b>\n  • التجريبي: {num(a['demo'])} جهاز جرّبه")
    gone = sum(1 for v in devices().values() if v.get("last", "") < _shift(_end(), -29))
    t += f"\n\n💤 ما فتحوه من 30 يوم: {num(gone)} ({pct(gone, len(devices()))} من كل الأجهزة)" + _nocmp(d, a)
    return t, [["stuck", "retention"], ["growth", "places"]]


def p_stuck(d):
    a, _, days = period(d)
    n = a["tracked"] - a["ok"]
    t = head("stuck", d, days) + f"لسا ما دخلوا: <b>{num(n)}</b> جهاز\n\n<b>وين وقفوا</b>\n"
    t += "\n".join(f"  • {e(S.STEP_AR.get(k, k))}: {num(v)} ({pct(v, n)})" for k, v in a["steps"].most_common()) or "  —"
    if a["blockers"]:
        t += "\n\n<b>السبب بكلامهم</b>\n" + "\n".join(f"  • {e(S.BLOCK_AR.get(k, k))}: {v}" for k, v in a["blockers"].most_common())
    return t, [["users", "routers"]]


def p_growth(d):
    a, b, days = period(d)
    n, n0 = news(days), news(_days(_shift(days[0], -1), d)) if b else None
    t = head("growth", d, days)
    t += (f"  • المتوسط اليومي: <b>{num(a['avg'])}</b>{chg(a['avg'], b and b['avg'])}\n"
          f"  • الجدد: <b>{num(n)}</b>{chg(n, n0)} ({num(n / max(1, a['days']))} باليوم)\n"
          + (f"  • المقارنة مع {SPAN_AR[d]} اللي قبلها\n" if b else "  • ما فيه بيانات كافية للمقارنة مع المدة السابقة\n"))
    first = Counter(v.get("first") for v in devices().values())
    if a["daily"]:
        hi, lo = max(a["daily"], key=lambda x: x[1]), min(a["daily"], key=lambda x: x[1])
        t += f"  • الأعلى: {_nice(hi[0])} ({num(hi[1])}) · الأقل: {_nice(lo[0])} ({num(lo[1])})\n"
        if d == 7:
            top = hi[1]
            t += "\n<b>يوم بيوم</b> (نشط · جديد)\n" + "\n".join(
                f"  {S.WD_AR[_dt(x).weekday()]}: {bar(v, top)} {num(v)} · {first[x]}" for x, v, _ in reversed(a["daily"]))
        else:
            wk = [a["daily"][max(0, i - 7):i] for i in range(len(a["daily"]), 0, -7)]
            wk = [w for w in wk if len(w) >= 4]
            av = [(w[0][0], w[-1][0], sum(x[1] for x in w) / len(w), sum(first[x[0]] for x in w)) for w in wk]
            top = max((x[2] for x in av), default=0)
            t += "\n<b>أسبوع بأسبوع</b> (متوسط النشط · الجدد)\n" + "\n".join(
                f"  {_nice(f)}–{_nice(l)}: {bar(m, top)} {num(m)} · {num(k)}" for f, l, m, k in av)
    f = forecast()
    if f:
        t += (f"\n\n🔮 <b>توقع الأسبوع الجاي</b> (تقدير)\n  • المتوسط اليومي: {num(f['lo'])}–{num(f['hi'])}\n"
              f"  • كل الأجهزة بعد 30 يوم: حوالي {num(f['total30'])}")
    return t + _nocmp(d, a), [["users", "retention"], ["smart", "alerts"]]


def p_retention(d):
    r = retention(d)
    end = _end()
    t = f"<b>{NAMES['retention']}</b>\nالجدد اللي رجعوا بعد أول فتحة · {SPAN_AR[d]}\n\n"
    for k, ar in ((1, "ثاني يوم"), (7, "اليوم السابع"), (30, "اليوم الثلاثين")):
        x, n = r["k"][k]
        t += f"  • رجعوا {ar}: <b>{pct(x, n)}</b>" + (f" ({num(x)} من {num(n)})" if n else " (ما فيه بيانات)") + "\n"
    t += f"  • رجعوا أي يوم في أول أسبوع: <b>{pct(r['w'], r['n7'])}</b>\n"
    wk = [r["weeks"][max(0, i - 7):i] for i in range(len(r["weeks"]), 0, -7)]
    wk = [w for w in wk if len(w) >= 4]
    if len(wk) > 1:
        t += "\n<b>أول أسبوع، حسب أسبوع الانضمام</b>\n" + "\n".join(
            f"  {_nice(w[0][0])}–{_nice(w[-1][0])}: {pct(sum(x[1] for x in w), sum(x[2] for x in w))} من {num(sum(x[2] for x in w))}" for w in wk[:12]) + "\n"
    c = Counter(i for x in _days(end, 7) for i in ids(x))
    if c:
        g = lambda lo, hi: sum(1 for v in c.values() if lo <= v <= hi)
        t += (f"\n<b>كم يوم فتحوه آخر أسبوع</b>\n  • يوم واحد: {num(g(1, 1))}\n  • 2–3 أيام: {num(g(2, 3))}\n"
              f"  • 4–7 أيام (المخلصين): <b>{num(g(4, 7))}</b> ({pct(g(4, 7), len(c))})")
    return t, [["users", "growth"]]


def p_pro(d):
    days = _days(_end(), d)
    p = pro_data(days)
    if not p:
        return f"<b>{NAMES['pro']}</b>\n\nما فيه عمليات حقيقية للحين.", [["revenue"]]
    k, done = p["kinds"], p["conv"] + p["lost"]
    ios = sum(1 for s in p["paid"] + p["trial"] if s[0] != "PLAY_STORE")
    t = head("pro", d, days)
    t += (f"<b>الحين</b>\n  • مدفوع: <b>{len(p['paid'])}</b>" + (f" ({_plans(p['paid'])})" if p["paid"] else "") +
          f"\n  • بالتجربة: <b>{len(p['trial'])}</b> ({_plans(p['trial'])})\n"
          f"  • مكمّل: {len(p['going'])} · ألغى: {len(p['trial']) - len(p['going'])}\n"
          f"  • ⏰ تنتهي خلال 24 ساعة وما ألغوا: <b>{p['soon']}</b>\n"
          f"  • 🍎 {ios} · 🤖 {len(p['paid']) + len(p['trial']) - ios}\n\n"
          f"<b>في المدة</b>\n  • بدوا تجربة: {k['trial']} · دفعوا: {k['converted'] + k['new']} · تجددوا: {k['renewal']}\n"
          f"  • ألغوا: {k['cancel']} · رجعوا عن الإلغاء: {k['back']}\n  • فشل دفع: {k['billing']} · استرجاع: {k['refund']}\n")
    act, saw = pro_page(days, p)
    since = max(days[0], p["first"])
    t += (f"\n<b>الطريق للدفع</b> (من {_nice(since)})\n  1. أجهزة نشطة: {num(act)}\n  2. فتحت صفحة Pro: {num(saw)} ({pct(saw, act)})\n"
          f"  3. بدت تجربة: {num(k['trial'])} ({pct(k['trial'], saw)} من الصفحة)\n"
          f"  4. دفعت بعد التجربة: " + (f"{pct(p['conv'], done)} ({p['conv']} من {done} خلصت تجربتهم)" if done else "ما خلصت أي تجربة للحين"))
    er = errors()
    if er["pro_day"]:
        t += f"\n\n🔒 وقفهم قفل Pro في 24 ساعة: {er['pro_day']} مرة"
    if p["today"]:
        t += f"\nاليوم: {p['today']['trial']} تجربة · {p['today']['converted'] + p['today']['new']} دفع · {p['today']['cancel']} إلغاء"
    return t, [["revenue", "smart"]]


def p_revenue(d):
    days = _days(_end(), d)
    p = pro_data(days)
    if not p:
        return f"<b>{NAMES['revenue']}</b>\n\nما فيه مبيعات للحين.", [["pro"]]
    t = head("revenue", d, days)
    k = p["kinds"]
    t += (f"  • المدة: <b>{num(p['sar'])} ريال</b> · اليوم: {num(p['today_sar'])} ريال\n  • من البداية ({_nice(p['first'])}): {num(p['total'])} ريال\n"
          f"  • عمليات الدفع: {k['converted'] + k['new']} جديد · {k['renewal']} تجديد · {k['refund']} استرجاع\n")
    rows = [(x, p["by_day"][x][0]) for x in reversed(days) if x in p["by_day"] and p["by_day"][x][0]]
    if rows:
        top = max(abs(v) for _, v in rows)
        t += "\n<b>أيام البيع</b>\n" + "\n".join(f"  {_nice(x)}: {bar(max(v, 0), top)} {num(v)} ريال" for x, v in rows[:14]) + "\n"
    keep = [s for s in p["paid"] if s[4]]
    t += f"\n<b>الدخل المتكرر</b>\n  • المدفوع اللي بيتجدد: {num(_monthly(keep))} ريال بالشهر\n"
    if p["going"]:
        t += (f"\n🔮 <b>من التجارب الشغالة</b> (أعلى حد)\n  • لو الـ{len(p['going'])} كلهم كمّلوا: {num(_value(p['going']))} ريال "
              f"({_plans(p['going'])})\n  • الواقع أقل: فيه ناس تلغي قبل النهاية")
        done = p["conv"] + p["lost"]
        if done >= 10:
            t += f"\n  • بنسبة الدفع الحالية ({pct(p['conv'], done)}): حوالي {num(_value(p['going']) * p['conv'] / done)} ريال"
    return t + "\n\nالمبالغ تقريبية، قبل الضريبة وعمولة المتجر.", [["pro", "smart"]]


def p_routers(d):
    a, b, days = period(d)
    t = head("routers", d, days) + "<b>الأكثر عند الأعضاء</b> (أجهزة)\n"
    t += "\n".join(f"  {i}. {e(k)}: {num(v)}{chg(v, b and b['routers'][k])}" for i, (k, v) in enumerate(a["routers"].most_common(15), 1)) or "  —"
    if a["logins"]:
        t += "\n\n<b>دخلوها فعلاً</b>\n" + "\n".join(f"  • {e(k)}: {num(v)}" for k, v in a["logins"].most_common(8))
    if a["notes"]:
        t += "\n\n🆕 <b>راوترات طلبوها</b>\n  " + "، ".join(f"{e(k)} ({v})" for k, v in a["notes"].most_common(12))
    er = errors()["routers"].get("add-login")
    if er:
        t += f"\n\n🩺 فشل دخول راوتر جديد في 24 ساعة: {sum(er.values())}"
    return t + _nocmp(d, a), [["stuck", "errors"]]


def _feat(a, b, n):
    rows = []
    for i, (k, v) in enumerate(a["users"].most_common(n), 1):
        x = ""
        if b and b["uniq"] and b["users"][k]:
            df = round(100 * v / a["uniq"] - 100 * b["users"][k] / b["uniq"])
            x = f" ▲{df}" if df > 0 else f" ▼{-df}" if df < 0 else ""
        rows.append(f"  {i}. {e(k)}: {pct(v, a['uniq'])}{x} · {num(v)}")
    return "\n".join(rows) or "  —"


def p_features(d):
    a, b, days = period(d)
    t = head("features", d, days) + "<b>الأكثر استخداماً</b> (نسبة الأجهزة · العدد)\n" + _feat(a, b, 10)
    if b:
        mv = movers(a, b)
        up, dn = [x for x in mv if x[1] >= 1][:3], [x for x in reversed(mv) if x[1] <= -1][:3]
        if up:
            t += "\n\n📈 <b>صاعدة</b>\n" + "\n".join(f"  • {e(k)}: +{v:.0f} نقطة" for k, v in up)
        if dn:
            t += "\n\n📉 <b>نازلة</b>\n" + "\n".join(f"  • {e(k)}: {v:.0f} نقطة" for k, v in dn)
    dp = sorted(((k, a["opens"][k] / v) for k, v in a["users"].items() if v >= 30), key=lambda x: -x[1])[:3]
    if dp:
        t += "\n\n🔥 <b>يرجعون لها أكثر</b> (فتحات لكل جهاز)\n" + "\n".join(f"  • {e(k)}: {v:.1f}" for k, v in dp)
    return t + _nocmp(d, a), [["allfeatures", "pro"]]


def p_allfeatures(d):
    a, b, days = period(d)
    return head("allfeatures", d, days) + "نسبة الأجهزة · العدد\n" + _feat(a, b, 50), [["features"]]


def p_places(d):
    a, b, days = period(d)
    t = head("places", d, days) + "<b>الدول</b>\n"
    t += "\n".join(f"  {i}. {e(k)}: {num(v)} ({pct(v, a['uniq'])}){chg(v, b['countries'][k]) if b and b['countries'][k] >= 10 else ''}"
                   for i, (k, v) in enumerate(a["countries"].most_common(10), 1)) or "  —"
    unk = a["cities"].get("غير محدد", 0)
    ct = [(k, v) for k, v in a["cities"].most_common(16) if k != "غير محدد"][:15]
    t += "\n\n<b>المدن</b>\n" + ("\n".join(f"  {i}. {e(k)}: {num(v)}{chg(v, b['cities'][k]) if b and b['cities'][k] >= 10 else ''}" for i, (k, v) in enumerate(ct, 1)) or "  —")
    return t + f"\n\nبدون مدينة: {num(unk)} ({pct(unk, a['uniq'])})" + _nocmp(d, a), [["users", "devices"]]


BUILDS = {"ios": {"16": "1.1.7", "15": "1.1.6", "14": "1.1.5", "13": "1.1.3"}, "android": {"19": "1.1.6", "18": "1.1.5", "14": "1.1.3", "8": "1.1.2"}}


def _builds(a: dict) -> str:
    """النسخة المثبّتة من المتجر فعلاً. الأجهزة اللي ما وصلها التحديث للحين ما ترسل البناء ← نعدّها لحالها وما تدخل في النسب."""
    t = ""
    for o, ar in (("ios", "🍎 آيفون"), ("android", "🤖 أندرويد")):
        c = Counter({k: v for k, v in a["build"][o].items() if k})
        n = sum(c.values())
        t += f"{ar} (عرفنا {num(n)} من {num(n + a['build'][o][''])})\n"
        t += "\n".join(f"  • {e(BUILDS[o].get(k, 'بناء'))} ({e(k)}): {num(v)} ({pct(v, n)})" for k, v in c.most_common(5)) or "  —"
        t += "\n"
    return t + "ℹ️ آيفون 1.1.6 (15) هم اللي باقين على Expo"


def p_devices(d):
    a, _, days = period(d)
    j = lambda c, n=6: "\n".join(f"  • {e(k)}: {num(v)} ({pct(v, sum(c.values()))})" for k, v in c.most_common(n)) or "  —"
    t = head("devices", d, days)
    t += f"🍎 آيفون: <b>{num(a['os']['ios'])}</b> ({pct(a['os']['ios'], a['uniq'])}) · 🤖 أندرويد: <b>{num(a['os']['android'])}</b> ({pct(a['os']['android'], a['uniq'])})\n\n"
    t += f"<b>الشركات</b>\n{j(a['brands'])}\n\n<b>نسخ iOS</b>\n{j(a['ver']['ios'])}\n\n<b>نسخ أندرويد</b>\n{j(a['ver']['android'])}\n\n<b>تحديث Bandly عندهم</b>\n{j(a['update'], 5)}\n\n<b>النسخة المثبّتة من المتجر</b>\n{_builds(a)}"
    return t, [["users", "places"]]


def p_alerts(d):
    al = alerts()
    t = f"<b>{NAMES['alerts']}</b>\nآخر فحص {_now():%H:%M}\n"
    for lv, ar in ((3, "🔴 عاجل"), (2, "🟠 راقبه"), (1, "🔵 للعلم")):
        r = [x for v, x in al if v == lv]
        if r:
            t += f"\n<b>{ar}</b>\n" + "\n".join(f"  • {x}" for x in r) + "\n"
    if not al:
        t += "\n✅ ما فيه شي يحتاج انتباهك.\n"
    return t, [["errors", "smart"]]


def p_errors(d):
    er = errors()
    t = f"<b>{NAMES['errors']}</b>\nآخر 24 ساعة، وبين قوسين العادة باليوم\n\n"
    t += "\n".join(f"  • {e(ERR_AR.get(k, k))}: <b>{v}</b> ({num(er['avg'].get(k, 0))})"
                   + (f" — {e(er['routers'][k].most_common(1)[0][0])}" if er["routers"][k].most_common(1)[0][0] != "—" else "")
                   for k, v in er["day"].most_common(15)) or "  ✅ ما فيه أخطاء"
    return t, [["alerts", "routers"]]


def p_smart(d):
    x = analyse(d)
    t = head("smart", d, x["days"])
    t += "<b>الخلاصة</b>\n" + f"  {num(x['cur']['avg'])} نشط باليوم، و{num(x['new'])} عضو جديد في المدة" + (
        "." if x["prev"] else "، وما فيه بيانات كافية للمقارنة مع اللي قبلها.") + "\n"
    for ar, k in (("✅ الزين", "good"), ("📉 يحتاج شغل", "bad"), ("💡 الفرص", "do")):
        if x[k]:
            t += f"\n<b>{ar}</b>\n" + "\n".join(f"  • {i}" for i in x[k]) + "\n"
    f = forecast()
    if f:
        w = "طالع" if f["ratio"] > 1.03 else "نازل" if f["ratio"] < 0.97 else "ثابت"
        t += f"\n🔮 <b>التوقع</b> (تقدير)\n  • الأسبوع الجاي: {num(f['lo'])}–{num(f['hi'])} نشط باليوم، والاتجاه {w}\n  • كل الأجهزة بعد 30 يوم: حوالي {num(f['total30'])}\n"
    hot = [i for i in alerts() if i[0] >= 2]
    if hot:
        t += "\n⚠️ <b>تنبيهات</b>\n" + "\n".join(f"  • {i}" for _, i in hot[:4])
    return t, [["growth", "pro"], ["daily", "yesterday"]]


def _daily(day):
    return S.daily_text(day), [["daily", "yesterday"], ["smart", "alerts"]]


PAGES = {"home": p_home, "users": p_users, "stuck": p_stuck, "growth": p_growth, "retention": p_retention, "pro": p_pro, "revenue": p_revenue,
         "routers": p_routers, "features": p_features, "allfeatures": p_allfeatures, "places": p_places, "devices": p_devices,
         "alerts": p_alerts, "errors": p_errors, "smart": p_smart,
         "daily": lambda d: _daily(_k(_now())), "yesterday": lambda d: _daily(_k(_now() - timedelta(days=1)))}


def _cut(t: str, n: int = 3900) -> str:
    """حد تيليجرام ٤٠٩٦ — نقص من آخر سطر كامل (الوسوم كلها داخل سطرها)"""
    if len(t) <= n:
        return t
    return t[:n].rsplit("\n", 1)[0] + "\n…"


def page(p: str, d: int = 7) -> dict:
    p = p if p in PAGES else "home"
    d = d if d in SPANS else 7
    text, links = PAGES[p](d)
    kb = [] if p in NO_SPAN else [[{"t": ("• " if x == d else "") + SPAN_AR[x], "c": f"bi:{p}:{x}"} for x in SPANS]]
    kb += [[{"t": NAMES[x], "c": f"bi:{x}:{d}"} for x in row if x != p] for row in links]
    kb = [r for r in kb if r]
    foot = [{"t": "🔄 تحديث", "c": f"bi:{p}:{d}"}]
    kb.append(foot if p == "home" else foot + [{"t": "🏠 القائمة", "c": f"bi:home:{d}"}])
    # صفحات اليوم فيها أقسام مطوية ← _fmt يحسب طولها بنفسه
    return {"text": text if p in ("daily", "yesterday") else _cut(text), "kb": kb}


def daily_kb() -> list:
    """أزرار تحت التقرير التلقائي (١١:٥٠ م)"""
    return [[{"t": "🧠 التقرير الذكي", "c": "bi:smart:7"}, {"t": "⚠️ التنبيهات", "c": "bi:alerts:7"}], [{"t": "🏠 لوحة Bandly", "c": "bi:home:7"}]]


@router.get("/insights")
def insights(req: Request, p: str = "home", d: int = 7):   # def عادي ← يشتغل في ثريد وما يوقف الخدمة
    import secrets as _s
    sec = S._secret("hub_secret")
    if not sec or not _s.compare_digest(req.headers.get("x-hub-secret", ""), sec):
        raise HTTPException(403)
    return page(p, d)
