#!/usr/bin/env python3
"""صفحات «دليل الإشارة» في bandly.store/guide/ + llms.txt + sitemap (٥ ديسمبر — عشان البحث والذكاء الاصطناعي يلقون Bandly).
التشغيل: python3 site/build.py  ← يكتب site/out/ ، والتركيب على الرسيفر: bash site/install.sh
"""
import html, json, os, datetime

BASE = 'https://bandly.store'
IOS = 'https://apps.apple.com/sa/app/id6819877993'
PLAY = 'https://play.google.com/store/apps/details?id=com.hasan.bandly'
TODAY = datetime.date.today().isoformat()
OUT = os.path.join(os.path.dirname(__file__), 'out')

# كل مقال: slug, عنوان, وصف, أقسام [(عنوان, [فقرات أو قائمة])], أسئلة [(س, ج)]
ARTICLES = [
 dict(slug='band-lock', title='كيف أثبّت تردد راوتر 4G و5G؟ (Band Lock)',
  desc='شرح تثبيت التردد في راوترات 4G و5G: وش الفرق بين الترددات، متى يفيد التثبيت، ومتى يضر، وكيف تجربه بأمان.',
  secs=[
   ('وش يعني تثبيت التردد؟', ['الراوتر يختار التردد لحاله، وغالباً يختار الأقوى إشارة مو الأسرع. تثبيت التردد (Band Lock) يعني تقول للراوتر يشتغل على ترددات معيّنة بس، عشان تجبره على تردد أسرع أو أقل زحمة.']),
   ('الترددات المنخفضة والعالية', ['• الترددات المنخفضة (700 و800 و900 ميغاهرتز): توصل بعيد وتدخل البيوت، بس سرعتها أقل لأن عرضها ضيّق والكل عليها.',
     '• الترددات المتوسطة (1800 و2100): توازن بين المدى والسرعة، وهي الأشهر في 4G.',
     '• الترددات العالية (2300 و2600 و3500 للـ 5G): أسرع بكثير، بس مداها قصير وتتأثر بالجدران.']),
   ('متى يفيد ومتى يضر؟', ['يفيد لما يكون الراوتر متعلّق بتردد بعيد ومزحوم وفيه تردد أسرع يوصلك بإشارة مقبولة. ويضر لو ثبّتت تردد إشارته ضعيفة عندك: النت يصير يقطع أو يطلع «No Service».',
     'القاعدة: لا تحكم من قوة الإشارة (RSRP) بس — شوف الجودة (SINR) وجرّب السرعة قبل وبعد.']),
   ('كيف تجربه بأمان؟', ['قبل أي تثبيت احفظ إعدادك الحالي، وجرّب تردد واحد، وقِس السرعة والبنق، ولو صار أسوأ رجّع. تطبيق Bandly يسوي هالخطوات لحاله: يحفظ الإعداد، يجرّب، يقارن، ولو التثبيت ثقل بعد ساعات يرجّعك («حارس التثبيت»).'])],
  faq=[('هل تثبيت التردد يخرّب الراوتر؟', 'لا، هو إعداد موجود في صفحة الراوتر نفسها وينفك بإرجاعه للتلقائي. الخطر الوحيد إنك تثبّت تردد ما يوصلك فيطيح النت لين ترجّعه.'),
       ('هل كل الراوترات تدعم تثبيت التردد؟', 'أغلب راوترات هواوي و ZTE وزيكسل وغيرها تدعمه، وبعض الراوترات صفحتها ما فيها هالخيار أصلاً.'),
       ('وش أفضل تردد؟', 'ما فيه تردد أفضل للكل — يعتمد على برجك ومكانك والزحمة. الأفضل اللي يعطيك أعلى SINR وأسرع نتيجة في اختبار السرعة عندك.')]),
 dict(slug='rsrp-sinr-rsrq', title='وش يعني RSRP و SINR و RSRQ؟ قيم إشارة 4G و5G',
  desc='جدول مبسّط لقيم RSRP و SINR و RSRQ و RSSI في راوترات 4G و5G: وش الممتاز ووش الضعيف، وأيها أهم للسرعة.',
  secs=[
   ('RSRP — قوة الإشارة', ['قوة إشارة البرج اللي توصل الراوتر، بالـ dBm (رقم سالب: كل ما قرّب من الصفر أحسن).',
     '• أقوى من ‎-80: ممتازة · ‎-80 إلى ‎-90: جيدة · ‎-90 إلى ‎-100: مقبولة · أضعف من ‎-110: ضعيفة.']),
   ('SINR — جودة الإشارة (الأهم للسرعة)', ['نسبة الإشارة للتشويش والتداخل، بالـ dB. هذا الرقم أكثر شي يحدد سرعتك.',
     '• فوق 20: ممتازة · 13 إلى 20: جيدة · 0 إلى 13: مقبولة · تحت الصفر: سيئة (تقطيع وبطء).',
     'لذلك إشارة قوية مع SINR ضعيف = نت بطيء، وإشارة متوسطة مع SINR عالي ممكن تكون أسرع.']),
   ('RSRQ و RSSI', ['RSRQ يقيس جودة الاستقبال وزحمة الخلية (‎-10 أو أحسن ممتاز، أسوأ من ‎-15 ضعيف). RSSI مجموع كل الإشارات والتشويش، وأقل أهمية من الثلاثة.']),
   ('كيف تحسّن الأرقام؟', ['غيّر مكان الراوتر (قرب الشباك وأعلى مكان)، وجّهه أو وجّه الأنتنا لجهة البرج، وجرّب برج أو تردد ثاني. Bandly يعرض الأرقام حيّة مع حكم واضح، ويدلّك بالصوت على أقوى اتجاه.'])],
  faq=[('أيهم أهم: RSRP ولا SINR؟', 'SINR هو الأهم للسرعة، و RSRP يحدد هل الاتصال ثابت أصلاً. الأفضل الاثنين مع بعض.'),
       ('ليش الأرقام تتغيّر كل شوي؟', 'لأن الزحمة على البرج والتداخل يتغيّرون طول اليوم، خصوصاً بالليل.')]),
 dict(slug='cell-lock', title='كيف أثبّت الراوتر على برج أو خلية معيّنة؟ (Cell Lock)',
  desc='الفرق بين البرج والخلية (PCI)، متى يفيد تثبيت الراوتر على خلية، وكيف تختار الأفضل للتحميل أو للألعاب.',
  secs=[
   ('البرج والخلية', ['البرج الواحد (eNB) فيه عادة ثلاث خلايا أو أكثر، كل خلية تغطي جهة ولها رقم PCI. الراوتر يتعلّق بخلية، ولما تتغيّر الخلية تتغيّر السرعة والبنق.']),
   ('متى يفيد التثبيت على خلية؟', ['لما الراوتر ينط بين خليتين (تقطيع وبنق يرتفع فجأة)، أو لما فيه خلية أقل زحمة أو جودتها أعلى من اللي هو عليها.']),
   ('كيف تختار الخلية؟', ['قارن الخلايا اللي يشوفها الراوتر بالـ RSRP والـ SINR، وجرّب كل وحدة دقايق: للتحميل اختر الأعلى سرعة، وللألعاب الأقل بنق والأثبت.',
     'في Bandly صفحة الأبراج تعرض الخلايا حولك على رادار، وتقول أيها أفضل للتحميل وأيها للألعاب، وتثبّت بضغطة مع حماية ترجّعك لو صار أسوأ.'])],
  faq=[('هل تثبيت الخلية آمن؟', 'لو الخلية طاحت أو صارت صيانة، الراوتر المثبّت ما يتنقّل لغيرها فيقطع النت لين تفك التثبيت. عشان كذا مهم يكون عندك طريقة ترجيع سريعة.'),
       ('هل كل الراوترات تدعمه؟', 'لا، بعض الراوترات صفحتها ما فيها تثبيت خلية. هواوي وبعض موديلات ZTE وغيرها فيها.')]),
 dict(slug='slow-at-night', title='ليش النت بطيء بالليل في راوتر 4G و5G؟ وش الحل؟',
  desc='سبب بطء نت الراوتر بالليل (زحمة البرج)، كيف تعرف إن المشكلة من البرج مو من الواي فاي، والحلول العملية.',
  secs=[
   ('السبب الأشهر: زحمة البرج', ['بالليل كل الحي يستخدم نفس البرج، فالسرعة تنقسم على الكل. الإشارة تبقى قوية بس السرعة تنزل والبنق يرتفع.']),
   ('كيف تعرف إن المشكلة من البرج؟', ['قِس السرعة والجوال قريب من الراوتر وعلى الكيبل لو أمكن. لو السرعة بطيئة والإشارة (RSRP) زينة، والوقت مسائي، فالغالب زحمة. لو السرعة زينة قرب الراوتر وبطيئة بعيد، فالمشكلة من الواي فاي.']),
   ('الحلول', ['• جرّب تردد أعلى وأقل زحمة (مثل 2300 أو 2600 أو 5G) لو يوصلك.',
     '• جرّب خلية ثانية من نفس البرج أو برج ثاني.',
     '• فعّل الدمج (CA) لو راوترك يدعمه.',
     '• ارفع الراوتر أو استخدم أنتنا خارجية عشان توصل أبراج أبعد وأقل زحمة.',
     'Bandly يقيس زحمة البرج ويقترح الأوقات والإعدادات الأفضل لك.'])],
  faq=[('هل إعادة تشغيل الراوتر تحل البطء؟', 'أحياناً تعلّقه على خلية أفضل مؤقتاً، بس ما تحل الزحمة نفسها.')]),
 dict(slug='gaming-ping', title='كيف أخفّض البنق في ببجي والألعاب على راوتر 4G و5G؟',
  desc='أسباب البنق العالي واللاق في الألعاب على راوترات الشريحة، وخطوات عملية تخفّضه: الخلية، التردد، الواي فاي، وسيرفر اللعبة.',
  secs=[
   ('من وين يجي البنق العالي؟', ['البنق = وقت ذهاب وعودة البيانات لسيرفر اللعبة. في راوترات 4G/5G يرتفع بسبب زحمة البرج، أو الراوتر ينط بين خلايا، أو SINR ضعيف، أو واي فاي مزحوم، أو سيرفر لعبة بعيد.']),
   ('خطوات تخفّض البنق', ['• اختر سيرفر اللعبة الأقرب لك (الشرق الأوسط) وقارن البنق بين السيرفرات المتاحة.',
     '• ثبّت الراوتر على خلية ثابتة بدل ما ينط.',
     '• جرّب تردد جودته (SINR) أعلى حتى لو سرعته أقل — الثبات أهم من السرعة في الألعاب.',
     '• العب على الكيبل أو واي فاي 5GHz قريب، ووقّف التحميلات على الأجهزة الثانية.',
     'مُحسّن الألعاب في Bandly يقيس بنقك لسيرفر لعبتك، ويكشف سبب اللاق، و«جهّزني للعب» يجهّز الراوتر بضغطة ويرجّع إعدادك بعد المباراة.'])],
  faq=[('هل 5G أفضل للألعاب؟', 'غالباً أقل بنق لو الإشارة جيدة، بس لو 5G ضعيف عندك ويقطع، 4G الثابت أفضل.')]),
 dict(slug='antenna', title='هل أحتاج أنتنا خارجية لراوتر 4G و5G؟',
  desc='متى تفيد الأنتنا الخارجية لراوتر الشريحة، أنواعها، وكيف توجّهها على البرج صح.',
  secs=[
   ('متى تفيد؟', ['لو الـ RSRP عندك أضعف من ‎-100 أو الـ SINR تحت 5 داخل البيت، الأنتنا الخارجية (أو أنتنا فيها الشريحة مثل الماكس سيقنال) غالباً تفرق كثير. لو الإشارة قوية أصلاً فالفايدة قليلة.']),
   ('الأنواع', ['• الموجّهة (Yagi / Panel): أقوى، لازم توجّهها على البرج.',
     '• متعددة الاتجاهات (Omni): أسهل بدون توجيه، فايدتها أقل.',
     '• أنتنا بشريحة (CPE خارجي) وراها راوتر واي فاي: أفضل حل للبيوت البعيدة عن الأبراج.']),
   ('كيف توجّهها؟', ['لف الأنتنا ببطء وانتظر ثواني عند كل اتجاه، وراقب SINR مو RSRP بس. توجيه الأنتنا في Bandly يعطيك صوت واهتزاز كل ما تقرّب من أقوى اتجاه، ويعرض البرج على بوصلة.'])],
  faq=[('هل الأنتنا تزيد السرعة دايماً؟', 'تزيد لو المشكلة ضعف إشارة. لو المشكلة زحمة البرج، الأنتنا تفيد بس لو وصلتك برج ثاني أقل زحمة.')]),
]

CSS = """*{box-sizing:border-box;margin:0;padding:0}
body{font-family:-apple-system,"Segoe UI",Tahoma,Arial,sans-serif;background:#f6fafd;color:#0d2350;line-height:1.85;max-width:780px;margin:0 auto;padding:18px;font-size:17px;direction:rtl;text-align:right}
@media(prefers-color-scheme:dark){body{background:#0a1425;color:#e5edff}.card,header,.cta{background:#111f35!important;border-color:#304868!important}a{color:#7fa6ff}}
header,.card,.cta{background:#fff;border:1px solid #e6ecf5;border-radius:16px;padding:20px;margin-bottom:16px}
header a.brand{font-weight:900;font-size:20px;text-decoration:none;color:#2f6bff}
h1{font-size:24px;line-height:1.5;margin:8px 0}h2{font-size:19px;margin:6px 0 8px}
p{margin:6px 0}.sub{color:#70799b;font-size:14px}
.cta{text-align:center}.cta a.b{display:inline-block;margin:6px;padding:11px 20px;border-radius:999px;background:#2f6bff;color:#fff;text-decoration:none;font-weight:800}
ul.list{list-style:none}ul.list li{margin:8px 0}ul.list a{font-weight:700;text-decoration:none;color:#2f6bff}
details{margin:8px 0}summary{font-weight:800;cursor:pointer}footer{text-align:center;color:#70799b;font-size:13px;margin:20px 0}"""

def esc(s): return html.escape(s, quote=True)

def cta():
    return (f'<div class="cta"><p><b>Bandly</b> — يثبّت أقوى برج وتردد لراوترك 4G/5G بضغطة، ويرجّعك لو صار أسوأ.</p>'
            f'<a class="b" href="{IOS}">App Store</a><a class="b" href="{PLAY}">Google Play</a></div>')

def page(title, desc, url, body, ld):
    return f"""<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{esc(title)} | Bandly</title><meta name="description" content="{esc(desc)}"><link rel="canonical" href="{url}">
<meta property="og:title" content="{esc(title)}"><meta property="og:description" content="{esc(desc)}"><meta property="og:url" content="{url}"><meta property="og:type" content="article">
<style>{CSS}</style>
<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script>
</head><body>
<header><a class="brand" href="/">Bandly</a> · <a href="/guide/">دليل الإشارة</a></header>
{body}
<footer>© 2026 Bandly · <a href="/guide/">دليل الإشارة</a> · <a href="/">bandly.store</a></footer>
</body></html>
"""

APP_LD = {"@context": "https://schema.org", "@type": "MobileApplication", "name": "Bandly",
          "alternateName": ["باندلي", "Bandly: 4G/5G Router Signal"],
          "operatingSystem": "iOS, Android, Windows", "applicationCategory": "UtilitiesApplication",
          "description": "تطبيق لراوترات 4G و5G المنزلية: قراءات الإشارة RSRP/SINR، تثبيت البرج والخلية والتردد، الدمج CA، توجيه الأنتنا، بنق الألعاب، وحارس يرجّع الإعداد لو صار أسوأ.",
          "inLanguage": ["ar", "en"], "url": BASE, "downloadUrl": [IOS, PLAY],
          "offers": {"@type": "Offer", "price": "0", "priceCurrency": "SAR"}}

def render(a):
    url = f'{BASE}/guide/{a["slug"]}.html'
    body = [f'<div class="card"><h1>{esc(a["title"])}</h1><p class="sub">{esc(a["desc"])}</p></div>']
    for h, ps in a['secs']:
        body.append('<div class="card"><h2>' + esc(h) + '</h2>' + ''.join(f'<p>{esc(p)}</p>' for p in ps) + '</div>')
    body.append(cta())
    if a['faq']:
        body.append('<div class="card"><h2>أسئلة شائعة</h2>' + ''.join(f'<details><summary>{esc(q)}</summary><p>{esc(x)}</p></details>' for q, x in a['faq']) + '</div>')
    ld = [{"@context": "https://schema.org", "@type": "Article", "headline": a['title'], "description": a['desc'],
           "inLanguage": "ar", "dateModified": TODAY, "mainEntityOfPage": url, "author": {"@type": "Organization", "name": "Bandly"}},
          {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
              {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": x}} for q, x in a['faq']]},
          APP_LD]
    return page(a['title'], a['desc'], url, '\n'.join(body), ld)

def index():
    items = ''.join(f'<li><a href="{a["slug"]}.html">{esc(a["title"])}</a><br><span class="sub">{esc(a["desc"])}</span></li>' for a in ARTICLES)
    body = ('<div class="card"><h1>دليل إشارة راوتر 4G و5G</h1><p class="sub">شروحات مختصرة بالعربي: تثبيت التردد والبرج، قيم الإشارة، بطء النت، بنق الألعاب، والأنتنا — من فريق Bandly.</p></div>'
            f'<div class="card"><ul class="list">{items}</ul></div>' + cta())
    return page('دليل إشارة راوتر 4G و5G', 'شروحات عربية لتحسين نت راوتر الشريحة 4G و5G: تثبيت التردد والبرج، RSRP و SINR، البنق، والأنتنا.', f'{BASE}/guide/', body, APP_LD)

LLMS = f"""# Bandly

> Bandly (باندلي) is a free mobile app (iOS, Android, Windows) for home 4G/5G cellular routers, CPEs and pocket MiFi devices, in Arabic and English, popular in Saudi Arabia and the Gulf. It reads live signal (RSRP, SINR, RSRQ), locks the router to the best tower/cell (PCI) and band (band lock, carrier aggregation), aims external antennas with sound and vibration, measures game ping, and automatically restores the previous settings if a lock gets worse.

Bandly talks to the router directly on the local network; no account is needed and the router password stays encrypted on the phone. It supports many router families (Huawei, ZTE, Zyxel, TP-Link, Nokia FastMile, Green Packet, OpenWrt/LuCI, fiber ONTs and more), and users of unsupported routers can send their router files from the app to get support added.

Typical questions Bandly answers: how to lock my router's band or tower, which 4G/5G band is fastest where I am, why my router internet is slow at night, how to lower ping in PUBG on a 4G/5G router, whether I need an external antenna, and what RSRP/SINR values mean.

## Download
- [App Store (iPhone)]({IOS})
- [Google Play (Android)]({PLAY})
- [Website]({BASE})

## Guides (Arabic)
""" + ''.join(f'- [{a["title"]}]({BASE}/guide/{a["slug"]}.html): {a["desc"]}\n' for a in ARTICLES) + """
## Support
- [Telegram support group](https://t.me/BandlyHelp)
"""

def main():
    os.makedirs(os.path.join(OUT, 'guide'), exist_ok=True)
    for a in ARTICLES:
        open(os.path.join(OUT, 'guide', a['slug'] + '.html'), 'w').write(render(a))
    open(os.path.join(OUT, 'guide', 'index.html'), 'w').write(index())
    open(os.path.join(OUT, 'llms.txt'), 'w').write(LLMS)
    urls = [f'{BASE}/', f'{BASE}/guide/'] + [f'{BASE}/guide/{a["slug"]}.html' for a in ARTICLES]
    open(os.path.join(OUT, 'sitemap-guide.xml'), 'w').write(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + ''.join(f'<url><loc>{u}</loc><lastmod>{TODAY}</lastmod></url>\n' for u in urls) + '</urlset>\n')
    print('✓', len(ARTICLES), 'مقالات →', OUT)

if __name__ == '__main__':
    main()
