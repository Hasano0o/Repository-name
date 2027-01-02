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
  python3 ota_publish.py add-store x.aab [y.apk …]      ← فرق لنسخ المتجر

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
import re
import shutil
import subprocess
import sys
import time
import uuid
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

OUT = Path(os.environ.get("BANDLY_OTA_DIR", "/var/www/has-host.com/ota"))
BASE_URL = os.environ.get("BANDLY_OTA_URL", "https://has-host.com/ota")
KEEP = 10  # كم تحديث نخلي للرجوع

# ٢ يناير ٢٠٢٧ — «إرسال الفرق بس»: كل تحديث كان ينزّل الحزمة كاملة (٧ ميقا) والنت الضعيف ما يكمّلها.
# expo-updates 57 يرسل لحاله «A-IM: bsdiff» + «Expo-Current-Update-ID» ← نجهّز patches/<بصمة الجديد>/<معرّف اللي عنده>
# و nginx يرسله بدل الحزمة (قاعدة v4). ما فيه فرق له، أو الفرق ما ركب ← الجوال ياخذ الحزمة كاملة مثل قبل.
BASES = 20          # كم تحديث سابق لكل منصة نجهّز له فرق (غير نسخ المتجر، ذي ثابتة)
STORES = 6          # آخر كم نسخة متجر
PATCH_TARGETS = 3   # فروق كم تحديث تبقى (جوال بدأ التحميل قبل نشر أحدث)
MIN_FREE = 3 << 30  # القرص أقل من ٣ قيقا ← ما نحفظ حزم زيادة
FIRST_SEC = float(os.environ.get("BANDLY_PATCH_FIRST", "150"))  # وقت الفروق قبل النشر (الأحدث ونسخ المتجر أول)
REST_SEC = float(os.environ.get("BANDLY_PATCH_REST", "300"))    # وقت الباقي بعد النشر
HEX64 = re.compile(r"[0-9a-f]{64}")
UUID = re.compile(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}")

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


def asset_of(m: dict) -> str:
    return m.get("launchAsset", {}).get("url", "").rsplit("/", 1)[-1]


def load_bases(out: Path) -> list:
    """[{id, plat, hash, at, store?}] — الحزم اللي ممكن تكون شغالة بجوالات الأعضاء"""
    try:
        b = json.loads((out / "bases.json").read_text())
        return [x for x in b if UUID.fullmatch(x["id"]) and HEX64.fullmatch(x["hash"]) and x["plat"] in ("ios", "android")]
    except Exception:
        return []


def sync_bases(out: Path) -> list:
    """يضيف كل التحديثات المحفوظة للقائمة، ويخلي الأحدث BASES لكل منصة + نسخ المتجر"""
    bases = {(x["id"], x["plat"]): x for x in load_bases(out)}
    for mf in out.glob("*/updates/*/manifest-*.json"):
        try:
            m = json.loads(mf.read_text())
            plat = mf.stem.split("-", 1)[1]
            bases.setdefault((m["id"], plat), {"id": m["id"], "plat": plat, "hash": asset_of(m), "at": m["createdAt"]})
        except Exception:
            continue
    keep = []
    low = shutil.disk_usage(out).free < MIN_FREE
    for plat in ("ios", "android"):
        mine = sorted((x for x in bases.values() if x["plat"] == plat), key=lambda x: x["at"], reverse=True)
        keep += [x for x in mine if x.get("store")][:STORES] + [x for x in mine if not x.get("store")][:KEEP if low else BASES]
    keep = [x for x in keep if (out / "assets" / x["hash"]).is_file()]
    write_json(out / "bases.json", keep)
    return keep


def make_patch(old: Path, new: Path, dst: Path, limit: float) -> bool:
    """فرق bsdiff بين حزمتين — يتجرّب فكه ولازم يطلع نفس الجديد بالضبط قبل ما ينحط"""
    tmp, chk = dst.with_name(dst.name + ".tmp"), dst.with_name(dst.name + ".chk")
    try:
        subprocess.run(["bsdiff", str(old), str(new), str(tmp)], check=True, capture_output=True, timeout=limit)
        subprocess.run(["bspatch", str(old), str(chk), str(tmp)], check=True, capture_output=True, timeout=60)
        gz = new.with_name(new.name + ".gz")
        full = (gz if gz.exists() else new).stat().st_size
        if hashlib.sha256(chk.read_bytes()).hexdigest() != new.name or tmp.stat().st_size > full * 0.8:
            return False
        tmp.chmod(0o644)
        os.replace(tmp, dst)
        return True
    except (subprocess.SubprocessError, OSError):
        return False
    finally:
        tmp.unlink(missing_ok=True)
        chk.unlink(missing_ok=True)


def patch_all(out: Path, mans: dict, bases: list, seconds: float) -> None:
    """يجهّز الفروق الناقصة لين يخلص الوقت. أي فشل هنا ما يوقف النشر — الجوال ياخذ الحزمة كاملة"""
    if not shutil.which("bsdiff") or not shutil.which("bspatch"):
        print("  ⚠ bsdiff مو مركّب — التحديث يوصل كامل بدون فروق")
        return
    end = time.time() + seconds
    jobs = {}  # (الجديد، القديم) ← معرّفات: نفس الحزمة بمعرّفين تنحسب مرة وحدة
    for x in sorted(bases, key=lambda x: (bool(x.get("store")), x["at"]), reverse=True):
        if x["plat"] not in mans:
            continue
        new = asset_of(mans[x["plat"]])
        if x["hash"] != new and not (out / "patches" / new / x["id"]).exists():
            jobs.setdefault((new, x["hash"]), []).append(x["id"])

    def one(job):
        (new, old), ids = job
        left = end - time.time()
        if left < 5:
            return
        d = out / "patches" / new
        d.mkdir(parents=True, exist_ok=True)
        if make_patch(out / "assets" / old, out / "assets" / new, d / ids[0], min(left, 120)):
            for other in ids[1:]:
                (d / other).unlink(missing_ok=True)
                os.link(d / ids[0], d / other)

    with ThreadPoolExecutor(2) as ex:
        list(ex.map(one, jobs.items()))


def patch_report(out: Path, mans: dict, bases: list) -> None:
    for plat, m in mans.items():
        new = asset_of(m)
        want = [x for x in bases if x["plat"] == plat and x["hash"] != new]
        sizes = [f.stat().st_size for x in want if (f := out / "patches" / new / x["id"]).is_file()]
        mb = f" · من {min(sizes) / 1e6:.1f} إلى {max(sizes) / 1e6:.1f} ميقا" if sizes else ""
        print(f"  ✓ الفروق {plat}: {len(sizes)} من {len(want)}{mb}")


def prune_patches(out: Path) -> None:
    """يخلي فروق آخر PATCH_TARGETS تحديثات بس"""
    live = set()
    for h in out.glob("*/history.json"):
        for e in history(h.parent)[-PATCH_TARGETS:]:
            for mf in (h.parent / "updates" / e["dir"]).glob("manifest-*.json"):
                live.add(asset_of(json.loads(mf.read_text())))
    for d in (out / "patches").glob("*"):
        if d.name not in live:
            shutil.rmtree(d, ignore_errors=True)


def safely(f, *a):
    """الفروق إضافة — خطأ فيها ما يوقف النشر"""
    try:
        return f(*a)
    except Exception as e:
        print(f"  ⚠ الفروق: {type(e).__name__}: {e} — التحديث يوصل كامل")
        return None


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
    used |= {x["hash"] for x in load_bases(out)}  # حزم أعضاء لسا عليها — نحتاجها للفروق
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
    bases = safely(sync_bases, out) or []
    safely(patch_all, out, mans, bases, FIRST_SEC)
    activate(d, entry)
    gone = prune(out)
    safely(prune_patches, out)
    ids = ", ".join("%s=%s" % (p, m["id"][:8]) for p, m in mans.items())
    print(f"  ✓ OTA نُشر: {stamp} · {ids} · حُذف {gone} ملف قديم", flush=True)
    safely(patch_all, out, mans, bases, REST_SEC)
    safely(patch_report, out, mans, bases)


def cmd_add_store(a) -> None:
    """يسجّل حزمة نسخة متجر (aab/apk) عشان اللي توّه ثبّتها ياخذ فرق بس. المعرّف والحزمة من داخل الملف نفسه"""
    out = Path(a.out)
    (out / "assets").mkdir(parents=True, exist_ok=True)
    bases = load_bases(out)
    for f in a.files:
        try:
            with zipfile.ZipFile(f) as z:
                names = set(z.namelist())
                root = next((r for r in ("base/assets/", "assets/") if r + "app.manifest" in names), None)
                if root is None:
                    continue
                uid = json.loads(z.read(root + "app.manifest"))["id"].lower()
                if not UUID.fullmatch(uid) or any(x["id"] == uid for x in bases):
                    continue
                cfg = json.loads(z.read(root + "app.config")) if root + "app.config" in names else {}
                data = z.read(root + "index.android.bundle")
        except Exception as e:
            print(f"  ⚠ {Path(f).name}: {type(e).__name__}")
            continue
        hexd = hashlib.sha256(data).hexdigest()
        dst = out / "assets" / hexd
        if not dst.exists():
            tmp = dst.with_suffix(".tmp")
            tmp.write_bytes(data)
            os.replace(tmp, dst)
        bases.append({"id": uid, "plat": "android", "hash": hexd, "store": str(cfg.get("version", "?")),
                      "at": time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime(Path(f).stat().st_mtime))})
        print(f"  ✓ نسخة متجر {cfg.get('version', '?')} ({Path(f).name}) — صار لها فرق")
    write_json(out / "bases.json", bases)


def cmd_rollback(a) -> None:
    out = Path(a.out)
    d = rt_dir(out, a.runtime)
    h = history(d)
    if len(h) < 2:
        raise SystemExit("✗ ما فيه تحديث قبل هذا نرجع له")
    safely(sync_bases, out)  # اللي أخذوا الخربان ينزل لهم الرجوع فرق بس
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
    mans = {p: json.loads(f.read_text()) for p in ("ios", "android") if (f := d / f"manifest-{p}.json").exists()}
    safely(patch_all, out, mans, safely(sync_bases, out) or [], REST_SEC)
    prune(out)
    safely(prune_patches, out)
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
    st = sub.add_parser("add-store")
    st.add_argument("files", nargs="*")
    for name in ("rollback", "status"):
        x = sub.add_parser(name)
        x.add_argument("--runtime", default="1.0.0")
    a = p.parse_args(argv)
    {"publish": cmd_publish, "rollback": cmd_rollback, "status": cmd_status, "add-store": cmd_add_store}[a.cmd](a)


if __name__ == "__main__":
    sys.exit(main())
