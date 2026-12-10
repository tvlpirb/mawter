# 0019. Local-first workspace and optional sync

- Status: Shipped
- Date: 2026-12-10
- Related ADRs: [0011 — Local-first offline sync](../decisions/0011-local-first-offline-sync.md)
  (superseded), [0012 — Authentication and data isolation](../decisions/0012-authentication-and-data-isolation.md),
  [0015 — Local-first multi-device sync](../decisions/0015-local-first-multi-device-sync.md),
  [0016 — Manual sync conflict resolution](../decisions/0016-manual-sync-conflict-resolution.md),
  [0017 — IndexedDB local store and iOS persistence](../decisions/0017-indexeddb-local-store-ios-persistence.md),
  [0018 — Server-issued change feed](../decisions/0018-server-issued-change-feed.md)

## Problem

The app is only partly local-first today. After an online session has warmed
the cache, vehicles and fill-ups can be read offline, and queued writes replay
when the API returns. But the backend remains the source of truth, the Clerk
gate requires an account when configured, and a fresh install with no network
or server cannot create or read anything.

The next step is a local workspace that is useful on first launch, with the
backend acting as an optional sync service. Accounts become a way to back up
and move data between devices rather than a prerequisite for using the app.
This extends [spec 0004](0004-offline-sync.md), whose cache-and-queue phase is
already in place.

**Current state (2026-12-10, all phases implemented):**

- First launch offers **Use on this device** or **Sign in to sync**; the choice
  is stored and is not asked again. Without a Clerk key the account option is
  unavailable, and a local workspace can be started.
- A local workspace opens without initialising Clerk or registering a token
  getter, and makes no API calls. Vehicles, fill-ups, maintenance records, and
  reminders are stored in IndexedDB through the `idb` wrapper, with versioned
  schema migrations, an outbox, sync metadata, conflict, and quarantine stores.
- Local writes update IndexedDB and append to the outbox in order. The outbox
  is marked non-syncable until account linking, so it is never replayed in
  local mode; a successful link clears it.
- A local workspace can be linked from Settings. The app signs in, reads the
  account and local records, shows a merge preview, and uploads the addable
  records through the existing idempotent create endpoints. Existing account
  records are kept, same-UUID server records win for now, and records that
  cannot be uploaded stay in the on-device recovery copy after an explicit
  acknowledgement. Linking clears the account database's sync metadata,
  conflicts, quarantine, and outbox before its first pull.
- The backend now owns incremental sync: every syncable row has a globally
  unique `revision` and a nullable tombstone, users have an `access_version`,
  and migration 0011 adds conflict/operation storage, fill-up quarantine
  fields, and the single-row revision counter. Existing REST deletes became
  soft deletes while keeping their status codes; repeated deletes remain 404.
- `/api/v1/sync/pull` returns changes after an opaque cursor, the accessible
  vehicle scope, open conflicts with both payloads, resolved summaries inside
  the 30-day window, and `reset_required` on an access-version mismatch.
  `/api/v1/sync/push` applies up to 50 full-snapshot operations with a stable
  operation id, one savepoint each, and reports `applied`, `duplicate`,
  `conflict`, `quarantined`, or `rejected`. `/api/v1/sync/conflicts/{id}/resolve`
  keeps either side with an idempotency and stale-server guard.
- A fill-up that breaks the merged odometer order is applied and quarantined;
  default fill-up reads (and totals, charts, logs, and CSV) exclude it, while
  the edit form and `/sync` use the inclusive read. Quarantined rows still
  participate in ordering and can be corrected through the normal PATCH.
- Signed-in account mode is local-first after the first complete pull. Until
  `sync_ready` is set it keeps the existing REST path (also the page-test
  seam); afterwards reads come from the account IndexedDB and writes update
  the local store plus a coalescing outbox. A single-flight sync engine runs on
  startup, reconnect, and after a debounced local write; focus and the
  background interval only contact the server while there is queued work to
  push, so local-first browsing never polls it. It also has backoff, a 401
  stop, and an epoch guard for sign-out/database deletion.
- Outbox operations record entity, action, base revision, attempts, and status;
  consecutive edits coalesce (including create+delete → delete). Pull pages and
  their cursor apply atomically, never overwrite an entity with unsynced local
  work, delete tombstones locally, mirror the conflict queue, and rebase a
  newer in-flight edit from the push result.
- One status store drives the shell control and Settings, with local-only,
  syncing, pending, synced, conflicted, and failed states plus counts. The
  shell's *Synced* confirmation is transient — it clears after a few seconds
  or when the screen changes — while pending, failed, conflicted, and offline
  states stay visible. `/sync`
  shows status, pending/failed operations with discard/retry, conflict and
  quarantine counts, open-conflict review links, and the resolved-history
  list. Same-record conflicts open a responsive field diff at
  `/sync/conflicts/:conflictId`; keeping either side applies the server's
  resolution locally, clears the edit block, invalidates queries, and resumes
  sync. Home and the vehicle screen show inline review banners. Quarantined
  fill-ups can be corrected through the normal edit form (linked as
  `?from=sync`) or discarded with confirmation; the edit form explains the
  quarantine and lets the user save an unrelated correction while the server
  rechecks the log. The viewer, editor, and owner permission matrices,
  access-version bumps, and quarantine edit/discard paths are covered by
  backend tests.

## Goals

- A fresh install lets the user choose a local workspace or sign in; the local
  workspace works with no network, server, or account.
- Vehicles, fill-ups, maintenance records, and reminders are stored locally and
  survive restarts and app upgrades.
- On iOS, an installed home-screen app is the durable local mode; the app
  requests persistent storage, warns when the tab is not installed, and keeps
  export and sync as recovery paths.
- All existing CRUD works locally first; sync is an optional background concern.
- A local workspace can be linked to an account later without duplicating data.
- Multiple devices signed into one account sync incrementally in both
  directions; separate records merge and derived values are recalculated.
- Same-record edits made on two devices are surfaced for manual review rather
  than silently overwritten.
- A fill-up that breaks the odometer sequence after merge is quarantined for
  review and excluded from statistics until resolved.
- Existing signed-in users keep their data, online behavior, and server-side
  isolation.

## Non-goals

- Real-time collaboration.
- CRDTs or automatic field-level merge in this phase.
- Self-hosted identity or password management.
- A new deployment or hosting stack.
- Sharing UI or new roles beyond what exists today.

## Acceptance criteria

- [x] A fresh install with no network, no backend, and no Clerk key offers a
      local workspace and can create a vehicle and a fill-up.
- [x] The first-launch choice is remembered; the user is not asked again on
      every launch and can sign in later from Settings.
- [x] Locally created vehicles, fill-ups, maintenance, and reminders survive a
      full reload and an app restart.
- [x] Local CRUD works for every currently supported entity without any API
      call.
- [x] On iOS, local-only mode prompts the user to add the app to the home
      screen, requests persistent storage, and shows a warning when data is
      ephemeral. An installed app retains data through the seven-day Safari
      purge window.
- [x] Export remains available as a manual backup and is reachable from the
      local-only workspace.
- [x] Signing in can attach the current local workspace to an account; a merge
      preview shows what will be uploaded, existing local records are uploaded
      once, and they are not duplicated.
- [x] When signed in and online, local writes push in order and remote changes
      pull using a server cursor; a second sync does not re-download unchanged
      records.
- [ ] Two devices can add separate fill-ups while offline; after sync both
      entries appear and each distance is derived from the ordered log, not
      from the stale server odometer.
- [x] Deletions and archives propagate in both directions.
- [x] Edits to the same record on two devices are surfaced with both versions
      and are not resolved until the user chooses.
- [x] Deleting on one device while another edits the same record produces a
      manual delete-versus-edit review, not a silent loss.
- [x] A fill-up whose odometer breaks the merged sequence is quarantined and
      excluded from totals and charts; the user can resolve or discard it.
- [x] Sync status distinguishes local-only, pending, synced, conflicted, and
      failed states, with automatic retry on reconnect and a manual retry
      action.
- [x] A dedicated `/sync` screen is reachable from the status control, Settings,
      and review banners on Home and the vehicle screen.
- [x] A same-record conflict opens a responsive side-by-side field diff;
      choosing a version resolves it and resumes sync.
- [x] A quarantined fill-up can be corrected in the normal edit form or
      discarded with confirmation; it stays out of totals until resolved.
- [x] The losing version of a resolved conflict is hidden and retained for
      30 days, then purged.
- [x] A sharing or access change triggers a full scoped resync and removes local
      records that are no longer accessible.
- [x] Signing out asks whether to keep the local workspace or delete it; the
      choice is applied and explained.
- [x] Existing authenticated online behavior and server-side owner/editor/viewer
      isolation are unchanged.
- [x] The app shell still loads offline and local mode adds no network-only
      startup dependency.

## Phases

1. **Local workspace:** introduce a local entity store and outbox, persist all
   entity types, and let the app run without auth or API calls.
   *Implemented 2026-12-10.*
2. **Account linking:** let a local workspace be claimed by an account and
   upload its records idempotently.
   *Implemented 2026-12-10 by reusing the existing idempotent create endpoints;
   the account merge is additive and the local workspace is kept as a recovery
   copy. See [ADR 0019](../decisions/0019-account-linking-local-workspace.md).*
3. **Multi-device sync:** add server change tracking, tombstones, push/pull,
   manual conflict review, and quarantine for out-of-order fill-ups.
   *Milestone 1 (safe sync foundation) implemented 2026-12-10: revisions,
   tombstones, pull/push/resolve, conflict storage, quarantine, access
   versions, the local-first account switch, and `/sync` status/pending/failed
   plus counts. Milestone 2 (conflict diff, resolved history, and review
   banners) implemented 2026-12-10. Milestone 3 (quarantine Correct/Discard,
   the quarantine-aware edit form, and access-edge-case coverage) implemented
   2026-12-10; phase 3 is complete.*

Each phase should be shippable and useful on its own.

## Technical decisions

- **Local store:** IndexedDB through `idb`, with object stores for each entity,
  the outbox, sync metadata, conflicts, and quarantine. TanStack Query remains
  the UI read layer. See [ADR 0017](../decisions/0017-indexeddb-local-store-ios-persistence.md).
- **iOS persistence:** installed home-screen mode is the supported durable
  mode. Request `navigator.storage.persist()` after engagement, retry when
  denied, show the result, and warn when the app is running in a Safari tab.
  Non-installed iOS data is treated as ephemeral. No SQLite WASM/OPFS in this
  phase.
- **Sync protocol:** server-assigned globally monotonic revisions and an
  incremental cursor, tombstones, and a batch push/pull API. The push batch is
  capped at 50 operations, applies one savepoint per operation, and stores
  operation receipts for 30 days. Tombstones are retained indefinitely for the
  first sync version. See [ADR 0018](../decisions/0018-server-issued-change-feed.md).
- **Conflict and quarantine state:** server-owned so every device sees the same
  review queue, mirrored in the local store. Same-record edits and
  delete-versus-edit use manual review; out-of-order fill-ups are quarantined.
  Open conflicts are unique per record; a newer stale operation updates the
  existing conflict. See
  [ADR 0016](../decisions/0016-manual-sync-conflict-resolution.md) and
  [ADR 0021](../decisions/0021-conflict-quarantine-retention-and-history.md).
- **Review UI:** a dedicated `/sync` route shows status, conflicts, quarantine,
  and storage/backup state. Milestone 1 ships the status, pending/failed
  operations, and queue counts; milestone 2 adds the responsive side-by-side
  conflict diff, the read-only resolved history, and inline review banners on
  Home and the vehicle screen. A quarantined fill-up's Correct action opens
  the normal edit form with `?from=sync`; the form explains the quarantine,
  skips only its client-side odometer-order comparison so an unrelated
  correction can be saved, and returns to `/sync`, where the server's verdict
  eventually clears the flag. Discard is a confirmed normal delete (local
  delete plus a queued delete after `sync_ready`, so it works offline). The
  losing conflict version is retained for 30 days, then purged.
- **Access changes:** the server returns an access version and the accessible
  vehicle scope. When either changes, the client resets its cursor, performs a
  full scoped resync, prunes local records outside the scope, and marks
  affected queued writes failed with `access_revoked`. See
  [ADR 0020](../decisions/0020-access-version-scoped-resync.md).
- **First launch:** the local-or-sign-in choice is remembered. Signing in later
  shows a merge preview; records are deduplicated by UUID. During linking a
  same-UUID server record is kept as-is; later edits made on two devices go
  through sync conflict review.
- **Backup:** CSV export remains available in local mode; sync is the automatic
  backup for account users.
- **Account bootstrap:** signed-in mode keeps the existing REST path until the
  first complete pull sets `sync_ready`; after that reads and writes are
  local-first, with REST retained as the bootstrap/legacy/test seam. See
  [ADR 0022](../decisions/0022-local-first-account-mode-sync-ready-bootstrap.md).

## API contract delta

Phase 2 added no endpoint: account linking reuses the existing per-resource
`POST` endpoints, which are idempotent by client UUID. Their current status
codes and validation rules are unchanged.

Phase 3 adds these endpoints (implemented in milestone 1, detailed in
`docs/openapi.yaml`; JSON and query names are snake_case):

- `GET /api/v1/sync/pull?cursor=<opaque>&access_version=<int>&limit=<n>`
  returns records changed after the caller's cursor, tombstones, open
  conflicts with both payloads, resolved conflict summaries inside the
  30-day window, the accessible vehicle scope, the current access version,
  and `next_cursor`/`has_more`. If access changed or the cursor is invalid it
  returns `reset_required: true`, no changes, and the current scope.
- `POST /api/v1/sync/push` accepts up to 50 operations with a stable
  `operation_id`, entity, action, entity id, optional vehicle id, base
  revision, and a full canonical snapshot. It returns per-operation
  `applied`, `duplicate`, `conflict`, `quarantined`, or `rejected` results;
  conflicts still return 200. Batching/auth failures keep their existing
  status codes (401/413/422).
- `POST /api/v1/sync/conflicts/{conflict_id}/resolve` records the chosen
  version (`server` or `local`) and returns the kept record. Replaying the
  same choice is idempotent; a different choice or a changed server revision
  returns 409.
- Entity reads gain `server_revision` (the base for later updates). Fill-up
  reads gain `quarantined_at` and `quarantine_reason`, and the fill-up list
  accepts `include_quarantined` (default false).
- Editing or deleting a quarantined fill-up uses the existing fill-up
  endpoints; the server revalidates the vehicle sequence and clears or keeps
  the quarantine flag. REST creates still reject an out-of-order reading with
  409; only sync push applies and quarantines it.
- Resolved losing versions are retained for 30 days and then purged; `/sync`
  shows the resolved history for that window.

Local-only mode makes no API calls.

## Data and migration notes

- Frontend: the IndexedDB stores from ADR 0017 plus local schema migrations are
  the working copy. The persisted query cache is a secondary cache covering all
  four entity types, not the only local copy.
- Backend: add revision, server cursor, and tombstone support plus
  conflict/quarantine storage and indexes per ADR 0018. Use portable Alembic
  revisions; no SQLite-only DDL. Hard deletes become tombstones while sync is
  enabled.
- Add an access version per user (incremented by ownership/membership changes)
  and an accessible-vehicle scope to the pull response. Keep resolved conflict
  payloads for 30 days, then purge them with a scheduled or sync-time cleanup.
- Account linking assigns ownership to already-created UUIDs without changing
  their ids or duplicating rows: it creates missing records with their client
  UUIDs, treats same-UUID server rows as existing, and keeps the local
  workspace as a recovery copy. Existing account records with other ids are
  left untouched; records that cannot be uploaded stay on the device and
  require an acknowledgement before the workspace switches. No backend schema
  change is needed for this phase.
- Sign-out applies the user's keep-or-delete choice; local-only data is not
  purged merely because no account is attached.
- iOS install and persistence status must be observable, not hidden in browser
  settings. See ADR 0017.

## Verification

- Browser/PWA: first launch offline with no server, local CRUD, reload, restart,
  and upgrade; app shell still loads from cache.
- iOS: installed home-screen install flow, persisted-storage request and status,
  non-installed warning, and data retention through the seven-day Safari purge
  window.
- Unit/component: local store and outbox ordering, idempotent replay, cursor
  pull, tombstone handling, account linking, and conflict outcomes.
- Backend: contract tests for push/pull, revisions, tombstones, duplicate
  operations, and owner/member isolation.
- Multi-client: two devices adding separate fill-ups while offline; after sync
  both are kept and the derived distance uses the ordered log.
- Multi-client: same-record edits produce a manual conflict; deleting on one
  device and editing on another follows the agreed policy.
- Multi-client: an out-of-order fill-up is quarantined, excluded from totals
  and charts, and can be edited or discarded.
- UI: the `/sync` screen, side-by-side conflict diff, quarantine actions, and
  review banners work on mobile and desktop.
- Access: sharing a vehicle, then syncing, pulls its full history; revoking
  access removes it locally after the scoped resync.
- Retention: a resolved losing version remains for 30 days and is then absent
  from the API and local store.
- Regression: existing authenticated online flows and the current offline
  cache/queue behavior.

## Decisions

- Multi-device sync is in scope, not just single-device backup.
- On first launch the user chooses a local workspace or sign-in; accounts are
  optional and used for sync and sharing.
- Signing out asks whether to keep the local workspace or delete it.
- Separate records with distinct ids always merge. Two offline fill-ups at
  600 km and 900 km are both kept; distance is derived from the ordered log, so
  the second entry is 300 km after the first.
- Same-record edits on two devices use manual conflict review; nothing is
  silently overwritten.
- A new fill-up that breaks the merged odometer sequence is quarantined and
  excluded from totals until the user resolves it.

## Open questions

- What is the exact copy and empty-state wording for local-only, fully synced,
  and offline modes? The milestone-1 `/sync` and status wording is provisional.
- Linking treats duplicate-looking records with different UUIDs as separate
  records. How should the product detect and review those later, without
  guessing that two similar fill-ups or vehicles are the same?
- Same-UUID records that already exist on the account are kept as-is during
  linking. Sync now raises conflicts for later edits, but linking itself still
  does not compare fields; review whether that belongs in the merge preview.
- How should the resolved-history list paginate once the 30-day window holds
  many records? Milestone 1 only stores the summaries.
