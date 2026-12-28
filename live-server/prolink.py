"""
«اربط جهاز ثاني» — Bandly Pro باشتراك واحد على آيفون وأندرويد (٢٨ ديسمبر ٢٠٢٦).

  POST /live-api/pro/link/code   {uid}                 ← المشترك: كود ٦ أرقام (١٠ دقايق، مرة وحدة) + أجهزته المربوطة
  POST /live-api/pro/link/use    {code, name, token?}  ← الجهاز الثاني: يعطيه رمز ربط
  POST /live-api/pro/link/check  {token}               ← الجهاز الثاني: الاشتراك لسا شغال؟
  POST /live-api/pro/link/list   {uid}
  POST /live-api/pro/link/remove {token} أو {uid, id}

- uid = معرّف RevenueCat المجهول للجهاز المشترك (عشوائي وطويل، ما ينخمن) — ما نطلب إيميل ولا جوال.
- نتأكد من RevenueCat نفسه: GET /v1/subscribers — يكفيه المفتاح العام (اللي في bandly-pro.json).
  لو يوم صار يحتاج مفتاح سري: ينحط في data/rc_api_key وينقرأ بداله.
- الرمز محفوظ كبصمة بس. الحد MAX_DEVICES أجهزة لكل اشتراك.
- التركيب: bash live-server/prolink.sh · التراجع: prolink.sh --off · الاختبار: python3 live-server/test_prolink.py
"""
import asyncio
import hashlib
import json
import re
import secrets
import sqlite3
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request

DATA = Path(__file__).resolve().parent / "data"
CFG = Path("/var/www/has-host.com/dl/bandly-pro.json")
MAX_DEVICES = 2
CODE_TTL = 600
CACHE_S = 900
FAILS_IP, FAILS_ALL, FAIL_WINDOW = 10, 300, 600      # أكواد غلط: لكل IP / للكل، كل ١٠ دقايق
CALLS_IP = 120                                        # لكل IP بالساعة

router = APIRouter(prefix="/live-api/pro/link")
_cache: dict[str, tuple[float, int]] = {}
_fails: list[tuple[float, str]] = []
_calls: dict[str, list[float]] = {}


class Upstream(Exception):
    """ما قدرنا نسأل RevenueCat"""


def _db() -> sqlite3.Connection:
    DATA.mkdir(exist_ok=True)
    c = sqlite3.connect(DATA / "prolink.sqlite", timeout=10)
    c.execute("create table if not exists code(code text primary key, uid text, exp real)")
    c.execute("create table if not exists link(id text primary key, tok text unique, uid text, name text, at integer, seen integer)")
    return c


def _sha(s: str) -> str:
    return hashlib.sha256(s.encode()).hexdigest()


def _cfg() -> dict:
    try:
        return json.loads(CFG.read_text("utf-8"))
    except Exception:
        return {}


def _key(cfg: dict) -> str:
    p = DATA / "rc_api_key"
    if p.exists() and p.read_text().strip():
        return p.read_text().strip()
    rc = cfg.get("rc") or {}
    return rc.get("ios") or rc.get("android") or ""


def _ms(v) -> int:
    return int(datetime.fromisoformat(str(v).replace("Z", "+00:00")).timestamp() * 1000) if v else 0


def pro_until(body: dict, ent: str, now_ms: int) -> int:
    """نهاية الاشتراك (ms) · 0 = ما هو مشترك. فترة سماح المتجر (فشل دفع مؤقت) محسوبة. بدون نهاية = سنة قدام."""
    e = (((body or {}).get("subscriber") or {}).get("entitlements") or {}).get(ent)
    if not isinstance(e, dict):
        return 0
    if not e.get("expires_date"):
        return now_ms + 365 * 86_400_000
    end = max(_ms(e["expires_date"]), _ms(e.get("grace_period_expires_date")))
    return end if end > now_ms else 0


def rc_get(uid: str, key: str) -> dict:
    rq = urllib.request.Request("https://api.revenuecat.com/v1/subscribers/" + urllib.parse.quote(uid, safe=""),
                                headers={"Authorization": f"Bearer {key}", "Accept": "application/json", "User-Agent": "bandly-live"})
    try:
        with urllib.request.urlopen(rq, timeout=12) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        raise Upstream(f"RevenueCat {e.code}")
    except Exception as e:
        raise Upstream(type(e).__name__)


def sub_until(uid: str, fresh: bool = False) -> int:
    now = time.time()
    hit = _cache.get(uid)
    if hit and not fresh and now - hit[0] < CACHE_S and (hit[1] == 0 or hit[1] > now * 1000):
        return hit[1]
    cfg = _cfg()
    key = _key(cfg)
    if not key:
        raise Upstream("no key")
    until = pro_until(rc_get(uid, key), cfg.get("entitlement") or "pro", int(now * 1000))
    if len(_cache) > 5000:
        _cache.clear()
    _cache[uid] = (now, until)
    return until


def _devices(c: sqlite3.Connection, uid: str) -> list[dict]:
    return [{"id": i, "name": n, "at": a} for i, n, a in c.execute("select id,name,at from link where uid=? order by at", (uid,))]


def _uid(b: dict) -> str:
    u = b.get("uid")
    if not isinstance(u, str) or not re.fullmatch(r"\$RCAnonymousID:[0-9a-fA-F]{32}", u):
        raise HTTPException(400, "bad uid")
    return u


def make_code(uid: str) -> dict:
    if not sub_until(uid, fresh=True):
        raise HTTPException(402, "not subscribed")
    now = time.time()
    c = _db()
    try:
        c.execute("delete from code where exp<? or uid=?", (now, uid))     # كود واحد شغال لكل مشترك
        for _ in range(20):
            code = f"{secrets.randbelow(1_000_000):06d}"
            if c.execute("insert or ignore into code values(?,?,?)", (code, uid, now + CODE_TTL)).rowcount:
                break
        else:
            raise HTTPException(503)
        c.commit()
        return {"code": code, "ttl": CODE_TTL, "max": MAX_DEVICES, "devices": _devices(c, uid)}
    finally:
        c.close()


def use_code(code: str, name: str, old: str, ip: str) -> dict:
    now = time.time()
    _fails[:] = [f for f in _fails if now - f[0] < FAIL_WINDOW]
    if len(_fails) >= FAILS_ALL or sum(1 for f in _fails if f[1] == ip) >= FAILS_IP:
        raise HTTPException(429, "too many")
    c = _db()
    try:
        row = c.execute("select uid from code where code=? and exp>=?", (code, now)).fetchone()
        if not row:
            _fails.append((now, ip))
            raise HTTPException(404, "bad code")
        uid = row[0]
        until = sub_until(uid)
        if not until:
            raise HTTPException(402, "not subscribed")
        c.execute("begin immediate")
        if old:                                                            # نفس الجهاز يربط من جديد ← ما ينحسب مرتين
            c.execute("delete from link where tok=?", (_sha(old),))
        if c.execute("select count(*) from link where uid=?", (uid,)).fetchone()[0] >= MAX_DEVICES:
            raise HTTPException(409, "limit")                              # الكود يبقى: يفك جهاز ويعيد
        if not c.execute("delete from code where code=? and uid=?", (code, uid)).rowcount:
            raise HTTPException(404, "bad code")                           # سبقه جهاز ثاني بنفس اللحظة
        tok = secrets.token_urlsafe(32)
        c.execute("insert into link values(?,?,?,?,?,?)", (secrets.token_hex(6), _sha(tok), uid, name, int(now), int(now)))
        c.commit()
        return {"token": tok, "until": until}
    finally:
        c.close()                                                          # بدون commit = يتراجع كل شي


def check(tok: str) -> dict:
    c = _db()
    try:
        row = c.execute("select uid from link where tok=?", (_sha(tok),)).fetchone()
        if not row:
            return {"linked": False, "until": 0}
        until = sub_until(row[0])
        c.execute("update link set seen=? where tok=?", (int(time.time()), _sha(tok)))
        c.commit()
        return {"linked": True, "until": until}
    finally:
        c.close()


def remove(b: dict) -> dict:
    c = _db()
    try:
        if b.get("token"):
            c.execute("delete from link where tok=?", (_sha(str(b["token"])[:100]),))
            c.commit()
            return {"ok": True}
        uid = _uid(b)
        c.execute("delete from link where uid=? and id=?", (uid, str(b.get("id") or "")[:20]))
        c.commit()
        return {"ok": True, "devices": _devices(c, uid)}
    finally:
        c.close()


def list_devices(uid: str) -> dict:
    c = _db()
    try:
        return {"max": MAX_DEVICES, "devices": _devices(c, uid)}
    finally:
        c.close()


async def _body(req: Request) -> tuple[dict, str]:
    ip = (req.headers.get("x-real-ip") or "").strip() or (req.client.host if req.client else "?")
    now = time.time()
    if len(_calls) > 5000:
        _calls.clear()
    lst = [t for t in _calls.get(ip, []) if now - t < 3600]
    if len(lst) >= CALLS_IP:
        raise HTTPException(429, "too many")
    _calls[ip] = lst + [now]
    raw = await req.body()
    if len(raw) > 2000:
        raise HTTPException(413)
    try:
        b = json.loads(raw)
        assert isinstance(b, dict)
    except Exception:
        raise HTTPException(400)
    return b, ip


async def _run(fn, *a):
    try:
        return await asyncio.to_thread(fn, *a)
    except Upstream as e:
        print(f"[prolink] {e}", flush=True)
        raise HTTPException(503, "store check failed")


@router.post("/code")
async def r_code(req: Request):
    b, _ = await _body(req)
    return await _run(make_code, _uid(b))


@router.post("/use")
async def r_use(req: Request):
    b, ip = await _body(req)
    code = str(b.get("code") or "")
    if not re.fullmatch(r"[0-9]{6}", code):
        raise HTTPException(400, "bad code")
    name = re.sub(r"[\x00-\x1f<>]", "", str(b.get("name") or "")).strip()[:40] or "—"
    return await _run(use_code, code, name, str(b.get("token") or "")[:100], ip)


@router.post("/check")
async def r_check(req: Request):
    b, _ = await _body(req)
    tok = b.get("token")
    if not isinstance(tok, str) or not 20 <= len(tok) <= 100:
        raise HTTPException(400)
    return await _run(check, tok)


@router.post("/list")
async def r_list(req: Request):
    b, _ = await _body(req)
    return await _run(list_devices, _uid(b))


@router.post("/remove")
async def r_remove(req: Request):
    b, _ = await _body(req)
    return await _run(remove, b)


if __name__ == "__main__":
    # فحص المفتاح من prolink.sh: معرّف ثابت للاختبار (RevenueCat ينشئه عميل فاضي مرة وحدة)
    try:
        r = rc_get("$RCAnonymousID:" + "0" * 32, _key(_cfg()))
        print("OK" if isinstance(r.get("subscriber"), dict) else "BAD")
    except Upstream as e:
        print(f"FAIL {e}")
