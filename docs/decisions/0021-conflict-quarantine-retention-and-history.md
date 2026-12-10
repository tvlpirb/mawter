# 0021. Conflict and quarantine retention with resolved history

- Status: Accepted
- Date: 2026-12-10
- Supersedes: —
- Superseded by: —

## Context

Manual conflict review ([ADR 0016](0016-manual-sync-conflict-resolution.md))
needs both versions kept until the user chooses, and an out-of-order fill-up
must stay stored while it is quarantined. Keeping conflict payloads and
operation receipts forever would grow without bound; deleting them immediately
would hide what happened and make a late device unable to show the losing side.

## Decision

- The server owns conflicts and quarantine; every device of the account mirrors
  the same review queue through pull.
- An unresolved conflict is unique per `(user, entity, entity_id)`. A newer
  stale operation for the same record updates that open conflict in place
  instead of creating a second row.
- Resolving a conflict records `server` or `local`, the resolution time, and
  returns the kept record. Repeating the same choice is idempotent; choosing
  the other side returns 409. A local resolution against a changed server
  revision returns 409 with the current version.
- Resolved conflict payloads and processed operation receipts are retained for
  30 days and purged during pull. Pull returns resolved summaries (entity,
  action, choice, resolved time) within that window so `/sync` can show a
  read-only "Recently resolved" history; the losing payload is not returned.
- Clients replace their conflict mirror on each pull and prune resolved local
  entries past the server's `retention_cutoff`.
- Quarantine is a fill-up field (`quarantined_at`, `quarantine_reason`), not a
  separate entity. Quarantined fill-ups participate in ordering but are
  excluded from totals, charts, logs, and CSV until corrected or discarded.
- Tombstones are retained indefinitely in this sync version.

## Consequences

- Storage stays bounded for conflicts and receipts while both versions remain
  available long enough to review.
- A device that has not synced for more than 30 days may miss resolved history;
  it still receives every current record and tombstone.
- The `/sync` screen has a finite resolved-history section; milestone 1 only
  shows queue counts, with the diff and history screens following.
- Purging runs at sync time, so retention is approximate to the next pull.

## Alternatives considered

- **Keep conflicts forever** — rejected: unbounded storage and no product need.
- **Delete a conflict as soon as it is resolved** — rejected: other devices and
  the user lose the record of what changed.
- **A separate quarantine table** — rejected: duplicate state and another sync
  array to reconcile; the fill-up row already owns its review state.
