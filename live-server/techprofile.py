"""
ملف الفني (١٩ ديسمبر ٢٠٢٦ — تصميم حسن): صورة الفني وأعماله السابقة وتوزيع التقييمات وكلام العملاء.

  GET  /live-api/techs/{pid}/reviews       ← آخر تعليقات العملاء (اللي وافق صاحبها تطلع)
  POST /live-api/techs/{pid}/job           ← العميل تواصل مع الفني من التطبيق ← رمز يقيّم به مرة وحدة (بعد ساعتين، لين ٩٠ يوم)
  POST /live-api/techs/{pid}/rate          ← {token,stars,note} تقييم الخدمة بدون جلسة «وضع الفني»
  GET  /live-api/tech/photos               ← صفحة رفع الصور (تنفتح من التطبيق — المفتاح بعد # فما يوصل السجلات)
  POST /live-api/tech/photos/list|add|del  ← {key,…}  الفني يدير صوره بمفتاحه

- الصور ما تطلع للعملاء إلا بعد موافقة المالك في البوت (نفس أزرار hub: ok / no).
- pid رقم عام للفني مشتق بـ HMAC من مفتاحه: المفتاح ٨ خانات بس، والهاش العادي ينكسر وينكشف المفتاح.
- ما نستورد app هنا (دائرة) — app.py يمرر نفسه بـ init().
"""
import hashlib
import hmac
import json
import re
import secrets
import time
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse

router = APIRouter()
A = None  # وحدة app — من init()
MAX_WORKS = 8
MAX_BYTES = 1_500_000
SERVICES = {"antenna": "تركيب هوائي", "weigh": "وزن الإشارة", "router": "ضبط الراوتر", "perf": "تحسين الأداء", "repair": "تركيب وصيانة"}
HITS: dict[str, list[float]] = {}


def init(app_module):
    global A
    A = app_module


def _sec() -> bytes:
    p = A.DATA / "tech_pid_secret"
    if not p.exists():
        p.write_text(secrets.token_hex(32))
        p.chmod(0o600)
    return p.read_text().strip().encode()


def pid_of(key: str) -> str:
    return hmac.new(_sec(), key.encode(), hashlib.sha256).hexdigest()[:16]


def _pub_dir() -> Path:
    d = A.HUB_IMG.parent / "techs"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _pend_dir() -> Path:
    d = A.DATA / "tech_pending"
    d.mkdir(exist_ok=True)
    return d


def _url(name: str) -> str:
    return f"{A.HUB_IMG_URL.rsplit('/', 1)[0]}/techs/{name}"


def clean_svc(v) -> list[str]:
    return [x for x in SERVICES if x in (v or [])] if isinstance(v, list) else []


def public(key: str, t: dict, lst: list, sessions: int) -> dict:
    """زيادات الدليل لكل فني — بدون المفتاح."""
    dist = [0, 0, 0, 0, 0]
    for x in lst:
        if 1 <= int(x.get("stars", 0)) <= 5:
            dist[int(x["stars"]) - 1] += 1
    return {"id": pid_of(key), "dist": dist, "sessions": sessions, "svc": clean_svc(t.get("svc")),
            "photo": _url(t["photo"]) if t.get("photo") else None, "works": [_url(w) for w in t.get("works") or []]}


def clean_note(s: str) -> str:
    """كلام العميل العام: بدون أرقام جوال ولا روابط."""
    s = re.sub(r"(https?://|www\.)\S+", "•••", str(s or ""))
    s = re.sub(r"[+0-9٠-٩][0-9٠-٩\s-]{6,}[0-9٠-٩]", "•••", s)
    return re.sub(r"\s+", " ", s).strip()[:300]


def review_added(key: str, t: dict, entry: dict):
    """تعليق عام جديد ← خبر للمالك مع زر إخفاء. تقييم خدمة (job) ← خبر دايماً، والزر يحذف التقييم كامل."""
    job_ = entry.get("job")
    if not entry.get("pub") or not (entry.get("note") or job_):
        return
    rid = f"techreview-{int(time.time())}-{secrets.token_hex(3)}"
    entry["rid"] = rid
    _save_rec({"id": rid, "type": "techreview", "at": int(time.time()), "status": "new", "fields": {}, "images": [], "key": key,
               "source": "app", "user": {"id": None, "name": "", "username": None}})
    if A._owner():
        A._tg("sendMessage", {"chat_id": A._owner(), "parse_mode": "HTML",
                              "text": f"⭐ تقييم جديد للفني <b>{A._esc(t.get('name', ''))}</b>: {entry['stars']}/5\n" + (f"«{A._esc(entry['note'])}»\n" if entry["note"] else "") + ("\nبعد طلب خدمة من التطبيق (بدون جلسة عن بُعد)." if job_ else "") + "\nيطلع في ملفه بالتطبيق.",
                              "reply_markup": {"inline_keyboard": [[{"text": "🗑️ احذف التقييم" if job_ else "🙈 أخفِ التعليق", "callback_data": f"hub:no:{rid}"}]]}})


def _save_rec(rec: dict):
    (A.HUB / f"{rec['id']}.json").write_text(json.dumps(rec, ensure_ascii=False, indent=1), "utf-8")


def _save_techs(all_t: dict):
    A.TECHS_FILE.write_text(json.dumps(all_t, ensure_ascii=False, indent=1), "utf-8")


@router.get("/live-api/techs/{pid}/reviews")
async def reviews(pid: str):
    for key, t in A.techs().items():
        if hmac.compare_digest(pid_of(key), pid):
            if not t.get("listed", True) or not t.get("active", True):
                break
            lst = [x for x in A.ratings().get(key) or [] if x.get("pub") and x.get("note") and not x.get("hide")]
            return {"reviews": [{"stars": x["stars"], "at": x["at"], "note": x["note"]} for x in reversed(lst[-20:])]}
    raise HTTPException(404, "الفني غير موجود")


JOB_WAIT = 2 * 3600
JOB_MAX = 90 * 86400


def _find(pid: str) -> tuple[str, dict]:
    for key, t in A.techs().items():
        if hmac.compare_digest(pid_of(key), pid) and t.get("listed", True) and t.get("active", True):
            return key, t
    raise HTTPException(404, "الفني غير موجود")


def _ip(req: Request) -> str:
    return req.headers.get("x-real-ip") or (req.client.host if req.client else "?")


def _job_sig(pid: str, ts: str, rnd: str) -> str:
    return hmac.new(_sec(), f"job|{pid}|{ts}|{rnd}".encode(), hashlib.sha256).hexdigest()[:24]


@router.post("/live-api/techs/{pid}/job")
async def job(pid: str, req: Request):
    """رمز موقّع بدون تخزين: يثبت إن التواصل صار من التطبيق ومتى."""
    _find(pid)
    if not A._limit(HITS, "job|" + _ip(req), 20, 86400):
        raise HTTPException(429, "محاولات كثيرة — جرّب بكرة")
    ts, rnd = str(int(time.time())), secrets.token_hex(6)
    return {"token": f"{ts}.{rnd}.{_job_sig(pid, ts, rnd)}", "wait": JOB_WAIT}


@router.post("/live-api/techs/{pid}/rate")
async def rate_job(pid: str, req: Request):
    b = await req.json()
    key, t = _find(pid)
    p = str(b.get("token") or "").split(".")
    if len(p) != 3 or not p[0].isascii() or not p[0].isdigit() or not hmac.compare_digest(_job_sig(pid, p[0], p[1]).encode(), p[2].encode()):
        raise HTTPException(403, "ما قدرنا نتأكد من الطلب")
    age = time.time() - int(p[0])
    if age < JOB_WAIT:
        raise HTTPException(425, "التقييم ينفتح بعد ساعتين من تواصلك مع الفني")
    if age > JOB_MAX:
        raise HTTPException(410, "انتهى وقت تقييم هالطلب")
    stars = b.get("stars")
    if type(stars) is not int or not 1 <= stars <= 5:
        raise HTTPException(400, "اختر النجوم")
    used_f = A.DATA / "tech_jobs_used.json"
    used = A.load_json(used_f, {})
    if p[1] in used:
        return {"ok": True, "dup": True}
    ip = _ip(req)
    if not A._limit(HITS, f"rate|{ip}|{pid}", 2, 7 * 86400) or not A._limit(HITS, "rate|" + ip, 5, 86400):
        raise HTTPException(429, "وصلت حد التقييمات — جرّب بعدين")
    used = {k: v for k, v in used.items() if time.time() - v < JOB_MAX + 86400}
    used[p[1]] = int(p[0])
    used_f.write_text(json.dumps(used), "utf-8")
    entry = {"stars": stars, "at": int(time.time()), "job": True, "pub": True, "note": clean_note(b.get("note"))}
    try:
        review_added(key, t, entry)
    except Exception:
        pass
    r = A.ratings()
    r[key] = (r.get(key) or [])[-499:] + [entry]
    A.RATINGS_FILE.write_text(json.dumps(r, ensure_ascii=False), "utf-8")
    return {"ok": True}


def _auth(req: Request, b: dict) -> tuple[dict, str]:
    all_t, t = A._tech_by_key(req, b.get("key"))
    return all_t, t["key"]


def _pending(key: str) -> list[dict]:
    out = []
    for p in A.HUB.glob("techphoto-*.json"):
        r = A.load_json(p, {})
        if r.get("key") == key and r.get("status") == "new":
            out.append(r)
    return sorted(out, key=lambda r: r["at"])


def _state(key: str, t: dict) -> dict:
    return {"name": t.get("name", ""), "photo": _url(t["photo"]) if t.get("photo") else None,
            "works": [{"f": w, "url": _url(w)} for w in t.get("works") or []],
            "pending": [r["slot"] for r in _pending(key)], "max": MAX_WORKS}


@router.post("/live-api/tech/photos/list")
async def photos_list(req: Request):
    all_t, key = _auth(req, await req.json())
    return _state(key, all_t[key])


@router.post("/live-api/tech/photos/add")
async def photos_add(req: Request):
    form = await req.form()
    all_t, key = _auth(req, {"key": str(form.get("key") or "")})
    slot = str(form.get("slot") or "")
    f = form.get("img")
    if slot not in ("photo", "work") or f is None or not hasattr(f, "read"):
        raise HTTPException(400, "اختر صورة")
    if not A._limit(HITS, key, 20, 86400):
        raise HTTPException(429, "رفعت صور كثيرة اليوم — جرّب بكرة")
    data = await f.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "الصورة كبيرة")
    if A._real_ext(data) != ".jpg":
        raise HTTPException(400, "الملف مو صورة JPEG")
    pend = _pending(key)
    if slot == "work" and len(all_t[key].get("works") or []) + sum(r["slot"] == "work" for r in pend) >= MAX_WORKS:
        raise HTTPException(409, f"وصلت الحد ({MAX_WORKS} صور) — احذف صورة قديمة أول")
    # صورة شخصية جديدة وهي عند المراجعة ← الأولى تنلغي
    for r in pend if slot == "photo" else []:
        if r["slot"] == "photo":
            r["status"] = "cancel"
            _save_rec(r)
            (_pend_dir() / r["file"]).unlink(missing_ok=True)
    rid = f"techphoto-{int(time.time())}-{secrets.token_hex(3)}"
    name = f"{secrets.token_hex(12)}.jpg"
    (_pend_dir() / name).write_bytes(data)
    _save_rec({"id": rid, "type": "techphoto", "at": int(time.time()), "status": "new", "fields": {}, "images": [], "key": key, "slot": slot,
               "file": name, "source": "app", "user": {"id": None, "name": all_t[key].get("name", ""), "username": None}})
    if A._owner():
        A._tg("sendPhoto", {"chat_id": A._owner(),
                            "caption": f"🖼️ {'صورة شخصية' if slot == 'photo' else 'صورة من أعماله'} — الفني {all_t[key].get('name', '')} ({all_t[key].get('city', '')})\nتطلع للعملاء بعد قبولك.",
                            "reply_markup": json.dumps({"inline_keyboard": [[{"text": "✅ قبول", "callback_data": f"hub:ok:{rid}"},
                                                                              {"text": "❌ رفض", "callback_data": f"hub:no:{rid}"}]]}, ensure_ascii=False)},
              files={"photo": (name, data)})
    return _state(key, all_t[key])


@router.post("/live-api/tech/photos/del")
async def photos_del(req: Request):
    b = await req.json()
    all_t, key = _auth(req, b)
    t, f = all_t[key], str(b.get("f") or "")
    if f == "photo" and t.get("photo"):
        (_pub_dir() / t.pop("photo")).unlink(missing_ok=True)
    elif f in (t.get("works") or []):
        t["works"] = [w for w in t["works"] if w != f]
        (_pub_dir() / f).unlink(missing_ok=True)
    else:
        raise HTTPException(404, "الصورة غير موجودة")
    _save_techs(all_t)
    return _state(key, t)


def decide(rec: dict, action: str) -> str:
    """قرار المالك من البوت (hub_decide). يعدّل rec['status'] ويرجع نص الرد."""
    key = rec["key"]
    if rec["type"] == "techreview":
        if action != "no":
            rec["status"] = "ok"
            return "التعليق باقي في ملف الفني"
        r = A.ratings()
        lst = r.get(key) or []
        gone = [x for x in lst if x.get("rid") == rec["id"] and x.get("job")]
        if gone:
            r[key] = [x for x in lst if x is not gone[0]]
        for x in lst:
            if x.get("rid") == rec["id"]:
                x["hide"] = True
        A.RATINGS_FILE.write_text(json.dumps(r, ensure_ascii=False), "utf-8")
        rec["status"] = "no"
        return "انحذف التقييم" if gone else "انخفى التعليق — النجوم باقية في التقييم"
    src = _pend_dir() / Path(rec["file"]).name
    all_t = A.techs()
    t = all_t.get(key)
    if action != "ok" or t is None or not src.is_file():
        src.unlink(missing_ok=True)
        rec["status"] = "no"
        return "انرفضت الصورة وانحذفت" if action != "ok" else "الفني أو الصورة ما عاد موجودين"
    (_pub_dir() / src.name).write_bytes(src.read_bytes())
    src.unlink(missing_ok=True)
    if rec["slot"] == "photo":
        if t.get("photo"):
            (_pub_dir() / t["photo"]).unlink(missing_ok=True)
        t["photo"] = src.name
    else:
        t["works"] = ((t.get("works") or []) + [src.name])[-MAX_WORKS:]
    _save_techs(all_t)
    rec["status"] = "ok"
    return "انقبلت الصورة — تطلع في ملف الفني الحين"


def forget(key: str, t: dict):
    """الفني حذف بياناته ← صوره والمنتظرة تنحذف."""
    for f in [t.get("photo"), *(t.get("works") or [])]:
        if f:
            (_pub_dir() / f).unlink(missing_ok=True)
    for r in _pending(key):
        (_pend_dir() / r["file"]).unlink(missing_ok=True)
        r["status"] = "cancel"
        _save_rec(r)


PAGE = """<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><title>صوري في Bandly</title><style>
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#eef0ff;color:#131b47}
header{background:linear-gradient(#1b1f6e,#5b3fd6);color:#fff;padding:22px 16px;text-align:center}h1{margin:0;font-size:20px}header p{margin:6px 0 0;font-size:13px;color:#dfe3ff}
main{max-width:520px;margin:0 auto;padding:14px;display:grid;gap:12px}section{background:#fff;border-radius:20px;padding:14px;display:grid;gap:10px}
h2{margin:0;font-size:16px}small{color:#54609a;font-size:13px;line-height:1.7}button,label.b{display:block;width:100%;min-height:46px;line-height:46px;border:0;border-radius:14px;background:#5b2eff;color:#fff;font:inherit;font-weight:700;text-align:center;cursor:pointer}
input[type=text]{width:100%;min-height:46px;border:1px solid #c9d0f5;border-radius:14px;padding:0 12px;font:inherit;text-align:center;letter-spacing:2px;direction:ltr}input[type=file]{display:none}
.me{width:110px;height:110px;border-radius:50%;object-fit:cover;margin:auto;border:3px solid #dfe4fd}.g{display:grid;grid-template-columns:1fr 1fr;gap:8px}.g div{position:relative}.g img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:14px;display:block}
.x{width:auto;min-height:36px;line-height:36px;padding:0 12px;background:#dc2626;font-size:13px}.g .x{position:absolute;left:6px;bottom:6px}#m{min-height:22px;text-align:center;font-weight:700;margin:0}.h{display:none!important}</style></head><body>
<header><h1>صوري في دليل الفنيين</h1><p id="who">صورتك الشخصية وصور أعمالك تطلع للعملاء بعد المراجعة</p></header><main>
<p id="m" role="status"></p>
<section id="in"><h2>مفتاح الفني</h2><input type="text" id="k" placeholder="T••••••••" autocapitalize="characters" autocomplete="off" aria-label="مفتاح الفني"><button id="go">دخول</button></section>
<section id="s1" class="h"><h2>صورتك الشخصية</h2><img id="me" class="me h" alt="صورتك"><small id="p1"></small><label class="b">اختر صورة<input type="file" accept="image/*" id="f1"></label><button class="x h" id="d1">احذف الصورة</button></section>
<section id="s2" class="h"><h2>أعمال سابقة</h2><small>صور تركيباتك أنت بس. لا ترفع صورة فيها وجه عميل أو رقم بيت أو ملصق راوتر.</small><div class="g" id="w"></div><small id="p2"></small><label class="b">أضف صورة<input type="file" accept="image/*" id="f2"></label></section>
</main><script>
const $=i=>document.getElementById(i);let key='';const msg=(t,bad)=>{$('m').textContent=t;$('m').style.color=bad?'#b91c1c':'#15803d'};
async function call(p,body,form){const r=await fetch('/live-api/tech/photos/'+p,{method:'POST',headers:form?{}:{'Content-Type':'application/json'},body:form||JSON.stringify({key,...body})});const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.detail||'ما قدرنا نوصل، جرّب بعد شوي');show(j)}
function show(s){$('in').classList.add('h');$('s1').classList.remove('h');$('s2').classList.remove('h');$('who').textContent=s.name;
 $('me').classList.toggle('h',!s.photo);$('d1').classList.toggle('h',!s.photo);if(s.photo)$('me').src=s.photo;
 $('p1').textContent=s.pending.includes('photo')?'⏳ صورتك الجديدة عند المراجعة':'';const n=s.pending.filter(x=>x=='work').length;$('p2').textContent=(n?'⏳ '+n+' عند المراجعة · ':'')+s.works.length+' من '+s.max;
 $('w').replaceChildren(...s.works.map(w=>{const d=document.createElement('div'),i=new Image(),b=document.createElement('button');i.src=w.url;i.alt='من أعمالك';b.className='x';b.textContent='احذف';b.onclick=()=>confirm('تحذف الصورة؟')&&run(()=>call('del',{f:w.f}),'انحذفت');d.append(i,b);return d}))}
async function run(f,ok){msg('لحظة…');try{await f();msg(ok||'')}catch(e){msg(e.message,1)}}
async function shrink(file,max){const u=URL.createObjectURL(file);const i=new Image();await new Promise((a,b)=>{i.onload=a;i.onerror=()=>b(new Error('الصورة ما انفتحت، جرّب صورة ثانية'));i.src=u});const k=Math.min(1,max/Math.max(i.width,i.height));const c=document.createElement('canvas');c.width=Math.round(i.width*k);c.height=Math.round(i.height*k);const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(i,0,0,c.width,c.height);URL.revokeObjectURL(u);return new Promise(r=>c.toBlob(r,'image/jpeg',.82))}
const up=(id,slot,max)=>$(id).onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)run(async()=>{const d=new FormData();d.append('key',key);d.append('slot',slot);d.append('img',await shrink(f,max),'p.jpg');await call('add',0,d)},'✓ وصلت، تطلع للعملاء بعد المراجعة')};
up('f1','photo',640);up('f2','work',1280);$('d1').onclick=()=>confirm('تحذف صورتك؟')&&run(()=>call('del',{f:'photo'}),'انحذفت');
$('go').onclick=()=>{key=$('k').value.trim().toUpperCase();run(()=>call('list'),'')};
const h=location.hash.slice(1);if(h){history.replaceState(0,'',location.pathname);$('k').value=h;$('go').click()}
</script></body></html>"""


@router.get("/live-api/tech/photos", response_class=HTMLResponse)
async def photos_page():
    return HTMLResponse(PAGE, headers={"Cache-Control": "no-store", "X-Frame-Options": "DENY"})
