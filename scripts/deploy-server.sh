#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/opt/vps-status-monitor"
SERVICE_NAME="vps-pulse-server"

if [[ $EUID -ne 0 ]]; then
  echo "Please run as root." >&2
  exit 1
fi

if [[ ! -d "${APP_DIR}/frontend/dist" ]]; then
  echo "Build frontend first: cd frontend && npm install && npm run build" >&2
  exit 1
fi

mkdir -p "${APP_DIR}/data"

if [[ ! -f "${APP_DIR}/.env" ]]; then
  AGENT_TOKEN=$(python3 -c "import secrets; print(secrets.token_hex(24))")
  ADMIN_PASSWORD=$(python3 -c "import secrets; print(secrets.token_urlsafe(12))")
  cat > "${APP_DIR}/.env" <<EOF
HOST=127.0.0.1
PORT=3080
DATA_DIR=${APP_DIR}/data
STATIC_DIR=${APP_DIR}/frontend/dist
AGENT_TOKEN=${AGENT_TOKEN}
ADMIN_PASSWORD=${ADMIN_PASSWORD}
SITE_TITLE=VPS Pulse
SITE_SUBTITLE=Orbital Fleet Telemetry
EOF
  chmod 600 "${APP_DIR}/.env"
  echo "Generated ${APP_DIR}/.env"
fi

cat > "/etc/systemd/system/${SERVICE_NAME}.service" <<EOF
[Unit]
Description=VPS Pulse Telemetry Master Server
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=${APP_DIR}
EnvironmentFile=${APP_DIR}/.env
ExecStart=/usr/bin/python3 -m server.app
Restart=always
RestartSec=3
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now "${SERVICE_NAME}"
systemctl status --no-pager "${SERVICE_NAME}" | head -n 12
