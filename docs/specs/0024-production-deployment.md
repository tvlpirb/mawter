# 0024. Production deployment

- Status: In progress
- Date: 2026-12-10
- Related ADRs: [0012 — Authentication and data isolation](../decisions/0012-authentication-and-data-isolation.md),
  [0028 — Clerk webhooks for account lifecycle](../decisions/0028-clerk-webhooks-account-lifecycle.md),
  [0029 — Single-host Podman deployment](../decisions/0029-single-host-podman-deployment.md),
  [0030 — API-served PWA in a single container](../decisions/0030-api-served-pwa-single-container.md)

## Problem

Mawter runs only from a development checkout. Production needs an installable,
restart-safe deployment that keeps SQLite and attachment files persistent,
serves the PWA and API from one HTTPS origin, receives Clerk webhooks, and can
be updated without a build toolchain on the serving host.

The target host is a separate Arch Linux machine with rootless Podman, systemd
user lingering, and an existing Nginx Proxy Manager (NPM) instance that already
owns TLS and public ports. There is no container registry yet. The domain is
`mawter.skrollr.com`; the deploy user's home is the only writable persistent
area (`/srv` is unavailable). A few seconds of API unavailability during a
deploy is acceptable.

## Goals

- Build one API image from a clean git tag; its Node stage produces the PWA
  and its Python stage serves both the PWA and the API.
- Run one rootless Podman Quadlet under the deploy user's systemd manager.
- Serve the PWA and proxy internal API paths from the same FastAPI process, so
  the browser uses a single origin.
- Let NPM terminate TLS for `mawter.skrollr.com` and forward to the API's
  published port; do not expose the API on any other public port.
- Keep SQLite and attachments in a persistent home-based directory that is
  included in backups.
- Make deploys explicit: pull/checkout a version, build a tagged image, back
  up, run Alembic, restart, and health-check.
- Support rollback to the previous image and database backup.
- Document Clerk production setup, NPM configuration, first deploy, updates,
  backups, and troubleshooting.

## Non-goals

- A container registry or CI-built images in this phase. The deploy script and
  image tags should make that switch straightforward later.
- Zero-downtime deploys, multiple API replicas, or shared storage.
- PostgreSQL, object storage, or serving attachments from a CDN.
- Hosting the UI on a separate free static service. Same-origin serving avoids
  CORS, PWA scope, and Clerk origin complexity; a CDN can sit in front later.
- A separate Caddy/nginx web container. The API serves the built PWA.
- Automated TLS on the host; NPM owns public ports and certificates.
- Automatic provider sign-up policy; that remains an admin setting.

## Acceptance criteria

**Image**

- [ ] `deploy/Containerfile.api` builds a Python 3.14 runtime image that
  includes the FastAPI app, Alembic migrations, a production Vite PWA build,
  and a `/health` container check.
- [ ] The PWA build receives `VITE_API_BASE_URL=/` and the production Clerk
  publishable key at build time.
- [ ] A root `.containerignore` keeps node modules, virtualenvs, databases,
  and local reference files out of the build context.

**Runtime**

- [ ] One Quadlet publishes `8088:8000`, mounts the data directory at `/data`,
  and reads runtime secrets from a mode-600 environment file outside the
  repository.
- [ ] The Quadlet `[Install]` section registers the service for boot through
  the systemd generator; the deploy script does not call `systemctl enable` on
  a generated unit.
- [ ] FastAPI serves `index.html` for client routes, hashed assets with
  immutable caching, and root PWA files with revalidation.
- [ ] `/api`, `/health`, and `/webhooks` are reserved and never fall through to
  the SPA.
- [ ] Baseline security headers are present in the app-level responses.

**Deploy and recovery**

- [ ] `deploy/mawter-deploy <git-ref>` refuses a dirty checkout, builds a
  tagged image, backs up SQLite and attachments, stops the API, runs
  migrations, renders the Quadlet, restarts, and waits for health.
- [ ] Paths default under `$HOME/containers/mawter` and are overridable with
  `MAWTER_ROOT`/`MAWTER_DATA_DIR`/`MAWTER_BACKUP_DIR`; no `/srv` access is
  required.
- [ ] A failed health check or migration reports logs and backup paths without
  silently restoring data.
- [ ] `deploy/mawter-backup` creates a consistent SQLite backup and an
  attachments archive; a systemd user timer and off-host copy instructions are
  included.
- [ ] The README documents first install, NPM proxy settings, Clerk production
  configuration, update, rollback, and restore.

**Compatibility**

- [ ] Existing `./scripts/check.sh` passes; deployment scripts pass `bash -n`.
- [ ] The API image can run `alembic upgrade head` before the server starts.
- [ ] Development without a built PWA still runs headless through Vite; the
  static fallback is registered only when the dist directory exists.

## API contract delta

No API endpoint changes. The API now also serves the built PWA and SPA
fallback, but those routes are excluded from the OpenAPI schema. No change to
`docs/openapi.yaml`.

## Data and migration notes

- No new migration. The deploy process runs `alembic upgrade head` with the
  existing migration chain.
- Default persistent host paths:
  - `~/containers/mawter/data/mawter.db` → `DATABASE_URL=sqlite:////data/mawter.db`
  - `~/containers/mawter/data/attachments` → `ATTACHMENT_STORAGE_DIR=/data/attachments`
  - `~/containers/mawter/backups` for local backup copies.
- The deploy checkout can be anywhere the deploy user owns; scripts only
  assume the runtime root under home unless overridden.
- Runtime env is `~/.config/mawter/mawter.env`; public build values are in
  `~/.config/mawter/build.env`.
- SQLite and attachments are single-host, single-API state. Do not run
  multiple API containers against this directory.
- Migrations are forward-only in production. Keep the pre-deploy database
  backup until the new version is accepted.

## Verification

- `bash -n` on every deployment script.
- Backend tests cover SPA fallback, immutable asset headers, root-file
  revalidation, reserved API paths, security headers, and headless behavior
  without a dist directory.
- Build the image on the target host and confirm the API container passes its
  health check.
- Run the first deploy, confirm the PWA loads through NPM over HTTPS, and that
  `/health` and `/webhooks/clerk` reach the API from the public domain.
- Change a test Clerk profile and delete a test Clerk user; confirm the
  webhook changes reach the container.
- Stop and start the user systemd unit; reboot and confirm the stack returns.
- Restore a database backup into a scratch directory and open the app against
  it.
- Full `./scripts/check.sh`.

## Open questions

- Off-site backup destination: Backblaze B2, S3-compatible storage, or an
  existing restic target on the host?
- Should the backup timer stop the API for attachment consistency, or start
  with SQLite online backup plus a filesystem snapshot? There are no server
  attachment uploads yet.
- When should CI-built GHCR images replace host builds? The image name and
  deploy script are designed to allow that switch without changing Quadlets.
