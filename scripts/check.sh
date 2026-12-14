#!/usr/bin/env bash
#
# Run the repository checks. Defaults to the full verification; pass --fast to
# skip the production build, OpenAPI validation, and docs checks during a tight
# edit/test loop.
set -euo pipefail

ROOT_DIR="$(cd -P "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

FAST=0
case "${1:-}" in
  --fast) FAST=1 ;;
  "" | --all | --full) FAST=0 ;;
  *)
    echo "usage: $0 [--fast|--all]" >&2
    exit 2
    ;;
esac

section() {
  printf '\n==> %s\n' "$1"
}

section "Version consistency"
python3 scripts/version.py check

section "Backend lint"
(cd backend && uv run ruff check .)

section "Backend format"
(cd backend && uv run ruff format --check .)

section "Backend tests"
(cd backend && uv run pytest -q)

section "Deployment scripts"
bash -n deploy/odojournal-deploy
bash -n deploy/odojournal-backup

section "Frontend lint"
(cd frontend && npm run lint)

section "Frontend type-check"
(cd frontend && npm run typecheck)

section "Frontend tests"
(cd frontend && npm test -- --run)

if [[ "$FAST" == "0" ]]; then
  section "Frontend production build"
  (cd frontend && npm run build)

  section "OpenAPI contract"
  uvx openapi-spec-validator docs/openapi.yaml

  section "Docs"
  python3 scripts/check_docs.py
fi

printf '\nAll checks passed%s.\n' "$([[ "$FAST" == "1" ]] && echo " (fast)")"
