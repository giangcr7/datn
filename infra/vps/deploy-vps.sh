#!/usr/bin/env bash
# ==============================================================================
# DiplomaChain — Turnkey Deployment Script for Ubuntu Linux VPS
# Supports both:
#   - Domain name (Auto-HTTPS via Caddy Let's Encrypt): --domain vanbangtlu.io.vn
#   - Raw VPS IPv4 address (HTTP port 80):              --domain 103.xxx.xxx.xxx
# Usage:
#   bash infra/vps/deploy-vps.sh --domain <DOMAIN_OR_IP> [--admin-email admin@tlu.edu.vn] [--officer-email daotao@tlu.edu.vn] [--no-fabric]
# ==============================================================================
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
cd "${PROJECT_ROOT}"

DOMAIN_OR_IP=""
ADMIN_EMAIL="admin@tlu.edu.vn"
OFFICER_EMAIL="daotao.hcm@tlu.edu.vn"
ENABLE_FABRIC="true"
FABRIC_VERSION="2.5.12"
CA_VERSION="1.5.15"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --domain)
      DOMAIN_OR_IP="${2:-}"
      shift 2
      ;;
    --admin-email)
      ADMIN_EMAIL="${2:-}"
      shift 2
      ;;
    --officer-email)
      OFFICER_EMAIL="${2:-}"
      shift 2
      ;;
    --no-fabric)
      ENABLE_FABRIC="false"
      shift
      ;;
    *)
      echo "Tham so khong hop le: $1"
      echo "Cach dung: bash infra/vps/deploy-vps.sh --domain <TEN_MIEN_HOAC_IP_VPS> [--admin-email ...] [--officer-email ...] [--no-fabric]"
      exit 1
      ;;
  esac
done

if [[ -z "${DOMAIN_OR_IP}" ]]; then
  DOMAIN_OR_IP="$(curl -4 -fsSL --max-time 5 https://ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}')"
  if [[ -z "${DOMAIN_OR_IP}" ]]; then
    echo "Khong tu nhan dien duoc IP/Domain. Hay truyen --domain <TEN_MIEN_HOAC_IP_VPS>."
    exit 1
  fi
  echo ">>> Tu dong su dung IP cong khai cua VPS: ${DOMAIN_OR_IP}"
fi

# Detect raw IPv4 vs Domain name
if [[ "${DOMAIN_OR_IP}" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  IS_IP=1
  PUBLIC_ORIGIN="http://${DOMAIN_OR_IP}"
  CADDY_SITE_ADDR="http://${DOMAIN_OR_IP}, http://:80"
else
  IS_IP=0
  PUBLIC_ORIGIN="https://${DOMAIN_OR_IP}"
  CADDY_SITE_ADDR="${DOMAIN_OR_IP}"
fi

RUN_USER="$(id -un)"
RUN_GROUP="$(id -gn)"
SUDO=""
if [[ "${EUID}" -ne 0 ]]; then
  SUDO="sudo"
fi

rand_hex() {
  openssl rand -hex "$1"
}

rand_password() {
  # Meets >=12 chars with upper, lower, digit, and symbol without URL/env-breaking chars
  echo "Tlu@$(openssl rand -hex 8)9A!"
}

upsert_env() {
  local file="$1"
  local key="$2"
  local val="$3"
  if grep -qE "^${key}=" "$file" 2>/dev/null; then
    sed -i "s|^${key}=.*|${key}=${val}|" "$file"
  else
    echo "${key}=${val}" >> "$file"
  fi
}

echo ">>> [1/9] Khoi tao khoa chu bao ve vi Blockchain (/etc/vanbangtlu/master.key)..."
${SUDO} mkdir -p /etc/vanbangtlu
MASTER_KEY_FILE="/etc/vanbangtlu/master.key"
if ! ${SUDO} test -f "${MASTER_KEY_FILE}"; then
  rand_hex 32 | ${SUDO} tee "${MASTER_KEY_FILE}" >/dev/null
fi
${SUDO} chown "${RUN_USER}:${RUN_GROUP}" "${MASTER_KEY_FILE}"
${SUDO} chmod 600 "${MASTER_KEY_FILE}"
export DIPLOMACHAIN_MASTER_KEY_FILE="${MASTER_KEY_FILE}"

echo ">>> [2/9] Tao va chuan hoa cac tep bien moi truong (.env*)..."
mkdir -p .data/documents .data/logs .data/signing wallet
chmod 700 .data wallet

if [[ ! -f .env.infrastructure ]]; then
  PG_ADMIN_PASS="$(rand_hex 24)"
  PG_MIGRATOR_PASS="$(rand_hex 24)"
  PG_APP_PASS="$(rand_hex 24)"
  cat > .env.infrastructure <<EOF
POSTGRES_PORT=5432
POSTGRES_ADMIN_PASSWORD=${PG_ADMIN_PASS}
POSTGRES_PASSWORD=${PG_MIGRATOR_PASS}
APP_DB_PASSWORD=${PG_APP_PASS}
EOF
  chmod 600 .env.infrastructure
fi

# shellcheck disable=SC1091
source .env.infrastructure

if [[ ! -f apps/api/.env.database ]]; then
  cat > apps/api/.env.database <<EOF
DIRECT_DATABASE_URL=postgresql://diplomachain_migrator:${POSTGRES_PASSWORD}@127.0.0.1:${POSTGRES_PORT:-5432}/diplomachain
EOF
  chmod 600 apps/api/.env.database
fi

CREDS_FILE="/etc/vanbangtlu/bootstrap-credentials.txt"
if [[ ! -f apps/api/.env ]]; then
  ADMIN_BOOT_PASS="$(rand_password)"
  OFFICER_BOOT_PASS="$(rand_password)"
  JWT_SEC="$(rand_hex 32)"
  cp apps/api/.env.example apps/api/.env
  sed -i '/^[A-Z0-9_]\+=$/d' apps/api/.env
  chmod 600 apps/api/.env
  upsert_env apps/api/.env "NODE_ENV" "development"
  upsert_env apps/api/.env "PORT" "3001"
  upsert_env apps/api/.env "HOST" "127.0.0.1"
  upsert_env apps/api/.env "DIPLOMACHAIN_MASTER_KEY_FILE" "${MASTER_KEY_FILE}"
  upsert_env apps/api/.env "DATABASE_URL" "postgresql://diplomachain_app:${APP_DB_PASSWORD}@127.0.0.1:${POSTGRES_PORT:-5432}/diplomachain"
  upsert_env apps/api/.env "JWT_SECRET" "${JWT_SEC}"
  upsert_env apps/api/.env "BOOTSTRAP_ADMIN_EMAIL" "${ADMIN_EMAIL}"
  upsert_env apps/api/.env "BOOTSTRAP_ADMIN_PASSWORD" "${ADMIN_BOOT_PASS}"
  upsert_env apps/api/.env "BOOTSTRAP_ORG2_EMAIL" "${OFFICER_EMAIL}"
  upsert_env apps/api/.env "BOOTSTRAP_ORG2_PASSWORD" "${OFFICER_BOOT_PASS}"

  ${SUDO} tee "${CREDS_FILE}" >/dev/null <<EOF
=== DIPLOMACHAIN INITIAL BOOTSTRAP CREDENTIALS ===
Generated at : $(date -u +"%Y-%m-%dT%H:%M:%SZ")
Public URL   : ${PUBLIC_ORIGIN}

1) Quan tri he thong (ADMIN):
   - Portal   : ${PUBLIC_ORIGIN}/login/admin
   - Email    : ${ADMIN_EMAIL}
   - Password : ${ADMIN_BOOT_PASS}

2) Can bo Nha truong (UNIVERSITY - Duyet & Ky phat hanh):
   - Portal   : ${PUBLIC_ORIGIN}/login/university
   - Email    : ${OFFICER_EMAIL}
   - Password : ${OFFICER_BOOT_PASS}

(He thong se yeu cau doi mat khau ngay lan dang nhap dau tien)
EOF
  ${SUDO} chown "${RUN_USER}:${RUN_GROUP}" "${CREDS_FILE}"
  ${SUDO} chmod 600 "${CREDS_FILE}"
fi

# Keep origin, loopback bind, and reverse-proxy trust synced on every deploy
upsert_env apps/api/.env "HOST" "127.0.0.1"
upsert_env apps/api/.env "DIPLOMACHAIN_MASTER_KEY_FILE" "${MASTER_KEY_FILE}"
upsert_env apps/api/.env "WEB_URL" "${PUBLIC_ORIGIN}"
upsert_env apps/api/.env "TRUSTED_PROXY_CIDRS" "127.0.0.1/32,::1/128"
upsert_env apps/api/.env "FABRIC_NETWORK_BASE" "${PROJECT_ROOT}"
upsert_env apps/api/.env "FABRIC_CHANNEL" "diploma"
upsert_env apps/api/.env "FABRIC_CHAINCODE" "educert"

if [[ ! -f apps/web/.env.local ]]; then
  cp apps/web/.env.example apps/web/.env.local
  chmod 600 apps/web/.env.local
  upsert_env apps/web/.env.local "NEXTAUTH_SECRET" "$(rand_hex 32)"
fi
upsert_env apps/web/.env.local "API_URL" "http://127.0.0.1:3001/api"
upsert_env apps/web/.env.local "NEXT_PUBLIC_API_URL" "${PUBLIC_ORIGIN}/api"
upsert_env apps/web/.env.local "NEXTAUTH_URL" "${PUBLIC_ORIGIN}"
upsert_env apps/web/.env.local "FORWARD_CLIENT_IP" "true"

echo ">>> [3/9] Khoi dong PostgreSQL 18 (Docker Compose)..."
docker compose --env-file .env.infrastructure -f compose.database.yaml up -d --wait

echo ">>> [4/9] Cai dat thu vien npm, chay Prisma Migrate, Seed va Build API..."
npm ci
npm run db:generate -w api
npm run db:migrate -w api
npm run db:seed -w api
npm run build -w api

echo ">>> [5/9] Cau hinh chu ky so PAdES B-T (Demo PKI TSA/OCSP/CRL hoac Chung thu that)..."
CURRENT_SIGN_MODE="$(grep -E '^PDF_SIGNING_MODE=' apps/api/.env | cut -d'=' -f2- || echo 'disabled')"
if [[ "${CURRENT_SIGN_MODE}" != "certificate" ]]; then
  node scripts/setup-pdf-pki.mjs --configure-env
fi

if [[ "${ENABLE_FABRIC}" == "true" ]]; then
  echo ">>> [6/9] Khoi dong Hyperledger Fabric 2.5, Chaincode educert va Vi ma hoa ABAC..."
  mkdir -p blockchain-network/organizations/fabric-ca/org1 \
           blockchain-network/organizations/fabric-ca/org2 \
           blockchain-network/organizations/fabric-ca/ordererOrg
  for tpl in ccp-generate.sh ccp-template.json ccp-template.yaml; do
    if [[ ! -f "blockchain-network/organizations/${tpl}" ]]; then
      cp "infra/vps/fabric-templates/${tpl}" "blockchain-network/organizations/${tpl}"
    fi
  done
  chmod +x blockchain-network/organizations/ccp-generate.sh
  if [[ ! -f "blockchain-network/organizations/fabric-ca/registerEnroll.sh" ]]; then
    cp "infra/vps/fabric-templates/registerEnroll.sh" "blockchain-network/organizations/fabric-ca/registerEnroll.sh"
  fi
  chmod +x blockchain-network/organizations/fabric-ca/registerEnroll.sh blockchain-network/network.sh blockchain-network/scripts/*.sh

  # Download Linux Fabric binaries + Docker images if ./bin/peer is absent or non-Linux
  if [[ ! -x "${PROJECT_ROOT}/bin/peer" ]]; then
    echo ">>> Tai Hyperledger Fabric ${FABRIC_VERSION} & CA ${CA_VERSION} binaries cho Linux..."
    (
      cd "${PROJECT_ROOT}"
      curl -fsSL https://raw.githubusercontent.com/hyperledger/fabric/main/scripts/install-fabric.sh -o /tmp/install-fabric.sh
      chmod +x /tmp/install-fabric.sh
      /tmp/install-fabric.sh --fabric-version "${FABRIC_VERSION}" --ca-version "${CA_VERSION}" binary docker
      rm -f /tmp/install-fabric.sh
    )
  fi
  export PATH="${PROJECT_ROOT}/bin:${PATH}"

  npm run build --workspace ./chaincode

  if docker inspect peer0.org1.example.com >/dev/null 2>&1; then
    echo ">>> Phat hien mang Fabric da ton tai -> Khoi dong lai container hien co (bao toan so cai)..."
    docker start ca_org1 ca_org2 ca_orderer orderer.example.com peer0.org1.example.com peer0.org2.example.com >/dev/null 2>&1 || true
  else
    echo ">>> Khoi tao mang Hyperledger Fabric moi (kênh diploma + Fabric CA)..."
    (
      cd "${PROJECT_ROOT}/blockchain-network"
      ./network.sh up createChannel -ca -c diploma
    )
  fi

  # Deploy chaincode educert if not yet committed on channel diploma
  CC_READY=0
  if (
    cd "${PROJECT_ROOT}/blockchain-network"
    export FABRIC_CFG_PATH="${PROJECT_ROOT}/config"
    export CORE_PEER_TLS_ENABLED=true
    export CORE_PEER_LOCALMSPID="Org1MSP"
    export CORE_PEER_TLS_ROOTCERT_FILE="${PROJECT_ROOT}/blockchain-network/organizations/peerOrganizations/org1.example.com/peers/peer0.org1.example.com/tls/ca.crt"
    export CORE_PEER_MSPCONFIGPATH="${PROJECT_ROOT}/blockchain-network/organizations/peerOrganizations/org1.example.com/users/Admin@org1.example.com/msp"
    export CORE_PEER_ADDRESS="localhost:7051"
    peer lifecycle chaincode querycommitted --channelID diploma --name educert >/dev/null 2>&1
  ); then
    CC_READY=1
  fi

  if [[ "${CC_READY}" -eq 0 ]]; then
    echo ">>> Trien khai Smart Contract educert len kenh diploma..."
    (
      cd "${PROJECT_ROOT}/blockchain-network"
      if [[ -f "../chaincode/Dockerfile" && -x "./scripts/deployCCAAS.sh" ]]; then
        ./scripts/deployCCAAS.sh diploma educert ../chaincode true 1.0 1
      else
        ./network.sh deployCC -c diploma -ccn educert -ccp ../chaincode -ccl typescript
      fi
    )
  else
    echo ">>> Smart Contract educert da duoc commit tren kenh diploma."
  fi

  node infra/vps/enroll-fabric-vps.mjs
else
  echo ">>> [6/9] Bo qua khoi dong Hyperledger Fabric (--no-fabric)."
  upsert_env apps/api/.env "FABRIC_ENABLED" "false"
fi

echo ">>> [7/9] Build ung dung Next.js Web Production..."
npm run build -w @diploma-chain/web

echo ">>> [8/9] Dang ky va khoi dong cac dich vu systemd + Caddy Reverse Proxy..."
NODE_BIN="$(command -v node)"
NPM_BIN="$(command -v npm)"

SIGN_MODE_FINAL="$(grep -E '^PDF_SIGNING_MODE=' apps/api/.env | cut -d'=' -f2- || echo 'disabled')"
if [[ "${SIGN_MODE_FINAL}" == "demo" ]]; then
  ${SUDO} tee /etc/systemd/system/vanbangtlu-pki.service >/dev/null <<EOF
[Unit]
Description=VanBangTLU Local PKI (RFC3161 TSA / OCSP / CRL)
After=network.target

[Service]
Type=simple
User=${RUN_USER}
Group=${RUN_GROUP}
WorkingDirectory=${PROJECT_ROOT}
ExecStart=${NODE_BIN} ${PROJECT_ROOT}/scripts/setup-pdf-pki.mjs --serve
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF
  ${SUDO} systemctl daemon-reload
  ${SUDO} systemctl enable --now vanbangtlu-pki.service
fi

${SUDO} tee /etc/systemd/system/vanbangtlu-api.service >/dev/null <<EOF
[Unit]
Description=VanBangTLU NestJS Backend API
After=network.target docker.service
Wants=docker.service

[Service]
Type=simple
User=${RUN_USER}
Group=${RUN_GROUP}
WorkingDirectory=${PROJECT_ROOT}/apps/api
Environment=DIPLOMACHAIN_MASTER_KEY_FILE=${MASTER_KEY_FILE}
ExecStart=${NODE_BIN} ${PROJECT_ROOT}/apps/api/dist/main.js
Restart=always
RestartSec=5
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
EOF

${SUDO} tee /etc/systemd/system/vanbangtlu-web.service >/dev/null <<EOF
[Unit]
Description=VanBangTLU Next.js Frontend Web
After=network.target vanbangtlu-api.service
Wants=vanbangtlu-api.service

[Service]
Type=simple
User=${RUN_USER}
Group=${RUN_GROUP}
WorkingDirectory=${PROJECT_ROOT}
Environment=NODE_ENV=production
ExecStart=${NPM_BIN} run start -w @diploma-chain/web -- --hostname 127.0.0.1 --port 3000
Restart=always
RestartSec=5
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
EOF

${SUDO} systemctl daemon-reload
${SUDO} systemctl enable vanbangtlu-api.service vanbangtlu-web.service
${SUDO} systemctl restart vanbangtlu-api.service
${SUDO} systemctl restart vanbangtlu-web.service

if command -v caddy >/dev/null 2>&1; then
  ${SUDO} tee /etc/caddy/Caddyfile >/dev/null <<EOF
${CADDY_SITE_ADDR} {
    encode zstd gzip
    request_body {
        max_size 15MB
    }
    header {
        X-Content-Type-Options "nosniff"
        X-Frame-Options "SAMEORIGIN"
        Referrer-Policy "strict-origin-when-cross-origin"
        -Server
    }
    handle /api/* {
        reverse_proxy 127.0.0.1:3001
    }
    handle {
        reverse_proxy 127.0.0.1:3000
    }
}
EOF
  ${SUDO} systemctl reload caddy || ${SUDO} systemctl restart caddy
fi

echo ">>> [9/9] Kiem tra trang thai HTTP 200 cua API va Web..."
for i in {1..30}; do
  API_CODE="$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3001/api/health || true)"
  WEB_CODE="$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3000 || true)"
  if [[ "${API_CODE}" == "200" && "${WEB_CODE}" == "200" ]]; then
    break
  fi
  sleep 2
done

if [[ "${API_CODE:-}" != "200" || "${WEB_CODE:-}" != "200" ]]; then
  echo "CANH BAO: Dich vu chua tra HTTP 200 (API=${API_CODE:-ERR}, WEB=${WEB_CODE:-ERR})."
  echo "Xem log chi tiet:"
  echo "  sudo journalctl -u vanbangtlu-api -n 50 --no-pager"
  echo "  sudo journalctl -u vanbangtlu-web -n 50 --no-pager"
  exit 1
fi

echo "=================================================================="
echo "VANBANGTLU DA SAN SANG TREN VPS!"
echo " - Dia chi truy cap : ${PUBLIC_ORIGIN}"
if [[ "${IS_IP}" -eq 1 ]]; then
  echo " - Luu y HTTPS      : Ban dang chay qua IP (${DOMAIN_OR_IP}) o che do HTTP."
  echo "                      Khi tro ten mien ve IP nay, chi can chay lai:"
  echo "                      bash infra/vps/deploy-vps.sh --domain vanbangtlu.io.vn"
  echo "                      Caddy se tu dong cap chung chi SSL HTTPS mien phi!"
fi
echo " - Thong tin tai khoan khoi tao luu tai: ${CREDS_FILE}"
echo "   (Xem bang lenh: sudo cat ${CREDS_FILE})"
echo "=================================================================="
