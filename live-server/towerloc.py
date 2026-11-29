"""
«المسافة الحقيقية لبرجك» (٢٨ نوفمبر — طلب حسن): موقع البرج من قاعدة OpenCelliD.

  GET /live-api/app/towerloc?mnc=4&tac=…&eci=…  ← {lat, lon, range, samples, sector} أو {error}

التطبيق يرسل أرقام البرج بس (MNC + TAC + Cell ID) — موقع الجوال ما يوصل هنا أبداً؛ الجوال يحسب المسافة بنفسه.
الأرقام ممكن تكون عشري أو هكس (حسب الراوتر) ← نجرّب الاثنين. لو الخلية نفسها مو مسجّلة نجرّب قطاعات
ثانية بنفس البرج (eNB×256 + 1..3) — البرج نفسه بنفس المكان.

المفتاح (مجاني من opencellid.org): echo 'pk.xxx' > data/opencellid.key
الكاش: data/towerloc/cache.json (اللي لقيناه ٣٠ يوم، واللي ما لقيناه يوم) — يوفّر حد الطلبات اليومي.
الحالة: python3 towerloc.py --stats · اختبار: python3 live-server/test_towerloc.py
"""
import json
import re
import sys
import threading
import time
import urllib.parse
import urllib.request
from pathlib import Path

BASE = Path(__file__).resolve().parent
DATA = BASE / "data"
TL = DATA / "towerloc"
CACHE = TL / "cache.json"
KEY_FILE = DATA / "opencellid.key"
API = "https://opencellid.org/cell/get"
MCC = 420
OK_TTL = 30 * 86400
MISS_TTL = 86400
_lock = threading.Lock()
_hits: dict[str, list[float]] = {}


def _key() -> str:
    try:
        return KEY_FILE.read_text().strip()
    except Exception:
        return ""


def _load() -> dict:
    try:
        return json.loads(CACHE.read_text(encoding="utf-8"))
    except Exception:
        return {}


def _save(d: dict) -> None:
    TL.mkdir(parents=True, exist_ok=True)
    tmp = CACHE.with_suffix(".tmp")
    tmp.write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")
    tmp.replace(CACHE)


def nums(raw: str) -> list[int]:
    """الرقم كما هو (عشري)، وتفسيره هكس لو ممكن — بالترتيب، بدون تكرار"""
    s = str(raw or "").strip().lower().removeprefix("0x")
    out: list[int] = []
    if re.fullmatch(r"\d{1,10}", s):
        out.append(int(s))
    if re.fullmatch(r"[0-9a-f]{1,8}", s):
        h = int(s, 16)
        if h not in out:
            out.append(h)
    return out


def _fetch(mnc: int, lac: int, cell: int) -> dict | None:
    key = _key()
    q = urllib.parse.urlencode({"key": key, "mcc": MCC, "mnc": mnc, "lac": lac, "cellid": cell, "radio": "LTE", "format": "json"})
    try:
        with urllib.request.urlopen(f"{API}?{q}", timeout=8) as r:
            d = json.loads(r.read().decode("utf-8", "replace"))
    except Exception:
        return None
    if not isinstance(d, dict) or "lat" not in d or "lon" not in d:
        return None
    try:
        return {"lat": float(d["lat"]), "lon": float(d["lon"]), "range": int(d.get("range") or 0), "samples": int(d.get("samples") or 0)}
    except Exception:
        return None


def _by_enb(mnc: int, ecis: list[int]) -> dict | None:
    """احتياط: towerdb (قراءات الأعضاء + ملف OpenCelliD المحلي) برقم البرج = Cell ID ÷ 256"""
    try:
        import towerdb
    except Exception:
        return None
    for e in ecis:
        try:
            hit = towerdb.by_enb(mnc, "LTE", e // 256)
        except Exception:
            hit = None
        if hit:
            return hit
    return None


def lookup(mnc: int, tac: str, eci: str, fetch=None) -> dict:
    """يرجّع {lat,lon,range,samples,sector} أو {error: nokey|bad|notfound}"""
    fetch = fetch or _fetch
    lacs, ecis = nums(tac), nums(eci)
    if not ecis or mnc not in (1, 3, 4, 5, 6):
        return {"error": "bad"}
    # بدون TAC (بعض الراوترات) أو بدون مفتاح: نجرّب خريطة Bandly برقم البرج (٢٩ نوفمبر)
    if not lacs or (fetch is _fetch and not _key()):
        hit = _by_enb(mnc, ecis)
        if hit:
            return {**hit, "sector": False}
        return {"error": "notfound" if not lacs else "nokey"}
    ck = f"{mnc}|{tac}|{eci}"
    now = time.time()
    with _lock:
        c = _load().get(ck)
    if c and now - c.get("_at", 0) < (OK_TTL if "lat" in c else MISS_TTL):
        return {k: v for k, v in c.items() if k != "_at"}
    res: dict | None = None
    tries = 0
    for e in ecis:
        enb = e // 256
        cells = [e] + [enb * 256 + s for s in (1, 2, 3) if enb * 256 + s != e]
        for lac in lacs:
            for i, cell in enumerate(cells):
                if tries >= 8:
                    break
                tries += 1
                r = fetch(mnc, lac, cell)
                if r:
                    res = {**r, "sector": i > 0}
                    break
            if res:
                break
        if res:
            break
    if not res:
        hit = _by_enb(mnc, ecis)
        res = {**hit, "sector": False} if hit else None
    out = res or {"error": "notfound"}
    with _lock:
        d = _load()
        d[ck] = {**out, "_at": int(now)}
        _save(d)
    return out


def rate_ok(ip: str, limit: int = 20, window: int = 3600) -> bool:
    now = time.time()
    h = [t for t in _hits.get(ip, []) if now - t < window]
    if len(h) >= limit:
        _hits[ip] = h
        return False
    h.append(now)
    _hits[ip] = h
    return True


try:
    from fastapi import APIRouter, Request
    import asyncio

    router = APIRouter()

    @router.get("/live-api/app/towerloc")
    async def towerloc(req: Request, mnc: int = 0, tac: str = "", eci: str = ""):
        ip = req.headers.get("x-real-ip") or (req.client.host if req.client else "?")
        if not rate_ok(ip):
            return {"error": "rate"}
        return await asyncio.to_thread(lookup, mnc, tac[:12], eci[:12])
except ImportError:  # الاختبارات بدون fastapi
    router = None


if __name__ == "__main__" and "--stats" in sys.argv:
    d = _load()
    ok = sum(1 for v in d.values() if "lat" in v)
    print(f"المفتاح: {'موجود' if _key() else 'ناقص — echo pk.xxx > ' + str(KEY_FILE)}")
    print(f"الكاش: {len(d)} برج — لقينا {ok} · ما لقينا {len(d) - ok}")
