# 0002. Installable PWA shell

- Status: Accepted
- Date: 2026-12-04
- Supersedes: —
- Superseded by: —

## Context

OdoJournal should run as an app on desktop and mobile. The frontend is a Vite +
React shell that currently only reports backend connectivity. Users need to
install it, launch it in a standalone window, and open it offline; the API is
still required for data, so offline use must degrade honestly.

Constraints:

- One repository, no deployment infrastructure yet.
- Frontend CI is path-filtered and runs lint, type-check, tests, and a build.
- Design is deliberately not final; install plumbing must not bake in a
  visual identity.

## Decision

Make the frontend an installable PWA:

- Check in `frontend/public/manifest.webmanifest` and an icon set under
  `frontend/public/icons/` (192/512 any-purpose and maskable, plus an opaque
  Apple touch icon).
- Generate the Workbox service worker at build time with `vite-plugin-pwa`
  (v2, which supports Vite 8).
- Precache the app shell (HTML, JS, CSS, manifest, icons). Keep API requests
  network-only: `/health` and `/api/*` are excluded from the navigation
  fallback.
- Register the service worker from `src/main.tsx` in production builds only.
- Add `viewport-fit=cover` and safe-area padding for notched devices.
- Verify the built artifacts in frontend CI.

## Consequences

- The app installs on desktop and mobile and opens in a standalone window.
- The shell loads offline; the connectivity indicator correctly reports
  **Disconnected** when the API is unreachable.
- Dev-server HMR is unaffected because the service worker is production-only.
- Updates are automatic (`registerType: 'autoUpdate'`); a new build can reload
  open clients.
- The build now depends on `vite-plugin-pwa` and its Workbox tree (dev-only).
  `npm audit` reports moderate findings in Workbox's transitive `glob` /
  `minimatch`; the production bundle is unaffected.
- Icons are generated from SVG sources, so visual design can change later
  without touching the manifest structure.

## Alternatives considered

- **Hand-written service worker** — rejected for now: precaching hashed Vite
  assets correctly is error-prone, and the plugin handles updates.
- **Manifest only, no service worker** — rejected: browsers require a service
  worker with a fetch handler for installability, and it would provide no
  offline shell.
- **Enable the plugin in dev** — rejected: service-worker caching conflicts
  with HMR.
