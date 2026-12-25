#!/usr/bin/env python3
"""يرسم بنر «أعلن هنا» 1200×500 (نسخة العرض ونسخة بدون سعر). الخط: @expo-google-fonts/ibm-plex-sans-arabic
  python3 site/promo/banner.py <مجلد الخط>"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
F, OUT = Path(sys.argv[1]).resolve(), Path(__file__).parent
CSS = "".join(f"@font-face{{font-family:P;font-weight:{w};src:url(file://{F}/{d}/IBMPlexSansArabic_{d}.ttf)}}" for w, d in ((600, "600SemiBold"), (700, "700Bold")))
# الزاوية اليسار تحت فاضية: التطبيق يحط عليها سهم
HTML = """<meta charset=utf-8><style>%s
*{box-sizing:border-box}body{margin:0;width:1200px;height:500px;overflow:hidden;font-family:P;color:#fff;direction:rtl;background:radial-gradient(900px 700px at 8%% 40%%,#2f6bff 0,#1c3fae 45%%,#07182f 100%%);position:relative}
.t{position:absolute;right:56px;top:44px;width:680px}
h1{margin:0;font-size:104px;line-height:1.25;font-weight:700}
p{margin:6px 0 0;font-size:47px;line-height:1.45;font-weight:600;color:#dbe6ff}
.b{display:inline-block;margin-top:26px;background:#20d98a;color:#04231a;border-radius:24px;padding:8px 34px 14px;font-size:44px;font-weight:700}
.c{position:absolute;left:0;top:0;width:470px;height:500px}
.f{position:absolute;left:110px;top:58px;width:290px;height:560px;border-radius:44px;background:#e9eef6;padding:28px 20px;box-shadow:0 30px 70px rgba(0,0,0,.45)}
.s{height:20px;border-radius:10px;background:#c5d2e6;margin-bottom:16px}
.a{height:150px;border-radius:22px;background:#6a45ec;display:grid;place-content:center;font-size:40px;font-weight:700;margin:26px 0;outline:7px solid #20d98a;outline-offset:5px}
.n{position:absolute;left:40px;top:120px;background:#fff;color:#0f1f45;border-radius:22px;padding:8px 24px 12px;font-size:34px;font-weight:700;box-shadow:0 14px 34px rgba(0,0,0,.35)}
</style><div class=c><div class=f><div class=s style="width:60%%"></div><div class=s></div><div class=s style="width:80%%"></div><div class=a>إعلانك</div><div class=s></div></div></div>
<div class=t><h1>إعلانك هنا</h1><p>تطبيق يفتحه الآلاف كل أسبوع</p><div class=b>%s</div></div>"""
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1200, "height": 500})
    for name, txt in (("offer", "شهر كامل بـ 99 ريال"), ("month", "شوف الأرقام قبل ما تدفع")):
        t = OUT / "_t.html"; t.write_text(HTML % (CSS, txt), "utf-8")
        pg.goto(t.as_uri()); pg.evaluate("document.fonts.ready"); pg.wait_for_timeout(300)
        pg.screenshot(path=str(OUT / f"banner-{name}.jpg"), type="jpeg", quality=88); t.unlink()
    b.close()
