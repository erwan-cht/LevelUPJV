#!/usr/bin/env bash
# Installation (ou mise à jour) de l'hébergement des sites de SAE, à lancer en root sur le serveur des sites :
#   scp -r hosting root@138.201.250.158:/root/levelup-hosting-src && ssh root@138.201.250.158 bash /root/levelup-hosting-src/install.sh
# Rien n'est réinstallé si c'est déjà là. Le secret est créé une seule fois et affiché à la fin.
set -euo pipefail
SRC=$(cd "$(dirname "$0")" && pwd)

command -v docker >/dev/null || { apt-get update -q && apt-get install -yq docker.io; }
command -v nginx >/dev/null || { apt-get update -q && apt-get install -yq nginx; }
command -v iptables >/dev/null || apt-get install -yq iptables
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -yq nodejs
fi

# Images partagées par tous les sites (téléchargées une fois).
docker pull -q php:8.4-cli-alpine
docker pull -q node:24-alpine

# Code de l'agent.
mkdir -p /opt/levelup-hosting /srv/sae-hosting
cp "$SRC"/agent/agent.mjs "$SRC"/agent/siteLogic.mjs /opt/levelup-hosting/

# Secret partagé avec la plateforme (HOSTING_SECRET des deux côtés).
if [ ! -f /etc/levelup-hosting.env ]; then
  SECRET=$(head -c 32 /dev/urandom | base64 | tr -d '/+=' | head -c 40)
  cat > /etc/levelup-hosting.env <<CONF
HOSTING_SECRET=$SECRET
HOSTING_ROOT=/srv/sae-hosting
AGENT_PORT=3100
IDLE_MINUTES=15
CONF
  chmod 600 /etc/levelup-hosting.env
fi

cp "$SRC"/levelup-hosting.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now levelup-hosting
systemctl restart levelup-hosting

cp "$SRC"/nginx/sae-sites.conf /etc/nginx/sites-available/sae-sites
ln -sf /etc/nginx/sites-available/sae-sites /etc/nginx/sites-enabled/sae-sites
nginx -t && systemctl reload nginx

sleep 2
curl -fsS http://127.0.0.1:3100/_agent/health && echo
echo "Hébergement prêt. À mettre dans back/.env de la plateforme LevelUPJV :"
echo "  HOSTING_AGENT_URL=http://$(hostname -I | awk '{print $1}')/_agent"
echo "  HOSTING_PUBLIC_URL=http://$(hostname -I | awk '{print $1}')"
grep HOSTING_SECRET /etc/levelup-hosting.env | sed 's/^/  /'
