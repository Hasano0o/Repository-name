"""ترتيب التقرير اليومي (٢٧ ديسمبر) — بأرقام تقرير ٢٦ ديسمبر الحقيقي."""
import html
import re
import sys
import types
from html.parser import HTMLParser

try:
    import fastapi  # noqa: F401
except ImportError:
    f = types.ModuleType("fastapi")
    class R:
        def __init__(s, **k): pass
        def get(s, *a, **k): return lambda fn: fn
        post = get
    f.APIRouter, f.HTTPException, f.Request = R, Exception, object
    sys.modules["fastapi"] = f
import stats as S

H = [("2026-12-25", "الجمعة", 986, 126), ("2026-12-24", "الخميس", 922, 112), ("2026-12-23", "الأربعاء", 945, 109), ("2026-12-22", "الثلاثاء", 1000, 133),
     ("2026-12-21", "الإثنين", 1098, 135), ("2026-12-20", "الأحد", 1073, 166), ("2026-12-19", "السبت", 1096, 156)]
T = [("الراوتر", 52844, 2475), ("كل المزايا", 13871, 1019), ("غيّر التردد", 9691, 1250), ("الأبراج", 8076, 1314), ("التفاصيل", 5428, 945), ("إضافة راوتر", 4975, 1448),
     ("أفضل إعداد", 3661, 500), ("صيد الإشارة", 3047, 680), ("مُحسّن الألعاب", 2845, 728), ("اختبار السرعة", 2370, 869), ("المُحسِّن التلقائي", 2336, 620),
     ("الضبط الشامل", 2262, 642), ("تثبيت الترددات", 1736, 496), ("الناقلات النشطة", 1616, 666), ("وزن الإشارة المتقدم", 1322, 292), ("الإعدادات", 1310, 535),
     ("Bandly Pro", 1160, 440), ("إعداد الراوتر", 1119, 477), ("آي بي جديد", 1095, 303), ("نضيف راوترك", 1037, 550), ("مركز التحكم", 1001, 331),
     ("العائلة", 876, 337), ("كاشف اللاق", 876, 358), ("اختار لي الأفضل", 857, 221), ("الجهاز", 796, 324)]
s = {"day": "2026-12-26", "active_today": 1027, "new_today": 154, "active_7d": 3127, "total_devices": 12450,
     "countries": [("السعودية", 876), ("ليبيا", 49), ("الكويت", 19), ("العراق", 16), ("أمريكا", 12), ("تركيا", 8), ("الجزائر", 6), ("مصر", 6)],
     "cities": [("غير محدد", 572), ("الرياض", 72), ("جازان", 58), ("جدة", 41), ("مكة", 32), ("المدينة", 29), ("الدمام", 17), ("بريدة", 16)],
     "routers": [("Huawei LTE/5G", 626), ("راوتر تجريبي", 199), ("ZTE MC801A", 118), ("OPPO", 26), ("FiberHome LG6851F", 26), ("ZTE (الجيل الجديد)", 25)],
     "brands": [("Apple", 782), ("samsung", 112), ("HONOR", 34), ("Redmi", 13), ("Infinix", 11), ("TECNO", 10)], "os": {"ios": 782, "android": 245},
     "ios_ver": [("27.2.1", 202), ("27.3.1", 137), ("27.3", 66), ("26.6.1", 47), ("27.0.1", 33), ("26.6.2", 31)],
     "android": [("17", 100), ("16", 67), ("14", 21), ("15", 20), ("13", 14), ("12", 9)],
     "funnel": {"tracked": 1027, "logged_today": 481, "logged_ever": 880, "added_no_login": 6, "demo_only": 58, "none": 91,
                "by_router": [("Huawei LTE/5G", 333), ("ZTE", 110), ("Zyxel", 13), ("OPPO", 9), ("FiberHome", 6), ("ZTE (الجيل الجديد)", 5)],
                "steps": [("never", 97), ("failed", 28), ("notfound", 8), ("tried", 7), ("found", 7)]},
     "blockers": [("howto", 36), ("none", 36), ("browsing", 26), ("unsupported", 12)], "blockers_solved": [("howto", 83), ("browsing", 43), ("none", 41), ("unsupported", 24)],
     "blocker_notes": [("WF2409E", 1), ("A&B", 1), ("stc", 1)], "screens": T,
     "history": [{"day": d, "wd": w, "active": a, "new": n} for d, w, a, n in H]}
PRO = "⭐ <b>Bandly Pro</b>\n  • مشتركين: <b>0 مدفوع</b>"
sys.modules["prosubs"] = types.SimpleNamespace(summary=lambda day=None: PRO)
t = S._with_pro(S._fmt(s), "2026-12-26")
plain = html.unescape(re.sub(r"<[^>]+>", "", t))


class B(HTMLParser):
    st: list = []
    def handle_starttag(self, tag, a): self.st.append(tag)
    def handle_endtag(self, tag): assert self.st.pop() == tag
b = B(); b.feed(t); assert not b.st, b.st
assert len(plain) + 400 < 4096, len(plain)
assert t.startswith("📊 <b>Bandly — السبت 26 ديسمبر</b>\n\n⭐ "), t[:80]
assert "1027</b> (↑41)" in t and "154</b> (↑28)" in t
assert "481</b> من 1027 (47%)" in t and "ما دخلوا أبداً: <b>147</b>" in t
assert "1. الراوتر — 2475" in t and "2. إضافة راوتر — 1448" in t
assert t.count("<blockquote expandable>") == 6 and "A&amp;B" in t
assert S._SCREEN_FIX["الأساسي والثانوي"] == "غيّر التردد"
# أول يوم بدون أي بيانات ما يطيح
e = {"day": "2026-12-26", "active_today": 0, "new_today": 0, "active_7d": 0, "total_devices": 0, "countries": [], "cities": [], "routers": [], "brands": [],
     "os": {"ios": 0, "android": 0}, "ios_ver": [], "android": [], "funnel": {}, "blockers": [], "screens": [], "history": []}
assert "نشط اليوم: <b>0</b>" in S._fmt(e)
# اليوم ناقص ← بدون مقارنة، وآخر الليل ترجع
class Clock(S.datetime):
    h = 0
    @classmethod
    def now(cls, tz=None): return cls(2026, 12, 26, cls.h, 31, tzinfo=tz)
S.datetime = Clock
x = S._fmt(s); assert "↑" not in x and "ديسمبر</b> · لين 00:31\n\n" in x, x[:90]
Clock.h = 23; x = S._fmt(s); assert "(↑41)" in x and "لين" not in x.split("\n")[0]
print("ok stats_report", len(plain)); print(plain if "-v" in sys.argv else "")
