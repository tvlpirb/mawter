# 0018. Server-issued change feed for sync

- Status: Accepted
- Date: 2026-12-10
- Supersedes: —
- Superseded by: —

## Context

Multi-device sync ([ADR 0015](0015-local-first-multi-device-sync.md)) needs an
incremental, idempotent way to move changes in both directions. The existing
backend is a CRUD API with hard deletes and `updated_at` columns; it has no
cursor, revision, or tombstone, so a client cannot reliably pull changes or
deletions. Manual conflict review ([ADR 0016](0016-manual-sync-conflict-resolution.md))
also needs the server to retain both versions when the same record is edited on
two devices.

## Decision

- Every syncable record gains a server-assigned monotonic revision/cursor field
  and a nullable deletion marker (tombstone). Hard deletes become soft deletes
  for sync purposes.
- `GET /api/v1/sync/pull?cursor=<opaque>` returns records changed after the
  caller's cursor, including tombstones, conflict summaries, quarantine state,
  and the next cursor.
- `POST /api/v1/sync/push` accepts a batch of outbox operations with a stable
  operation id and the base revision for updates. The response reports
  `applied`, `duplicate`, `conflict`, or `quarantined` per operation.
- New records with distinct client-generated ids always apply. Updates with a
  stale base revision are stored as conflicts rather than overwritten.
- Conflict and quarantine records are server-owned so every device sees the
  same review queue. The server retains both versions until the user resolves
  the conflict.
- Tombstones are retained indefinitely in the first sync version. Pruning can
  be added later once device acknowledgement is modeled.
- The sync endpoints are additive; existing resource endpoints and their
  authorization stay in place.

Implementation must update `docs/openapi.yaml` and use portable Alembic
revisions. The feature behavior and phased delivery are in
[spec 0019](../specs/0019-local-first-optional-sync.md).

## Consequences

- The backend schema needs revision, cursor, tombstone, conflict, and
  quarantine fields or tables plus indexes. Migrations cannot use SQLite-only
  DDL.
- Delete paths can no longer physically remove synced rows while their
  tombstones are needed; cascade behavior must be represented in sync.
- Clients must persist a cursor and an outbox, retry idempotently, and handle
  conflict/quarantine responses.
- Sharing changes can expose records older than a device's cursor. The pull
  response carries an access version and accessible-vehicle scope; a mismatch
  tells the client to reset its cursor, perform a full scoped resync, and prune
  records outside the scope.
- The design adds server work and storage, but avoids a separate sync vendor and
  keeps the existing FastAPI/SQLite stack.

## Alternatives considered

- **Incremental `updated_at` filters on existing CRUD endpoints** — rejected:
  clock collisions, no tombstones, no conflict payloads, and awkward multi-table
  pulls.
- **Full snapshot sync** — rejected: simple but grows with history and wastes
  bandwidth and battery on mobile.
- **Managed sync engine (PowerSync/ElectricSQL)** — deferred: would require a
  database/sync-service change and a new deployment model.
