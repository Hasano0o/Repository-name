"""ترتيب التقرير اليومي (شكل ٢٩ ديسمبر) — بأرقام تقرير ٢٦ ديسمبر الحقيقي."""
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
PRO = {"paid": 6, "monthly": 4, "yearly": 2, "trial": 280, "going": 198, "soon": 15, "ios": 223, "android": 63, "today": 99.6, "month": 1195.2,
       "ev": {"trial": 40, "paid": 3, "renewal": 1, "cancel": 15, "billing": 5, "refund": 0}}
sys.modules["prosubs"] = types.SimpleNamespace(facts=lambda day=None: PRO)
assert S._pro(None) == PRO
strip = lambda x: html.unescape(re.sub(r"<[^>]+>", "", x)).replace("\u200f", "")
t = S._fmt(s, S._pro(None))
plain = strip(t)


class B(HTMLParser):
    st: list = []
    def handle_starttag(self, tag, a): self.st.append(tag)
    def handle_endtag(self, tag): assert self.st.pop() == tag
b = B(); b.feed(t); assert not b.st, b.st
assert S._tg_len(t) <= 4000, S._tg_len(t)
assert t.count("<blockquote expandable>") == 5 and "▸ آخر 7 أيام: نشط / جديد" in plain and "A&amp;B" in t
for w in ["📊 Bandly: السبت 26 ديسمبر\n\nالخلاصة\n👥 نشط 1,027 · جديد 154 · آخر 7 أيام 3,127", "⭐ Pro مدفوع 6 · بالتجربة 280", "💰 مبيعات اليوم ∼100 ر.س · الشهر 1,195 ر.س",
          "🔐 دخلوا الراوتر 481 من 1,027 (47%)", "• مدفوع: 6، شهري 4 · سنوي 2", "• بالتجربة: 280، مكمّل 198 (71%) · ألغى 82 (29%)", "• ⚠️ تنتهي تجربتهم خلال 24 ساعة: 15",
          "• اليوم: +40 تجربة · 3 دفع · 1 تجديد\n• اليوم: 15 إلغاء · 5 فشل دفع\n• المنصة: 🍎 223 · 🤖 63", "• نشط اليوم: 1,027 (↑41)، 🍎 782 (76%) · 🤖 245 (24%)", "• جديد اليوم: 154 (↑28)",
          "• متوسط النشط آخر 7 أيام: 1,017 في اليوم", "• ما دخلوا أبداً: 147 (14%)", "🪜 ليش الـ147 ما دخلوا؟\n• ما فتح «إضافة راوتر»: 97", "• 📥 طلبوا دعم راوتر: WF2409E · A&B · stc",
          "1. الراوتر: 2,475 ▰▰▰▰▰▰▰▰▰▰\n2. إضافة راوتر: 1,448 ▰▰▰▰▰▰▱▱▱▱", "• 1 إلى 5: الراوتر 2,475/52,844 · ", "• 21 إلى 25: ", "• دخلوا اليوم: Huawei 333 · ZTE 110",
          "ZTE الجيل الجديد: 25", "• Apple 782 · Samsung 112", "• 🍎 27.2.1: 202", "• السعودية 876 · ليبيا 49", "19/12: 1,096/156 · 20/12: 1,073/166"]:
    assert w in plain, (w, plain)
# بدون اشتراكات (ملفها خربان) ← التقرير يطلع بدونها
x = strip(S._fmt(s)); assert "Pro مدفوع" not in x and "المنصة" not in x and "نشط 1,027" in x
assert S._SCREEN_FIX["الأساسي والثانوي"] == "غيّر التردد"
# أول يوم بدون أي بيانات ما يطيح
e = {"day": "2026-12-26", "active_today": 0, "new_today": 0, "active_7d": 0, "total_devices": 0, "countries": [], "cities": [], "routers": [], "brands": [],
     "os": {"ios": 0, "android": 0}, "ios_ver": [], "android": [], "funnel": {}, "blockers": [], "screens": [], "history": []}
x = strip(S._fmt(e)); assert "نشط اليوم: 0" in x and "▸" not in x
# الرسالة الطويلة تنقص من آخرها وما تتعدى الحد
big = {**s, "cities": [("مدينة" * 60, i) for i in range(8)]}; assert S._tg_len(S._fmt(big, PRO)) <= 4000
# اليوم ناقص ← بدون مقارنة، وآخر الليل ترجع
class Clock(S.datetime):
    h = 0
    @classmethod
    def now(cls, tz=None): return cls(2026, 12, 26, cls.h, 31, tzinfo=tz)
S.datetime = Clock
x = strip(S._fmt(s)); assert "↑" not in x and "ديسمبر\n🕛 حتى 00:31\n\n" in x, x[:90]
Clock.h = 18; assert "🕕 حتى 18:31" in S._fmt(s)
Clock.h = 23; x = S._fmt(s); assert "(↑41)" in x and "حتى" not in x
print("ok stats_report", S._tg_len(t)); print(plain if "-v" in sys.argv else "")
