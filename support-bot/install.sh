#!/bin/bash
# بوت دعم Bandly بالخاص — التركيب/التحديث على الرسيفر:
#   bash /root/router-manager/mobile/support-bot/install.sh            ← يركّب أو يحدّث (يسأل عن التوكن والمفتاح أول مرة بس)
#   bash …/install.sh --status   · --logs   · --uninstall
# بدون مكتبات (python3 النظامي — كله stdlib). الأسرار في /root/bandly-support/secrets (ما تنرفع للمستودع).
set -e
SRC=$(cd "$(dirname "$0")" && pwd)
H=/root/bandly-support
SVC=bandly-support
case "$1" in
  --status) systemctl is-active $SVC || true; tail -n 8 $H/data/bot.log 2>/dev/null; exit 0 ;;
  --logs) tail -n 40 $H/data/bot.log 2>/dev/null; journalctl -u $SVC -n 15 --no-pager; exit 0 ;;
  --uninstall) systemctl disable --now $SVC 2>/dev/null || true; rm -f /etc/systemd/system/$SVC.service; systemctl daemon-reload
               echo "✓ البوت وقف (الملفات والطلبات باقية في $H)"; exit 0 ;;
esac
mkdir -p $H/secrets $H/data; chmod 700 $H/secrets
cp "$SRC/bot.py" "$SRC/core.py" "$SRC/knowledge.md" $H/
if [ ! -s $H/secrets/bot_token ]; then read -rp "توكن البوت من BotFather: " v; echo "$v" > $H/secrets/bot_token; fi
if [ ! -s $H/secrets/anthropic_key ]; then read -rp "مفتاح Anthropic API (sk-ant-…): " v; echo "$v" > $H/secrets/anthropic_key; fi
chmod 600 $H/secrets/*
OWN=$(cd $H && python3 -c 'import core; print(core.owner_id())')
if [ "$OWN" = "0" ]; then read -rp "رقمك في تليجرام (owner id): " v; echo "$v" > $H/secrets/owner_id; fi
cat > /etc/systemd/system/$SVC.service <<UNIT
[Unit]
Description=Bandly support bot (private chat, Claude)
After=network-online.target
[Service]
WorkingDirectory=$H
Environment=BANDLY_SUPPORT_HOME=$H
ExecStart=/usr/bin/python3 $H/bot.py
Restart=always
RestartSec=15
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable $SVC >/dev/null 2>&1
systemctl restart $SVC
sleep 4
if systemctl is-active --quiet $SVC; then echo "✓ بوت الدعم شغال"; tail -n 2 $H/data/bot.log 2>/dev/null; else echo "✗ ما اشتغل:"; journalctl -u $SVC -n 15 --no-pager; fi
