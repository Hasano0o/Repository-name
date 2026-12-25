"""اختبار سيرفر التحديثات الخاص — python3 live-server/test_ota_publish.py"""
import base64
import gzip
import hashlib
import json
import sys
import tempfile
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ota_publish as op  # noqa: E402


def fake_dist(root: Path, js: bytes) -> Path:
    d = root / "dist"
    (d / "_expo/static/js/android").mkdir(parents=True)
    (d / "_expo/static/js/ios").mkdir(parents=True)
    (d / "assets").mkdir()
    (d / "_expo/static/js/android/entry-a.hbc").write_bytes(js + b"A")
    (d / "_expo/static/js/ios/entry-i.hbc").write_bytes(js + b"I")
    (d / "assets/abc").write_bytes(b"PNGDATA")
    meta = {"version": 0, "bundler": "metro", "fileMetadata": {
        "android": {"bundle": "_expo/static/js/android/entry-a.hbc", "assets": [{"path": "assets/abc", "ext": "png"}]},
        "ios": {"bundle": "_expo/static/js/ios/entry-i.hbc", "assets": [{"path": "assets/abc", "ext": "png"}]}}}
    (d / "metadata.json").write_text(json.dumps(meta))
    return d


def run():
    with tempfile.TemporaryDirectory() as t:
        t = Path(t)
        out = t / "ota"
        cfg = t / "cfg.json"
        cfg.write_text(json.dumps({"name": "Bandly", "version": "1.1.5"}))
        d1 = fake_dist(t / "1", b"v1")
        op.main(["--out", str(out), "publish", "--dist", str(d1), "--config", str(cfg), "--message", "أول"])
        ma = json.loads((out / "1.0.0/manifest-android.json").read_text())
        mi = json.loads((out / "1.0.0/manifest-ios.json").read_text())
        uuid.UUID(ma["id"])  # لازم UUID
        assert ma["runtimeVersion"] == "1.0.0"
        assert ma["extra"]["expoClient"]["version"] == "1.1.5"
        assert ma["id"] != mi["id"]
        la = ma["launchAsset"]
        data = b"v1A"
        assert la["hash"] == base64.urlsafe_b64encode(hashlib.sha256(data).digest()).decode().rstrip("=")
        assert la["key"] == hashlib.md5(data).hexdigest()
        assert la["contentType"] == "application/javascript" and la["fileExtension"] == ".bundle"
        f = out / "assets" / la["url"].rsplit("/", 1)[1]
        assert f.read_bytes() == data, "الملف باسم بصمته"
        assert ma["assets"][0]["contentType"] == "image/png" and ma["assets"][0]["fileExtension"] == ".png"
        # نشر ثاني بكود ثاني
        d2 = fake_dist(t / "2", b"v2")
        op.main(["--out", str(out), "publish", "--dist", str(d2), "--config", str(cfg), "--message", "ثاني"])
        m2 = json.loads((out / "1.0.0/manifest-android.json").read_text())
        assert m2["id"] != ma["id"]
        assert len(op.history(out / "1.0.0")) == 2
        # الصورة نفسها ما تتكرر، والحزمتين موجودة
        assert len(list((out / "assets").iterdir())) == 5
        # رجوع: المحتوى = الأول بمعرّف جديد وتاريخ أحدث
        op.main(["--out", str(out), "rollback"])
        r = json.loads((out / "1.0.0/manifest-android.json").read_text())
        assert r["launchAsset"]["hash"] == la["hash"]
        assert r["id"] not in (ma["id"], m2["id"])
        assert r["createdAt"] >= m2["createdAt"]
        assert len(op.history(out / "1.0.0")) == 1
        # بعد الرجوع: ملفات الثاني انحذفت
        assert len(list((out / "assets").iterdir())) == 3
        # نسخة مضغوطة للحزمة الكبيرة بس، ومحتواها بعد الفك = الأصل، وتنحذف معه
        big = fake_dist(t / "z", b"bandly " * 5000)
        op.main(["--out", str(out), "publish", "--dist", str(big), "--message", "ضغط"])
        lz = json.loads((out / "1.0.0/manifest-android.json").read_text())["launchAsset"]["url"].rsplit("/", 1)[1]
        gz = out / "assets" / (lz + ".gz")
        assert hashlib.sha256(gzip.decompress(gz.read_bytes())).hexdigest() == lz
        assert gz.stat().st_size < (out / "assets" / lz).stat().st_size
        op.main(["--out", str(out), "rollback"])
        assert not gz.exists() and not (out / "assets" / lz).exists()
        # الحد KEEP
        for i in range(op.KEEP + 2):
            op.main(["--out", str(out), "publish", "--dist", str(fake_dist(t / f"k{i}", f"k{i}".encode())), "--message", str(i)])
        assert len(op.history(out / "1.0.0")) == op.KEEP
        assert len(list((out / "1.0.0/updates").iterdir())) == op.KEEP
        # runtime غريب يرفض
        try:
            op.main(["--out", str(out), "status", "--runtime", "../x"])
        except SystemExit:
            pass
        try:
            op.rt_dir(out, "../etc")
            raise AssertionError("لازم يرفض")
        except SystemExit:
            pass
    print("ok test_ota_publish")


if __name__ == "__main__":
    run()
