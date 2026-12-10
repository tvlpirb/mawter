# 0022. Local-first account mode with a sync-ready bootstrap

- Status: Accepted
- Date: 2026-12-10
- Supersedes: —
- Superseded by: —

## Context

The local workspace ([ADR 0015](0015-local-first-multi-device-sync.md),
[ADR 0017](0017-indexeddb-local-store-ios-persistence.md)) is the working copy
without an account. Phase 2 linked it to an account
([ADR 0019](0019-account-linking-local-workspace.md)), but signed-in reads and
writes still went through REST, so account mode was not genuinely local-first
and could not reconcile two devices.

Switching account mode to IndexedDB immediately would leave a fresh device with
no data until the first pull finishes, and the existing page tests depend on the
REST path as a deterministic seam. The bootstrap also has to finish before the
UI reads local data, because a pull that has only partly hydrated the database
would look like data loss.

## Decision

- A signed-in account workspace remains on the existing REST read/write path
  until the first **complete** pull (all pages applied) sets `sync_ready` in
  the account database. REST during this bootstrap is also the page-test seam.
- After `sync_ready`, every read and write goes through the repository into the
  account IndexedDB. Writes update the local entity and append a coalescing
  outbox operation; a sync engine then pushes full canonical snapshots and
  applies per-operation results.
- The sync engine is single-flight and runs on startup, reconnect, focus, after
  a debounced local write, and on an interval while work is pending. It stops
  on 401 and backs off on network/5xx failures. Local workspaces and the
  unauthenticated/anonymous path are hard no-ops.
- Pull pages and their cursor are applied in one IndexedDB transaction. An
  entity with a pending, sending, or failed operation is never overwritten by
  pull; its push surfaces a conflict instead. Tombstones delete local rows when
  there is no pending edit.
- The engine uses explicit account database names and an epoch guard so a pull
  that finishes after sign-out or database deletion cannot reopen or write the
  database.
- `finishWorkspaceLink` seeds the account database from server truth and clears
  its sync metadata, conflicts, quarantine, and outbox so the first account
  pull starts from cursor zero.
- Status is one subscribable store: local-only, syncing, pending, synced,
  conflicted, failed, with counts, last sync time, and the last error. The
  status control and `/sync` read it.

## Consequences

- Account mode works offline after the first pull and is the same local-first
  model as the standalone workspace.
- A slow or failed first pull leaves the REST path in place instead of an empty
  local UI; the engine retries with backoff.
- Existing page tests keep a REST seam because the engine does not start
  without an authenticated user.
- Two data paths remain: the bootstrap/legacy REST calls and the sync protocol.
  The REST resource endpoints stay for online CRUD and account linking.
- Query invalidation and the persisted query cache remain the UI read layer on
  top of the local store, not the source of truth.

## Alternatives considered

- **Switch to IndexedDB immediately on sign-in** — rejected: an empty or
  partially hydrated store would look like data loss and break retry/error
  handling during the first sync.
- **Keep REST as the online write path** — rejected: offline queued writes
  could not reconcile with server revisions, and conflicts would be lost.
- **Run the sync engine in local and anonymous modes** — rejected: there is no
  server account to sync with, and the tests rely on no engine starting.
