# 0007. Client-side routing with React Router

- Status: Accepted
- Date: 2026-12-04
- Supersedes: —
- Superseded by: —

## Context

The PWA now has multiple screens and URL-addressable create/edit forms. The
design requires browser back, deep linking, and a shared shell that switches
between mobile tabs and a desktop rail. Without a router, navigation state
would live in component state, and forms could not be linked or restored on
reload.

## Decision

Use `react-router-dom` v7 with `BrowserRouter`. Routes are:

- `/`
- `/vehicles`
- `/vehicles/new`
- `/vehicles/:vehicleId`
- `/vehicles/:vehicleId/edit`
- `/activity`
- `/settings`

Tests use `MemoryRouter`. The PWA's navigation fallback serves `index.html` for
client routes so installed and deep-linked navigation works offline.

## Consequences

- Screens and forms are URL-addressable and support browser back/forward.
- One dependency with a familiar API; route definitions stay centralized in
  `App.tsx`.
- Hosting must serve the SPA entry point for unknown paths. The PWA navigation
  fallback covers installed/offline use, and the dev and preview servers do
  this.
- Component tests wrap pages in `MemoryRouter`.
- Route changes are design-level decisions; the route map lives in
  `docs/design.md` to avoid drift.

## Alternatives considered

- **No router (state-driven navigation)** — rejected: no deep links, browser
  back, or reload-safe forms.
- **Custom History API router** — rejected: re-implements edge cases for no
  benefit.
- **TanStack Router** — rejected: stronger type-safe routing than seven simple
  routes need, with more concepts to adopt.
