# CLAUDE.md

Guidance for working in this repository.

## What this is

driveIQ is a single-user car logger (fuel fill-ups, maintenance, trips for
one or more vehicles). The repository has a FastAPI backend with a migrated
SQLite database and a `GET /health` endpoint, an installable React PWA shell
with Home, Vehicles, Activity, and Settings screens, and the first domain
slice: vehicle management across the API and UI. Fill-ups, maintenance, and
trips are not implemented yet.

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
- **Written proposals.** `docs/design.md` is the living whole-app and UI
  design overview. Architecture and process decisions live in
  `docs/decisions/` as numbered ADRs; new domain features start as a brief in
  `docs/specs/`. Maintain all three with the project skills under
  `.claude/skills/` (`/design`, `/spec`, `/adr`, `/docs-check`); Claude
  creates and updates these files and indexes rather than asking the user to
  hand-edit them. Keep them short and update `docs/openapi.yaml` alongside any
  API change.
- **Domain scope.** Vehicles are implemented end to end: `/api/v1/vehicles`
  on the backend and the frontend Vehicles screen (list, create, edit,
  archive, restore, permanent delete, and the app-wide units setting). Do not
  add fill-ups, maintenance, trips, auth, or deployment infrastructure without
  a feature brief in `docs/specs/` (and an ADR when the choice is hard to
  reverse). `/health` stays top-level.
- **Frontend shell.** `react-router-dom` routes `/`, `/vehicles`,
  `/vehicles/new`, `/vehicles/:vehicleId`, `/vehicles/:vehicleId/edit`,
  `/activity`, and `/settings`. The shell is a bottom tab bar on mobile and a
  left rail on desktop. Keep API calls under `src/api/` and format
  measurements through `src/units.ts`.

## Design, spec, and ADR workflow

Use the project skills proactively — do not wait to be asked:

- **`/design`** — for overall product and UI design: flows, screen inventory,
  navigation, design tokens, component conventions, accessibility, and content
  tone. It updates `docs/design.md` in place and marks statements
  Known/Proposed/Open.
- **`/spec`** — when the user wants to plan, scope, or start a feature, create
  or update `docs/specs/NNNN-*.md`, fill the template, update the index, and
  run the checker. When the user says "let's add X", spec it first.
- **`/adr`** — when a hard-to-reverse or architecture-level decision is made,
  record it in `docs/decisions/` and handle superseding.
- **`/docs-check`** — run `python3 scripts/check_docs.py` after any edit under
  `docs/design.md`, `docs/decisions/`, or `docs/specs/`; fix failures.

The user supplies intent and approval. Claude owns the bookkeeping: numbering,
template filling, indexes, statuses, and link checks. Keep the design doc at
the whole-app level and route per-feature behavior to a brief, point decisions
to an ADR, and endpoint shapes to `docs/openapi.yaml`.

## Verification expectations

Before finishing a change, run both test suites, both linters, the frontend
type-check and production build, and
`uvx openapi-spec-validator docs/openapi.yaml`. After editing
`docs/design.md`, `docs/decisions/`, or `docs/specs/`, also run
`python3 scripts/check_docs.py`.
