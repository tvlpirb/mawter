# 0015. Local-first multi-device sync with optional accounts

- Status: Accepted
- Date: 2026-12-10
- Supersedes: [0011 — Local-first offline sync](0011-local-first-offline-sync.md)
- Superseded by: —

## Context

The current app is local-first only on top of a server-authoritative cache. Reads
work offline after warm-up and offline writes replay through the REST API, but
the backend remains the source of truth, a fresh install needs the API to be
useful, and accounts are required when Clerk is configured. The backend has no
change feed, revisions, or tombstones, so it cannot act as a multi-device sync
peer.

The product decision is to make the local workspace the working source of truth
and make accounts optional. Multiple devices signed into one account must be
able to sync. Synchronised records keep the server-side owner/editor/viewer
isolation from [ADR 0012](0012-authentication-and-data-isolation.md); only the
client gate changes for local-only mode.

## Decision

- Each install keeps a local entity store and outbox as its working source of
  truth. UI reads and writes go there first; TanStack Query remains the UI read
  layer.
- The backend becomes a sync service with incremental pull, batched push,
  per-record revisions, tombstones for deletes, and idempotent replay.
- Accounts are optional. On first launch the user chooses a local workspace or
  sign-in. A local workspace can be linked to an account later without
  duplicating its records.
- Signing out asks whether to keep the local workspace or delete it.
- Multi-device sync is in scope for one account. Existing server-side
  authentication and isolation remain unchanged for synced records.
- Conflict and anomaly handling is recorded separately in
  [ADR 0016](0016-manual-sync-conflict-resolution.md).

The detailed feature behavior and phased delivery live in
[spec 0019](../specs/0019-local-first-optional-sync.md).

## Consequences

- A new local database, outbox, sync metadata, and conflict/quarantine state are
  required on the client; the existing query cache is no longer the only local
  copy.
- The backend needs portable Alembic revisions for change tracking, tombstones,
  and version retention. The current hard deletes and `updated_at` columns are
  not enough.
- Account linking must claim client-generated UUIDs and handle an account that
  already has records.
- The sign-in gate from ADR 0012 is relaxed for local-only mode; authentication
  and isolation still protect synced data.
- The existing offline cache and replay queue become the foundation of, rather
  than the whole of, the sync model. ADR 0011 is superseded.
- Sync adds multi-device complexity: cursors, retries, conflicts, and data
  retention. It should ship in phases, starting with a useful local workspace.

## Alternatives considered

- **Keep the cache-and-queue model and backend source of truth** — rejected: it
  cannot support a fresh install without a server or genuine multi-device sync.
- **Local-only workspace with no sync** — rejected: useful as phase one, but the
  product now wants backup and multiple devices.
- **Managed sync engine (for example PowerSync or ElectricSQL)** — deferred:
  attractive, but would force a database and sync-service change; the project
  keeps the existing API and SQLite backend for now.
- **Require sign-in before using the app** — rejected: it blocks the
  offline-first, account-optional product goal.
