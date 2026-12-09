# 0014. Semantic versioning and releases

- Status: Accepted
- Date: 2026-12-09
- Supersedes: —
- Superseded by: —

## Context

Version numbers are inconsistent and unowned: the backend and OpenAPI contract
say `0.1.0`, the frontend package says `0.0.0`, and there are no release tags
or changelog. The app is a single product with a client and a backend but only
one human-facing release identity, so per-package versions would drift.

## Decision

- Follow **Semantic Versioning 2.0.0**: `MAJOR.MINOR.PATCH`, with optional
  pre-release and build metadata.
- Start the product at **`0.1.0`**. Before `1.0.0`, a MINOR release may include
  breaking changes, as SemVer permits for initial development.
- The repository-root **`VERSION`** file is the single source of truth.
- `scripts/version.py set X.Y.Z` synchronises `VERSION` into:
  - `frontend/package.json` and `frontend/package-lock.json`
  - `backend/pyproject.toml`
  - the generated `backend/app/_version.py`
  - `docs/openapi.yaml`'s `info.version`
- `frontend/vite.config.ts` injects the root version as `__APP_VERSION__`; the
  Settings screen shows it.
- `scripts/version.py check` runs in `./scripts/check.sh` and fails on any
  mismatch.
- Releases are annotated Git tags named **`vX.Y.Z`** on `master`, with a
  corresponding `CHANGELOG.md` entry. No release branches or automatic deploy
  exist yet.
- `/api/v1` remains the API URL major, independent of the product version. A
  product MAJOR bump only changes that prefix when the HTTP surface itself
  breaks; normal releases do not.

## Consequences

- One version identifies the PWA, API, contract, and release tag.
- A forgotten manifest update fails CI rather than shipping mixed versions.
- `_version.py` is generated but committed so the backend can report its
  version without reading files outside its package.
- Releasing is manual until a deployment pipeline exists; developers must add
  changelog notes and create the tag after checks pass.
- The existing `/api/v1` prefix is not a promise that the product will stay on
  major `1`.

## Alternatives considered

- **`frontend/package.json` as the source** — rejected: the backend and
  contract cannot reliably read the frontend workspace at runtime or in CI.
- **Independent per-package versions** — rejected: there is one product
  release and users see one version; independent versions add coordination
  with no benefit.
- **`git describe` at build time** — rejected: requires tags for every build
  and does not give a stable value to the backend or the hand-written contract.
- **Calendar versioning** — rejected: the team wants compatibility signals
  from MAJOR/MINOR/PATCH rather than date-based releases.
