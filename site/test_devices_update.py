#!/usr/bin/env python3
"""اختبار devices_update.py على صفحة مصغّرة بنفس قالب gen_page.py (بدون شبكة)"""
import json, os, subprocess, sys, tempfile
from pathlib import Path
M = lambda b, n, t="4g", bl=1, tl=1, pop=5: {"n": n, "full": b + " " + n, "b": b, "t": t, "bl": bl, "tl": tl, "var": 2, "ep": 9, "pop": pop}
OLD = [M("Huawei", "H155 383", pop=99), M("ZTE", "DSL"), M("ZTE", "MC801A"), M("Zyxel", "FWA505", bl=0, tl=0), M("TP-Link", "Archer C50", bl=0, tl=0),
       M("TP-Link", "DEBA"), M("Huawei", "ZTE H188A"), M("Netgear", "Nighthawk", tl=0)]
PAGE = '''<!doctype html><html lang="ar" dir="rtl"><body><div class="stat"><b>102+</b><small>موديل مدعوم</small></div><div class="stat"><b>33</b><small>شركة مصنّعة</small></div><div class="stat"><b>9</b><small>جهاز 5G</small></div>
<div id="bcards"><button class="bcard" type="button" data-brand="Huawei"><span class="bn">Huawei</span><span class="bc">596</span></button><button class="bcard" type="button" data-brand="D"><span class="bn">D</span><span class="bc">1</span></button></div>
<button class="fb on" data-f="all">الكل</button><button class="fb" data-f="fiber">الألياف</button><table><tbody id="tbody"></tbody></table><footer>آخر تحديث 2026-12-25</footer>
<script>
var MODELS = __M__;
var TN = {"5g":"5G","4g":"4G","fiber":"ألياف"};
var S = {q:"", brand:"all", type:"all", open:{}};
function esc(s){return String(s);}
function ic(v){return v?'Y':'N';}
function vtxt(v){return v?'Y':'N';}
function render(){var h="";MODELS.filter(function(m){
  if(S.type!=="all"&&m.t!==S.type)return false;
  return true;}).forEach(function(m){
  h+='<tr class="drow"><td>'+esc(m.full)+'</td><td class="c">'+ic(1)+'</td><td class="c">'+ic(m.bl)+'</td><td class="c">'+ic(m.tl)+'</td></tr>';
   h+='<tr class="detail"><td>'+TN[m.t]
     +'<div class="di"><div class="k">قراءة الإشارة</div><div class="v">'+vtxt(1)+'</div></div>'
     +'<div class="di"><div class="k">نسخ الفيرموير المرصودة</div><div class="v">'+m.var+'</div></div>'
     +'<div class="di"><div class="k">نقاط API المكتشفة</div><div class="v">'+m.ep+'</div></div>'
     +(m.bl||m.tl?'':'<div>هذا الموديل يكشف الإشارة فقط عبر نظامه؛ التحكم بالترددات/البرج غير متاح في الجهاز نفسه.</div>')
     +'</td></tr>';
 });document.getElementById("tbody").innerHTML=h;}
document.querySelectorAll(".fb").forEach(function(b){b.addEventListener("click",function(){S.type=b.dataset.f;render();});});
render();
</script></body></html>'''
with tempfile.TemporaryDirectory() as t:
    t = Path(t); a, b = t / "a.html", t / "b.html"
    src = PAGE.replace("__M__", json.dumps(OLD, ensure_ascii=False)); a.write_text(src); b.write_text("قديم")
    env = {**os.environ, "BANDLY_DEVICES": f"{a}:{b}", "BANDLY_BK": str(t / "bk")}
    go = lambda *x: subprocess.run([sys.executable, str(Path(__file__).parent / "devices_update.py"), *x], env=env, capture_output=True, text=True)
    r = go(); assert r.returncode == 0 and "⚠" not in r.stdout, r
    one = a.read_text(); assert one == b.read_text() and "نقاط API" not in one and "596" not in one
    ms = json.JSONDecoder().raw_decode(one, one.index("MODELS = ") + 9)[0]; g = {m["full"]: m for m in ms}
    assert len(g) == len(ms) and "TP-Link DEBA" not in g and "ZTE DSL" not in g
    assert (g["Zyxel FWA505"]["bl"], g["Zyxel FWA505"]["tl"]) == (1, 1) and g["Netgear Nighthawk MR2100"]["bl"] == 0
    assert g["ZTE ZXHN H188A"]["t"] == "wifi" and g["Huawei H155 383"]["t"] == "5g" and g["ZLT S200"]["nw"] == 1
    assert max(ms, key=lambda m: m["pop"])["full"] == "Huawei H155 383" and g["Huawei H155 383"]["pop"] < 9
    if os.environ.get("KEEP"): Path(os.environ["KEEP"]).write_text(one)
    r = go(); assert a.read_text() == one, "التشغيل الثاني لازم ما يغيّر شي"
    go("--undo"); go("--undo"); assert a.read_text() == src and b.read_text() == "قديم"
    a.write_text("صفحة ثانية"); r = go(); assert r.returncode and a.read_text() == "صفحة ثانية"
print("ok test_devices_update")
