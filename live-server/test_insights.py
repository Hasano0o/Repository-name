"""Bandly Intelligence — python3 live-server/test_insights.py [-v] (يحتاج fastapi + httpx + pyTelegramBotAPI)"""
import json, pathlib, random, re, sys, tempfile, time, types as T
from collections import Counter
from datetime import datetime as DT, timedelta
from html.parser import HTMLParser
HERE = pathlib.Path(__file__).parent
sys.path[:0] = [str(HERE), str(HERE.parent / "miniapp")]
import stats as S
import prosubs as P
import insights as I
from fastapi import FastAPI
from fastapi.testclient import TestClient

assert S._intel is I
tmp = pathlib.Path(tempfile.mkdtemp())
S.DATA = P.DATA = tmp; S.ST = tmp / "stats"; S.DAYS = S.ST / "days"; S.DEVICES = S.ST / "devices.json"
NOW = DT(2026, 12, 28, 0, 40, tzinfo=S.RIYADH)
I._now = lambda: NOW
I.time = T.SimpleNamespace(time=lambda: NOW.timestamp())
def fresh(): I._cache.clear(); I._ids.clear()

# فاضي ← كل الصفحات تطلع بدون ما تطيح
for p in I.PAGES:
    for d in I.SPANS:
        assert I.page(p, d)["text"], p

# ═══ أرقام صغيرة نحسبها باليد ═══
def rec(**k): return {"country": "السعودية", "city": "", "brand": "", "os": "ios", "android": "27.2", "update": "u", "routers": ["ZTE"], "logins": [],
                      "login_ever": False, "new_app": True, "screens": {}, "blocker": "", "blocker_note": "", "add_step": "", "at": 1, **k}
def put(day, d): S._save(S.DAYS / f"{day}.json", d)
E = "2026-12-27"
put(I._shift(E, -14), {"old": rec()})
for i in range(13, 6, -1): put(I._shift(E, -i), {"a": rec(), "b": rec()})
for i in range(6, -1, -1): put(I._shift(E, -i), {"a": rec(logins=["ZTE"], screens={"الأساسي والثانوي": 2}), "b": rec(add_step="failed"), "c": rec(screens={"غيّر التردد": 1}, os="android", brand="x")})
put("2026-12-28", {"a": rec()})
S._save(S.DEVICES, {"old": {"first": I._shift(E, -14), "last": I._shift(E, -14)}, "a": {"first": I._shift(E, -13), "last": "2026-12-28"},
                    "b": {"first": I._shift(E, -13), "last": E}, "c": {"first": I._shift(E, -6), "last": E}})
fresh()
a, b, days = I.period(7)
assert days[-1] == E and len(days) == 7 and a["avg"] == 3 and b["avg"] == 2 and a["uniq"] == 3    # اليوم الناقص (٢٨) ما يدخل
assert I.chg(3, 2) == " ▲50%" and I.chg(1, 2) == " ▼50%" and I.chg(5, 0) == "" and I.chg(2, 2) == " ＝"
assert a["users"]["غيّر التردد"] == 2 and a["opens"]["غيّر التردد"] == 21 and "الأساسي والثانوي" not in a["users"]
assert a["ok"] == 1 and a["steps"] == Counter(failed=1, never=1) and I.news(days) == 1
r = I.retention(30); assert r["k"][1] == (3, 3) and r["k"][7] == (2, 2) and (r["w"], r["n7"]) == (2, 2), r
assert I.period(30)[1] is None and "ما فيه بيانات كافية" in I.page("growth", 30)["text"]
# النسخة المثبّتة: اللي ما أرسل البناء ما يدخل في النسبة
_keep = S._load(S.DAYS / f"{E}.json", {})
put(E, {"i1": rec(build="16"), "i2": rec(build="16"), "i3": rec(build="16"), "i4": rec(build="15"), "i5": rec(), "d1": rec(os="android", brand="x", build="19")}); fresh()
_t = I.page("devices", 7)["text"]
assert "1.1.7 (16): 3 (75%)" in _t and "1.1.6 (15): 1 (25%)" in _t and "1.1.6 (19): 1 (100%)" in _t, _t
put(E, _keep); fresh()
NOW = NOW.replace(hour=23, minute=50); fresh(); assert I._end() == "2026-12-28"; NOW = NOW.replace(hour=0, minute=40); fresh()

# ═══ اشتراكات ═══
ms = lambda day, h=12: int(DT.strptime(day, "%Y-%m-%d").replace(hour=h, tzinfo=S.RIYADH).timestamp() * 1000)
c = P._db(); n = 0
def sub(day, kinds, plan, trial, exp, renew, usd=0.0, store="APP_STORE", sandbox=0):
    global n
    n += 1
    for j, (dd, k) in enumerate(kinds): c.execute("insert into ev values(?,?,?,?,?,?,1)", (f"{n}-{j}", ms(dd), dd, k, sandbox, usd if k in ("converted", "new", "renewal") else 0))
    c.execute("insert into sub values(?,?,?,?,?,?,?,?)", (str(n), ms(day), store, plan, trial, ms(exp), renew, sandbox))
for i in range(6): sub("2026-12-22", [("2026-12-22", "trial")], "شهري" if i < 4 else "سنوي", 1, "2026-12-29", 1)
for i in range(4): sub("2026-12-22", [("2026-12-22", "trial"), ("2026-12-23", "cancel")], "شهري", 1, "2026-12-29", 0, store="PLAY_STORE")
sub("2026-12-20", [("2026-12-20", "trial"), ("2026-12-27", "converted")], "سنوي", 0, "2027-12-27", 1, usd=20)
sub("2026-12-20", [("2026-12-20", "trial"), ("2026-12-27", "expired")], "شهري", 1, "2026-12-27", 0)
sub("2026-12-20", [("2026-12-20", "new")], "سنوي", 0, "2027-12-27", 1, usd=99, sandbox=1)
c.commit(); c.close()
p = I.pro_data(days)
assert (len(p["paid"]), len(p["trial"]), len(p["going"]), p["conv"], p["lost"], p["soon"]) == (1, 10, 6, 1, 1, 0), p
assert p["sar"] == 75 and p["kinds"]["trial"] == 10 and p["all"]["trial"] == 12
t = I.page("revenue", 7)["text"]
assert "75 ريال" in t and "200 ريال (4 شهري · 2 سنوي)" in t and "7 ريال بالشهر" in t, t     # 4×9.99+2×79.99 · 79.99/12
t = I.page("pro", 7)["text"]; assert "50% (1 من 2 خلصت تجربتهم)" in t and "مكمّل: 6 · ألغى: 4" in t, t

# ═══ أخطاء ═══
L = []
for h in range(24 * 7): L += [{"at": NOW.timestamp() - 86400 - h * 3600, "feature": "login", "msg": "x", "router": "ZTE"}] * (h % 5 == 0)
L += [{"at": NOW.timestamp() - 60 * i, "feature": "login", "msg": "x", "router": "ZTE <b>"} for i in range(40)]
L += [{"at": NOW.timestamp() - 5, "feature": "nrdual", "msg": "هذي من مزايا Bandly Pro — اشترك", "router": ""}, {"at": NOW.timestamp(), "feature": "lock-cell:ok", "msg": "x"}, {"at": NOW.timestamp(), "feature": "hw-dev", "msg": "x"}]
(tmp / "errors.jsonl").write_text("\n".join(json.dumps(x, ensure_ascii=False) for x in L) + "\nمو json\n", "utf-8")
fresh(); er = I.errors(); assert er["day"] == Counter(login=40) and er["pro_day"] == 1 and 4 < er["avg"]["login"] < 6, er
assert any(v == 3 and "دخول الراوتر" in x for v, x in I.alerts()), I.alerts()
assert "ZTE &lt;b&gt;" in I.page("errors")["text"]

# ═══ حجم حقيقي: ٨٥ يوم × ~١٠٠٠ جهاز ═══
random.seed(4)
TOOLS = ["الراوتر", "إضافة راوتر", "الأبراج", "غيّر التردد", "كل المزايا", "التفاصيل", "اختبار السرعة", "صيد الإشارة", "الضبط الشامل", "مُحسّن الألعاب", "Bandly Pro", "العائلة"] + [f"أداة رقم {i} & اسمها طويل" for i in range(35)]
for f in S.DAYS.glob("*.json"): f.unlink()
devs, pool = {}, []
for off in range(84, -1, -1):
    day = I._shift(E, -off); k = 700 + (84 - off) * 4
    fr = [f"d{day.replace('-', '')}{i:05d}" for i in range(140)]
    for x in fr: devs[x] = {"first": day, "last": day}
    act = fr + random.sample(pool, min(len(pool), k - 140)); pool += fr
    for x in act: devs[x]["last"] = day
    put(day, {x: rec(country=random.choice(["السعودية"] * 9 + ["ليبيا"]), city=random.choice(["", "", "الرياض", "جازان", "جدة"]), os=random.choice(["ios"] * 3 + ["android"]), brand="samsung",
                     routers=[random.choice(["Huawei LTE/5G", "Huawei LTE/5G", "ZTE MC801A", "OPPO", "راوتر تجريبي"])], logins=["Huawei LTE/5G"] if hash(x) % 7 else [], add_step=random.choice(["failed", "opened"]),
                     blocker=random.choice(["", "", "howto", "none"]), blocker_note=random.choice([""] * 50 + ["stc", "<A&B>"]),
                     screens={s: random.randint(1, 9) for s in random.sample(TOOLS, 12)}) for x in act})
S._save(S.DEVICES, devs); fresh()

p = I.pro_data(I._days(E, 30)); a = I.agg(I._days(E, 8))      # صفحة Pro تنحسب من أول تجربة (٢٠ ديسمبر) مو من أول المدة
assert I.pro_page(I._days(E, 30), p) == (a["uniq"], a["users"]["Bandly Pro"]) and "من 20/12" in I.page("pro", 30)["text"]

class B(HTMLParser):
    def __init__(s): super().__init__(); s.st = []
    def handle_starttag(s, t, a): assert t in ("b", "blockquote"), t; s.st.append(t)
    def handle_endtag(s, t): assert s.st.pop() == t
slow = 0
CB = re.compile(r"bi:([a-z]+):(7|30|90)$")
for d in I.SPANS:
    for p in I.PAGES:
        I._cache.clear(); t0 = time.perf_counter(); x = I.page(p, d); slow = max(slow, time.perf_counter() - t0)
        h = B(); h.feed(x["text"]); assert not h.st, (p, d)
        assert len(x["text"].encode("utf-16-le")) // 2 < 4096, (p, d, len(x["text"]))
        for row in x["kb"]:
            assert 1 <= len(row) <= 3
            for b_ in row: assert CB.match(b_["c"]).group(1) in I.PAGES and len(b_["c"].encode()) <= 64 and b_["t"]
        assert "nan" not in x["text"] and "None" not in x["text"], (p, d)
        if "-v" in sys.argv and d == 30: print("━" * 30); print(re.sub("<[^>]+>", "", x["text"])); print(" | ".join(b_["t"] for r in x["kb"] for b_ in r))
assert slow < 15, slow

# ═══ الحماية + الزر الحقيقي في البوت ═══
app = FastAPI(); app.include_router(S.router); web = TestClient(app); (tmp / "hub_secret").write_text("s3")
assert web.get("/live-api/stats/insights").status_code == 403 and web.get("/live-api/stats/insights", headers={"x-hub-secret": "no"}).status_code == 403
assert web.get("/live-api/stats/insights?p=../etc&d=9999", headers={"x-hub-secret": "s3"}).json()["text"].startswith("<b>Bandly Intelligence")

hub = T.ModuleType("hub"); hub._port = lambda: 1; hub._secret = lambda: "s3"; hub.LIVE_DIR = str(tmp); sys.modules["hub"] = hub
import telebot, netguide_intel as N
N.fetch = lambda p, d=7: web.get(f"/live-api/stats/insights?p={p}&d={d}", headers={"x-hub-secret": "s3"}).json()
bot = telebot.TeleBot("1:x", threaded=False); log = []
bot.send_message = lambda *a, **k: log.append(("send", a, k)); bot.edit_message_text = lambda *a, **k: log.append(("edit", a, k)); bot.answer_callback_query = lambda *a, **k: log.append(("ans", a, k))
bot.set_my_commands = lambda *a, **k: None
@bot.message_handler(func=lambda m: True)
def catch(m): log.append(("catch", (), {}))
@bot.callback_query_handler(func=lambda c: True)
def catch2(c_): log.append(("catch", (), {}))
own = lambda m: m.from_user.id == 7
N.register(bot, is_owner=own)
def msg(text, uid=7):
    log.clear(); u = {"id": uid, "is_bot": False, "first_name": "x"}
    bot.process_new_messages([telebot.types.Message.de_json({"message_id": 1, "date": 1, "from": u, "chat": {"id": uid, "type": "private"}, "text": text, "entities": [{"type": "bot_command", "offset": 0, "length": len(text.split()[0])}]})])
    return [x[0] for x in log]
def tap(data, uid=7):
    log.clear(); u = {"id": uid, "is_bot": False, "first_name": "x"}
    bot.process_new_callback_query([telebot.types.CallbackQuery.de_json({"id": "1", "from": u, "chat_instance": "1", "data": data, "message": {"message_id": 1, "date": 1, "chat": {"id": uid, "type": "private"}}})])
    return [x[0] for x in log]
for k in N.CMDS: assert msg("/" + k) == ["send"], k
assert msg("/growth 90") == ["send"] and "• 90 يوم" in json.dumps(log[0][2]["reply_markup"].to_dict(), ensure_ascii=False)
assert msg("/pro", 8) == [] and tap("bi:pro:7", 8) == ["ans"] and tap("bi:pro:30") == ["ans", "edit"] and tap("hub:x") == ["catch"]
assert msg("هلا") == ["catch"]

# التقرير التلقائي معه أزرار
kb = I.daily_kb(); assert all(CB.match(b_["c"]) for r_ in kb for b_ in r_)
print(f"ok insights · أبطأ صفحة {slow:.1f}ث")
