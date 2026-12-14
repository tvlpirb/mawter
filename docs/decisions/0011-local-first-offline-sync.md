# 0011. Local-first offline sync

- Status: Superseded
- Date: 2026-12-07
- Supersedes: [0003 — Online-only data in v1](0003-online-only-data.md)
- Superseded by: [0015 — Local-first multi-device sync with optional accounts](0015-local-first-multi-device-sync.md)

## Context

OdoJournal should behave like an installed app: usable at the pump or in a
garage with no signal, and reconciled with the backend when a connection
returns. It is a single-user, single-device app whose backend is SQLite.

## Decision

- Local-first: persist the TanStack Query cache to IndexedDB so all reads work
  offline and survive app restarts.
- Offline writes are applied optimistically to the cache and appended to a
  persisted mutation queue in IndexedDB. A sync engine replays the queue as
  ordinary REST calls, FIFO, when connectivity returns.
- The client generates UUIDs for new records (`crypto.randomUUID`). The create
  endpoints accept an optional client-supplied `id` and return the existing
  record when that id is already present, so replays are idempotent.
- Last-write-wins. The backend remains the source of truth once synced; there
  is no multi-device conflict resolution.
- Connectivity is `navigator.onLine` plus a periodic health probe, surfaced as
  a pending-sync indicator.

## Consequences

- Full CRUD works offline on one device, including across restarts.
- The create endpoints gain an optional `id` and idempotent replay (a contract
  change in `docs/openapi.yaml`).
- Data entered offline on a wiped device before syncing is lost; that is an
  accepted trade-off.
- Online behavior is unchanged; reads and writes still go through the same
  REST calls.

## Alternatives considered

- **Multi-device sync engine (PowerSync/ElectricSQL)** — rejected: requires a
  Postgres backend and adds a sync service for a single-user app.
- **Read-only offline cache** — rejected: the user wants offline entry, not
  just offline viewing.
- **In-memory paused mutations (React Query `offlineFirst`)** — rejected as the
  only mechanism: paused mutations do not survive an app restart.
