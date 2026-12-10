# 0020. Access-version scoped resync

- Status: Accepted
- Date: 2026-12-10
- Supersedes: —
- Superseded by: —

## Context

A device pulls changes after its cursor. Sharing a vehicle, revoking access, or
deleting a vehicle changes what the device is allowed to see, and those records
may be older than the cursor. Cursors alone cannot express "your scope
changed", and vehicle tombstones would reveal nothing useful once the vehicle
is out of scope.

## Decision

- Every user has an `access_version`, incremented atomically when their
  accessible vehicle set changes (membership add/remove, owner transfer,
  first-user claim, and vehicle soft-delete for the owner and every member).
- `GET /api/v1/sync/pull` returns the current `access_version` and the
  accessible vehicle `scope` (active and archived, excluding tombstones).
- A client sends the version from its last pull. A mismatch returns
  `reset_required: true` with no changes; the client prunes every local
  vehicle and child outside the returned scope, resets its cursor to zero,
  and pulls again.
- Pending writes for out-of-scope vehicles are marked `failed` with
  `access_revoked` and can be discarded from `/sync`. The server rejects such
  writes as `access_revoked` if they still arrive.
- Vehicle deletions are delivered as access resets and scope pruning, not as
  tombstones. Child tombstones remain in the feed for ordinary deletes.
- A vehicle resurrected by resolving a conflict bumps the vehicle and child
  revisions and the affected users' access versions again.

## Consequences

- Access changes cost a full scoped resync, but the client never keeps records
  it can no longer read, and no per-device cursor acknowledgement is needed.
- Clients must persist the access version and scope with the cursor.
- Revoked offline work is visible instead of silently dropped.
- New sharing endpoints must call the access-version helper; there is no
  sharing UI yet, so the data layer and tests exercise it.

## Alternatives considered

- **Per-vehicle tombstones for revoked access** — rejected: deletion and
  revocation look the same to the client, and out-of-scope rows would still be
  delivered.
- **Cursor-only sync with a periodic full snapshot** — rejected: revocation
  could remain invisible until the next snapshot.
- **Server-side per-device acknowledgement** — deferred: more state and a
  protocol change for little benefit at this scale.
