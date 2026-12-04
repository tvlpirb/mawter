# CLAUDE.md

Guidance for working in this repository.

## What this is

driveIQ is a single-user car logger (fuel fill-ups, maintenance, trips for
one or more vehicles). The repository is currently a **walking skeleton**: a
FastAPI backend with a migrated SQLite database and a `GET /health` endpoint,
plus an installable React PWA shell that reports whether the backend is
reachable. There is no domain logic yet.

Two components live in one repository:

- `backend/` — API, persistence, Alembic migrations, pytest suite
- `frontend/` — React 19 + TypeScript + Vite PWA shell, Vitest suite

## Canonical commands

Run backend commands from `backend/`:

| Task | Command |
| --- | --- |
| Install | `uv sync` |
| Migrate | `mkdir -p var && uv run alembic upgrade head` |
| Run API | `uv run uvicorn app.main:app --reload --host 127.0.0.1 --port 8000` |
| Test | `uv run pytest` |
| Lint | `uv run ruff check .` |
| Format check | `uv run ruff format --check .` |

Run frontend commands from `frontend/`:

| Task | Command |
| --- | --- |
| Install | `npm install` |
| Run | `npm run dev` |
| Test | `npm test -- --run` |
| Lint | `npm run lint` |
| Type-check | `npm run typecheck` |
| Build | `npm run build` |

Whole stack from the repository root:

```bash
cp .env.example .env
(cd backend && uv sync)
(cd frontend && npm install)
./scripts/dev.sh
```

## Conventions

- **Contract-first.** `docs/openapi.yaml` (OpenAPI 3.1) is the hand-written
  source of truth for every endpoint. Change it alongside any API change, and
  keep `backend/tests/test_contract.py` validating live responses against it.
  Do not generate the contract from FastAPI.
- **Explicit migrations.** Apply schema changes with
  `uv run alembic upgrade head`. The API never migrates on startup. Add
  revisions under `backend/migrations/versions/`; keep them portable (no
  SQLite-only DDL) in case the project moves to PostgreSQL.
- **Configuration through the root `.env`.** The six variables are documented
  in `.env.example`. Backend settings live in `app/config.py` (pydantic
  settings); Vite reads the same file via `envDir: ".."`. Never commit `.env`.
- **Path-filtered CI.** `backend-ci.yml` runs for `backend/**`,
  `docs/openapi.yaml`, and itself; `frontend-ci.yml` runs for `frontend/**`
  and itself. Do not mark them required until an always-run aggregator job
  exists.
- **Health semantics.** `GET /health` runs `SELECT 1` per request and returns
  200 `{"status":"ok","database":"connected"}` or 503
  `{"status":"unhealthy","database":"disconnected"}`.
- **Installable PWA shell.** `frontend/public/manifest.webmanifest` and
  `frontend/public/icons/` hold the install metadata; `vite-plugin-pwa`
  generates the Workbox service worker at build time and `src/main.tsx`
  registers it in production only. The app shell is precached while API calls
  stay network-only, so offline use shows the shell with a *Disconnected*
  status. Icon PNGs are generated from the SVG sources beside them
  (`rsvg-convert -w <px> -h <px> icon.svg -o <name>.png`). Verify with
  `npm run build && npm run preview`.
- **Written proposals.** Architecture and process decisions live in
  `docs/decisions/` as numbered ADRs; new domain features start as a brief in
  `docs/specs/`. Both directories include a template, an index, and a short
  README explaining when to write one. Keep them short and update
  `docs/openapi.yaml` alongside any API change.
- **No domain logic yet.** Do not add vehicles, fill-ups, trips, auth, or
  deployment infrastructure without a feature brief in `docs/specs/` (and an
  ADR when the choice is hard to reverse). Endpoints added later may live
  under `/api/v1`; `/health` stays top-level.

## Verification expectations

Before finishing a change, run both test suites, both linters, the frontend
type-check and production build, and
`uvx openapi-spec-validator docs/openapi.yaml`.
