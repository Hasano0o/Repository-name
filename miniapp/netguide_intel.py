"""
Bandly Intelligence — أوامر وأزرار لوحة التحليل في @NetGuide1_bot (للمالك بس).
الأرقام والنصوص كلها من الخدمة (live-server/insights.py)؛ هنا العرض والتنقل بس.
يركّبه live-server/intelligence.sh ← /root/netguide/intel.py + سطر intel.register(...) في bot.py
"""
import json
import threading
import urllib.request

from telebot import types

import hub

# الأمر ← (الصفحة، الوصف في قائمة الأوامر)
CMDS = {
    "dashboard": ("home", "لوحة Bandly Intelligence"),
    "growth": ("growth", "النمو ومقارنة الأيام"),
    "pro": ("pro", "التجارب والاشتراكات"),
    "retention": ("retention", "الاحتفاظ بالمستخدمين"),
    "routers": ("routers", "الراوترات والطلبات"),
    "features": ("features", "ترتيب الأدوات"),
    "revenue": ("revenue", "الإيرادات"),
    "alerts": ("alerts", "التنبيهات والمشكلات"),
    "report": ("smart", "التقرير الذكي"),
}


def fetch(p: str, d: int = 7) -> dict:
    url = f"http://127.0.0.1:{hub._port()}/live-api/stats/insights?p={p}&d={d}"
    rq = urllib.request.Request(url, headers={"x-hub-secret": hub._secret()})
    with urllib.request.urlopen(rq, timeout=60) as r:
        return json.load(r)


def markup(rows) -> types.InlineKeyboardMarkup:
    kb = types.InlineKeyboardMarkup()
    for row in rows:
        kb.row(*[types.InlineKeyboardButton(b["t"], callback_data=b["c"]) for b in row])
    return kb


def register(bot, is_owner):
    n0, c0 = len(bot.message_handlers), len(bot.callback_query_handlers)

    @bot.message_handler(commands=list(CMDS))
    def _cmd(msg):
        if not is_owner(msg):
            return
        parts = (msg.text or "").split()
        name = parts[0].lstrip("/").split("@")[0].lower()
        d = int(parts[1]) if len(parts) > 1 and parts[1] in ("7", "30", "90") else 7
        try:
            x = fetch(CMDS.get(name, ("home",))[0], d)
            bot.send_message(msg.chat.id, x["text"], parse_mode="HTML", reply_markup=markup(x["kb"]))
        except Exception as ex:
            bot.send_message(msg.chat.id, f"✗ ما قدرت أجيب اللوحة: {ex}")

    @bot.callback_query_handler(func=lambda c: (c.data or "").startswith("bi:"))
    def _go(call):
        if not is_owner(call):
            bot.answer_callback_query(call.id, "للمالك فقط")
            return
        # نرد على الضغطة أول ← الزر ما يعلّق لو التحليل أخذ ثواني
        try:
            bot.answer_callback_query(call.id)
        except Exception:
            pass
        try:
            _, p, d = call.data.split(":")
            x = fetch(p, int(d))
            bot.edit_message_text(x["text"], call.message.chat.id, call.message.message_id, parse_mode="HTML", reply_markup=markup(x["kb"]))
        except Exception as ex:
            if "not modified" in str(ex):      # ضغط تحديث وما تغيّر شي
                return
            bot.send_message(call.message.chat.id, f"✗ ما قدرت أفتح الصفحة: {ex}")

    # أول القائمة: لو bot.py فيه معالج عام للمالك ما يبلعها
    for lst, n in ((bot.message_handlers, n0), (bot.callback_query_handlers, c0)):
        mine = lst[n:]
        del lst[n:]
        lst[:0] = mine

    threading.Thread(target=_menu, args=(bot,), daemon=True).start()


def _menu(bot):
    """قائمة الأوامر تطلع في محادثة المالك بس — الأعضاء ما يشوفونها"""
    try:
        owner = int(json.load(open(f"{hub.LIVE_DIR}/data/config.json", encoding="utf-8")).get("owner_id") or 0)
        if owner:
            cs = [types.BotCommand("start", "القائمة الرئيسية")] + [types.BotCommand(k, v[1]) for k, v in CMDS.items()] + [types.BotCommand("stats", "تقرير اليوم")]
            bot.set_my_commands(cs, scope=types.BotCommandScopeChat(owner))
    except Exception as ex:
        print("[intel] menu:", ex)
