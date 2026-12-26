#!/bin/bash
# Serverda root nomidan ishlaydi: yangi kodni qo'yadi va qayta ishga tushiradi. Ishlamasa, eskisiga qaytaradi.
set -euo pipefail
cd /opt/ideaton
rm -rf new && mkdir -p new data/fayllar && tar -xzf /tmp/ideaton.tgz -C new && rm /tmp/ideaton.tgz
(cd new && npm ci --omit=dev --no-audit --no-fund --silent)
chown -R root:root new && chown -R ideaton:ideaton data && chmod 750 data
install -m 644 new/ops/ideaton.service /etc/systemd/system/ideaton.service
install -m 755 new/ops/zaxira.sh /etc/cron.daily/ideaton-zaxira
. <(grep '^PUBLIC_URL=' /etc/ideaton.env)
sed "s|{\$DOMEN}|${PUBLIC_URL#https://}|" new/ops/Caddyfile > /etc/caddy/Caddyfile
systemctl daemon-reload; systemctl enable -q ideaton; systemctl reload caddy
rm -rf old; [ -d app ] && mv app old; mv new app
systemctl restart ideaton
for i in $(seq 1 25); do curl -fs -o /dev/null http://127.0.0.1:3200/ && ok=1 && break; sleep 1; done
if [ -z "${ok:-}" ]; then
  journalctl -u ideaton -n 25 --no-pager
  if [ -d old ]; then rm -rf app; mv old app; systemctl restart ideaton; echo "XATO: eski nusxaga qaytarildi"; fi
  exit 1
fi
sleep 3; journalctl -u ideaton -n 5 --no-pager -o cat
