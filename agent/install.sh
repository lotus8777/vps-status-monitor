#!/usr/bin/env bash
set -euo pipefail

SERVER=""
TOKEN=""
NODE_ID=""
ALIAS=""
INTERVAL="2"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --server) SERVER="$2"; shift 2 ;;
    --token) TOKEN="$2"; shift 2 ;;
    --id) NODE_ID="$2"; shift 2 ;;
    --alias) ALIAS="$2"; shift 2 ;;
    --interval) INTERVAL="$2"; shift 2 ;;
    *) echo "Unknown argument: $1" >&2; exit 1 ;;
  esac
done

if [[ -z "$SERVER" || -z "$TOKEN" ]]; then
  echo "Usage: install.sh --server <URL> --token <TOKEN> [--id <ID>] [--alias <ALIAS>] [--interval 2]" >&2
  exit 1
fi

NODE_ID="${NODE_ID:-$(hostname)}"
ALIAS="${ALIAS:-$NODE_ID}"
BASE_URL="${SERVER%/}"

if ! command -v python3 >/dev/null 2>&1; then
  echo "python3 is required to run vps-pulse-agent." >&2
  exit 1
fi

INSTALL_DIR="/opt/vps-pulse-agent"
mkdir -p "$INSTALL_DIR"
curl -fsSL "${BASE_URL}/agent/agent.py" -o "${INSTALL_DIR}/agent.py"
chmod +x "${INSTALL_DIR}/agent.py"

cat > /etc/systemd/system/vps-pulse-agent.service <<EOF
[Unit]
Description=VPS Pulse Telemetry Agent
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
ExecStart=/usr/bin/python3 ${INSTALL_DIR}/agent.py --server ${BASE_URL} --token ${TOKEN} --id ${NODE_ID} --alias ${ALIAS} --interval ${INTERVAL}
Restart=always
RestartSec=3
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now vps-pulse-agent
systemctl status --no-pager vps-pulse-agent | head -n 12
