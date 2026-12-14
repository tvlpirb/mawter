#!/usr/bin/env bash
#
# Bring up the OdoJournal local stack: migrations, API, and web dev server.
# Userspace only — no root or system services. Ctrl-C stops everything.
set -euo pipefail

ROOT_DIR="$(cd -P "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

# --- Environment -----------------------------------------------------------
if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
elif [[ -f .env.example ]]; then
  echo "[dev] No .env found; using defaults from .env.example." >&2
  set -a
  # shellcheck disable=SC1091
  source .env.example
  set +a
else
  echo "[dev] Missing .env: copy .env.example to .env first." >&2
  exit 1
fi

API_HOST="${API_HOST:-0.0.0.0}"
API_PORT="${API_PORT:-8000}"
FRONTEND_PORT="${FRONTEND_PORT:-5173}"
export DATABASE_URL="${DATABASE_URL:-sqlite:///var/dev.db}"

# --- Local-network access --------------------------------------------------
# Detect the address other devices on this LAN use to reach this machine, so
# the script can print a phone-friendly URL and allow that origin in CORS.
lan_ip() {
  local ip=""
  ip="$(ip route get 1.1.1.1 2>/dev/null | awk '/src/{for (i = 1; i <= NF; i++) if ($i == "src") {print $(i + 1); exit}}')" || true
  if [[ -z "$ip" ]]; then
    ip="$(hostname -I 2>/dev/null | awk '{print $1}')" || true
  fi
  printf '%s' "$ip"
}
LAN_IP="$(lan_ip)"

# --- TLS -------------------------------------------------------------------
# Authentication requires a secure context, so serve HTTPS when certificates
# from ./scripts/gen-certs.sh are present. Both the API and the web app use TLS
# to avoid mixed-content failures.
CERT_FILE="$ROOT_DIR/certs/dev-cert.pem"
KEY_FILE="$ROOT_DIR/certs/dev-key.pem"
TLS=0
if [[ -f "$CERT_FILE" && -f "$KEY_FILE" ]]; then
  TLS=1
fi
SCHEME="$([[ "$TLS" == "1" ]] && echo https || echo http)"

# Allow the web app's own origin. With TLS that is the https origin, which the
# http default in .env does not cover.
if [[ "$TLS" == "1" ]]; then
  for LOCAL_ORIGIN in \
    "https://localhost:${FRONTEND_PORT}" \
    "https://127.0.0.1:${FRONTEND_PORT}"; do
    case ",${CORS_ORIGINS}," in
      *",${LOCAL_ORIGIN},"*) ;;
      *) CORS_ORIGINS="${CORS_ORIGINS:+${CORS_ORIGINS},}${LOCAL_ORIGIN}" ;;
    esac
  done
fi

# When the API is bound to all interfaces, also allow the frontend served from
# the LAN address (a phone or tablet) to call it.
if [[ "$API_HOST" == "0.0.0.0" && -n "$LAN_IP" ]]; then
  LAN_ORIGIN="${SCHEME}://${LAN_IP}:${FRONTEND_PORT}"
  case ",${CORS_ORIGINS}," in
    *",${LAN_ORIGIN},"*) ;;
    *) CORS_ORIGINS="${CORS_ORIGINS:+${CORS_ORIGINS},}${LAN_ORIGIN}" ;;
  esac

  # A phone browser cannot reach this machine's "localhost", so point the web
  # app at the API via the LAN address instead. The desktop reaches the same
  # address fine, so this one setting serves both.
  VITE_API_BASE_URL="${SCHEME}://${LAN_IP}:${API_PORT}"
fi
# Vite proxies /api and /health to the API, so the browser only talks to the
# dev server's own origin. That avoids CORS and cross-origin certificate trust
# problems (an empty base URL makes requests relative).
VITE_API_BASE_URL="/"
export CORS_ORIGINS
export VITE_API_BASE_URL

# --- Prerequisites ---------------------------------------------------------
for cmd in uv npm; do
  command -v "$cmd" >/dev/null 2>&1 || {
    echo "[dev] '$cmd' is required but was not found on PATH." >&2
    exit 1
  }
done

if [[ ! -x backend/.venv/bin/uvicorn ]]; then
  echo "[dev] Backend dependencies missing: run 'cd backend && uv sync'." >&2
  exit 1
fi
if [[ ! -x frontend/node_modules/.bin/vite ]]; then
  echo "[dev] Frontend dependencies missing: run 'cd frontend && npm install'." >&2
  exit 1
fi

mkdir -p backend/var

# --- Port checks -----------------------------------------------------------
port_in_use() {
  (exec 3<>"/dev/tcp/127.0.0.1/$1") >/dev/null 2>&1
}

for spec in "API:$API_PORT" "frontend:$FRONTEND_PORT"; do
  name="${spec%%:*}"
  port="${spec##*:}"
  if port_in_use "$port"; then
    echo "[dev] Port $port ($name) is already in use." >&2
    echo "[dev] Stop that process or change the port in .env." >&2
    exit 1
  fi
done

# --- Migrations ------------------------------------------------------------
echo "[dev] Applying database migrations..."
(cd backend && uv run alembic upgrade head)

# --- Services --------------------------------------------------------------
API_LOG="backend/var/dev-api.log"
WEB_LOG="backend/var/dev-web.log"
: >"$API_LOG"
: >"$WEB_LOG"

SERVICE_PIDS=()
TAIL_PIDS=()

cleanup() {
  trap - INT TERM EXIT
  echo
  echo "[dev] Stopping..."
  for pid in "${SERVICE_PIDS[@]:-}"; do
    [[ -n "${pid:-}" ]] && kill "$pid" 2>/dev/null || true
  done
  for pid in "${TAIL_PIDS[@]:-}"; do
    [[ -n "${pid:-}" ]] && kill "$pid" 2>/dev/null || true
  done
  for pid in "${SERVICE_PIDS[@]:-}"; do
    [[ -n "${pid:-}" ]] && wait "$pid" 2>/dev/null || true
  done
}
trap cleanup INT TERM EXIT

UVICORN_TLS=()
if [[ "$TLS" == "1" ]]; then
  UVICORN_TLS=(--ssl-keyfile "$KEY_FILE" --ssl-certfile "$CERT_FILE")
fi

(cd backend && exec .venv/bin/uvicorn app.main:app --host "$API_HOST" --port "$API_PORT" "${UVICORN_TLS[@]}" --reload) \
  >"$API_LOG" 2>&1 &
SERVICE_PIDS+=("$!")

(cd frontend && exec node_modules/.bin/vite --host 0.0.0.0 --port "$FRONTEND_PORT" --strictPort) \
  >"$WEB_LOG" 2>&1 &
SERVICE_PIDS+=("$!")

tail -n +1 -F "$API_LOG" 2>/dev/null | sed -u 's/^/[api] /' &
TAIL_PIDS+=("$!")
tail -n +1 -F "$WEB_LOG" 2>/dev/null | sed -u 's/^/[web] /' &
TAIL_PIDS+=("$!")

echo "[dev] API:        $SCHEME://localhost:$API_PORT/health"
if [[ -n "$LAN_IP" ]]; then
  echo "[dev] API (LAN):  $SCHEME://$LAN_IP:$API_PORT/health"
fi
echo "[dev] Web:        $SCHEME://localhost:$FRONTEND_PORT"
if [[ -n "$LAN_IP" ]]; then
  echo "[dev] Web (LAN):  $SCHEME://$LAN_IP:$FRONTEND_PORT"
fi
echo "[dev] Press Ctrl-C to stop both."
if [[ "$TLS" == "0" ]]; then
  echo "[dev] Serving HTTP. Run ./scripts/gen-certs.sh and restart for HTTPS (required for auth)."
fi

wait
