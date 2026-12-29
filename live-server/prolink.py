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
- «كود تفعيل» من حسن (٢٩ ديسمبر — عضو ما عنده بطاقة تنفع في المتجر): prolink.sh --gift <أيام> "<اسم>" ← كود لجهاز واحد
  (--gift 30x5 ← نفس الكود لـ ٥ أجهزة، صالح ٣ أيام)،
  صالح ٢٤ ساعة، ينكتب في نفس خانة «مشترك من جهاز ثاني؟». ينطلع من الرسيفر بس (ما له مسار API).
- الرمز محفوظ كبصمة بس. الحد MAX_DEVICES أجهزة لكل اشتراك.
- التركيب: bash live-server/prolink.sh · التراجع: prolink.sh --off · الاختبار: python3 live-server/test_prolink.py
"""
import asyncio
import hashlib
import json
import re
import secrets
import sqlite3
import sys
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
GIFT_TTL = 86_400                                     # كود التفعيل ينتظر العضو يوم
GIFT_TTL_MULTI = 3 * 86_400                           # كود لكذا جهاز
GIFT_MAX_DAYS = 366
GIFT_MAX_DEVICES = 20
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
    c.execute("create table if not exists gift(id text primary key, note text, until integer, at integer, max integer default 1)")
    if "max" not in [r[1] for r in c.execute("pragma table_info(gift)")]:
        c.execute("alter table gift add column max integer default 1")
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


def gift_until(uid: str) -> int:
    c = _db()
    try:
        row = c.execute("select until from gift where id=?", (uid[5:],)).fetchone()
        return row[0] if row and row[0] > time.time() * 1000 else 0
    finally:
        c.close()


def _limit(c: sqlite3.Connection, uid: str) -> int:
    if not uid.startswith("GIFT:"):
        return MAX_DEVICES
    row = c.execute("select max from gift where id=?", (uid[5:],)).fetchone()
    return row[0] if row else 0


def make_gift(days: int, note: str, devices: int = 1) -> dict:
    """كود تفعيل لجهاز أو أكثر (من الرسيفر بس). المدة تبدأ من الحين."""
    if not 1 <= devices <= GIFT_MAX_DEVICES:
        raise ValueError(f"الأجهزة من ١ إلى {GIFT_MAX_DEVICES}")
    if not 1 <= days <= GIFT_MAX_DAYS:
        raise ValueError(f"الأيام من ١ إلى {GIFT_MAX_DAYS}")
    now, gid = time.time(), secrets.token_hex(3)
    until = int((now + days * 86_400) * 1000)
    c = _db()
    try:
        c.execute("delete from code where exp<?", (now,))
        c.execute("insert into gift(id,note,until,at,max) values(?,?,?,?,?)", (gid, note[:60], until, int(now), devices))
        for _ in range(20):
            code = f"{secrets.randbelow(1_000_000):06d}"
            if c.execute("insert or ignore into code values(?,?,?)", (code, "GIFT:" + gid, now + (GIFT_TTL_MULTI if devices > 1 else GIFT_TTL))).rowcount:
                c.commit()
                return {"id": gid, "code": code, "until": until}
        raise RuntimeError("ما لقينا كود فاضي")
    finally:
        c.close()


def drop_gift(gid: str) -> bool:
    c = _db()
    try:
        n = c.execute("delete from gift where id=?", (gid,)).rowcount
        c.execute("delete from code where uid=?", ("GIFT:" + gid,))
        c.execute("delete from link where uid=?", ("GIFT:" + gid,))
        c.commit()
        return bool(n)
    finally:
        c.close()


def list_gifts() -> list[tuple]:
    c = _db()
    try:
        return c.execute("select g.id,g.note,g.until,(select group_concat(name,'، ') from link where uid='GIFT:'||g.id),"
                         "(select count(*) from link where uid='GIFT:'||g.id),g.max from gift g order by g.at desc, g.rowid desc").fetchall()
    finally:
        c.close()


def sub_until(uid: str, fresh: bool = False) -> int:
    if uid.startswith("GIFT:"):
        return gift_until(uid)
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
        n, top = c.execute("select count(*) from link where uid=?", (uid,)).fetchone()[0], _limit(c, uid)
        if n >= top:
            raise HTTPException(409, "limit")                              # الكود يبقى: يفك جهاز ويعيد
        if uid.startswith("GIFT:") and n + 1 < top:                        # كود لكذا جهاز ← يبقى لين يكتمل العدد
            left = c.execute("select 1 from code where code=? and uid=?", (code, uid)).fetchone()
        else:
            left = c.execute("delete from code where code=? and uid=?", (code, uid)).rowcount
        if not left:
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


def cli(a: list[str]) -> int:
    day = lambda ms: datetime.fromtimestamp(ms / 1000).strftime("%Y-%m-%d")
    m = re.fullmatch(r"(\d{1,3})(?:[xX×*](\d{1,2}))?", a[1]) if a[0] == "gift" and len(a) >= 3 else None
    if m:
        num = int(m[2] or 1)
        try:
            g = make_gift(int(m[1]), " ".join(a[2:]).strip(), num)
        except (ValueError, RuntimeError) as e:
            print(f"✗ {e}")
            return 1
        print(f"✓ الكود: {g['code']}  ({f'{num} أجهزة · يدخلونه خلال ٣ أيام' if num > 1 else 'جهاز واحد · يدخله خلال ٢٤ ساعة'} · Pro لين {day(g['until'])})\n  للإلغاء: --gift-off {g['id']}")
    elif a[0] == "gifts":
        for i, n, u, d, k, top in list_gifts():
            print(f"{i} · {n} · لين {day(u)}{' (انتهى)' if u < time.time() * 1000 else ''} · {k}/{top} · {d or 'ما انفتح'}")
    elif a[0] == "gift-off" and len(a) == 2:
        ok = drop_gift(a[1])
        print("✓ انلغى (يقفل على جواله خلال ٦ ساعات وهو متصل)" if ok else "✗ ما لقيت هالرقم")
        return 0 if ok else 1
    else:
        print('✗ الاستخدام: --gift <أيام> "<اسم العضو>" · --gift 30x5 "<اسم>" (٥ أجهزة) · --gifts · --gift-off <الرقم>')
        return 1
    return 0


if __name__ == "__main__":
    if len(sys.argv) > 1:
        sys.exit(cli(sys.argv[1:]))
    # فحص المفتاح من prolink.sh: معرّف ثابت للاختبار (RevenueCat ينشئه عميل فاضي مرة وحدة)
    try:
        r = rc_get("$RCAnonymousID:" + "0" * 32, _key(_cfg()))
        print("OK" if isinstance(r.get("subscriber"), dict) else "BAD")
    except Upstream as e:
        print(f"FAIL {e}")
