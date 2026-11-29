"""
«قاعدة أبراج Bandly» (٢٩ نوفمبر — قرار حسن): OpenCelliD شبه فاضي في الجنوب (أقرب برج مسجل لشرورة ٢٨٣ كم)،
فنبني مواقع الأبراج من قراءات الأعضاء أنفسهم.

  POST /live-api/app/towerobs   {device, mnc, lat, lon, cells:[{tech, earfcn, pci, enb?, rsrp}]}
       ← العضو (بموافقته على «مشاركة النتايج») يرسل خلاياه + موقعه مقرّب لشبكة ~٢٠٠م
  GET  /live-api/app/towersnear?lat=&lon=&r=10&mnc=
       ← الأبراج حول نقطة: موقع كل برج = مركز موزون للأماكن اللي انقرى منها (الأقوى أثقل)،
         ومعه الثقة (كم مكان/جهاز)، وخلاياه (PCI/EARFCN) عشان التطبيق يعرف هل توصل راوتر العضو.
         + احتياط OpenCelliD من data/ocid/<mcc>.csv.gz لو موجود (المدن الكبيرة).

التخزين: data/towerdb.sqlite — صف لكل (جهاز، خلية، مربع، يوم) بأقوى قراءة. ما ينحفظ اسم ولا رقم.
الحالة: python3 towerdb.py --stats · اختبار: python3 live-server/test_towerdb.py
"""
import csv
import gzip
import json
import math
import re
import sqlite3
import sys
import threading
import time
from collections import Counter, defaultdict
from pathlib import Path

BASE = Path(__file__).resolve().parent
DATA = BASE / "data"
DB = DATA / "towerdb.sqlite"
OCID_DIR = DATA / "ocid"
GRID = 0.002  # ~٢٢٠م
_lock = threading.Lock()
_hits: dict[str, list[float]] = {}
_ocid: dict | None = None


def _db() -> sqlite3.Connection:
    DATA.mkdir(exist_ok=True)
    c = sqlite3.connect(DB, timeout=10)
    c.execute("""CREATE TABLE IF NOT EXISTS obs(
        dev TEXT, mnc INT, tech TEXT, earfcn TEXT, pci TEXT, enb INT,
        glat REAL, glon REAL, rsrp REAL, day INT, at INT,
        PRIMARY KEY(dev, mnc, tech, earfcn, pci, glat, glon, day))""")
    c.execute("CREATE INDEX IF NOT EXISTS obs_pos ON obs(mnc, glat, glon)")
    return c


def grid(v: float) -> float:
    return round(round(v / GRID) * GRID, 4)


def _cl(v, n: int) -> str:
    return re.sub(r"[^0-9A-Za-z]", "", str(v or ""))[:n]


def add_obs(body: dict, now: float | None = None) -> int:
    """يرجّع كم خلية انحفظت"""
    now = now or time.time()
    try:
        mnc = int(body.get("mnc"))
        lat = float(body.get("lat"))
        lon = float(body.get("lon"))
    except Exception:
        return 0
    dev = _cl(body.get("device"), 40)
    if mnc not in (1, 3, 4, 5, 6) or not dev or not (16 <= lat <= 33 and 34 <= lon <= 56):
        return 0  # السعودية بس
    g_lat, g_lon = grid(lat), grid(lon)
    day = int(now // 86400)
    rows = []
    for c in (body.get("cells") or [])[:30]:
        tech = "NR" if str(c.get("tech")) == "NR" else "LTE"
        pci, earfcn = _cl(c.get("pci"), 5), _cl(c.get("earfcn"), 7)
        try:
            rsrp = float(c.get("rsrp"))
        except Exception:
            continue
        if not pci or not earfcn or not (-150 < rsrp < -30):
            continue
        try:
            enb = int(c.get("enb")) if c.get("enb") not in (None, "") else None
        except Exception:
            enb = None
        rows.append((dev, mnc, tech, earfcn, pci, enb, g_lat, g_lon, rsrp, day, int(now)))
    if not rows:
        return 0
    with _lock, _db() as db:
        for r in rows:
            db.execute("""INSERT INTO obs VALUES(?,?,?,?,?,?,?,?,?,?,?)
                ON CONFLICT(dev, mnc, tech, earfcn, pci, glat, glon, day) DO UPDATE SET
                rsrp=MAX(rsrp, excluded.rsrp), enb=COALESCE(excluded.enb, enb), at=excluded.at""", r)
    return len(rows)


def _km(a_lat, a_lon, b_lat, b_lon) -> float:
    R = 6371
    p1, p2 = math.radians(a_lat), math.radians(b_lat)
    h = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(b_lon - a_lon) / 2) ** 2
    return 2 * R * math.asin(min(1, math.sqrt(h)))


def _bearing(a_lat, a_lon, b_lat, b_lon) -> float:
    y = math.sin(math.radians(b_lon - a_lon)) * math.cos(math.radians(b_lat))
    x = math.cos(math.radians(a_lat)) * math.sin(math.radians(b_lat)) - math.sin(math.radians(a_lat)) * math.cos(math.radians(b_lat)) * math.cos(math.radians(b_lon - a_lon))
    return (math.degrees(math.atan2(y, x)) + 360) % 360


def estimate(rows: list[tuple]) -> list[dict]:
    """rows: (dev, tech, earfcn, pci, enb, glat, glon, rsrp) ← أبراج بمواقع تقديرية"""
    # خلية (tech,earfcn,pci) ← رقم البرج الأكثر تكرار من قراءات الخدمة
    link: dict[tuple, Counter] = defaultdict(Counter)
    for dev, tech, earfcn, pci, enb, la, lo, rsrp in rows:
        if enb:
            link[(tech, earfcn, pci)][enb] += 1
    groups: dict[tuple, list] = defaultdict(list)
    for dev, tech, earfcn, pci, enb, la, lo, rsrp in rows:
        e = enb or (link[(tech, earfcn, pci)].most_common(1)[0][0] if link.get((tech, earfcn, pci)) else None)
        key = (tech, "enb", e) if e else (tech, "cell", f"{earfcn}:{pci}")
        groups[key].append((dev, earfcn, pci, la, lo, rsrp))
    out = []
    for (tech, kind, ident), obs in groups.items():
        # أقوى قراءة لكل مكان
        best: dict[tuple, float] = {}
        for dev, earfcn, pci, la, lo, rsrp in obs:
            best[(la, lo)] = max(best.get((la, lo), -999), rsrp)
        pts = list(best.items())
        w = [10 ** ((r + 120) / 15) for _, r in pts]
        sw = sum(w)
        lat = sum(p[0] * wi for (p, _), wi in zip(pts, w)) / sw
        lon = sum(p[1] * wi for (p, _), wi in zip(pts, w)) / sw
        spread = max((_km(lat, lon, p[0], p[1]) for p, _ in pts), default=0)
        devs = len({o[0] for o in obs})
        n = len(pts)
        conf = "high" if n >= 8 and devs >= 3 else "mid" if n >= 3 else "low"
        cells = sorted({(o[1], o[2]) for o in obs})
        out.append({
            "src": "bandly", "tech": tech, "enb": ident if kind == "enb" else None,
            "lat": round(lat, 5), "lon": round(lon, 5), "points": n, "devs": devs, "conf": conf,
            "spread_km": round(spread, 2), "best": max(r for _, r in pts),
            "cells": [{"earfcn": e, "pci": p} for e, p in cells][:12],
            "located": n >= 2,  # من مكان واحد = ما نعرف وين البرج (بس إنه يوصل هنا)
        })
    return out


def _load_ocid() -> dict:
    """data/ocid/420.csv.gz ← {(mnc): [برج]} — LTE/NR بس، مجمّعة بالـ eNB"""
    global _ocid
    if _ocid is not None:
        return _ocid
    acc: dict[tuple, list] = defaultdict(list)
    for f in OCID_DIR.glob("*.csv.gz"):
        try:
            for r in csv.reader(gzip.open(f, "rt")):
                if len(r) < 9 or r[0] not in ("LTE", "NR"):
                    continue
                try:
                    mnc, cell, lon, lat = int(r[2]), int(r[4]), float(r[6]), float(r[7])
                except Exception:
                    continue
                enb = cell // 256 if r[0] == "LTE" else cell // 4096
                acc[(mnc, r[0], enb)].append((lat, lon))
        except Exception:
            continue
    out: dict[int, list] = defaultdict(list)
    for (mnc, tech, enb), ps in acc.items():
        out[mnc].append({"src": "ocid", "tech": tech, "enb": enb, "lat": round(sum(p[0] for p in ps) / len(ps), 5),
                         "lon": round(sum(p[1] for p in ps) / len(ps), 5), "points": len(ps), "devs": 0,
                         "conf": "mid", "cells": [], "located": True})
    _ocid = dict(out)
    return _ocid


def near(lat: float, lon: float, r_km: float, mnc: int, limit: int = 80) -> list[dict]:
    r_km = max(1.0, min(50.0, r_km))
    dlat = (r_km + 15) / 111
    dlon = (r_km + 15) / (111 * max(0.2, math.cos(math.radians(lat))))
    with _lock, _db() as db:
        rows = db.execute("""SELECT dev, tech, earfcn, pci, enb, glat, glon, rsrp FROM obs
            WHERE mnc=? AND glat BETWEEN ? AND ? AND glon BETWEEN ? AND ? AND at > ?""",
                          (mnc, lat - dlat, lat + dlat, lon - dlon, lon + dlon, int(time.time()) - 180 * 86400)).fetchall()
    towers = estimate(rows)
    mine = {(t["tech"], t["enb"]) for t in towers if t["enb"]}
    towers += [t for t in _load_ocid().get(mnc, []) if (t["tech"], t["enb"]) not in mine]
    res = []
    for t in towers:
        d = _km(lat, lon, t["lat"], t["lon"])
        if d <= r_km:
            res.append({**t, "km": round(d, 2), "bearing": round(_bearing(lat, lon, t["lat"], t["lon"]))})
    res.sort(key=lambda t: (not t["located"], t["km"]))
    return res[:limit]


def by_enb(mnc: int, tech: str, enb: int) -> dict | None:
    """موقع برج برقمه (eNB) من قراءات الأعضاء ثم ملف OpenCelliD — للراوترات اللي ما تعطي TAC (٢٩ نوفمبر)"""
    with _lock, _db() as db:
        rows = db.execute("""SELECT dev, tech, earfcn, pci, enb, glat, glon, rsrp FROM obs
            WHERE mnc=? AND tech=? AND enb=? AND at > ?""", (mnc, tech, enb, int(time.time()) - 180 * 86400)).fetchall()
    for t in estimate(rows):
        if t["enb"] == enb and t["located"]:
            return {"lat": t["lat"], "lon": t["lon"], "range": int(max(t["spread_km"], 0.5) * 1000),
                    "samples": t["points"], "src": "bandly"}
    for t in _load_ocid().get(mnc, []):
        if t["tech"] == tech and t["enb"] == enb:
            return {"lat": t["lat"], "lon": t["lon"], "range": 0, "samples": t["points"], "src": "ocid"}
    return None


def rate_ok(ip: str, limit: int, window: int = 3600) -> bool:
    now = time.time()
    h = [t for t in _hits.get(ip, []) if now - t < window]
    ok = len(h) < limit
    if ok:
        h.append(now)
    _hits[ip] = h
    return ok


try:
    import asyncio
    from fastapi import APIRouter, Request

    router = APIRouter()

    def _ip(req) -> str:
        return req.headers.get("x-real-ip") or (req.client.host if req.client else "?")

    @router.post("/live-api/app/towerobs")
    async def towerobs(req: Request):
        if not rate_ok("o" + _ip(req), 60):
            return {"ok": False, "error": "rate"}
        try:
            body = await req.json()
        except Exception:
            return {"ok": False}
        n = await asyncio.to_thread(add_obs, body if isinstance(body, dict) else {})
        return {"ok": n > 0, "saved": n}

    @router.get("/live-api/app/towersnear")
    async def towersnear(req: Request, lat: float = 0, lon: float = 0, r: float = 10, mnc: int = 0):
        if not rate_ok("n" + _ip(req), 60):
            return {"error": "rate", "towers": []}
        return {"towers": await asyncio.to_thread(near, lat, lon, r, mnc)}
except ImportError:
    router = None


if __name__ == "__main__" and "--stats" in sys.argv:
    with _db() as db:
        n, devs, cells = db.execute("SELECT COUNT(*), COUNT(DISTINCT dev), COUNT(DISTINCT mnc||tech||earfcn||pci) FROM obs").fetchone()
        enbs = db.execute("SELECT COUNT(DISTINCT mnc||tech||enb) FROM obs WHERE enb IS NOT NULL").fetchone()[0]
    print(f"قراءات: {n} · أجهزة: {devs} · خلايا: {cells} · أبراج بأرقامها: {enbs}")
    print(f"OpenCelliD: {sum(len(v) for v in _load_ocid().values())} برج من {OCID_DIR}")
