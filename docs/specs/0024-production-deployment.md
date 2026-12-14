# 0024. Production deployment

- Status: In progress
- Date: 2026-12-10
- Related ADRs: [0012 — Authentication and data isolation](../decisions/0012-authentication-and-data-isolation.md),
  [0028 — Clerk webhooks for account lifecycle](../decisions/0028-clerk-webhooks-account-lifecycle.md),
  [0029 — Single-host Podman deployment](../decisions/0029-single-host-podman-deployment.md)

## Problem

OdoJournal runs only from a development checkout. Production needs an installable,
restart-safe deployment that keeps SQLite and attachment files persistent,
serves the PWA and API from one HTTPS origin, receives Clerk webhooks, and can
be updated without a build toolchain on the serving host.

The target host is a separate Arch Linux machine with rootless Podman, systemd
user lingering, and an existing Nginx Proxy Manager (NPM) instance that already
owns TLS and public ports. There is no container registry yet. The domain is
`mawter.skrollr.com`. The deploy user's home is the only writable persistent
area (`/srv` is unavailable), and a few seconds of API unavailability during a
deploy is acceptable.

## Goals

- Build API and web images from a clean git tag on the host with Podman.
- Run rootless Podman Quadlets under the deploy user's systemd manager.
- Serve the built PWA and proxy `/api`, `/health`, and `/webhooks` from one
  Caddy container, so the browser uses a single origin.
- Let NPM terminate TLS for `mawter.skrollr.com` and forward to the web
  container; do not expose the API directly.
- Keep SQLite and attachments in a persistent home-based directory that is
  included in backups.
- Make deploys explicit: pull/checkout a version, build tagged images, back up,
  run Alembic, restart, and health-check.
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
- Automated TLS on the host; NPM owns public ports and certificates.
- Automatic provider sign-up policy; that remains an admin setting.

## Acceptance criteria

**Images**

- [ ] `deploy/Containerfile.api` builds a Python 3.14 image with the FastAPI
  app, Alembic migrations, and a `/health` container check.
- [ ] `deploy/Containerfile.web` builds the Vite PWA with
  `VITE_API_BASE_URL=/` and a production Clerk publishable key, then serves it
  from Caddy.
- [ ] A root `.containerignore` keeps node modules, virtualenvs, databases,
  and local reference files out of the build context.

**Runtime**

- [ ] Quadlet templates create a private Podman network and API and web
  containers; only the web container publishes a host port.
- [ ] The API mounts `$HOME/containers/odojournal/data` at `/data` and reads
  runtime secrets from a mode-600 environment file outside the repository.
- [ ] Quadlet `[Install]` sections register the services for boot, and user
  lingering keeps them running without an interactive login.
- [ ] Caddy serves SPA fallbacks, caches hashed assets, keeps `index.html` and
  `sw.js` revalidatable, and proxies `/api/*`, `/health`, and `/webhooks/*`.

**Deploy and recovery**

- [ ] `deploy/odojournal-deploy [git-ref]` refuses a dirty checkout, defaults to
  `origin/master`, builds tagged API/web images, backs up SQLite, stops the
  API, runs migrations, renders the Quadlets, restarts, and waits for health.
- [ ] A deploy lock refuses a second concurrent run, and a rerun after a
  finished or failed deploy replaces both services.
- [ ] Runtime paths default under `$HOME/containers/odojournal` and are
  overridable; no `/srv` access is required.
- [ ] A failed health check leaves clear logs and backup paths without silently
  restoring data.
- [ ] `deploy/odojournal-backup` creates a consistent SQLite backup and an
  attachments archive; a systemd user timer and off-host copy instructions are
  included.
- [ ] The README documents first install, NPM proxy settings, Clerk production
  configuration, update, rollback, and restore.

**Compatibility**

- [ ] No API or database schema change is required for deployment.
- [ ] Existing `./scripts/check.sh` passes; deployment scripts pass `bash -n`.
- [ ] The API image can run `alembic upgrade head` before the server starts.

## API contract delta

None. The existing `/health` and `/webhooks/clerk` routes are proxied through
the web container; no endpoint changes are needed. `docs/openapi.yaml` is
unchanged.

## Data and migration notes

- No new migration. The deploy process runs `alembic upgrade head` with the
  existing migration chain.
- Persistent host paths (default root `$HOME/containers/odojournal`):
  - `$HOME/containers/odojournal/data/odojournal.db` →
    `DATABASE_URL=sqlite:////data/odojournal.db`
  - `$HOME/containers/odojournal/data/attachments` →
    `ATTACHMENT_STORAGE_DIR=/data/attachments`
  - `$HOME/containers/odojournal/backups` for local copies before off-site
    transfer.
- The deploy checkout defaults to `$HOME/containers/odojournal/src`; runtime env
  is `~/.config/odojournal/odojournal.env`; public build values are in
  `~/.config/odojournal/build.env`. The checkout may live elsewhere; the runtime
  root is independent and configurable.
- SQLite and attachments are single-host, single-API state. Do not run
  multiple API containers against this directory.
- Migrations are forward-only in production. Keep the pre-deploy database
  backup until the new version is accepted.

## Verification

- `bash -n` on every deployment script.
- Build both images on the target host and confirm the API container passes
  its health check.
- Run the first deploy, confirm the PWA loads through NPM over HTTPS, and that
  `/health` and `/webhooks/clerk` reach the API from the public domain.
- Change a test Clerk profile and delete a test Clerk user; confirm the
  webhook changes reach the container.
- Stop and start the user systemd units; reboot (or restart lingering) and
  confirm the stack returns.
- Restore a database backup into a scratch directory and open the app against
  it.
- Full `./scripts/check.sh`.

## Open questions

- Off-site backup destination: Backblaze B2, S3-compatible storage, or an
  existing restic target on the host?
- Should the backup timer stop the API for attachment consistency, or start
  with SQLite online backup plus a filesystem snapshot? There are no server
  attachment uploads yet.
- When should CI-built GHCR images replace host builds? The image names and
  deploy script are designed to allow that switch without changing Quadlets.
