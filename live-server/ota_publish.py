#!/usr/bin/env python3
"""
سيرفر التحديثات الخاص — بدل Expo (قرار حسن ١١ ديسمبر، بناء ١٢ ديسمبر — نسخة 1.1.5).

ليش: خطة Expo المجانية وقفت عند ١٠٠٠ جهاز بالشهر (429)، والاشتراك ١٩$ ويزيد مع الأعضاء.
الحل: ملفات ثابتة على الرسيفر يخدمها nginx (بدون خدمة بايثون تطيح) بصيغة «Expo Updates protocol v1»:

  GET /ota/manifest   ← nginx يختار  /var/www/has-host.com/ota/<runtime>/manifest-<ios|android>.json
                         حسب الترويسات expo-runtime-version و expo-platform (ota-install.sh يركّب القاعدة)
  GET /ota/assets/<sha256-hex>   ← الحزمة والصور (اسم الملف = بصمته، ما يتغيّر أبداً)

الأوامر:
  python3 ota_publish.py publish --dist /tmp/x --config cfg.json --runtime 1.0.0 --message "…"
  python3 ota_publish.py rollback [--runtime 1.0.0]     ← يرجّع التحديث اللي قبل
  python3 ota_publish.py status   [--runtime 1.0.0]

--dist = ناتج «npx expo export --platform android --platform ios» (فيه metadata.json)
--config = «npx expo config --type public --json» (ينحط في extra.expoClient — Constants.expoConfig)
"""
import argparse
import base64
import gzip
import hashlib
import json
import mimetypes
import os
import shutil
import sys
import time
import uuid
from pathlib import Path

OUT = Path(os.environ.get("BANDLY_OTA_DIR", "/var/www/has-host.com/ota"))
BASE_URL = os.environ.get("BANDLY_OTA_URL", "https://has-host.com/ota")
KEEP = 10  # كم تحديث نخلي للرجوع

TYPES = {"hbc": "application/javascript", "bundle": "application/javascript", "js": "application/javascript",
         "png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "gif": "image/gif", "webp": "image/webp",
         "ttf": "font/ttf", "otf": "font/otf", "json": "application/json", "mp3": "audio/mpeg", "wav": "audio/wav",
         "m4a": "audio/mp4", "mp4": "video/mp4", "svg": "image/svg+xml"}


def b64url(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).decode().rstrip("=")


def ctype(ext: str) -> str:
    ext = ext.lower().lstrip(".")
    return TYPES.get(ext) or mimetypes.types_map.get("." + ext) or "application/octet-stream"


def put_gz(f: Path) -> None:
    """نسخة مضغوطة جنب الملف (<بصمة>.gz) — nginx gzip_static يرسلها. الحزمة ١٤ ميقا ← ٦ (٢٥ ديسمبر: التحميل يفشل على النت الضعيف).
    البصمة بالمانيفست للملف الأصلي — الجوال يفك الضغط قبل ما يحسبها. الصور والخطوط المضغوطة أصلاً ما تستفيد ← بدون نسخة."""
    gz = f.with_name(f.name + ".gz")
    if gz.exists() or f.stat().st_size < 1024:
        return
    data = f.read_bytes()
    z = gzip.compress(data, 9, mtime=0)
    if len(z) > len(data) * 0.9:
        return
    tmp = f.with_name(f.name + ".gz.tmp")
    tmp.write_bytes(z)
    os.replace(tmp, gz)


def put_asset(src: Path, ext: str, out: Path) -> dict:
    """ينسخ الملف باسم بصمته (sha256 hex) ويرجّع وصفه للمانيفست — نفس الملف بين تحديثين ما يتكرر"""
    data = src.read_bytes()
    sha = hashlib.sha256(data)
    hexd = sha.hexdigest()
    dst = out / "assets" / hexd
    if not dst.exists():
        dst.parent.mkdir(parents=True, exist_ok=True)
        tmp = dst.with_suffix(".tmp")
        tmp.write_bytes(data)
        os.replace(tmp, dst)
    put_gz(dst)
    return {
        "hash": b64url(sha.digest()),
        "key": hashlib.md5(data).hexdigest(),
        "contentType": ctype(ext),
        "fileExtension": "." + ext.lstrip("."),
        "url": f"{BASE_URL}/assets/{hexd}",
    }


def build(dist: Path, cfg: dict, runtime: str, message: str, out: Path) -> dict:
    meta = json.loads((dist / "metadata.json").read_text())
    fm = meta.get("fileMetadata") or {}
    if not fm:
        raise SystemExit("✗ metadata.json بدون fileMetadata — تأكد إنه ناتج expo export")
    created = time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime())
    manifests = {}
    for plat, info in fm.items():
        if plat not in ("ios", "android"):
            continue
        bundle = dist / info["bundle"]
        launch = put_asset(bundle, "bundle", out)
        launch["contentType"] = "application/javascript"
        assets = [put_asset(dist / a["path"], a.get("ext") or "bin", out) for a in info.get("assets", [])]
        # المعرّف لازم UUID — من بصمة الحزمة + الصور + وقت النشر (نفس الكود مرتين = تحديثين مختلفين عن قصد)
        seed = launch["hash"] + "".join(a["hash"] for a in assets) + created + plat
        uid = str(uuid.UUID(hashlib.sha256(seed.encode()).hexdigest()[:32]))
        manifests[plat] = {
            "id": uid,
            "createdAt": created,
            "runtimeVersion": runtime,
            "launchAsset": launch,
            "assets": assets,
            "metadata": {"message": message[:200]},
            "extra": {"expoClient": cfg},
        }
    if not manifests:
        raise SystemExit("✗ ما فيه ios ولا android في metadata.json")
    return manifests


def rt_dir(out: Path, runtime: str) -> Path:
    if not runtime.replace(".", "").isdigit():
        raise SystemExit("✗ runtime لازم أرقام ونقاط (مثل 1.0.0)")
    d = out / runtime
    d.mkdir(parents=True, exist_ok=True)
    return d


def history(d: Path) -> list:
    f = d / "history.json"
    try:
        return json.loads(f.read_text())
    except Exception:
        return []


def write_json(path: Path, obj) -> None:
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")))
    os.replace(tmp, path)  # ذري: الجوال ما يقرا ملف نص مكتوب


def activate(d: Path, entry: dict) -> None:
    for plat in ("ios", "android"):
        src = d / "updates" / entry["dir"] / f"manifest-{plat}.json"
        if src.exists():
            write_json(d / f"manifest-{plat}.json", json.loads(src.read_text()))


def prune(out: Path) -> int:
    """يحذف ملفات assets اللي ما يستخدمها أي تحديث محفوظ"""
    used = set()
    for mf in out.glob("*/updates/*/manifest-*.json"):
        try:
            m = json.loads(mf.read_text())
        except Exception:
            continue
        for a in [m.get("launchAsset", {})] + m.get("assets", []):
            u = a.get("url", "")
            used.add(u.rsplit("/", 1)[-1])
    n = 0
    adir = out / "assets"
    if adir.exists():
        for f in adir.iterdir():
            if f.name.split(".")[0] not in used and not f.name.endswith(".tmp"):
                f.unlink()
                n += not f.name.endswith(".gz")
    return n


def cmd_publish(a) -> None:
    out = Path(a.out)
    d = rt_dir(out, a.runtime)
    cfg = json.loads(Path(a.config).read_text()) if a.config else {}
    mans = build(Path(a.dist), cfg, a.runtime, a.message, out)
    stamp = time.strftime("%m%d-%H%M%S") + "-" + uuid.uuid4().hex[:4]
    udir = d / "updates" / stamp
    udir.mkdir(parents=True, exist_ok=True)
    for plat, m in mans.items():
        write_json(udir / f"manifest-{plat}.json", m)
    h = history(d)
    entry = {"dir": stamp, "at": int(time.time()), "message": a.message[:200], "ids": {p: m["id"] for p, m in mans.items()}}
    h.append(entry)
    for old in h[:-KEEP]:
        shutil.rmtree(d / "updates" / old["dir"], ignore_errors=True)
    h = h[-KEEP:]
    write_json(d / "history.json", h)
    activate(d, entry)
    gone = prune(out)
    ids = ", ".join("%s=%s" % (p, m["id"][:8]) for p, m in mans.items())
    print(f"  ✓ OTA نُشر: {stamp} · {ids} · حُذف {gone} ملف قديم")


def cmd_rollback(a) -> None:
    d = rt_dir(Path(a.out), a.runtime)
    h = history(d)
    if len(h) < 2:
        raise SystemExit("✗ ما فيه تحديث قبل هذا نرجع له")
    cur = h.pop()
    shutil.rmtree(d / "updates" / cur["dir"], ignore_errors=True)
    prev = h[-1]
    # نعيد نشر اللي قبل بمعرّف جديد — الجوالات اللي أخذت الخربان تنزل اللي قبله (ما ترجع لحالها لمعرّف قديم)
    for plat in ("ios", "android"):
        f = d / "updates" / prev["dir"] / f"manifest-{plat}.json"
        if f.exists():
            m = json.loads(f.read_text())
            m["createdAt"] = time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime())
            m["id"] = str(uuid.uuid4())
            write_json(f, m)
            prev.setdefault("ids", {})[plat] = m["id"]
    write_json(d / "history.json", h)
    activate(d, prev)
    prune(Path(a.out))
    print(f"  ✓ رجعنا لـ {prev['dir']} ({prev.get('message', '')[:60]}) — شلنا {cur['dir']}")


def cmd_status(a) -> None:
    d = Path(a.out) / a.runtime
    h = history(d)
    if not h:
        print("  ما فيه تحديثات منشورة على سيرفرنا للحين")
        return
    for e in h[-5:]:
        print(f"  {e['dir']}  {time.strftime('%m-%d %H:%M', time.localtime(e['at']))}  {e.get('message', '')[:60]}")
    for plat in ("ios", "android"):
        f = d / f"manifest-{plat}.json"
        print(f"  الحالي {plat}: {json.loads(f.read_text())['id'] if f.exists() else '—'}")


def main(argv=None) -> None:
    p = argparse.ArgumentParser(description="Bandly OTA")
    p.add_argument("--out", default=str(OUT))
    sub = p.add_subparsers(dest="cmd", required=True)
    pb = sub.add_parser("publish")
    pb.add_argument("--dist", required=True)
    pb.add_argument("--config", default="")
    pb.add_argument("--runtime", default="1.0.0")
    pb.add_argument("--message", default="")
    for name in ("rollback", "status"):
        x = sub.add_parser(name)
        x.add_argument("--runtime", default="1.0.0")
    a = p.parse_args(argv)
    {"publish": cmd_publish, "rollback": cmd_rollback, "status": cmd_status}[a.cmd](a)


if __name__ == "__main__":
    sys.exit(main())
