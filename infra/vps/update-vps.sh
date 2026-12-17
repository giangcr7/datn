#!/usr/bin/env bash
# ==============================================================================
# DiplomaChain — Zero-Data-Loss Fast Update Script on Ubuntu VPS
# Pulls latest Git commits, applies new Prisma migrations, rebuilds API/Web,
# restarts systemd services, and verifies HTTP 200 health.
# Usage: bash infra/vps/update-vps.sh
# ==============================================================================
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
cd "${PROJECT_ROOT}"

SUDO=""
if [[ "${EUID}" -ne 0 ]]; then
  SUDO="sudo"
fi

echo ">>> [1/5] Cap nhat ma nguon moi nhat tu GitHub..."
git pull --ff-only

echo ">>> [2/5] Dong bo thu vien va Prisma Migration (khong reset du lieu)..."
npm ci
npm run db:generate -w api
npm run db:migrate -w api

echo ">>> [3/5] Bien dich ban Production moi cho API va Web..."
npm run build -w api
${SUDO} systemctl stop diplomachain-web.service || true
npm run build -w @diploma-chain/web

echo ">>> [4/5] Khoi dong lai dich vu API va Web..."
if grep -q '^FABRIC_ENABLED=true' apps/api/.env 2>/dev/null; then
  docker start ca_org1 ca_org2 ca_orderer orderer.example.com peer0.org1.example.com peer0.org2.example.com >/dev/null 2>&1 || true
fi
${SUDO} systemctl restart diplomachain-api.service
${SUDO} systemctl restart diplomachain-web.service

echo ">>> [5/5] Xac nhan he thong san sang (HTTP 200)..."
for i in {1..30}; do
  API_CODE="$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3001/api/health || true)"
  WEB_CODE="$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3000 || true)"
  if [[ "${API_CODE}" == "200" && "${WEB_CODE}" == "200" ]]; then
    echo "CAP NHAT THANH CONG! (API=200, WEB=200)"
    exit 0
  fi
  sleep 2
done

echo "LOI: Dich vu chua san sang sau khi cap nhat (API=${API_CODE:-ERR}, WEB=${WEB_CODE:-ERR})."
echo "Kiem tra log: sudo journalctl -u diplomachain-api -u diplomachain-web -n 50 --no-pager"
exit 1
