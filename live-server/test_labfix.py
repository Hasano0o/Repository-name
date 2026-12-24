"""اختبارات labfix: python3 live-server/test_labfix.py"""
import tempfile, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import labfix

tmp = pathlib.Path(tempfile.mkdtemp())
labfix.LF = tmp / "labfix"
labfix.STORE = labfix.LF / "variants.json"

labfix.record("zte", "MC801A", "speed", "comma")
labfix.record("zte", "MC801A", "speed", "comma")
labfix.record("zte", "MU5001", "speed", "semi")
assert labfix.best("zte", "MC801A") == {"speed": "comma"}, labfix.best("zte", "MC801A")
assert labfix.best("zte", "MU5001") == {"speed": "semi"}
# موديل جديد ياخذ الأكثر على الدرايفر كله
assert labfix.best("zte", "U60") == {"speed": "comma"}
assert labfix.best("huawei-lte", "x") == {}
# بوابة الصيغ: التسميم (صيغة مو معروفة) ما ينحفظ، والشرعي ينحفظ
try:
    from fastapi.testclient import TestClient
    from fastapi import FastAPI
    labfix.LF.mkdir(parents=True, exist_ok=True)
    cl = TestClient((lambda a: (a.include_router(labfix.router), a)[1])(FastAPI()))
    assert cl.post("/live-api/app/labfix", json={"driver": "testdrv", "model": "Z9", "lab": "speed", "variant": "evil"}).status_code == 200
    assert labfix.best("testdrv", "Z9") == {}, "تسميم انحفظ!"
    assert cl.post("/live-api/app/labfix", json={"driver": "testdrv", "model": "Z9", "lab": "speed", "variant": "comma"}).status_code == 200
    assert labfix.best("testdrv", "Z9") == {"speed": "comma"}, "الشرعي ما انحفظ"
    print("labfix gate OK (endpoint)")
except ImportError:
    assert "comma" in labfix.VALID_VARIANTS and "evil" not in labfix.VALID_VARIANTS
    print("labfix gate OK (set only)")
(labfix.LF / "off").touch()
assert labfix.best("zte", "MC801A") == {}
print("labfix OK")
