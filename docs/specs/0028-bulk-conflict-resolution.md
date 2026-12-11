# 0028. Bulk conflict resolution and re-import handling

- Status: In progress
- Date: 2026-12-11
- Related ADRs: [0016 — Manual resolution for sync conflicts](../decisions/0016-manual-sync-conflict-resolution.md),
  [0021 — Conflict and quarantine retention with resolved history](../decisions/0021-conflict-quarantine-retention-and-history.md)

## Problem

Conflicts are resolved one record at a time from `/sync/conflicts/:id`. A user
who has been offline on two devices, or who re-imports a Fuelio file, can end
up with dozens of open conflicts; opening, comparing, and confirming each one
is impractical. `/sync` shows the open conflicts but only as links.

A concrete case is import → delete → re-import. Fuelio GUIDs are preserved as
record ids, so importing the same vehicle again after deleting it creates local
records with the same ids as the server's deleted rows. In local-first mode
this produces:

1. a **vehicle** create against a server tombstone → conflict;
2. child creates rejected as `access_revoked` while the vehicle is still
   tombstoned;
3. once the vehicle is resurrected, changed child records conflict on their
   payload diff, while identical records become duplicates.

The same data is not wrong; it is being re-adopted after a deletion. Users need
a fast, explicit way to reconcile the whole batch without silently losing the
server or device version.

## Goals

- Select one, several, or all open conflicts on `/sync` and apply a resolution
  choice to the selection.
- Group conflicts by vehicle and category (entity and action, for example
  "Add fill-up") with counts, and offer a group-level action.
- Offer both choices in bulk: **Keep server version** (discard the device
  edit) and **Keep this device's version** (apply the device snapshot).
- Handle partial failure: stale (409), forbidden (403), missing (404), and
  network failures leave the affected conflicts open and are reported, never
  silently dropped.
- Make the import-after-delete flow finish cleanly: resolve the vehicle, then
  the dependent records, and leave no failed outbox operations behind.

## Non-goals

- Automatic last-write-wins, field-level merge, or silently resurrecting
  tombstones on create. Manual choice stays the policy
  ([ADR 0016](../decisions/0016-manual-sync-conflict-resolution.md)).
- A "hide/ignore" state that leaves the conflict open on the server.
- Bulk quarantine correction or bulk outbox discard.
- Cross-account resolution; the server continues to enforce vehicle write
  access per conflict.
- A new server batch endpoint in this phase (see API contract delta).

## Acceptance criteria

- [x] Each open conflict can be selected individually; there are select-all
      and clear-selection controls for a group and for all open conflicts.
- [x] Open conflicts are grouped by vehicle, then by category (entity and
      action), with a count on each group and a group-level action.
- [x] A bulk action asks for confirmation with the number of conflicts and the
      choice, and explains that the losing versions stay on the server for the
      30-day retention window.
- [x] Bulk **Keep server version** resolves the selected conflicts to the
      server record/deletion; bulk **Keep this device's version** applies the
      device snapshot.
- [x] Resolution runs online only and reports progress plus a final summary
      with resolved, stale, forbidden, missing, and network-failed counts.
- [x] A stale (409) conflict stays open, is refreshed to its latest server
      revision, and remains selectable; other selected conflicts still resolve.
- [x] After a bulk resolution the local mirror, query caches, sync status, and
      open count update without waiting for the 5-second poll.
- [x] Re-importing a deleted Fuelio vehicle with changed records can be
      reconciled in two bulk steps: keep the device's vehicle version, then
      keep the device's record versions. Blocked operations are requeued
      automatically after the vehicle resurrection.
- [x] Re-importing identical records produces duplicate/no-conflict results,
      not conflicts.
- [ ] The flow is usable on a phone: labelled checkboxes, a visible selection
      bar, and confirmations that do not rely on hover.

## API contract delta

None. This phase reuses
`POST /api/v1/sync/conflicts/{conflict_id}/resolve` for each selected conflict,
with bounded client concurrency and one local apply/sync at the end. No
`docs/openapi.yaml` change is required.

A server-side batch resolve endpoint can be added later if real conflict counts
make per-item requests too slow; it would need its own contract change and
per-item partial-result semantics.

## Data and migration notes

None. Selection and grouping are UI state. Conflicts, revisions, tombstones,
and the 30-day retention remain server-owned and unchanged; no Alembic
revision is needed.

The local apply path needs a bulk variant that writes each resolution result
and invalidates queries once, instead of calling the current per-conflict
apply helper (which triggers a sync per item).

## Verification

- Unit tests for grouping, selection, per-item failure classification, and the
  bulk apply helper (including a mix of 200, 409, and 403 results).
- Component tests for `/sync`: select all in a group, mixed selection,
  confirmation copy, progress, and the partial-failure summary.
- Sync integration test for the re-import scenario using the existing Fuelio
  fixture: delete a vehicle, re-import with changed records, resolve the
  vehicle locally, retry dependent operations, resolve record conflicts
  locally, and assert the final server state.
- Manual mobile/PWA check of the selection and confirmation flow.

## Decisions

- **Dismiss = keep server version.** Bulk dismissal resolves the selection to
  the server record/deletion; there is no hide-without-resolving state.
- **Grouping is vehicle → entity/action.** Group headers offer select-all and
  group-level Keep server / Keep device actions.
- **Dependents auto-retry.** After a vehicle conflict resolves to the device
  version, failed `access_revoked` operations for that vehicle are reset to
  pending and synced before the record conflicts are reviewed.
- **Import links to filtered review.** The import completion screen syncs,
  counts the conflicts created by the imported records, and links to `/sync`
  filtered to them (with a "Show all conflicts" escape).
