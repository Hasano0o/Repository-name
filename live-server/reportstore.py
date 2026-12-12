"""حفظ تقارير الدعم في data/reports (٢٩ نوفمبر ٢٠٢٦).

المشكلة: كود صفحات هواوي (`page-<اسم>` من pageChunkProbe) يوصل من كل عضو — نفس الملف مرات كثيرة
(٢٥٠ تقرير بساعتين)، وكنا نخلي آخر ٣٠٠ تقرير بس ← تقارير الدخول و«مو مدعوم؟» تنمسح خلال ساعات.
- `page-*`: اسم الملف = بصمة المحتوى (sha256 أول ١٢) ← نفس الكود = نفس الملف (ما يتكرر)، ونعدّ التكرار في `.pagecount.json`.
- التنظيف: صفحات `page-*` لها حدها (٤٠٠)، وباقي التقارير لها حدها (٣٠٠) — ما يزاحم بعض.
"""
from __future__ import annotations

import hashlib
import json
import time
from pathlib import Path

KEEP_OTHER = 300
KEEP_PAGES = 400
# ١٢ ديسمبر: تقارير آلية كثيرة (widget-ios ok · ota-*) غرّقت الـ٣٠٠ ومسحت تشخيص عضو من أمس ← حدّها لحالها
NOISY = ("bandly-widget-", "bandly-ota-")
KEEP_NOISY = 60


def _body(text: str) -> str:
    """كود الصفحة بدون رأس التقرير (السبب/driver يختلفون بين الأعضاء والكود نفسه)."""
    i = text.find("\n\n")
    return text[i + 2:] if i >= 0 else text


def report_name(feat: str, text: str, now: float | None = None) -> str:
    feat = feat or "report"
    if feat.startswith("page-"):
        h = hashlib.sha256(_body(text).encode("utf-8", "replace")).hexdigest()[:12]
        return f"bandly-{feat}-{h}.txt"
    return f"bandly-{feat}-{time.strftime('%m%d-%H%M%S', time.localtime(now))}.txt"


def save_report(rd: Path, feat: str, cap: str, text: str, now: float | None = None) -> tuple[str, bool]:
    """يرجّع (اسم الملف، مكرر؟). المكرر ما ينكتب من جديد."""
    rd.mkdir(parents=True, exist_ok=True)
    name = report_name(feat, text, now)
    p = rd / name
    dup = feat.startswith("page-") and p.exists()
    if dup:
        cnt = rd / ".pagecount.json"
        try:
            c = json.loads(cnt.read_text(encoding="utf-8")) if cnt.exists() else {}
        except Exception:
            c = {}
        c[name] = int(c.get(name, 1)) + 1
        cnt.write_text(json.dumps(c, ensure_ascii=False), encoding="utf-8")
    else:
        p.write_text(f"{cap}\n\n{text}", encoding="utf-8")
    prune(rd)
    return name, dup


def prune(rd: Path) -> None:
    files = sorted(rd.glob("*.txt"), key=lambda x: x.stat().st_mtime)
    pages = [f for f in files if f.name.startswith("bandly-page-")]
    noisy = [f for f in files if f.name.startswith(NOISY)]
    other = [f for f in files if not f.name.startswith(("bandly-page-",) + NOISY)]
    for f in pages[:-KEEP_PAGES] + noisy[:-KEEP_NOISY] + other[:-KEEP_OTHER]:
        try:
            f.unlink()
        except Exception:
            pass
