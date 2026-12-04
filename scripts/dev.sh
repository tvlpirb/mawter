#!/usr/bin/env bash
#
# Bring up the drive-IQ local stack: migrations, API, and web dev server.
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

API_HOST="${API_HOST:-127.0.0.1}"
API_PORT="${API_PORT:-8000}"
FRONTEND_PORT="${FRONTEND_PORT:-5173}"
export DATABASE_URL="${DATABASE_URL:-sqlite:///var/dev.db}"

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
: > "$API_LOG"
: > "$WEB_LOG"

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

(cd backend && exec .venv/bin/uvicorn app.main:app --host "$API_HOST" --port "$API_PORT" --reload) \
  >"$API_LOG" 2>&1 &
SERVICE_PIDS+=("$!")

(cd frontend && exec node_modules/.bin/vite --host 127.0.0.1 --port "$FRONTEND_PORT" --strictPort) \
  >"$WEB_LOG" 2>&1 &
SERVICE_PIDS+=("$!")

tail -n +1 -F "$API_LOG" 2>/dev/null | sed -u 's/^/[api] /' &
TAIL_PIDS+=("$!")
tail -n +1 -F "$WEB_LOG" 2>/dev/null | sed -u 's/^/[web] /' &
TAIL_PIDS+=("$!")

echo "[dev] API: http://$API_HOST:$API_PORT/health"
echo "[dev] Web: http://localhost:$FRONTEND_PORT"
echo "[dev] Press Ctrl-C to stop both."

wait
