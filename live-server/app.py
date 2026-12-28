"""
Bandly Live — وضع الفني
يوصل جوال العميل (ينشر قراءات الإشارة) بالفني (يشوفها حيّة ويرسل تعليمات/أوامر).

  POST /live-api/session            ← العميل يفتح جلسة → {code, token, url}
  WS   /live-api/pub/{code}?token=  ← العميل ينشر القراءات ويستقبل التعليمات والأوامر
  WS   /live-api/sub/{code}?key=    ← الفني يشاهد ويرسل التعليمات والأوامر
  GET  /live-api/report/{code}      ← تقرير الجلسة
  GET  /live-api/techs              ← دليل الفنيين
  GET  /live-api/config             ← هل مفتاح الفني مطلوب
  POST /live-api/rate/{code}        ← العميل يقيّم الفني بعد الجلسة
  GET  /live-api/tech/sessions?key= ← سجل جلسات الفني
  GET  /live/ , /live/{code}        ← صفحة الفني (تنفتح من الواتساب)

الجلسات في الذاكرة فقط (تنتهي بعد ٣٠ دقيقة خمول، وحد أقصى ساعتين).
كلمة مرور الراوتر ما تمر من هنا أبداً — أرقام الإشارة فقط.
"""
import asyncio
import json
import os
import re
import secrets
import shutil
import subprocess
import time
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse

BASE = Path(__file__).resolve().parent
DATA = BASE / "data"
DATA.mkdir(exist_ok=True)
VOICE = DATA / "voice"
VOICE.mkdir(exist_ok=True)
FFMPEG = shutil.which("ffmpeg")
MAX_VOICE_BYTES = 1_500_000
MAX_VOICES = 80
CONFIG_FILE = DATA / "config.json"
TECHS_FILE = DATA / "techs.json"
RATINGS_FILE = DATA / "ratings.json"
TECH_LOG = DATA / "tech_log"
TECH_LOG.mkdir(exist_ok=True)
PUBLIC_URL = os.environ.get("BANDLY_PUBLIC_URL", "https://has-host.com")

IDLE_TTL = 30 * 60          # تنتهي الجلسة بعد نص ساعة بدون قراءات
MAX_TTL = 2 * 60 * 60       # حد أقصى ساعتين
HISTORY = 300               # آخر ٣٠٠ قراءة (١٠ دقائق تقريباً)
MAX_SESSIONS_PER_IP = 15    # بالساعة
MAX_BAD_JOINS_PER_IP = 20   # محاولات كود خاطئ بالساعة
SAY_ALLOWED = {
    "right": "لف يمين شوي",
    "left": "لف يسار شوي",
    "up": "ارفع الهوائي",
    "down": "نزّل الهوائي",
    "slow": "ببطء… خلك تتحرك ببطء",
    "stop": "وقف! ثبّت هنا",
    "back": "ارجع للمكان اللي قبل",
    "wait": "انتظر شوي خلّ القراءة تستقر",
    "more": "كمّل بنفس الاتجاه",
}
CMD_ALLOWED = {"lock_current", "lock_best", "unlock"}


def load_json(p: Path, default: Any) -> Any:
    try:
        return json.loads(p.read_text("utf-8"))
    except Exception:
        return default


def config() -> dict:
    c = load_json(CONFIG_FILE, {})
    c.setdefault("require_tech_key", True)
    return c


def techs() -> dict:
    return load_json(TECHS_FILE, {})


def tech_ok(key: str | None) -> dict | None:
    if not key:
        return None
    t = techs().get(key)
    if not t or not t.get("active", True):
        return None
    if t.get("expires") and t["expires"] < time.time():
        return None
    return t


class Session:
    def __init__(self, code: str, token: str, label: str):
        self.code = code
        self.token = token
        self.label = label[:40]
        self.created = time.time()
        self.last = time.time()
        self.readings: list[dict] = []
        self.first: dict | None = None
        self.best: dict | None = None
        self.pub: WebSocket | None = None
        self.subs: set[WebSocket] = set()
        self.tech_names: dict[WebSocket, str] = {}
        self.events: list[dict] = []
        self.ended = False
        self.cmd_seq = 0
        self.vtokens: dict[str, str] = {}   # توكن رفع الصوت لكل فني ← اسمه
        self.sid_ws: dict[str, WebSocket] = {}  # رقم الفني ← اتصاله (للمكالمات)
        self.ws_sid: dict[WebSocket, str] = {}
        self.voices = 0
        self.speed: dict = {}                   # before / after
        self.tech_keys: dict[str, str] = {}     # مفتاح الفني ← اسمه (للتقييم والسجل)
        self.rated = False
        self.stars: int | None = None

    def alive(self) -> bool:
        now = time.time()
        return not self.ended and now - self.last < IDLE_TTL and now - self.created < MAX_TTL

    def add(self, r: dict):
        self.readings.append(r)
        if len(self.readings) > HISTORY:
            self.readings = self.readings[-HISTORY:]
        if r.get("rsrp") is not None:
            if self.first is None:
                self.first = r
            if self.best is None or r["rsrp"] > self.best.get("rsrp", -999):
                self.best = r
        self.last = time.time()

    def report(self) -> dict:
        last = next((r for r in reversed(self.readings) if r.get("rsrp") is not None), None)
        gain = None
        if self.first and last:
            gain = round(last["rsrp"] - self.first["rsrp"])
        return {
            "code": self.code,
            "label": self.label,
            "started": int(self.created),
            "duration_sec": int((self.last if self.ended else time.time()) - self.created),
            "first": self.first,
            "best": self.best,
            "last": last,
            "gain_db": gain,
            "events": self.events[-50:],
            "ended": self.ended,
            "speed": self.speed,
            "techs": sorted(set(self.tech_keys.values())),
        }


SESSIONS: dict[str, Session] = {}
IP_HITS: dict[str, list[float]] = {}
IP_BAD: dict[str, list[float]] = {}
KEY_BAD: dict[str, list[float]] = {}
MAX_BAD_KEYS_PER_IP = 20   # مفاتيح فني أو أكواد تقرير خاطئة بالساعة

# حماية WebSocket / WebRTC
WS_WINDOW = 60.0
WS_MAX_CUSTOMER_MESSAGES = 600
WS_MAX_TECH_MESSAGES = 300
RTC_MAX_DATA_BYTES = 20_000

RTC_ALLOWED_CUSTOMER = {
    "call", "accept", "offer", "answer", "ice",
    "camreq", "flip", "point", "cam", "hangup", "reject", "busy",
}

RTC_ALLOWED_TECH = {
    "call", "accept", "offer", "answer", "ice",
    "camreq", "flip", "point", "cam", "hangup", "reject", "busy",
}

def ws_rate_ok(hits: list[float], limit: int) -> bool:
    now = time.time()
    cutoff = now - WS_WINDOW
    while hits and hits[0] < cutoff:
        hits.pop(0)
    if len(hits) >= limit:
        return False
    hits.append(now)
    return True

def rtc_payload_ok(m: dict, allowed: set[str]) -> bool:
    kind = m.get("kind")
    if not isinstance(kind, str) or kind not in allowed:
        return False

    data = m.get("data")

    if data is None:
        return kind in {"call", "accept", "camreq", "flip", "point", "hangup", "reject", "busy"}

    try:
        size = len(json.dumps(
            data,
            ensure_ascii=False,
            separators=(",", ":"),
        ).encode("utf-8"))
    except Exception:
        return False

    return size <= RTC_MAX_DATA_BYTES



def client_ip(req_headers, fallback: str) -> str:
    # نثق فقط بعنوان X-Real-IP الذي يضعه Nginx من $remote_addr.
    # لا نستخدم X-Forwarded-For لأن العميل يستطيع إرساله بنفسه.
    real = (req_headers.get("x-real-ip") or "").strip()
    return real or fallback


def hit(bucket: dict, ip: str, limit: int) -> bool:
    now = time.time()
    lst = [t for t in bucket.get(ip, []) if now - t < 3600]
    if len(lst) >= limit:
        bucket[ip] = lst
        return False
    lst.append(now)
    bucket[ip] = lst
    return True


def new_code() -> str:
    for _ in range(50):
        c = f"{secrets.randbelow(900000) + 100000}"
        if c not in SESSIONS:
            return c
    raise HTTPException(503, "busy")


async def send(ws: WebSocket | None, msg: dict):
    if ws is None:
        return
    try:
        await ws.send_text(json.dumps(msg, ensure_ascii=False))
    except Exception:
        pass


async def to_subs(s: Session, msg: dict):
    for w in list(s.subs):
        await send(w, msg)


async def end_session(s: Session, why: str):
    if s.ended:
        return
    s.ended = True
    s.events.append({"at": int(time.time()), "e": "end", "why": why})
    rep = s.report()
    try:
        log_session(s, rep)
    except Exception:
        pass
    await to_subs(s, {"t": "end", "why": why, "report": rep})
    await send(s.pub, {"t": "end", "why": why, "report": rep})


def _log_path(key: str) -> Path:
    return TECH_LOG / f"{''.join(c for c in key if c.isalnum())[:24]}.json"


def log_session(s: "Session", rep: dict):
    """نحفظ ملخص الجلسة في سجل كل فني معتمد دخلها (آخر ١٠٠ جلسة)."""
    if not s.tech_keys or not rep.get("first"):
        return
    last = rep.get("last") or {}
    entry = {
        "code": s.code, "label": s.label, "at": int(s.created), "dur": rep.get("duration_sec", 0),
        "gain": rep.get("gain_db"), "first": (rep.get("first") or {}).get("rsrp"),
        "best": (rep.get("best") or {}).get("rsrp"), "last": last.get("rsrp"), "band": last.get("band"),
        "speed": rep.get("speed") or {}, "stars": s.stars,
    }
    for key in s.tech_keys:
        p = _log_path(key)
        lst = load_json(p, [])
        lst = [x for x in lst if x.get("code") != s.code or x.get("at") != entry["at"]]
        lst.insert(0, entry)
        p.write_text(json.dumps(lst[:100], ensure_ascii=False), "utf-8")


def ratings() -> dict:
    return load_json(RATINGS_FILE, {})


def rating_of(key: str) -> tuple[float | None, int]:
    lst = ratings().get(key) or []
    if not lst:
        return None, 0
    return round(sum(x["stars"] for x in lst) / len(lst), 1), len(lst)


app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

from community import router as community_router  # noqa: E402
app.include_router(community_router)
from stats import router as stats_router, daily_loop as stats_daily  # noqa: E402
app.include_router(stats_router)
from autoprog import router as autoprog_router  # noqa: E402 — «برمج لي جهازي»: مطابقة ملفات راوتر غير معروف مع عائلاتنا
app.include_router(autoprog_router)
from labfix import router as labfix_router  # noqa: E402 — الإصلاح الذاتي للمزايا التجريبية (٢٨ نوفمبر)
app.include_router(labfix_router)
from towerloc import router as towerloc_router  # noqa: E402 — المسافة الحقيقية لبرجك (٢٨ نوفمبر)
app.include_router(towerloc_router)
from towerdb import router as towerdb_router  # noqa: E402 — قاعدة أبراج Bandly من قراءات الأعضاء (٢٩ نوفمبر)
app.include_router(towerdb_router)
from prosubs import router as prosubs_router  # noqa: E402 — تنبيهات اشتراكات Bandly Pro (١٩ ديسمبر)
app.include_router(prosubs_router)
try:  # «اربط جهاز ثاني» (٢٨ ديسمبر) — سكربت قديم ينسخ app.py بدون prolink.py ما يطيّح الخدمة
    from prolink import router as prolink_router  # noqa: E402
    app.include_router(prolink_router)
except ModuleNotFoundError:
    pass
import sys as _sys  # noqa: E402
import techprofile  # noqa: E402 — ملف الفني: الصور والأعمال والتعليقات (١٩ ديسمبر)
techprofile.init(_sys.modules[__name__])
app.include_router(techprofile.router)
import adbilling  # noqa: E402 — فوترة الإعلان المميز (٢٥ ديسمبر)
app.include_router(adbilling.router)


def _prune_stale_dumps(now: float, max_age: float = 3 * 3600) -> int:
    """مجلدات dumps ناقصة (دفعة «مو مدعوم؟» ما وصلها done) تتراكم للأبد — نشيل اللي أقدم من ٣ ساعات.
    الدفعة الحقيقية تخلص بدقايق، فأي مجلد عمره ساعات = متروك. الملفات المكتملة (*.zip) ما تتلمس."""
    n = 0
    try:
        for d in DUMPS.iterdir():
            if d.is_dir() and now - d.stat().st_mtime > max_age:
                shutil.rmtree(d, ignore_errors=True)
                n += 1
    except FileNotFoundError:
        pass
    except Exception as e:
        print(f"[dump] prune fail: {e}", flush=True)
    return n


@app.on_event("startup")
async def _janitor():
    async def loop():
        while True:
            await asyncio.sleep(30)
            now = time.time()
            for code, s in list(SESSIONS.items()):
                if not s.ended and not s.alive():
                    await end_session(s, "expired")
                # نخلي التقرير متاح ساعة بعد النهاية ثم نحذف
                if s.ended and now - s.last > 3600:
                    SESSIONS.pop(code, None)
                    shutil.rmtree(VOICE / code, ignore_errors=True)
            _prune_stale_dumps(now)
    asyncio.create_task(loop())
    asyncio.create_task(stats_daily())
    asyncio.create_task(adbilling.loop())


@app.get("/live-api/config")
async def get_config():
    return {"require_tech_key": config()["require_tech_key"]}


@app.post("/live-api/session")
async def create_session(req: Request):
    ip = client_ip(req.headers, req.client.host if req.client else "?")
    if not hit(IP_HITS, ip, MAX_SESSIONS_PER_IP):
        raise HTTPException(429, "محاولات كثيرة، جرّب بعد شوي")
    try:
        body = await req.json()
    except Exception:
        body = {}
    code = new_code()
    token = secrets.token_hex(16)
    SESSIONS[code] = Session(code, token, str(body.get("label") or "")[:40])
    return {
        "code": code,
        "token": token,
        "url": f"{PUBLIC_URL}/live/{code}",
        "expires_in": IDLE_TTL,
    }


def _bad_try(req: Request):
    """نحسب المحاولات الخاطئة (مفتاح فني أو كود) لكل IP — بعد الحد نوقفه ساعة."""
    ip = client_ip(req.headers, req.client.host if req.client else "?")
    if not hit(KEY_BAD, ip, MAX_BAD_KEYS_PER_IP):
        raise HTTPException(429, "محاولات خاطئة كثيرة، جرّب بعد ساعة")


@app.get("/live-api/report/{code}")
async def get_report(code: str, req: Request, token: str = ""):
    s = SESSIONS.get(code)
    if not s:
        _bad_try(req)
        raise HTTPException(404, "الجلسة غير موجودة")

    # التقرير خاص بصاحب الجلسة؛ معرفة رمز الجلسة وحده لا تكفي.
    if not token or not secrets.compare_digest(s.token, token):
        _bad_try(req)
        raise HTTPException(403, "غير مصرح")

    return s.report()


@app.get("/live-api/techs")
async def list_techs(city: str | None = None):
    out = []
    for key, t in techs().items():
        if not t.get("listed", True) or not t.get("active", True):
            continue
        if city and city not in (t.get("city") or ""):
            continue
        avg, n = rating_of(key)
        out.append({**{k: t.get(k) for k in ("name", "city", "phone", "note", "areas", "years")},
                    "kinds": tech_kinds(t), "rating": avg, "rating_n": n,
                    **techprofile.public(key, t, ratings().get(key) or [], len(load_json(_log_path(key), [])))})
    out.sort(key=lambda x: (-(x["rating"] or 0) * min(x["rating_n"], 5), x["name"] or ""))
    return {"techs": out}


@app.get("/live-api/tech/sessions")
async def tech_sessions(key: str, req: Request):
    if not tech_ok(key):
        _bad_try(req)
        raise HTTPException(403, "مفتاح الفني غير صالح")
    avg, n = rating_of(key)
    return {"sessions": load_json(_log_path(key), [])[:50], "rating": avg, "rating_n": n}


@app.post("/live-api/rate/{code}")
async def rate(code: str, req: Request):
    s = SESSIONS.get(code)
    if not s:
        raise HTTPException(404, "الجلسة غير موجودة")
    body = await req.json()
    if not secrets.compare_digest(s.token, str(body.get("token") or "")):
        raise HTTPException(403)
    if s.rated:
        return {"ok": True, "dup": True}
    try:
        stars = int(body.get("stars"))
    except Exception:
        raise HTTPException(400)
    if not 1 <= stars <= 5:
        raise HTTPException(400)
    s.rated = True
    s.stars = stars
    note = str(body.get("note") or "")[:300]
    # pub = العميل شاف إن كلامه يطلع في ملف الفني (النسخ القديمة قالت له «كلمة للفني» ← تبقى خاصة)
    pub = body.get("pub") is True
    if pub:
        note = techprofile.clean_note(note)
    r = ratings()
    all_t = techs()
    for key in s.tech_keys:
        entry = {"stars": stars, "at": int(time.time()), "code": code, "note": note, **({"pub": True} if pub else {})}
        try:
            techprofile.review_added(key, all_t.get(key) or {}, entry)
        except Exception:
            pass
        r.setdefault(key, []).append(entry)
        r[key] = r[key][-500:]
        p = _log_path(key)
        lst = load_json(p, [])
        for x in lst:
            if x.get("code") == code and x.get("at") == int(s.created):
                x["stars"] = stars
        p.write_text(json.dumps(lst, ensure_ascii=False), "utf-8")
    RATINGS_FILE.write_text(json.dumps(r, ensure_ascii=False), "utf-8")
    return {"ok": True}


@app.get("/live-api/tech/check")
async def tech_check(key: str, req: Request):
    t = tech_ok(key)
    if not t:
        _bad_try(req)
        return {"ok": False}
    return {"ok": True, "name": t.get("name"), "expires": t.get("expires")}


# ═══ العميل ═══
@app.websocket("/live-api/pub/{code}")
async def ws_pub(ws: WebSocket, code: str, token: str = ""):
    s = SESSIONS.get(code)
    if not s or not secrets.compare_digest(s.token, token) or not s.alive():
        await ws.accept()
        await ws.close(code=4404)
        return
    await ws.accept()
    if s.pub is not None:
        try:
            await s.pub.close(code=4409)
        except Exception:
            pass
    s.pub = ws
    s.last = time.time()

    # حد رسائل خاص باتصال العميل لمنع spam / abuse.
    ws_hits: list[float] = []

    await send(ws, {"t": "viewers", "n": len(s.subs), "names": list(s.tech_names.values())})
    await to_subs(s, {"t": "status", "customer": True})
    try:
        while True:
            raw = await ws.receive_text()

            # انتهاء الجلسة
            if not s.alive():
                await end_session(s, "expired")
                break

            # Rate limit: 600 رسالة / دقيقة لكل اتصال عميل
            if not ws_rate_ok(ws_hits, WS_MAX_CUSTOMER_MESSAGES):
                await send(ws, {"t": "error", "code": "rate_limited"})
                await ws.close(code=4429)
                break

            if len(raw) > 30000:
                continue

            try:
                m = json.loads(raw)
            except Exception:
                continue

            # يجب أن تكون الرسالة JSON object
            if not isinstance(m, dict):
                continue

            kind = m.get("t")
            if kind == "r":
                r = {k: m.get(k) for k in ("rsrp", "sinr", "band", "pci", "tech", "level", "score", "best", "pinned", "ping")}
                sig = m.get("sig")
                if isinstance(sig, dict) and len(sig) <= 25:
                    r["sig"] = {str(k)[:20]: v for k, v in sig.items()
                                if isinstance(v, (int, float)) or (isinstance(v, str) and len(v) <= 40)}
                r["ts"] = int(time.time() * 1000)
                s.add(r)
                await to_subs(s, {"t": "r", **r})
            elif kind == "cmd_result":
                ev = {"at": int(time.time()), "e": "cmd_result", "id": m.get("id"),
                      "ok": bool(m.get("ok")), "msg": str(m.get("msg") or "")[:200]}
                s.events.append(ev)
                await to_subs(s, {"t": "cmd_result", **ev})
            elif kind == "rtc":
                # إشارات WebRTC من العميل ← فني محدد أو كل الفنيين.
                if not rtc_payload_ok(m, RTC_ALLOWED_CUSTOMER):
                    continue

                to = m.get("to")

                if to is not None and (
                    not isinstance(to, str) or
                    len(to) > 32 or
                    to not in s.sid_ws
                ):
                    continue

                fwd = {
                    "t": "rtc",
                    "kind": m["kind"],
                    "data": m.get("data"),
                    "from": "العميل",
                }

                if to:
                    await send(s.sid_ws[to], fwd)
                else:
                    await to_subs(s, fwd)

                if m["kind"] in ("call", "accept"):
                    s.events.append({
                        "at": int(time.time()),
                        "e": "call",
                        "by": "customer",
                    })
            elif kind == "speed" and m.get("phase") in ("before", "after"):
                try:
                    pt = {k: round(float(m.get(k) or 0), 1) for k in ("down", "up", "ping")}
                except Exception:
                    continue
                pt["at"] = int(time.time())
                s.speed[m["phase"]] = pt
                s.events.append({"at": pt["at"], "e": "speed", "phase": m["phase"], **pt})
                await to_subs(s, {"t": "speed", "speed": s.speed})
            elif kind == "ping":
                s.last = time.time()
                await send(ws, {"t": "pong"})
            elif kind == "end":
                await end_session(s, "customer")
                break
    except WebSocketDisconnect:
        pass
    finally:
        if s.pub is ws:
            s.pub = None
            await to_subs(s, {"t": "rtc", "kind": "gone"})
            await to_subs(s, {"t": "status", "customer": False})


# ═══ الفني ═══
@app.websocket("/live-api/sub/{code}")
async def ws_sub(ws: WebSocket, code: str, key: str = "", name: str = ""):
    ip = client_ip(ws.headers, ws.client.host if ws.client else "?")
    s = SESSIONS.get(code)
    await ws.accept()
    if not s:
        await ws.close(code=4404 if hit(IP_BAD, ip, MAX_BAD_JOINS_PER_IP) else 4429)
        return
    t = tech_ok(key)
    if config()["require_tech_key"] and not t:
        await ws.close(code=4401)
        return
    tech_name = str((t or {}).get("name") or name[:30] or "الفني")[:30]
    if t:
        s.tech_keys[key] = tech_name
    vt = secrets.token_hex(12)
    s.vtokens[vt] = tech_name
    s.subs.add(ws)
    s.tech_names[ws] = tech_name

    # حد رسائل خاص باتصال الفني لمنع spam / abuse.
    ws_hits: list[float] = []

    sid = vt[:10]
    s.sid_ws[sid] = ws
    s.ws_sid[ws] = sid
    s.events.append({"at": int(time.time()), "e": "join", "who": tech_name})
    await send(ws, {
        "t": "hello", "label": s.label, "customer": s.pub is not None,
        "history": s.readings[-60:], "ended": s.ended, "report": s.report() if s.ended else None,
        "say": SAY_ALLOWED, "vt": vt, "voice": True, "sid": sid, "call": True, "video": True, "speed": s.speed,
    })
    await send(s.pub, {"t": "viewers", "n": len(s.subs), "names": list(s.tech_names.values())})
    try:
        while True:
            raw = await ws.receive_text()

            # انتهاء الجلسة
            if not s.alive():
                await end_session(s, "expired")
                break

            # Rate limit: 300 رسالة / دقيقة لكل اتصال فني
            if not ws_rate_ok(ws_hits, WS_MAX_TECH_MESSAGES):
                await send(ws, {"t": "error", "code": "rate_limited"})
                await ws.close(code=4429)
                break

            if len(raw) > 30000:
                continue

            try:
                m = json.loads(raw)
            except Exception:
                continue

            # يجب أن تكون الرسالة JSON object
            if not isinstance(m, dict):
                continue

            kind = m.get("t")
            if kind == "say":
                k = m.get("k")
                text = SAY_ALLOWED.get(k) if k in SAY_ALLOWED else str(m.get("text") or "")[:80]
                if not text:
                    continue
                s.events.append({"at": int(time.time()), "e": "say", "text": text})
                await send(s.pub, {"t": "say", "k": k, "text": text, "from": tech_name})
            elif kind == "cmd" and m.get("action") in CMD_ALLOWED:
                s.cmd_seq += 1
                cid = s.cmd_seq
                s.events.append({"at": int(time.time()), "e": "cmd", "id": cid, "action": m["action"]})
                await send(s.pub, {"t": "cmd", "id": cid, "action": m["action"], "from": tech_name})
                await to_subs(s, {"t": "cmd_sent", "id": cid, "action": m["action"],
                                  "delivered": s.pub is not None})
            elif kind == "rtc":
                # إشارات WebRTC من الفني ← العميل.
                if not rtc_payload_ok(m, RTC_ALLOWED_TECH):
                    continue

                if s.pub is None:
                    continue

                await send(
                    s.pub,
                    {
                        "t": "rtc",
                        "kind": m["kind"],
                        "data": m.get("data"),
                        "sid": s.ws_sid.get(ws),
                        "from": tech_name,
                    },
                )

                if m["kind"] == "accept":
                    for w in list(s.subs):
                        if w is not ws:
                            await send(
                                w,
                                {
                                    "t": "rtc",
                                    "kind": "taken",
                                    "from": tech_name,
                                },
                            )
            elif kind == "ping":
                await send(ws, {"t": "pong"})
    except WebSocketDisconnect:
        pass
    finally:
        s.subs.discard(ws)
        s.tech_names.pop(ws, None)
        # إبطال رمز الفني فور إغلاق الاتصال
        s.vtokens.pop(vt, None)
        _sid = s.ws_sid.pop(ws, None)
        if _sid:
            s.sid_ws.pop(_sid, None)
            await send(s.pub, {"t": "rtc", "kind": "gone", "sid": _sid})
        await send(s.pub, {"t": "viewers", "n": len(s.subs), "names": list(s.tech_names.values())})


# ═══ المكالمات: خوادم ICE (STUN/TURN) ببيانات مؤقتة ═══
import base64 as _b64


@app.get("/live-api/ice/{code}")
async def ice(code: str, token: str = ""):
    s = SESSIONS.get(code)
    if not s or s.ended:
        raise HTTPException(404)
    if not (secrets.compare_digest(s.token, token) or token in s.vtokens):
        raise HTTPException(403)
    servers = [{"urls": ["stun:stun.l.google.com:19302"]}]
    sec = _secret("turn_secret")
    host = os.environ.get("BANDLY_TURN_HOST", "has-host.com")
    if sec:
        user = f"{int(time.time()) + MAX_TTL}:{code}"
        cred = _b64.b64encode(hmac.new(sec.encode(), user.encode(), hashlib.sha1).digest()).decode()
        servers.insert(0, {"urls": [f"stun:{host}:3478"]})
        servers.append({"urls": [f"turn:{host}:3478?transport=udp", f"turn:{host}:3478?transport=tcp"],
                        "username": user, "credential": cred})
    return {"iceServers": servers}


# ═══ الرسائل الصوتية ═══
def _transcode(src: Path, dst: Path) -> bool:
    """نحوّل أي تسجيل (webm/ogg/mp4/m4a/3gp) إلى m4a (AAC) يشتغل على أندرويد وآيفون والمتصفح."""
    if not FFMPEG:
        return False
    try:
        r = subprocess.run(
            [FFMPEG, "-y", "-loglevel", "error", "-i", str(src), "-t", "90",
             "-ac", "1", "-ar", "24000", "-c:a", "aac", "-b:a", "40k", "-movflags", "+faststart", str(dst)],
            timeout=25, capture_output=True)
        return r.returncode == 0 and dst.exists() and dst.stat().st_size > 200
    except Exception:
        return False


@app.post("/live-api/voice/{code}")
async def upload_voice(code: str, file: UploadFile = File(...), role: str = Form("cust"),
                       token: str = Form(""), dur: float = Form(0)):
    s = SESSIONS.get(code)
    if not s or s.ended:
        raise HTTPException(404, "الجلسة منتهية")
    if role == "cust":
        if not secrets.compare_digest(s.token, token):
            raise HTTPException(403, "غير مصرح")
        who = "العميل"
    else:
        who = s.vtokens.get(token)
        if not who:
            raise HTTPException(403, "غير مصرح")
    if s.voices >= MAX_VOICES:
        raise HTTPException(429, "وصلت الحد الأقصى للرسائل الصوتية في الجلسة")
    data = await file.read(MAX_VOICE_BYTES + 1)
    if len(data) > MAX_VOICE_BYTES or len(data) < 200:
        raise HTTPException(413, "التسجيل طويل أو فاضي")
    s.voices += 1
    d = VOICE / code
    d.mkdir(exist_ok=True)
    vid = f"{int(time.time()*1000)}{secrets.token_hex(3)}"
    ext = (Path(file.filename or "").suffix or ".bin").lower()[:6]
    raw = d / f"{vid}.src{ext}"
    raw.write_bytes(data)
    out = d / f"{vid}.m4a"
    ok = await asyncio.to_thread(_transcode, raw, out)

    # لا نسمح أبدًا بإرسال الملف الأصلي إذا فشل التحقق/التحويل.
    # يجب أن يكون الناتج ملف صوت M4A صالحًا.
    if not ok:
        raw.unlink(missing_ok=True)
        out.unlink(missing_ok=True)
        s.voices = max(0, s.voices - 1)
        raise HTTPException(415, "الملف ليس تسجيلًا صوتيًا صالحًا")

    raw.unlink(missing_ok=True)
    fname = out.name

    # رابط صوت موقّع قصير العمر — لا نكشف session token أو vt داخل الرابط
    voice_exp = int(time.time()) + MAX_TTL
    voice_sig = hmac.new(
        _secret("voice_secret").encode(),
        f"{code}|{fname}|{voice_exp}".encode(),
        hashlib.sha256,
    ).hexdigest()
    url = f"{PUBLIC_URL}/live-api/voice/{code}/{fname}?exp={voice_exp}&sig={voice_sig}"
    msg = {"t": "voice", "url": url, "from": who, "role": role, "dur": round(float(dur or 0), 1)}
    s.events.append({"at": int(time.time()), "e": "voice", "from": who})
    s.last = time.time()
    if role == "cust":
        await to_subs(s, msg)
    else:
        await send(s.pub, msg)
        await to_subs(s, {**msg, "echo": True})
    return {"ok": True, "url": url}


@app.get("/live-api/voice/{code}/{fname}")
async def get_voice(code: str, fname: str, exp: int = 0, sig: str = ""):
    # روابط الصوت موقعة ومؤقتة؛ لا نقبل أي رابط مباشر للملف.
    if "/" in fname or "\\" in fname or ".." in fname or not code.isdigit():
        raise HTTPException(404)

    now = int(time.time())

    # صلاحية الرابط 10 دقائق كحد أقصى، مع هامش زمني بسيط للساعة.
    if exp < now - 30 or exp > now + MAX_TTL + 30:
        raise HTTPException(403, "رابط الصوت منتهي أو غير صالح")

    expected = hmac.new(
        _secret("voice_secret").encode(),
        f"{code}|{fname}|{exp}".encode(),
        hashlib.sha256,
    ).hexdigest()

    if not sig or not secrets.compare_digest(expected, sig):
        raise HTTPException(403, "غير مصرح")

    base = (VOICE / code).resolve()
    p = (base / fname).resolve()

    # منع أي خروج من مجلد الجلسة.
    try:
        p.relative_to(base)
    except ValueError:
        raise HTTPException(404)

    if not p.is_file():
        raise HTTPException(404)

    mt = "audio/mp4" if fname.endswith(".m4a") else "application/octet-stream"

    return FileResponse(
        p,
        media_type=mt,
        headers={
            "Cache-Control": "private, no-store, max-age=0",
            "Pragma": "no-cache",
            "X-Content-Type-Options": "nosniff",
        },
    )


# ═══ مركز Bandly (التطبيق المصغر للبوت): فنيين · إعلانات · ملاحظات · أجهزة ═══
import hashlib, hmac
from urllib.parse import parse_qsl
import urllib.request as _ur

HUB = DATA / "hub"
HUB.mkdir(exist_ok=True)
HUB_IMG = Path(os.environ.get("BANDLY_HUB_IMG", "/var/www/has-host.com/netguide-images/hub"))
HUB_IMG_URL = os.environ.get("BANDLY_HUB_IMG_URL", "https://has-host.com/netguide-images/hub")
MAX_IMG = 4_000_000
HUB_TYPES = {
    "tech": "🛠️ طلب تسجيل فني",
    "ad": "📢 طلب إعلان",
    "feedback": "💬 ملاحظة على التطبيق",
    "device": "🔌 طلب إضافة جهاز",
}
FIELD_AR = {
    "name": "الاسم", "phone": "الجوال/واتساب", "city": "المدينة", "areas": "الأحياء", "years": "سنوات الخبرة",
    "services": "الخدمات", "shop": "اسم المحل", "activity": "النشاط", "whatsapp": "واتساب", "location": "الموقع",
    "plan": "المدة", "kind": "النوع", "text": "التفاصيل", "brand": "الشركة", "model": "الموديل", "carrier": "شركة الاتصال",
    "address": "عنوان الراوتر", "firmware": "نسخة البرنامج", "tester": "مستعد يجرب", "contact": "التواصل", "notes": "ملاحظات",
    "kinds": "التخصص", "svc": "قائمة الخدمات",
}
# تخصصات الفنيين — اللي ما عنده تخصص (القدامى من البوت) = فني أنتنا
TECH_KINDS = {"antenna": "فني أنتنا", "repair": "صيانة أجهزة"}


def tech_kinds(t: dict) -> list[str]:
    k = [x for x in (t.get("kinds") or []) if x in TECH_KINDS]
    return k or ["antenna"]


def _secret(name: str) -> str:
    p = DATA / name
    return p.read_text().strip() if p.exists() else ""


def _tg(method: str, data: dict | None = None, files: dict | None = None) -> dict:
    tok = _secret("bot_token")
    if not tok:
        return {"ok": False, "description": "no token"}
    url = f"https://api.telegram.org/bot{tok}/{method}"
    try:
        if files:
            boundary = "----bandly" + secrets.token_hex(8)
            body = b""
            for k, v in (data or {}).items():
                body += f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
            for k, (fname, content) in files.items():
                body += f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"; filename="{fname}"\r\nContent-Type: application/octet-stream\r\n\r\n'.encode() + content + b"\r\n"
            body += f"--{boundary}--\r\n".encode()
            req = _ur.Request(url, data=body, headers={"Content-Type": f"multipart/form-data; boundary={boundary}"})
        else:
            req = _ur.Request(url, data=json.dumps(data or {}, ensure_ascii=False).encode(), headers={"Content-Type": "application/json"})
        with _ur.urlopen(req, timeout=20) as r:
            return json.load(r)
    except Exception as e:
        return {"ok": False, "description": str(e)}


def _check_init(init_data: str) -> dict | None:
    """نتحقق إن الطلب جاي من داخل تليجرام فعلاً (توقيع initData بتوكن البوت)."""
    tok = _secret("bot_token")
    if not tok or not init_data:
        return None
    try:
        pairs = dict(parse_qsl(init_data, keep_blank_values=True))
        got = pairs.pop("hash", "")
        check = "\n".join(f"{k}={v}" for k, v in sorted(pairs.items()))
        key = hmac.new(b"WebAppData", tok.encode(), hashlib.sha256).digest()
        calc = hmac.new(key, check.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(calc, got):
            return None
        auth_date = int(pairs.get("auth_date", "0"))
        now = int(time.time())

        # initData قديمة أكثر من 24 ساعة مرفوضة.
        if now - auth_date > 86400:
            return None

        # نرفض تاريخًا مستقبليًا بشكل غير منطقي.
        # سماحية 5 دقائق لتفاوت ساعة الجهاز/الخادم.
        if auth_date > now + 300:
            return None

        return json.loads(pairs.get("user", "{}"))
    except Exception:
        return None


def _owner() -> int:
    return int(config().get("owner_id") or 0)


def _router_tg() -> bool:
    """تقارير الراوترات (أخطاء الأعضاء، تقارير الدعم، ملفات «مو مدعوم؟») تتحفظ في الرسيفر بس (قرار حسن ١٦ نوفمبر).
    ترجع لتليجرام لو: touch /root/bandly-live/data/tg_router_on"""
    return (DATA / "tg_router_on").exists()


def _esc(t: str) -> str:
    return str(t).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


HUB_HITS: dict[str, list[float]] = {}


def _real_ext(data: bytes) -> str | None:
    """يتعرف على الملف من أول بايتات: JPEG / PNG / WEBP، أو نص UTF-8 عادي. غير كذا يرجع None."""
    if data[:3] == b"\xff\xd8\xff":
        return ".jpg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return ".png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ".webp"
    if b"\x00" in data:
        return None
    try:
        txt = data.decode("utf-8")
    except UnicodeDecodeError:
        return None
    head = txt.lstrip()[:200].lower()
    if head.startswith("<") or "<script" in head or "<html" in head or "<svg" in head:
        return None
    return ".txt"


@app.post("/live-api/hub/submit")
async def hub_submit(req: Request):
    form = await req.form()
    user = _check_init(str(form.get("initData") or ""))
    if not user:
        raise HTTPException(401, "افتح التطبيق من داخل البوت")
    kind = str(form.get("type") or "")
    if kind not in HUB_TYPES:
        raise HTTPException(400, "نوع غير معروف")
    uid = str(user.get("id"))
    if not hit(HUB_HITS, uid, 8):
        raise HTTPException(429, "أرسلت طلبات كثيرة، جرّب بعد ساعة")
    fields = {}
    for k in FIELD_AR:
        v = form.get(k)
        if isinstance(v, str) and v.strip():
            fields[k] = v.strip()[:1500]
    rid = f"{kind}-{int(time.time())}-{secrets.token_hex(3)}"
    images = []
    HUB_IMG.mkdir(parents=True, exist_ok=True)
    for i in range(4):
        f = form.get(f"img{i}")
        if f is None or not hasattr(f, "read"):
            continue
        data = await f.read(MAX_IMG + 1)
        if not data or len(data) > MAX_IMG:
            continue
        # النوع من محتوى الملف نفسه مو من اسمه — أي شي غير صورة أو نص عادي ما ينحفظ
        ext = _real_ext(data)
        if not ext:
            continue
        name = f"{rid}-{i}{ext}"
        (HUB_IMG / name).write_bytes(data)
        images.append({"file": name, "url": f"{HUB_IMG_URL}/{name}", "ext": ext})
    billing = kind == "ad" and adbilling.enabled()
    if billing and not any(im["ext"] != ".txt" for im in images):
        raise HTTPException(400, "أضف صورة الإعلان")
    rec = {
        "id": rid, "type": kind, "at": int(time.time()), "status": "new", "fields": fields, "images": images,
        "user": {"id": user.get("id"), "name": " ".join(x for x in (user.get("first_name"), user.get("last_name")) if x),
                 "username": user.get("username")},
    }
    if billing:   # الدفع أول، وبطاقة الموافقة توصل حسن بعد الدفع (_ad_card)
        try:
            o = adbilling.create(rid, {"name": fields.get("shop", ""), "location_url": fields.get("location", ""),
                                       "whatsapp": fields.get("whatsapp", ""), "advertiser": user.get("id")})
        except ValueError as e:
            raise HTTPException(400, str(e))
        fields["plan"] = f"{o['days']} يوم · {o['price']} ريال"
        (HUB / f"{rid}.json").write_text(json.dumps(rec, ensure_ascii=False, indent=1), "utf-8")
        return {"ok": True, "id": rid, "price": o["price"], "pay_url": await asyncio.to_thread(adbilling.send_link, rid)}
    (HUB / f"{rid}.json").write_text(json.dumps(rec, ensure_ascii=False, indent=1), "utf-8")

    # إشعار المالك في البوت مع أزرار القرار
    u = rec["user"]
    who = f'<a href="tg://user?id={u["id"]}">{_esc(u["name"] or "مستخدم")}</a>' + (f' (@{_esc(u["username"])})' if u.get("username") else "")
    lines = [f"<b>{HUB_TYPES[kind]}</b>", f"من: {who}", ""]
    lines += [f"• <b>{FIELD_AR[k]}:</b> {_esc(v)}" for k, v in fields.items() if k != "kinds"]
    text = "\n".join(lines)[:3900]
    if kind in ("tech", "ad"):
        kb = [[{"text": "✅ قبول", "callback_data": f"hub:ok:{rid}"}, {"text": "❌ رفض", "callback_data": f"hub:no:{rid}"}]]
    else:
        kb = [[{"text": "✅ تم الاطلاع", "callback_data": f"hub:seen:{rid}"}, {"text": "💬 رد عليه", "url": f"tg://user?id={u['id']}"}]]
    owner = _owner()
    if owner:
        _tg("sendMessage", {"chat_id": owner, "text": text, "parse_mode": "HTML", "reply_markup": {"inline_keyboard": kb},
                            "disable_web_page_preview": True})
        for im in images:
            content = (HUB_IMG / im["file"]).read_bytes()

            if im["ext"] == ".txt":
                _tg(
                    "sendDocument",
                    {"chat_id": owner, "caption": f"📎 {rid}"},
                    {"document": (im["file"], content)},
                )
            else:
                _tg(
                    "sendPhoto",
                    {"chat_id": owner, "caption": f"📎 {rid}"},
                    {"photo": (im["file"], content)},
                )
    return {"ok": True, "id": rid}


def _ad_card(rid: str) -> bool:
    """إعلان مدفوع ← بطاقته لحسن بأزرار القبول والرفض. False = ما وصلت ونعيد"""
    try:
        rec = json.loads((HUB / f"{Path(rid).name}.json").read_text("utf-8"))
    except (OSError, ValueError):
        return False
    u, owner = rec["user"], _owner()
    lines = ["💵 <b>إعلان مدفوع — ينتظر موافقتك</b>", f'من: <a href="tg://user?id={u["id"]}">{_esc(u.get("name") or "مستخدم")}</a>', ""]
    lines += [f"• <b>{FIELD_AR[k]}:</b> {_esc(v)}" for k, v in rec["fields"].items() if k in FIELD_AR]
    kb = {"inline_keyboard": [[{"text": "✅ قبول", "callback_data": f"hub:ok:{rid}"}, {"text": "❌ رفض", "callback_data": f"hub:no:{rid}"}]]}
    for im in rec.get("images") or []:
        f = HUB_IMG / Path(im["file"]).name
        if im["ext"] != ".txt" and f.is_file():
            _tg("sendPhoto", {"chat_id": owner, "caption": f"📎 {rid}"}, {"photo": (f.name, f.read_bytes())})
    return bool(owner and _tg("sendMessage", {"chat_id": owner, "text": "\n".join(lines)[:3900], "parse_mode": "HTML", "reply_markup": kb,
                                              "disable_web_page_preview": True}).get("ok"))


def _ad_user(uid, text: str, url: str = ""):
    if uid:
        _tg("sendMessage", {"chat_id": uid, "text": text, "disable_web_page_preview": True,
                            **({"reply_markup": {"inline_keyboard": [[{"text": "💳 ادفع الحين", "url": url}]]}} if url else {})})


def _ad_owner(text: str):
    if _owner():
        _tg("sendMessage", {"chat_id": _owner(), "text": text})


def _ad_clicks(store_id) -> int:
    from community import ad_count
    return ad_count(store_id)


adbilling.install(_ad_owner, _ad_user, _ad_clicks, _ad_card)


def _ad_publish_images(rec: dict) -> str:
    """صور الطلب تنسخ لمجلد عام (مجلد hub مقفول) — يرجّع رابط أول صورة"""
    ads_dir, first = HUB_IMG.parent / "ads", ""
    ads_dir.mkdir(parents=True, exist_ok=True)
    for im in rec.get("images") or []:
        src = HUB_IMG / Path(str(im.get("file", ""))).name
        if im.get("ext") != ".txt" and src.is_file():
            shutil.copy2(src, ads_dir / src.name)
            im["url"] = f"{HUB_IMG_URL.rsplit('/', 1)[0]}/ads/{src.name}"
            first = first or im["url"]
    return first


def _hub_auth(req: Request):
    sec = _secret("hub_secret")
    if not sec or not secrets.compare_digest(req.headers.get("x-hub-secret", ""), sec):
        raise HTTPException(403)


@app.get("/live-api/hub/item/{rid}")
async def hub_item(rid: str, req: Request):
    _hub_auth(req)
    p = HUB / f"{Path(rid).name}.json"
    if not p.exists():
        raise HTTPException(404)
    return json.loads(p.read_text("utf-8"))


@app.post("/live-api/hub/decide/{rid}")
async def hub_decide(rid: str, req: Request):
    """يستدعيه البوت لما يضغط المالك قبول/رفض. يرجع نتيجة القرار."""
    _hub_auth(req)
    body = await req.json()
    action = body.get("action")
    p = HUB / f"{Path(rid).name}.json"
    if not p.exists():
        raise HTTPException(404, "الطلب غير موجود")
    rec = json.loads(p.read_text("utf-8"))
    if rec["status"] not in ("new",) and action != "seen":
        st = {'ok': 'مقبول', 'cancel': 'ملغي من صاحبه'}.get(rec['status'], 'مرفوض')
        return {"ok": False, "msg": f"الطلب {st} من قبل", "rec": rec}
    uid = rec["user"].get("id")
    from_app = rec.get("source") == "app"
    out = {"ok": True, "rec": rec}
    if rec["type"] == "ad" and action in ("ok", "no") and adbilling.get(rid):
        img = _ad_publish_images(rec) if action == "ok" else ""
        ok, out["msg"] = await asyncio.to_thread(adbilling.decide, rid, action == "ok", img)
        if not ok:
            return {"ok": False, "msg": out["msg"], "rec": rec}
        rec["status"] = action
        # البوت يضيف أي طلب نوعه "ad" للقائمة بنفسه — هذا أضفناه نحن وفعّلناه
        out["rec"] = {**rec, "type": "ad_paid"}
    elif rec["type"] in ("techphoto", "techreview"):
        out["msg"] = techprofile.decide(rec, action)
    elif action == "no":
        rec["status"] = "no"
        if uid:
            _tg("sendMessage", {"chat_id": uid, "text": "نعتذر، ما قدرنا نقبل طلبك الحين. تقدر تتواصل مع المبرمج للتفاصيل: @hasa_n20"})
        if from_app:
            out["msg"] = "انرفض — الفني يشوف النتيجة في التطبيق"
    elif action == "seen":
        rec["status"] = "seen"
        if uid:
            _tg("sendMessage", {"chat_id": uid, "text": "شكراً لك 💙 وصلت رسالتك للمبرمج واطّلع عليها."})
    elif action == "ok" and rec["type"] == "tech":
        f = rec["fields"]
        t = techs()
        key = "T" + secrets.token_hex(4).upper()
        kinds = [x for x in (f.get("kinds") or "").split(",") if x in TECH_KINDS] or ["antenna"]
        # من التطبيق: سنة (التسجيل مجاني والمفتاح لوضع الفني)؛ من البوت: نفس السابق
        days = int(body.get("days") or (365 if from_app else 30))
        t[key] = {"name": f.get("name") or rec["user"].get("name") or "", "phone": f.get("phone", ""), "city": f.get("city", ""),
                  "note": f.get("services", ""), "areas": f.get("areas", ""), "years": f.get("years", ""), "kinds": kinds,
                  "expires": int(time.time() + days * 86400),
                  "svc": rec.get("svc") or [],
                  "active": True, "listed": True, "created": int(time.time()), "tg": uid, "source": rec.get("source", "bot")}
        TECHS_FILE.write_text(json.dumps(t, ensure_ascii=False, indent=1), "utf-8")
        rec["status"] = "ok"; rec["tech_key"] = key
        if from_app:
            out["msg"] = f"انضاف الفني ({'، '.join(TECH_KINDS[k] for k in kinds)}) — يطلع له المفتاح {key} في التطبيق"
        if uid:
            _tg("sendMessage", {"chat_id": uid, "parse_mode": "HTML", "text":
                "🎉 <b>تم قبولك كفني معتمد في Bandly!</b>\n\n"
                f"مفتاح الفني حقك: <code>{key}</code>\n\n"
                "استخدمه في «وضع الفني» داخل التطبيق أو في صفحة الفني:\nhttps://has-host.com/live/\n\n"
                "واسمك صار يطلع للعملاء في دليل الفنيين."})
            out["msg"] = f"انضاف الفني وأُرسل له المفتاح {key}"
    elif action == "ok" and rec["type"] == "ad":
        rec["status"] = "ok"
        # صورة الإعلان تنسخ لمجلد عام (مجلد hub صار مقفول)
        ads_dir = HUB_IMG.parent / "ads"
        ads_dir.mkdir(parents=True, exist_ok=True)
        for im in rec.get("images") or []:
            src = HUB_IMG / Path(str(im.get("file", ""))).name
            if im.get("ext") != ".txt" and src.is_file():
                shutil.copy2(src, ads_dir / src.name)
                im["url"] = f"{HUB_IMG_URL.rsplit('/', 1)[0]}/ads/{src.name}"
        _tg("sendMessage", {"chat_id": uid, "text": "✅ تم قبول طلب إعلانك في Bandly! بنتواصل معك لتأكيد التفاصيل والدفع قبل النشر."})
        out["msg"] = "تم القبول — الإعلان انضاف للقائمة (غير مفعّل) وتقدر تفعّله من لوحة الإعلانات"
    else:
        rec["status"] = "ok"
    rec["decided_at"] = int(time.time())
    p.write_text(json.dumps(rec, ensure_ascii=False, indent=1), "utf-8")
    return out


@app.get("/live-api/hub/stats")
async def hub_stats(req: Request):
    _hub_auth(req)
    items = [json.loads(x.read_text("utf-8")) for x in HUB.glob("*.json")]
    out: dict = {}
    for it in items:
        out.setdefault(it["type"], {}).setdefault(it["status"], 0)
        out[it["type"]][it["status"]] += 1
    return out


# ═══ صفحة الفني (الويب) ═══
VIEWER = (BASE / "viewer.html").read_text("utf-8")


# ═══════════════ تقارير الأخطاء من التطبيق ═══════════════
# التطبيق يرسل سطر لما ميزة تفشل (بدون أي بيانات شخصية) — يوصل للمالك في البوت.
# نفس الخطأ (ميزة + راوتر + نص) ينرسل مرة كل ٦ ساعات، والتكرار ينعد ويطلع مع الرسالة الجاية.
ERRORS_LOG = DATA / "errors.jsonl"
ERR_SEEN: dict[str, list] = {}       # key → [آخر إرسال, عدد التكرار من بعده]
ERR_HITS: dict[str, list[float]] = {}
FEATURE_AR = {
    "wifich": "قناة الواي فاي", "control": "مركز التحكم", "newip": "آي بي جديد",
    "lock": "تثبيت برج/تردد", "nrdual": "دمج 5G المزدوج", "nsacombo": "دمج 4G+5G", "login": "تسجيل الدخول",
    "session": "طرد من الراوتر", "nrprim": "5G الأساسي", "nrprimary": "5G الأساسي", "diag": "🩺 تشخيص يدوي من المستخدم", "newdevice": "🆕 طلب إضافة جهاز جديد", "unsupported": "أمر غير مدعوم في الراوتر (100003)",
}


def _limit(store: dict, key: str, n: int, per: float) -> bool:
    now = time.time()
    lst = [t for t in store.get(key, []) if now - t < per]
    if len(lst) >= n:
        store[key] = lst
        return False
    lst.append(now)
    store[key] = lst
    return True


def _cl(v, n: int) -> str:
    return re.sub(r"[\x00-\x1f]", " ", str(v or "")).strip()[:n]


@app.post("/live-api/app/error")
async def app_error(req: Request):
    ip = req.headers.get("x-real-ip") or (req.client.host if req.client else "?")
    if not _limit(ERR_HITS, ip, 20, 3600):
        return {"ok": True}
    try:
        b = await req.json()
    except Exception:
        raise HTTPException(400, "bad json")
    feat, msg, rtr = _cl(b.get("feature"), 30), _cl(b.get("msg"), 300), _cl(b.get("router"), 60)
    if not feat or not msg:
        raise HTTPException(400, "missing")
    rec = {"at": int(time.time()), "feature": feat, "msg": msg, "router": rtr,
           "model": _cl(b.get("model"), 60), "os": _cl(b.get("os"), 12), "ver": _cl(b.get("ver"), 32)}
    with ERRORS_LOG.open("a", encoding="utf-8") as f:
        f.write(json.dumps(rec, ensure_ascii=False) + "\n")
    # الرسالة كاملة: نفس الخطأ بتسلسل أكواد مختلف (أو من عميل ثاني) لازم يوصل
    key = f"{feat}|{rtr}|{rec['model']}|{msg}"
    seen = ERR_SEEN.get(key)
    if seen and time.time() - seen[0] < 6 * 3600:
        seen[1] += 1
        return {"ok": True}
    again = seen[1] if seen else 0
    ERR_SEEN[key] = [time.time(), 0]
    # تقرير متأخر (انحفظ بالجوال لأن النت كان طايح) — نوضح متى صار
    late = ""
    try:
        from datetime import datetime as _dt
        t0 = _dt.fromisoformat(str(b.get("at", "")).replace("Z", "+00:00")).timestamp()
        mins = int((time.time() - t0) // 60)
        if mins >= 2:
            late = f"\n⏱ وصل متأخر — صار قبل {mins} دقيقة (غالباً النت كان طايح عنده)"
    except Exception:
        pass
    base = feat.split(":")[0].removesuffix("-revert")
    feat_ar = FEATURE_AR.get(feat) or FEATURE_AR.get(base, feat)
    if feat.endswith("-revert"):
        feat_ar = f"⚠️ فشل إرجاع الإعداد — {feat_ar} ({feat})"
    owner = _owner() if _router_tg() else 0
    if owner:
        _tg("sendMessage", {"chat_id": owner, "parse_mode": "HTML", "text":
            "⚠️ <b>خطأ عند مستخدم</b>\n"
            f"• الميزة: {_esc(feat_ar)}\n"
            f"• الراوتر: {_esc(rtr or '—')}{(' · ' + _esc(rec['model'])) if rec['model'] else ''}\n"
            f"• الخطأ: <code>{_esc(msg)}</code>\n"
            f"• {_esc(rec['os'] or '?')} · نسخة {_esc(rec['ver'] or '?')}"
            + (f"\n🔁 تكرر {again} مرة من آخر تنبيه" if again else "") + late})
    return {"ok": True}


REPORT_HITS: dict[str, list[float]] = {}
PAGE_HITS: dict[str, list[float]] = {}


@app.post("/live-api/app/report")
async def app_report(req: Request):
    """زر «أرسل التفاصيل للدعم» في التطبيق: التقرير يوصل للمالك في البوت كملف نصي."""
    ip = req.headers.get("x-real-ip") or (req.client.host if req.client else "?")
    try:
        b = await req.json()
    except Exception:
        raise HTTPException(400, "bad json")
    # كود صفحات هواوي (page-*) حدّه لحاله: الجامع يرسل ٩ صفحات مرة وحدة — بحد ٥/ساعة كان الباقي يفشل ويتعاد كل فتحة (٢٩ نوفمبر)
    _pg = str(b.get("feature") or "").startswith("page-") if isinstance(b, dict) else False
    if not _limit(PAGE_HITS if _pg else REPORT_HITS, ip, 40 if _pg else 5, 3600):
        raise HTTPException(429, "أرسلت تقارير كثيرة — جرّب بعد ساعة")
    # السجل يبدأ من الأقدم والخطأ دايم في الآخر — لو كبير نخلي الرأس (الجهاز والنسخة) + الآخر، مو الأول
    raw = str(b.get("text") or "")
    MAXR = 200000
    text = raw if len(raw) <= MAXR else raw[:2000] + "\n…(انقص من النص)…\n" + raw[-(MAXR - 2100):]
    feat, rtr = _cl(b.get("feature"), 30), _cl(b.get("router"), 60)
    if not text.strip():
        raise HTTPException(400, "empty")
    cap = (f"📎 تقرير دعم من مستخدم\n• الميزة: {FEATURE_AR.get(feat, feat) or '—'}\n• الراوتر: {rtr or '—'}"
           f"\n• {_cl(b.get('os'), 12) or '?'} · نسخة {_cl(b.get('ver'), 20) or '?'}")
    # نحفظ نسخة في السيرفر (data/reports) — page-* باسم بصمة المحتوى (ما تتكرر) وحدّها لحاله (reportstore.py)
    name = f"bandly-{feat or 'report'}-{time.strftime('%m%d-%H%M%S')}.txt"
    dup = False
    try:
        from reportstore import save_report
        name, dup = save_report(DATA / "reports", feat or "report", cap, text)
    except Exception:
        pass
    if dup:
        return {"ok": True, "dup": True}
    owner = _owner() if _router_tg() else 0
    if owner:
        _tg("sendDocument", {"chat_id": owner, "caption": cap}, files={"document": (name, text.encode("utf-8"))})
    return {"ok": True}


# ═══════════════ ملفات صفحة راوتر جديد (طلب جهاز جديد) ═══════════════
# التطبيق يرسل HTML + JS صفحة الراوتر العامة على دفعات (كل طلب < ١ ميقا) → نجمعها ونضغطها
# ونرسلها للمالك في البوت كملف zip. ما فيها بيانات المستخدم (ملفات الصفحة قبل الدخول).
DUMP_HITS: dict[str, list[float]] = {}
DUMPS = DATA / "dumps"


def _dump_name(p: str) -> str:
    p = re.sub(r"[^\w./-]", "_", str(p or ""))[:160].lstrip("/")
    parts = [x for x in p.split("/") if x not in ("", ".", "..")]
    return "/".join(parts) or "file"


@app.post("/live-api/app/dump")
async def app_dump(req: Request):
    import zipfile
    ip = req.headers.get("x-real-ip") or (req.client.host if req.client else "?")
    if not _limit(DUMP_HITS, ip, 120, 3600):
        raise HTTPException(429, "كثير")
    # نقرأ البايتات بأنفسنا: نص فيه UTF-8 خربان (نص رمز يتيم من ملف JS) كان يطيّح req.json() ← 400 وتضيع الحزمة كلها
    raw = await req.body()
    try:
        b = json.loads(raw.decode("utf-8", "replace"))
    except Exception as e:
        print(f"[dump] 400 bad json ip={ip} len={len(raw)} err={str(e)[:120]}", flush=True)
        raise HTTPException(400, "bad json")
    if not isinstance(b, dict):
        print(f"[dump] 400 not object ip={ip}", flush=True)
        raise HTTPException(400, "bad json")
    did = re.sub(r"[^a-z0-9]", "", str(b.get("id") or ""))[:24]
    if len(did) < 8:
        print(f"[dump] 400 bad id ip={ip} id={str(b.get('id'))[:30]!r}", flush=True)
        raise HTTPException(400, "bad id")
    d = DUMPS / did
    d.mkdir(parents=True, exist_ok=True)
    used = sum(f.stat().st_size for f in d.rglob("*") if f.is_file())
    for f in (b.get("files") or [])[:200]:
        t = str(f.get("t") or "")
        if used + len(t) > 20_000_000:
            raise HTTPException(413, "كبير")
        out = d / _dump_name(f.get("p"))
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(t, encoding="utf-8")
        used += len(t)
    if not b.get("done"):
        return {"ok": True}
    # نجمع الملفات المقسّمة (x.js.part1 + part2…) ونضغط الكل
    parts: dict[str, list[Path]] = {}
    for f in d.rglob("*.part*"):
        m = re.match(r"(.+)\.part(\d+)$", f.name)
        if m:
            parts.setdefault(str(f.parent / m.group(1)), []).append(f)
    for target, ps in parts.items():
        ps.sort(key=lambda x: int(re.search(r"part(\d+)$", x.name).group(1)))
        Path(target).write_text("".join(x.read_text(encoding="utf-8") for x in ps), encoding="utf-8")
        for x in ps:
            x.unlink()
    model, host = _cl(b.get("model"), 60), _cl(b.get("host"), 40)
    files = sorted(f for f in d.rglob("*") if f.is_file())
    skipped = [str(x)[:80] for x in (b.get("skipped") or [])[:40]]
    listing = "\n".join(f"{f.stat().st_size:>9,}  /{f.relative_to(d)}" for f in files)
    readme = f"Bandly — ملفات صفحة الراوتر\nالموديل: {model}\nالعنوان: {host}\n\n{listing}\n\nمكتبات تخطيناها (معروفة):\n" + "\n".join(skipped)
    zpath = DUMPS / f"router-{re.sub(r'[^A-Za-z0-9]+', '-', model)[:30] or 'x'}-{time.strftime('%m%d-%H%M')}.zip"
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("README.txt", readme)
        for f in files:
            z.write(f, str(f.relative_to(d)))
    shutil.rmtree(d, ignore_errors=True)
    # آخر ٤٠ **بالتاريخ** تبقى هنا، والأقدم تنتقل للأرشيف (ما تنمسح). قبل (٢٠ نوفمبر): الترتيب كان بالاسم ←
    # أي ملف اسمه قبل «router-ZTE-…» أبجدياً (JW515 · Salam · Asiatelco …) ينمسح لحظة ما ينحفظ.
    arch = Path("/root/bandly-archive/dumps")
    for old in sorted(DUMPS.glob("*.zip"), key=lambda x: x.stat().st_mtime)[:-40]:
        try:
            arch.mkdir(parents=True, exist_ok=True)
            shutil.move(str(old), str(arch / old.name))
        except Exception as e:
            print(f"[dump] archive fail {old.name}: {e}", flush=True)
    print(f"[dump] saved {zpath.name} files={len(files)} ip={ip}", flush=True)
    owner = _owner() if _router_tg() else 0
    if owner:
        cap = f"📦 ملفات صفحة راوتر جديد\n• الموديل: {model or '—'}\n• {len(files)} ملف · {zpath.stat().st_size // 1024} KB"
        _tg("sendDocument", {"chat_id": owner, "caption": cap}, files={"document": (zpath.name, zpath.read_bytes())})
    return {"ok": True, "files": len(files)}


# ═══════════════ طلب فني من التطبيق ═══════════════
# العميل يرسل مدينته ورقمه وش يحتاج → يوصل لكل الفنيين المعتمدين في مدينته (في البوت) وللمالك.
REQ_HITS: dict[str, list[float]] = {}
REQ_LOG = DATA / "tech_requests.jsonl"


def _norm_city(s: str) -> str:
    s = re.sub(r"[أإآ]", "ا", str(s or "")).replace("ة", "ه").replace("ى", "ي").strip()
    return re.sub(r"^ال", "", s)


def _same_city(a: str, b: str) -> bool:
    a, b = _norm_city(a), _norm_city(b)
    return bool(a and b) and (a in b or b in a)


# ═══ تسجيل فني من التطبيق (بدون تليجرام) — الموافقة للمالك في البوت بنفس أزرار hub ═══
SIGNUP_HITS: dict[str, list[float]] = {}


ARAB_CC = ("966", "971", "965", "973", "974", "968", "967", "962", "963", "964", "961", "970", "218", "216", "213", "212", "249", "222", "252", "253", "269", "20")


def norm_phone(raw: str) -> str | None:
    """السعودي بأي كتابة ← 05xxxxxxxx · باقي الدول بمفتاح الدولة ← +… · غيره None (نفس src/utils/phone.ts)."""
    t = str(raw or "").strip()
    intl = t.startswith(("+", "00"))
    d = "".join(str(int(c)) for c in t if c.isdecimal())
    d = d[2:] if d.startswith("00") else d
    m = re.fullmatch(r"(?:9660?|0)?(5[0-9]{8})", d)
    if m:
        return "0" + m.group(1)
    if d.startswith("966") or not re.fullmatch(r"[1-9][0-9]{9,14}", d):
        return None
    return "+" + d if intl or d.startswith(ARAB_CC) else None


@app.post("/live-api/app/techsignup")
async def app_tech_signup(req: Request):
    ip = req.headers.get("x-real-ip") or (req.client.host if req.client else "?")
    if not _limit(SIGNUP_HITS, ip, 3, 86400):
        raise HTTPException(429, "أرسلت طلبات كثيرة — جرّب بكرة")
    try:
        b = await req.json()
    except Exception:
        raise HTTPException(400, "bad json")
    name, phone, city = _cl(b.get("name"), 40), _cl(b.get("phone"), 20), _cl(b.get("city"), 30)
    areas, services, years = _cl(b.get("areas"), 200), _cl(b.get("services"), 400), _cl(b.get("years"), 20)
    kinds = [k for k in (b.get("kinds") or []) if k in TECH_KINDS][:2]
    phone = norm_phone(phone)
    if len(name) < 2 or not city or not phone:
        raise HTTPException(400, "الاسم والمدينة ورقم جوال صحيح مطلوبة")
    if not kinds:
        raise HTTPException(400, "اختر تخصصك")
    rid = f"tech-{int(time.time())}-{secrets.token_hex(3)}"
    token = secrets.token_urlsafe(16)
    fields = {k: v for k, v in (("name", name), ("phone", phone), ("city", city), ("areas", areas),
                                 ("services", services), ("years", years), ("kinds", ",".join(kinds))) if v}
    rec = {"id": rid, "type": "tech", "at": int(time.time()), "status": "new", "fields": fields, "images": [],
           "svc": techprofile.clean_svc(b.get("svc")), "source": "app", "token": token, "user": {"id": None, "name": name, "username": None}}
    (HUB / f"{rid}.json").write_text(json.dumps(rec, ensure_ascii=False, indent=1), "utf-8")
    lines = ["<b>🛠️ طلب تسجيل فني — 📱 من التطبيق</b>", "",
             f"• <b>التخصص:</b> {'، '.join(TECH_KINDS[k] for k in kinds)}"]
    lines += [f"• <b>{FIELD_AR[k]}:</b> {_esc(v)}" for k, v in fields.items() if k != "kinds"]
    owner = _owner()
    if owner:
        _tg("sendMessage", {"chat_id": owner, "text": "\n".join(lines)[:3900], "parse_mode": "HTML", "disable_web_page_preview": True,
                            "reply_markup": {"inline_keyboard": [[{"text": "✅ قبول", "callback_data": f"hub:ok:{rid}"},
                                                                  {"text": "❌ رفض", "callback_data": f"hub:no:{rid}"}]]}})
    return {"ok": True, "id": rid, "token": token}


@app.get("/live-api/app/techsignup/{rid}")
async def app_tech_signup_status(rid: str, token: str = ""):
    p = HUB / f"{Path(rid).name}.json"
    if not p.exists():
        raise HTTPException(404, "الطلب غير موجود")
    rec = json.loads(p.read_text("utf-8"))
    if rec.get("source") != "app" or not token or not secrets.compare_digest(str(rec.get("token", "")), token):
        raise HTTPException(403, "غير مصرح")
    st = rec.get("status", "new")
    return {"status": st, **({"key": rec.get("tech_key")} if st == "ok" else {})}


# ═══ الفني يدير بياناته بنفسه (٦ ديسمبر — حسن: «الفنيين ما يقدرون يعدلون ولا يحذفون بياناتهم») ═══
# الدخول بمفتاح الفني (يوصله بعد القبول — في التطبيق أو البوت). كل تعديل/حذف يوصل المالك خبر في البوت.
#   POST /live-api/app/tech/me      {key}                      ← بياناته الحالية
#   POST /live-api/app/tech/update  {key, name, phone, city, areas, services, years, kinds, listed}
#   POST /live-api/app/tech/delete  {key}                      ← يشيل اسمه من الدليل ويلغي المفتاح
#   POST /live-api/app/techsignup/{rid}/cancel?token=          ← يلغي تسجيل لسا عند المراجعة
TECH_ME_HITS: dict[str, list[float]] = {}


def _tech_by_key(req: Request, key: str) -> tuple[dict, dict]:
    ip = req.headers.get("x-real-ip") or (req.client.host if req.client else "?")
    if not _limit(TECH_ME_HITS, ip, 30, 3600):
        raise HTTPException(429, "محاولات كثيرة — جرّب بعد ساعة")
    key = _cl(key, 20).upper()
    all_t = techs()
    if not re.fullmatch(r"T[0-9A-F]{8}", key) or key not in all_t:
        _bad_try(req)
        raise HTTPException(404, "المفتاح غير صحيح — تأكد منه (يبدأ بحرف T)")
    return all_t, {"key": key, **all_t[key]}


def _tech_public(t: dict) -> dict:
    return {"key": t["key"], "name": t.get("name", ""), "phone": t.get("phone", ""), "city": t.get("city", ""),
            "areas": t.get("areas", ""), "services": t.get("note", ""), "years": t.get("years", ""),
            "kinds": tech_kinds(t), "svc": techprofile.clean_svc(t.get("svc")), "listed": bool(t.get("listed", True)), "active": bool(t.get("active", True)),
            "expires": t.get("expires")}


@app.post("/live-api/app/tech/me")
async def app_tech_me(req: Request):
    b = await req.json()
    _, t = _tech_by_key(req, b.get("key"))
    return _tech_public(t)


@app.post("/live-api/app/tech/update")
async def app_tech_update(req: Request):
    b = await req.json()
    all_t, t = _tech_by_key(req, b.get("key"))
    key = t["key"]
    name, phone, city = _cl(b.get("name"), 40), _cl(b.get("phone"), 20), _cl(b.get("city"), 30)
    phone = norm_phone(phone)
    if len(name) < 2 or not city or not phone:
        raise HTTPException(400, "الاسم والمدينة ورقم جوال صحيح مطلوبة")
    kinds = [k for k in (b.get("kinds") or []) if k in TECH_KINDS][:2]
    if not kinds:
        raise HTTPException(400, "اختر تخصصك")
    new = {"name": name, "phone": phone, "city": city, "areas": _cl(b.get("areas"), 200),
           "note": _cl(b.get("services"), 400), "years": _cl(b.get("years"), 20), "kinds": kinds,
           "listed": bool(b.get("listed", True))}
    if "svc" in b:  # النسخ القديمة ما ترسلها ← ما نمسحها
        new["svc"] = techprofile.clean_svc(b.get("svc"))
    old = all_t[key]
    changed = [FIELD_AR.get("services" if k == "note" else k, "التخصص" if k == "kinds" else "الظهور في الدليل" if k == "listed" else k)
               for k, v in new.items() if old.get(k, True if k == "listed" else [] if k == "svc" else "") != v]
    if not changed:
        return {"ok": True, "tech": _tech_public({"key": key, **old})}
    old.update(new)
    old["edited"] = int(time.time())
    TECHS_FILE.write_text(json.dumps(all_t, ensure_ascii=False, indent=1), "utf-8")
    owner = _owner()
    if owner:
        _tg("sendMessage", {"chat_id": owner, "parse_mode": "HTML", "text":
            f"✏️ فني عدّل بياناته من التطبيق: <b>{_esc(name)}</b> ({key})\nتغيّر: {_esc('، '.join(changed))}"
            + ("" if new["listed"] else "\n🙈 أخفى نفسه من الدليل")})
    return {"ok": True, "tech": _tech_public({"key": key, **old})}


@app.post("/live-api/app/tech/delete")
async def app_tech_delete(req: Request):
    b = await req.json()
    all_t, t = _tech_by_key(req, b.get("key"))
    key = t["key"]
    gone = all_t.pop(key)
    techprofile.forget(key, gone)
    TECHS_FILE.write_text(json.dumps(all_t, ensure_ascii=False, indent=1), "utf-8")
    with (DATA / "techs_deleted.jsonl").open("a", encoding="utf-8") as f:  # سجل بسيط (الاسم والمدينة بس) لو احتجنا نعرف
        f.write(json.dumps({"at": int(time.time()), "key": key, "name": gone.get("name"), "city": gone.get("city")}, ensure_ascii=False) + "\n")
    owner = _owner()
    if owner:
        _tg("sendMessage", {"chat_id": owner, "parse_mode": "HTML", "text":
            f"🗑️ فني حذف بياناته من التطبيق: <b>{_esc(gone.get('name', ''))}</b> — {_esc(gone.get('city', ''))} ({key})"})
    return {"ok": True}


@app.post("/live-api/app/tech/forgot")
async def app_tech_forgot(req: Request):
    """نسيت المفتاح: لو الرقم لفني مسجّل وعنده تليجرام ← البوت يرسل له مفتاحه هناك (ما يرجع في الرد أبد).
    غيره ← خبر للمالك يتواصل معه. الرد نفسه للحالتين (ما نكشف مين مسجّل)."""
    ip = req.headers.get("x-real-ip") or (req.client.host if req.client else "?")
    if not _limit(TECH_ME_HITS, "forgot:" + ip, 3, 3600):
        raise HTTPException(429, "محاولات كثيرة — جرّب بعد ساعة")
    b = await req.json()
    digits = re.sub(r"\D", "", norm_phone(_cl(b.get("phone"), 20)) or "")
    if not digits:
        raise HTTPException(400, "اكتب الرقم كامل. لو أنت خارج السعودية ابدأ بمفتاح دولتك (مثل 218 لليبيا).")
    tail = digits[-9:]
    hit = [(k, t) for k, t in techs().items() if re.sub(r"\D", "", str(t.get("phone", "")))[-9:] == tail]
    sent = False
    for k, t in hit:
        if t.get("tg"):
            r = _tg("sendMessage", {"chat_id": t["tg"], "parse_mode": "HTML", "text":
                f"🔑 مفتاح الفني حقك في Bandly: <code>{k}</code>\n(اضغط عليه ينسخ، والصقه في صفحة الفنيين بالتطبيق)"})
            sent = sent or bool(r.get("ok"))
    owner = _owner()
    if owner:
        who = "، ".join(f"{_esc(t.get('name', ''))} ({k})" for k, t in hit) or "ما فيه فني بهالرقم"
        _tg("sendMessage", {"chat_id": owner, "parse_mode": "HTML", "text":
            f"🔑 طلب «نسيت المفتاح» برقم <code>{_esc(digits)}</code>: {who}" + (" — انرسل له في البوت ✓" if sent else " — ما وصله شي (بدون تليجرام)، تواصل معه")})
    return {"ok": True}


@app.post("/live-api/app/techsignup/{rid}/cancel")
async def app_tech_signup_cancel(rid: str, token: str = ""):
    p = HUB / f"{Path(rid).name}.json"
    if not p.exists():
        raise HTTPException(404, "الطلب غير موجود")
    rec = json.loads(p.read_text("utf-8"))
    if rec.get("source") != "app" or not token or not secrets.compare_digest(str(rec.get("token", "")), token):
        raise HTTPException(403, "غير مصرح")
    if rec.get("status") != "new":
        raise HTTPException(409, "الطلب انحسم — لو انقبلت احذف بياناتك بمفتاحك")
    rec["status"] = "cancel"
    rec["fields"] = {k: v for k, v in rec.get("fields", {}).items() if k in ("city", "kinds")}
    rec["decided_at"] = int(time.time())
    p.write_text(json.dumps(rec, ensure_ascii=False, indent=1), "utf-8")
    owner = _owner()
    if owner:
        _tg("sendMessage", {"chat_id": owner, "text": f"↩️ فني ألغى تسجيله قبل المراجعة ({rid})"})
    return {"ok": True}


@app.post("/live-api/techreq")
async def tech_request(req: Request):
    ip = req.headers.get("x-real-ip") or (req.client.host if req.client else "?")
    if not _limit(REQ_HITS, ip, 3, 3600):
        raise HTTPException(429, "أرسلت طلبات كثيرة — جرّب بعد ساعة")
    try:
        b = await req.json()
    except Exception:
        raise HTTPException(400, "bad json")
    city, phone, note, name = _cl(b.get("city"), 30), _cl(b.get("phone"), 20), _cl(b.get("note"), 300), _cl(b.get("name"), 40)
    sig = _cl(b.get("signal"), 120)
    if not city or not re.fullmatch(r"[+0-9 ]{8,20}", phone):
        raise HTTPException(400, "المدينة والجوال مطلوبة")
    rec = {"at": int(time.time()), "city": city, "phone": phone, "note": note, "name": name, "signal": sig}
    with REQ_LOG.open("a", encoding="utf-8") as f:
        f.write(json.dumps(rec, ensure_ascii=False) + "\n")
    digits = re.sub(r"\D", "", phone)
    digits = digits[2:] if digits.startswith("00") else digits
    wa = ("966" + digits[1:]) if digits.startswith("05") else digits
    text = ("🛰️ <b>طلب فني جديد من تطبيق Bandly</b>\n"
            f"📍 المدينة: {_esc(city)}\n"
            + (f"👤 الاسم: {_esc(name)}\n" if name else "")
            + f"📞 الجوال: <code>{_esc(phone)}</code>\n"
            + (f"📝 الطلب: {_esc(note)}\n" if note else "")
            + (f"📶 الإشارة الحين: {_esc(sig)}\n" if sig else "")
            + f"\n💬 واتساب: https://wa.me/{wa}")
    sent = 0
    now = time.time()
    for t in techs().values():
        if not t.get("active", True) or not t.get("listed", True) or (t.get("expires") and t["expires"] < now):
            continue
        if not t.get("tg") or not _same_city(t.get("city", ""), city):
            continue
        r = _tg("sendMessage", {"chat_id": t["tg"], "parse_mode": "HTML", "text": text, "disable_web_page_preview": True})
        if r.get("ok"):
            sent += 1
    owner = _owner()
    if owner:
        _tg("sendMessage", {"chat_id": owner, "parse_mode": "HTML", "disable_web_page_preview": True,
                            "text": text + f"\n\n↪️ وصل لـ {sent} فني في {_esc(city)}"})
    return {"ok": True, "sent": sent}


@app.get("/live/", response_class=HTMLResponse)
@app.get("/live", response_class=HTMLResponse)
async def viewer_home():
    return HTMLResponse(VIEWER, headers={"Cache-Control": "no-store"})


@app.get("/live/{code}", response_class=HTMLResponse)
async def viewer_code(code: str):
    return HTMLResponse(VIEWER, headers={"Cache-Control": "no-store"})


@app.get("/live-api/health")
async def health():
    return JSONResponse({"ok": True, "sessions": sum(1 for s in SESSIONS.values() if not s.ended)})
