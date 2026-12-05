"""
إعلان «مساعد Bandly» في قروب الدعم — ينزل من بوت @NetGuide1_bot (طلب حسن ٥ ديسمبر)، بدون ما نلمس كود NetGuide:
السكربت ياخذ توكن NetGuide من bandly-live (data/bot_token) ويرسل عن طريقه، ومعرّف البوت الجديد من getMe بتوكنه.

  python3 /root/router-manager/mobile/support-bot/promo.py            ← ينشر الحين ويثبّت (يشيل تثبيت إعلانه القديم)
  python3 …/promo.py --install   ← كل ثلاثاء وجمعة ٨:٣٠ م (cron) + نشر الحين
  python3 …/promo.py --uninstall ← يوقف الجدولة · --dry يطبع الرسالة بس
"""
from __future__ import annotations

import json
import subprocess
import sys
import urllib.request
from pathlib import Path

NG_TOKEN = Path("/root/bandly-live/data/bot_token")
SUP_TOKEN = Path("/root/bandly-support/secrets/bot_token")
GROUP_CFG = Path("/root/netguide/help_group.json")
STATE = Path("/root/bandly-support/data/promo.json")
DEFAULT_GROUP = -1003985239175  # @BandlyHelp
CRON_TAG = "# bandly-support-promo"


def api(token: str, method: str, data: dict | None = None) -> dict:
    req = urllib.request.Request(f"https://api.telegram.org/bot{token}/{method}", data=json.dumps(data or {}).encode(),
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read())
    except Exception as e:
        return {"ok": False, "description": str(e)}


def group_id() -> int:
    try:
        return int(json.loads(GROUP_CFG.read_text()).get("group") or DEFAULT_GROUP)
    except Exception:
        return DEFAULT_GROUP


def message(username: str) -> tuple[str, dict]:
    text = (
        "🛠 <b>جديد: مساعد Bandly بالخاص</b>\n\n"
        "عندك مشكلة في راوترك أو التطبيق؟ كلّم المساعد بالخاص 👇\n"
        "• اكتب مشكلتك أو <b>أرسل صورة الشاشة</b> ويشرح لك الأرقام ويعطيك الحل على طول\n"
        "• يعرف الرواترات المدعومة وغير المدعومة\n"
        "• لو تحتاج المبرمج، يوصل له طلبك مع ملفات راوترك ويجيك رقم الطلب\n\n"
        "<i>متاح ٢٤ ساعة 🤝</i>"
    )
    kb = {"inline_keyboard": [[{"text": "💬 كلّم مساعد Bandly", "url": f"https://t.me/{username}?start=group", "style": "primary"}]]}
    return text, kb


def load_state() -> dict:
    try:
        return json.loads(STATE.read_text())
    except Exception:
        return {}


def post(dry: bool = False) -> int:
    ng = NG_TOKEN.read_text().strip() if NG_TOKEN.exists() else ""
    sup = SUP_TOKEN.read_text().strip() if SUP_TOKEN.exists() else ""
    if not ng or not sup:
        print("✗ ناقص توكن NetGuide أو توكن بوت الدعم"); return 1
    me = api(sup, "getMe")
    username = (me.get("result") or {}).get("username")
    if not username:
        print("✗ ما قدرت أعرف معرّف بوت الدعم:", me.get("description")); return 1
    text, kb = message(username)
    if dry:
        print(text, "\n", kb); return 0
    gid = group_id()
    st = load_state()
    r = api(ng, "sendMessage", {"chat_id": gid, "text": text, "parse_mode": "HTML", "reply_markup": kb, "disable_web_page_preview": True})
    if not r.get("ok"):
        print("✗ ما انرسل:", r.get("description")); return 1
    mid = r["result"]["message_id"]
    old = st.get("msg")
    if old:  # الإعلان القديم: نشيل تثبيته ونحذفه — بطاقة التحميل المثبتة ما نلمسها
        api(ng, "unpinChatMessage", {"chat_id": gid, "message_id": old})
        api(ng, "deleteMessage", {"chat_id": gid, "message_id": old})
    pin = api(ng, "pinChatMessage", {"chat_id": gid, "message_id": mid, "disable_notification": True})
    STATE.parent.mkdir(parents=True, exist_ok=True)
    STATE.write_text(json.dumps({"msg": mid, "group": gid}))
    print(f"✓ نزل الإعلان في القروب (@{username})" + ("" if pin.get("ok") else f" — ما تثبّت: {pin.get('description')}"))
    return 0


def cron(install: bool) -> None:
    cur = subprocess.run(["crontab", "-l"], capture_output=True, text=True).stdout
    lines = [l for l in cur.splitlines() if CRON_TAG not in l]
    if install:
        lines.append(f"30 20 * * 2,5 /usr/bin/python3 {Path(__file__).resolve()} >/dev/null 2>&1 {CRON_TAG}")
    subprocess.run(["crontab", "-"], input="\n".join(lines) + "\n", text=True, check=True)
    print("✓ الجدولة: كل ثلاثاء وجمعة ٨:٣٠ م" if install else "✓ وقفت الجدولة")


if __name__ == "__main__":
    a = sys.argv[1:]
    if "--uninstall" in a:
        cron(False); sys.exit(0)
    if "--install" in a:
        cron(True)
    sys.exit(post(dry="--dry" in a))
