#!/usr/bin/env bash
#
# Generate a locally-trusted TLS certificate for development with mkcert.
# Outputs certs/dev-cert.pem and certs/dev-key.pem, which dev.sh and Vite use
# when present. Authentication requires HTTPS, so this is the supported dev
# setup. Install mkcert once (mkcert -install) before running this.
set -euo pipefail

ROOT_DIR="$(cd -P "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if ! command -v mkcert >/dev/null 2>&1; then
  cat >&2 <<'EOF'
[gen-certs] mkcert is required but was not found.

Install it, then re-run:
  Arch:    sudo pacman -S mkcert && mkcert -install
  macOS:   brew install mkcert && mkcert -install
  Debian:  sudo apt install mkcert && mkcert -install
EOF
  exit 1
fi

lan_ip() {
  local ip=""
  ip="$(ip route get 1.1.1.1 2>/dev/null | awk '/src/{for (i = 1; i <= NF; i++) if ($i == "src") {print $(i + 1); exit}}')" || true
  if [[ -z "$ip" ]]; then
    ip="$(hostname -I 2>/dev/null | awk '{print $1}')" || true
  fi
  printf '%s' "$ip"
}

LAN_IP="$(lan_ip)"
HOSTS=(localhost 127.0.0.1 ::1)
if [[ -n "$LAN_IP" ]]; then
  HOSTS+=("$LAN_IP")
fi

mkdir -p certs
mkcert \
  -cert-file certs/dev-cert.pem \
  -key-file certs/dev-key.pem \
  "${HOSTS[@]}"

echo "[gen-certs] Wrote certs/dev-cert.pem and certs/dev-key.pem for: ${HOSTS[*]}"
echo "[gen-certs] Restart ./scripts/dev.sh to use HTTPS."
