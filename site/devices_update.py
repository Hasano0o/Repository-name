#!/usr/bin/env python3
"""يحدّث «الأجهزة المدعومة» (bandly.store/devices/ و has-host.com/devices/) فوق الصفحة الموجودة:
ينظّف الأسماء، يصحح قفل الترددات/البرج حسب درايفرات التطبيق، ويضيف الأجهزة الجديدة.
التشغيل: python3 site/devices_update.py · التراجع: --undo
ينعاد بأمان. لو انشغل gen_page.py على السيرفر (يرجّع القائمة القديمة) شغّل هذا بعده.
جهاز جديد = سطر في NEW. القيم من كود الدرايفر (setBand/lockCell)، مو تخمين."""
import datetime, html, json, os, re, shutil, sys
from pathlib import Path

PAGES = [Path(p) for p in os.environ.get(
    "BANDLY_DEVICES", "/var/www/bandly-site/devices/index.html:/var/www/has-host.com/devices/index.html").split(":")]
BK = Path(os.environ.get("BANDLY_BK", "/root/bandly-backups")) / "devices-page"

TRY = "دعم تجريبي — جديد، لسا ما تأكد على كل النسخ."
NOSIM = "راوتر بدون شريحة: الأجهزة المتصلة وإعدادات الواي فاي، وما فيه إشارة أبراج."
MONDO = "قفل الترددات والبرج بس على الأجهزة المعدّلة بنظام MONDO."
NOKIA = "بعض إصدارات النظام تسمح بتثبيت برج 4G من التطبيق."

# مو موديلات (أسماء شبكات/بقايا أسماء ملفات)، أو أجهزة وصلت ملفاتها وما لها درايفر في التطبيق
DROP = {"TP-Link DEBA", "TP-Link 6E2C 5G", "TP-Link MR", "ZTE DSL", "Inseego MiFi", "Huawei x6", "ZTE ZTEH288A",
        "Huawei ZXHN H188A", "Fiberhome LG6851F", "Nokia FastMile 5G Gateway add", "Nokia FastMile 6 1 3TG03034 ad",
        "Nokia FastMile 6 1 3TG03034 AU", "SOYEAlink Mobile WiFi add erro", "Linksys ea3500", "D-Link IR311V",
        "D-Link DIR 600M", "D L4323", "TL WR940N TL WR941ND"}

# القديم ← (الشركة، الاسم، النوع، إشارة، ترددات، برج، ملاحظة)
FIX = {
    "ZTE MC801A": ("ZTE", "MC801A", "5g", 1, 1, 1, "تثبيت الخلية تجريبي — يتفعّل من «مزايا تجريبية»."),
    "ZTE MC888": ("ZTE", "MC888", "5g", 1, 1, 1, "تثبيت الخلية تجريبي — يتفعّل من «مزايا تجريبية»."),
    "ZTE MU5001": ("ZTE", "MU5001", "5g", 1, 1, 1, ""),
    "ZTE U30 Pro": ("ZTE", "U30 Pro", "5g", 1, 1, 0, TRY), "ZTE U30 Air": ("ZTE", "U30 Air", "5g", 1, 1, 0, TRY),
    "ZTE U10S Pro": ("ZTE", "U10S Pro", "4g", 1, 1, 0, ""), "ZTE U20S": ("ZTE", "U20S", "4g", 1, 1, 0, ""),
    "ZTE MF296RH": ("ZTE", "MF296RH", "4g", 1, 1, 0, ""),
    "ZTE F6600P": ("ZTE", "F6600P", "fiber", 1, 0, 0, ""),
    "Huawei ZTE H188A": ("ZTE", "ZXHN H188A", "wifi", 0, 0, 0, "مودم DSL بدون شريحة."),
    "Huawei ZTE H288A": ("ZTE", "ZXHN H288A", "wifi", 0, 0, 0, "مودم DSL بدون شريحة."),
    "SRT SRT858M 5G": ("SRT", "SRT858M 5G", "5g", 1, 1, 1, "تثبيت البرج لو نسخة المودم تقبله (تجريبي)."),
    "SOYEAlink Mobile WiFi": ("SRT", "SRT875 (SOYEAlink)", "5g", 1, 0, 0, ""),
    "Netgear Nighthawk": ("Netgear", "Nighthawk MR2100", "4g", 1, 0, 0, ""),
    "Inseego M2000": ("Inseego", "M2000", "5g", 1, 0, 0, ""),
    "Inseego MiFi 8000": ("Inseego", "MiFi 8000", "4g", 1, 0, 0, MONDO),
    "4G ASR": ("SAM", "M50", "4g", 1, 0, 0, ""),
    "TP-Link Archer NX200": ("TP-Link", "Archer NX200", "5g", 1, 1, 0, ""),
    "Salam OpenWrt": ("Salam", "OpenWrt", None, 1, 0, 0, ""), "Digitech S1": ("Salam", "Digitech S1", None, 1, 0, 0, ""),
    "HomeFi Max JW515": ("Salam", "HomeFi Max JW515", None, 1, 0, 0, ""),
    "eSimIRAQ OpenWrt": ("OpenWrt", "eSimIRAQ (QModem)", "5g", 1, 1, 1, ""),
    "WIS 5G CPE OpenWrt": ("WIS", "5G CPE", "5g", 1, 1, 1, ""),
    "NoobWRT OpenWrt": ("OpenWrt", "NoobWRT (AW1000)", "5g", 1, 1, 1, TRY),
    "Pro7 OpenWrt": ("OpenWrt", "Pro7", "5g", 1, 1, 1, ""),
    "SMART 5018 OpenWrt": ("OpenWrt", "SMART 5018", None, 1, 0, 0, ""),
    "WR1200 OpenWrt": ("Cudy", "WR1200", "wifi", 0, 0, 0, NOSIM),
    "WUKUN BE32": ("Huawei", "WiFi BE3", "wifi", 0, 0, 0, NOSIM),
    "DN8245V 56": ("Huawei", "DN8245V-56", "fiber", 1, 0, 0, ""),
    "LG8245X6 8N 30": ("Huawei", "HG8245X6-8N-30", "fiber", 1, 0, 0, ""),
    "Huawei Mobily Fiber": ("Huawei", "HG8245X6-8Ne (Mobily Fiber)", "fiber", 1, 0, 0, ""),
    "E5372Ts 601": ("Huawei", "E5372Ts-601", "4g", 1, 0, 0, ""),
    "5G CPE 5": ("Huawei", "5G CPE 5", "5g", 1, 1, 1, ""),
    "D-Link DWR 3000M": ("D-Link", "DWR-3000M", None, 1, 1, 1, ""),
    "FiberHome LG6851F": ("FiberHome", "LG6851F", "5g", 1, 1, 1, ""),
    "Zyxel FWA505": ("Zyxel", "FWA505", "5g", 1, 1, 1, "تثبيت الخلية و eSIM على نسخ النظام الحديثة (تجريبي)."),
    "OPPO 5G CPE T1a": ("OPPO", "5G CPE T1a", "5g", 1, 0, 0, ""),
    "Nokia FastMile 5G Gateway 3 1": ("Nokia", "FastMile 5G Gateway 3.1", "5g", 1, 0, 0, NOKIA),
    "Nokia FastMile 6 1 3TG03034 FU": ("Nokia", "FastMile 6.1", "5g", 1, 0, 0, "قفل الترددات لو صفحة راوترك تسمح بتعديلها."),
    "Model 3TGOB034": ("Nokia", "3TGOB034", "5g", 1, 0, 0, ""),
}
for _m in ("C50", "C55", "C20", "C80"):
    FIX["TP-Link Archer " + _m] = ("TP-Link", "Archer " + _m, "wifi", 0, 0, 0, NOSIM)
for _m in ("WR845N", "WR840N"):
    FIX["TP-Link TL " + _m] = ("TP-Link", "TL-" + _m, "wifi", 0, 0, 0, NOSIM)

# الجديد (٢٥ ديسمبر ٢٠٢٦ وبعده) — نفس الترتيب
NEW = [
    ("ZLT", "S200", "5g", 1, 1, 1, TRY), ("ZLT", "C100A", "5g", 1, 1, 1, TRY),
    ("ZLT", "V3T", "4g", 1, 0, 1, "التردد B40 بس، فما فيه تردد ثاني يتثبّت. " + TRY),
    ("ZLT", "P10+", "4g", 1, 0, 1, TRY), ("ZLT", "P11H", "4g", 1, 0, 1, TRY),
    ("TP-Link", "Archer MR505", "4g", 1, 0, 0, TRY), ("TP-Link", "Deco X50-5G", "5g", 1, 0, 0, TRY),
    ("TP-Link", "Deco BE65", "wifi", 0, 0, 0, NOSIM), ("TP-Link", "Archer AX / BE", "wifi", 0, 0, 0, NOSIM + " " + TRY),
    ("TP-Link", "Archer C6", "wifi", 0, 0, 0, NOSIM), ("TP-Link", "Archer C24", "wifi", 0, 0, 0, NOSIM),
    ("TP-Link", "Archer C54", "wifi", 0, 0, 0, NOSIM), ("TP-Link", "Archer C64", "wifi", 0, 0, 0, NOSIM),
    ("Xiaomi", "Mi / Redmi WiFi (MiWiFi)", "wifi", 0, 0, 0, NOSIM + " " + TRY),
    ("MikroTik", "RouterOS 7.9+", "wifi", 1, 0, 0, "الإشارة تطلع في الموديلات اللي فيها شريحة. " + TRY),
    ("OpenWrt", "بدون شريحة", "wifi", 0, 0, 0, NOSIM + " " + TRY),
    ("Huawei", "WiFi AX6", "wifi", 0, 0, 0, NOSIM), ("Huawei", "CPE Ultra 6", "5g", 1, 1, 1, ""),
    ("Zyxel", "EX3301-T0", "wifi", 0, 0, 0, NOSIM),
    ("Green Packet", "D5H", "5g", 1, 1, 1, TRY), ("Green Packet", "D5H-EA20", "5g", 1, 1, 1, TRY),
    ("ZTE", "MC7010", "5g", 1, 1, 0, TRY),
]
# مدعومة من قبل وكانت ناقصة من الصفحة (بدون علامة «جديد»)
ALSO = [
    ("STC", "5G AX3600", "5g", 1, 1, 1, TRY), ("STC", "Aurora C082 Pro", "5g", 1, 1, 0, ""),
    ("ZTE", "U60 Pro", "5g", 1, 1, 0, ""), ("ZTE", "G5C", "5g", 1, 1, 0, ""), ("ZTE", "MC801A Pro", "5g", 1, 1, 0, ""),
    ("ZTE", "MF253V", "4g", 1, 0, 0, ""), ("ZTE", "VORTEX-3 (M49)", "4g", 1, 0, 0, ""),
    ("Zyxel", "NR5103E", "5g", 1, 1, 0, ""), ("Netgear", "Nighthawk MR1100 (M1)", "4g", 1, 0, 0, ""),
    ("Inseego", "MiFi 8800L", "4g", 1, 0, 0, MONDO), ("Salam", "HomeFi Max JX512", None, 1, 0, 0, TRY),
    ("ZLT", "X21", "5g", 1, 0, 1, ""), ("ZLT", "X28 Pro", "5g", 1, 0, 1, ""),
]
HW5 = re.compile(r"^(H1\d\d|E6878|E6888|N5368)")
key = lambda s: re.sub(r"[^\w+]", "", s.lower())


def entry(v, old=None, new=False):
    b, n, t, s, bl, tl, x = v
    m = dict(old or {"var": 1, "ep": 0, "pop": 0, "t": "4g"})
    m.update(b=b, n=n, full=b + " " + n, s=s, bl=bl, tl=tl)
    if t: m["t"] = t
    if x: m["x"] = x
    if new: m["nw"] = 1
    return m


def models(old):
    out, seen = [], {}
    def put(m):
        k = key(m["full"])
        if k in seen: out[seen[k]] = m
        else: seen[k] = len(out); out.append(m)
    for m in old:
        full = m["b"] + " " + m["n"]
        if full in DROP: continue
        if full in FIX: m = entry(FIX[full], m)
        elif m["b"] == "Huawei" and HW5.match(m["n"]): m = {**m, "t": "5g"}
        put(m)
    for lst, new in ((ALSO, False), (NEW, True)):
        for v in lst:
            i = seen.get(key(v[0] + " " + v[1]))
            put(entry(v, out[i] if i is not None else None, new))
    # ترتيب الإقبال بدون أرقام الأعضاء نفسها
    rank = sorted(range(len(out)), key=lambda i: out[i].get("pop", 0))
    lv, prev = 0, None
    for i in rank:
        p = out[i].get("pop", 0)
        if p != prev: lv, prev = lv + 1, p
        out[i]["pop"] = lv
    return out


def update(s, today):
    warn = []
    hit = re.search(r"\bMODELS\s*=\s*(?=\[)", s)
    if not hit: raise SystemExit("✗ ما لقيت قائمة MODELS في الصفحة — ما غيّرنا شي")
    old, end = json.JSONDecoder().raw_decode(s, hit.end())
    ms = models(old)
    s = s[:hit.end()] + json.dumps(ms, ensure_ascii=False).replace("</", "<\\/") + s[end:]

    def need(pat, new, what):
        nonlocal s
        s, n = re.subn(pat, lambda _: new, s)
        if not n: raise SystemExit(f"✗ ما لقيت {what} — ما غيّرنا شي")

    def soft(a, b, what):
        nonlocal s
        if b in s: return
        if a in s: s = s.replace(a, b)
        else: warn.append(what)

    cnt = {}
    for m in ms: cnt[m["b"]] = cnt.get(m["b"], 0) + 1
    cards = list(re.finditer(r'<button class="bcard"[^>]*>.*?</button>', s, re.S))
    if not cards: raise SystemExit("✗ ما لقيت أزرار الشركات — ما غيّرنا شي")
    bar = "".join('<button class="bcard" type="button" data-brand="%s"><span class="bn">%s</span><span class="bc">%d</span></button>'
                  % (html.escape(b, quote=True), html.escape(b), cnt[b]) for b in sorted(cnt, key=lambda b: (-cnt[b], b)))
    s = s[:cards[0].start()] + bar + s[cards[-1].end():]
    need(r'آخر تحديث \d{4}-\d\d-\d\d', "آخر تحديث " + today, "تاريخ التحديث")
    if not re.search(r'"?wifi"?\s*:\s*"واي فاي', s):
        need(r'"?fiber"?\s*:\s*"ألياف"', '"fiber":"ألياف","wifi":"واي فاي / DSL"', "أسماء الأنواع")
    for lab, val in (("موديل مدعوم", f"{len(ms)}+"), ("شركة مصنّعة", str(len(cnt))), ("جهاز 5G", str(sum(m["t"] == "5g" for m in ms)))):
        s, n = re.subn(r'(<b[^>]*>)\s*\d+\+?\s*(</b>\s*<small[^>]*>\s*' + lab + ')', lambda m: m[1] + val + m[2], s)
        if not n: warn.append("عدّاد " + lab)

    soft("'+ic(1)+'", "'+ic(m.s!==0)+'", "علامة الإشارة")
    soft("'+vtxt(1)+'", "'+vtxt(m.s!==0)+'", "تفاصيل الإشارة")
    soft("هذا الموديل يكشف الإشارة فقط عبر نظامه؛ التحكم بالترددات/البرج غير متاح في الجهاز نفسه.",
         "قفل الترددات والبرج غير متاح على هذا الجهاز من نظامه نفسه.", "نص الملاحظة")
    for l in (r"""\n *\+'<div class="di"><div class="k">نسخ الفيرموير المرصودة</div><div class="v">'\+m\.var\+'</div></div>'""",
              r"""\n *\+'<div class="di"><div class="k">نقاط API المكتشفة</div><div class="v">'\+m\.ep\+'</div></div>'"""):
        s = re.sub(l, "", s)
    soft("+(m.bl||m.tl?", """+(m.x?'<div class="di" style="grid-column:1/-1"><div class="k">معلومة</div><div class="v" style="font-weight:400">'+esc(m.x)+'</div></div>':'')\n     +(m.bl||m.tl||m.x?""", "ملاحظة الموديل")
    soft('if(S.type!=="all"&&m.t!==S.type)return false;', 'if(S.type!=="all"&&(S.type==="new"?!m.nw:m.t!==S.type))return false;', "فلتر الجديد")
    if 'S.type==="new"' in s:
        soft('<button class="fb" data-f="fiber">الألياف</button>',
             '<button class="fb" data-f="fiber">الألياف</button><button class="fb" data-f="wifi">واي فاي</button><button class="fb" data-f="new">✨ جديد</button>', "أزرار الفلتر")
    # أرقام العدّادات كانت بيضاء على أبيض في الوضع الفاتح
    fix = "<style>.stat b{color:inherit!important}</style>"
    if fix not in s and "</head>" in s: s = s.replace("</head>", fix + "</head>", 1)
    return s, ms, cnt, warn


def main():
    pages = [p for p in PAGES if p.exists()]
    if not pages: raise SystemExit("✗ ما لقيت الصفحة")
    if "--undo" in sys.argv:
        last = sorted(d for d in BK.iterdir() if d.is_dir())[-1] if BK.exists() and any(BK.iterdir()) else None
        if not last: raise SystemExit("✗ ما فيه نسخة احتياطية")
        for i, p in enumerate(PAGES):
            if (last / f"{i}.html").exists(): shutil.copyfile(last / f"{i}.html", p)
        shutil.rmtree(last)
        print("✓ رجعت الصفحة لنسخة", last.name); return
    s, ms, cnt, warn = update(pages[0].read_text(encoding="utf-8"), datetime.date.today().isoformat())
    d = BK / datetime.datetime.now().strftime("%Y%m%d-%H%M%S"); d.mkdir(parents=True)
    for i, p in enumerate(PAGES):
        if p.exists(): shutil.copyfile(p, d / f"{i}.html")
    for p in pages:
        t = p.with_name("." + p.name + ".new"); t.write_text(s, encoding="utf-8"); shutil.copymode(p, t); os.replace(t, p)
    print(f"✓ تحدثت الصفحة: {len(ms)} جهاز · {len(cnt)} شركة · {sum(1 for m in ms if m.get('nw'))} جديد")
    if warn: print("⚠ ما انلقت (أرسلها لـ Claude):", " · ".join(warn))


if __name__ == "__main__":
    main()
