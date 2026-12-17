#!/usr/bin/env bash
# ==============================================================================
# DiplomaChain — Ubuntu 22.04 / 24.04 LTS VPS Infrastructure Bootstrap
# Installs: Swap (if RAM < 6GB), Docker Engine + Compose v2, Node.js 24 LTS,
#           OpenSSL, Caddy (auto-HTTPS reverse proxy), and UFW Firewall.
# Usage:    sudo bash infra/vps/bootstrap-ubuntu.sh
# ==============================================================================
set -Eeuo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "Vui long chay bang quyen root hoac sudo: sudo bash infra/vps/bootstrap-ubuntu.sh"
  exit 1
fi

TARGET_USER="${SUDO_USER:-$(logname 2>/dev/null || echo root)}"
echo ">>> [1/6] Cap nhat goi he thong co ban (Ubuntu/Debian)..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y ca-certificates curl gnupg lsb-release git jq openssl ufw apt-transport-https debian-keyring debian-archive-keyring

echo ">>> [2/6] Kiem tra RAM va tao Swap 4GB neu VPS duoi 6GB RAM..."
TOTAL_MEM_MB="$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)"
if [[ "${TOTAL_MEM_MB}" -lt 6000 ]] && ! swapon --show | grep -q '/swapfile'; then
  echo "RAM hien tai ${TOTAL_MEM_MB}MB (< 6000MB) -> Dang tao /swapfile 4GB..."
  fallocate -l 4G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=4096
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  if ! grep -q '^/swapfile ' /etc/fstab; then
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
  fi
fi

echo ">>> [3/6] Cai dat Docker Engine & Docker Compose Plugin..."
if ! command -v docker >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  . /etc/os-release
  curl -fsSL "https://download.docker.com/linux/${ID}/gpg" | gpg --dearmor -o /etc/apt/keyrings/docker.gpg --yes
  chmod a+r /etc/apt/keyrings/docker.gpg
  echo \
    "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/${ID} ${VERSION_CODENAME} stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -y
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable --now docker
if [[ "${TARGET_USER}" != "root" ]] && id "${TARGET_USER}" >/dev/null 2>&1; then
  usermod -aG docker "${TARGET_USER}" || true
fi

echo ">>> [4/6] Cai dat Node.js 24 LTS..."
NEED_NODE=1
if command -v node >/dev/null 2>&1; then
  NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
  if [[ "${NODE_MAJOR}" -ge 22 ]]; then
    NEED_NODE=0
  fi
fi
if [[ "${NEED_NODE}" -eq 1 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi

echo ">>> [5/6] Cai dat Caddy (Reverse Proxy & Auto HTTPS Let's Encrypt)..."
if ! command -v caddy >/dev/null 2>&1; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg --yes
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi
systemctl enable --now caddy

echo ">>> [6/6] Cau hinh tuong lua UFW (chi mo SSH 22, HTTP 80, HTTPS 443)..."
ufw allow OpenSSH >/dev/null 2>&1 || ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable

echo "=================================================================="
echo "HOAN TAT CAI DAT HA TANG VPS!"
echo " - Docker  : $(docker --version)"
echo " - Compose : $(docker compose version)"
echo " - Node.js : $(node -v) / npm $(npm -v)"
echo " - Caddy   : $(caddy version)"
echo "Buoc tiep theo: chay lenh deploy he thong DiplomaChain:"
echo "   bash infra/vps/deploy-vps.sh --domain <TEN_MIEN_HOAC_IP_VPS>"
echo "=================================================================="
