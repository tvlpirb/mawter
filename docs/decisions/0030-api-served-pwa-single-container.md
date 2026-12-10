# 0030. API-served PWA in a single container

- Status: Accepted
- Date: 2026-12-10
- Supersedes: [0029 — Single-host Podman deployment behind Nginx Proxy Manager](0029-single-host-podman-deployment.md)
- Superseded by: —

## Context

ADR 0029 proposed a two-container deployment: Caddy served the PWA and proxied
API paths behind Nginx Proxy Manager. The target host already runs NPM for TLS
and other services, and the owner prefers fewer moving parts. The deployment
paths also cannot use `/srv`; the host keeps data and checkouts under the
deploy user's home.

The PWA is a static Vite build. FastAPI/Starlette can serve it with a SPA
fallback and explicit cache headers, which removes the need for a separate web
proxy. Small-scale traffic does not justify a second static server.

## Decision

- Build **one API image** with a Node stage that produces the PWA and a Python
  stage that runs FastAPI. The PWA lives at `/app/static` and the image sets
  `FRONTEND_DIST_DIR=/app/static`.
- FastAPI serves:
  - hashed `/assets/*` with immutable caching,
  - PWA icons/models/licenses with long caching,
  - root files such as `sw.js`, `manifest.webmanifest`, and `index.html` with
    `Cache-Control: no-cache`,
  - a SPA fallback to `index.html` for client routes.
- `/api`, `/health`, and `/webhooks` are reserved and never fall through to the
  SPA; API routers are registered before the fallback.
- Add baseline security headers in the app (`X-Content-Type-Options`,
  `Referrer-Policy`), since the Caddy leaf is gone. NPM remains the TLS edge
  and can handle compression.
- NPM proxies `mawter.skrollr.com` directly to `host:8088` → the API container
  on `:8000`. There is no Caddy container, no web Quadlet, and no app-specific
  NPM static configuration.
- Keep the rest of ADR 0029: one Arch host, rootless Podman with lingering,
  Quadlet services, host builds from a clean git ref, explicit migrations,
  local SQLite/attachment data, backups, and brief downtime.
- Replace `/srv/mawter` with a configurable home-based root. The scripts
  default to `$HOME/containers/mawter` (`MAWTER_ROOT`, `MAWTER_DATA_DIR`, and
  `MAWTER_BACKUP_DIR` can override it). No privileged `/srv` setup is required.

## Consequences

- One image, one Quadlet, one set of logs. Deployment and rollback are simpler.
- Frontend and backend releases are coupled again: changing only the UI
  requires rebuilding the API image. For this single-host app that is an
  acceptable trade.
- Python serves static files. At small scale, with NPM in front, this is fine;
  if traffic or large attachment downloads grow, a dedicated static server/CDN
  can be reintroduced without changing the domain or API.
- The API image build now needs a Node stage; the runtime image stays Python
  plus the built assets.
- The PWA cache policy is application code rather than web-server config.
  Tests cover the fallback, immutable assets, reserved paths, and headers.
- NPM no longer has an intermediate Caddy hop, so path routing is simpler but
  NPM must reach the API's published port.

## Alternatives considered

- **Keep the Caddy leaf (ADR 0029)** — rejected by the owner: an extra
  container for static hosting when FastAPI can serve the small PWA.
- **NPM serves the built files** — rejected: NPM is a proxy manager, not a
  static-site host; it would need mounted assets and custom Nginx config,
  coupling releases to the shared NPM container.
- **External free static hosting plus a separate API hostname** — rejected:
  splits origins, adds CORS/Clerk/PWA configuration, and adds another
  deployment surface.
- **Serve the PWA from the API but keep Caddy for headers/compression** —
  rejected: the app can set its own cache/security headers, and NPM can
  compress at the edge.
