"""
بوت دعم Bandly بالخاص (طلب حسن ٥ ديسمبر): يفهم كلام العضو وصوره (Claude)، يعرف المدعوم وغير المدعوم،
يدوّر ملفات راوتر العضو على الرسيفر، ويحوّل للمبرمج طلب فيه ملخص ومسارات الملفات — والعضو يوصله تأكيد.
بدون مكتبات (urllib بس). الإعداد: /root/bandly-support/secrets/{bot_token,anthropic_key,model}.
التشغيل: systemd bandly-support (support-bot/install.sh).
"""
from __future__ import annotations

import base64
import json
import os
import threading
import time
import traceback
import urllib.request
from pathlib import Path

import core

SECRETS = core.BASE / "secrets"
UPLOADS = core.DATA / "uploads"
LOG = core.DATA / "bot.log"
OK_EXT = {".zip", ".html", ".htm", ".txt", ".har", ".json", ".js", ".xml", ".png", ".jpg", ".jpeg", ".log"}


def secret(name: str, default: str = "") -> str:
    p = SECRETS / name
    return p.read_text().strip() if p.exists() else os.environ.get(name.upper(), default)


TOKEN = secret("bot_token")
API_KEY = secret("anthropic_key")
MODEL = secret("model", "claude-sonnet-5-5")
OWNER = core.owner_id()
KB = core.knowledge()


def log(*a):
    try:
        LOG.parent.mkdir(parents=True, exist_ok=True)
        with LOG.open("a", encoding="utf-8") as f:
            f.write(time.strftime("%m-%d %H:%M:%S ") + " ".join(str(x) for x in a) + "\n")
    except Exception:
        pass


def tg(method: str, data: dict | None = None, timeout: int = 40) -> dict:
    req = urllib.request.Request(f"https://api.telegram.org/bot{TOKEN}/{method}",
                                 data=json.dumps(data or {}).encode(), headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read())
    except Exception as e:
        log("tg", method, e)
        return {"ok": False}


def tg_file(file_id: str, limit: int = 20_000_000) -> bytes | None:
    j = tg("getFile", {"file_id": file_id})
    p = (j.get("result") or {}).get("file_path")
    if not p or (j["result"].get("file_size") or 0) > limit:
        return None
    try:
        with urllib.request.urlopen(f"https://api.telegram.org/file/bot{TOKEN}/{p}", timeout=60) as r:
            return r.read()
    except Exception as e:
        log("file", e)
        return None


def claude(messages: list[dict]) -> dict:
    # التعليمات والمعرفة ثابتة ← تنحفظ بالكاش (قراءتها ٥٪ من السعر) — أغلب تكلفة كل رسالة كانت فيها
    body = {"model": MODEL, "max_tokens": 1200, "tools": core.TOOLS, "messages": messages,
            "system": [{"type": "text", "text": core.SYSTEM + KB, "cache_control": {"type": "ephemeral"}}]}
    req = urllib.request.Request("https://api.anthropic.com/v1/messages", data=json.dumps(body).encode(),
                                 headers={"x-api-key": API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read())


def send(chat: int, text: str, **kw) -> dict:
    return tg("sendMessage", {"chat_id": chat, "text": text[:4000], "disable_web_page_preview": True, **kw})


WELCOME = (
    "هلا فيك 👋 أنا مساعد Bandly.\n\n"
    "اكتب لي مشكلتك أو أرسل صورة الشاشة (من التطبيق أو صفحة الراوتر) وأساعدك على طول.\n"
    "• أعرف الرواترات المدعومة وغير المدعومة\n"
    "• لو المشكلة تحتاج المبرمج أرسل له طلبك مع ملفات راوترك ويوصلك تأكيد\n\n"
    "/new محادثة جديدة"
)
KB_BTNS = {"inline_keyboard": [[{"text": "📲 حمّل Bandly", "url": "https://bandly.store"}, {"text": "👥 قروب الدعم", "url": "https://t.me/BandlyHelp"}]]}

locks: dict[int, threading.Lock] = {}


def forward_photos(c, uid: int):
    for (mid,) in c.execute("select path from uploads where uid=? and kind='photo' and at>? order by at desc limit 5", (uid, time.time() - 86400)).fetchall():
        tg("copyMessage", {"chat_id": OWNER, "from_chat_id": uid, "message_id": int(mid)})


def handle(msg: dict):
    chat = msg["chat"]
    if chat.get("type") != "private":
        return
    uid = chat["id"]
    user = msg.get("from") or {}
    text = (msg.get("text") or msg.get("caption") or "").strip()
    is_owner = OWNER and uid == OWNER
    c = core.db()

    if text in ("/start", "/help") or text.startswith("/start "):
        send(uid, WELCOME, reply_markup=KB_BTNS)
        return
    if text == "/new":
        core.reset(c, uid)
        send(uid, "تمام، بدينا من جديد — وش المشكلة؟")
        return
    # أوامر المبرمج
    if is_owner and text.startswith("/reply "):
        parts = text.split(" ", 2)
        if len(parts) == 3 and parts[1].lstrip("-").isdigit():
            r = send(int(parts[1]), "💬 رد المبرمج:\n" + parts[2])
            send(uid, "✓ انرسل" if r.get("ok") else "ما انرسل (العضو حاظر البوت؟)")
        else:
            send(uid, "الصيغة: /reply رقم_العضو النص")
        return
    if is_owner and text == "/stats":
        d = time.time() - 86400
        users = c.execute("select count(distinct uid) from msgs where at>?", (d,)).fetchone()[0]
        tk = c.execute("select count(*) from tickets where at>?", (d,)).fetchone()[0]
        send(uid, f"آخر ٢٤ ساعة: {users} عضو · {tk} طلب")
        return

    photo = msg.get("photo")
    doc = msg.get("document")
    why = core.allow(c, uid, bool(photo), bool(is_owner))
    if why:
        send(uid, why)
        return

    content: list[dict] = []
    note = ""
    if photo:
        data = tg_file(photo[-1]["file_id"], 5_000_000)
        c.execute("insert into uploads values(?,?,?,?)", (uid, time.time(), str(msg["message_id"]), "photo"))
        c.commit()
        if data:
            content.append({"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": base64.b64encode(data).decode()}})
        note = "[أرسل صورة]"
    if doc:
        name = os.path.basename(doc.get("file_name") or "file")
        if Path(name).suffix.lower() in OK_EXT:
            data = tg_file(doc["file_id"])
            if data:
                d = UPLOADS / str(uid)
                d.mkdir(parents=True, exist_ok=True)
                p = d / f"{time.strftime('%m%d-%H%M%S')}_{name}"
                p.write_bytes(data)
                c.execute("insert into uploads values(?,?,?,?)", (uid, time.time(), str(p), "file"))
                c.commit()
                note = f"[أرسل ملف: {name} — انحفظ على السيرفر]"
                if Path(name).suffix.lower() in (".png", ".jpg", ".jpeg") and len(data) < 5_000_000:
                    mt = "image/png" if name.lower().endswith(".png") else "image/jpeg"
                    content.append({"type": "image", "source": {"type": "base64", "media_type": mt, "data": base64.b64encode(data).decode()}})
            else:
                note = f"[حاول يرسل ملف {name} — كبير أكثر من ٢٠ ميقا]"
        else:
            note = f"[أرسل ملف {name} — نوعه مو مدعوم]"
    if not text and not content and not note:
        return
    stored = (note + " " + text).strip()
    content.append({"type": "text", "text": stored or "(بدون كلام)"})

    tg("sendChatAction", {"chat_id": uid, "action": "typing"})
    msgs = core.history(c, uid)
    if msgs and msgs[-1]["role"] == "user":  # رد سابق ما انحفظ — ندمج
        prev = msgs[-1]["content"]
        msgs[-1]["content"] = (prev if isinstance(prev, list) else [{"type": "text", "text": prev}]) + content
    else:
        msgs.append({"role": "user", "content": content})
    core.add_msg(c, uid, "user", stored)
    reply = ""
    try:
        for _ in range(6):
            r = claude(msgs)
            blocks = r.get("content") or []
            uses = [b for b in blocks if b.get("type") == "tool_use"]
            reply = "\n".join(b.get("text", "") for b in blocks if b.get("type") == "text").strip()
            if not uses:
                break
            msgs.append({"role": "assistant", "content": blocks})
            results = []
            for u in uses:
                out, esc = core.run_tool(c, uid, u["name"], u.get("input") or {}, KB)
                if esc and OWNER:
                    send(OWNER, core.owner_text(esc, {**user, "id": uid}), parse_mode="HTML")
                    forward_photos(c, uid)
                    log("ticket", esc["id"], uid, esc.get("model"))
                results.append({"type": "tool_result", "tool_use_id": u["id"], "content": out})
            msgs.append({"role": "user", "content": results})
    except Exception as e:
        log("claude", e, traceback.format_exc()[-600:])
        reply = "صار عندي خلل مؤقت 🙏 جرّب بعد شوي، أو اسأل في قروب الدعم t.me/BandlyHelp"
    if not reply:
        reply = "وصلت رسالتك 👍"
    core.add_msg(c, uid, "assistant", reply)
    send(uid, reply)


def worker(msg: dict):
    uid = msg.get("chat", {}).get("id", 0)
    lk = locks.setdefault(uid, threading.Lock())
    with lk:
        try:
            handle(msg)
        except Exception as e:
            log("handle", e, traceback.format_exc()[-800:])


def main():
    if not TOKEN or not API_KEY:
        raise SystemExit("ناقص bot_token أو anthropic_key في " + str(SECRETS))
    log("start", MODEL, "owner", OWNER)
    off = 0
    while True:
        j = tg("getUpdates", {"offset": off, "timeout": 30, "allowed_updates": ["message"]}, timeout=45)
        if not j.get("ok"):
            time.sleep(5)
            continue
        for u in j.get("result", []):
            off = u["update_id"] + 1
            if "message" in u:
                threading.Thread(target=worker, args=(u["message"],), daemon=True).start()


if __name__ == "__main__":
    main()
