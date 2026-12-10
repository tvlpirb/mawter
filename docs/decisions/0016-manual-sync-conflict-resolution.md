# 0016. Manual resolution for sync conflicts

- Status: Accepted
- Date: 2026-12-10
- Supersedes: —
- Superseded by: —

## Context

With multi-device offline sync ([ADR 0015](0015-local-first-multi-device-sync.md)),
two devices can change data before either sees the other. Most changes are not
conflicts: two new fill-ups have distinct client-generated UUIDs and both should
be kept. Distances are derived from the ordered log rather than stored on each
record, so an entry at 600 km followed by one at 900 km naturally becomes a
300 km step.

The cases that need a policy are edits to the same record, delete-versus-edit,
and new fill-ups whose odometer contradicts the merged sequence. The product
decision is to avoid silently overwriting or dropping data.

## Decision

- Separate records with distinct ids always merge. No conflict is raised just
  because two devices added fill-ups offline.
- When the same record is edited on two devices, keep both versions and require
  manual review. The user chooses the version to keep; there is no automatic
  last-write-wins.
- Deleting on one device while editing on another is also a manual
  delete-versus-edit review; the user confirms deletion or restores the edited
  record.
- A newly synced fill-up that breaks the merged odometer sequence is
  quarantined. It stays stored but is excluded from totals, charts, and
  statistics until the user resolves or discards it.
- Conflict and quarantine states are visible in the sync UI and can be retried
  or resolved.

The feature behavior is defined in
[spec 0019](../specs/0019-local-first-optional-sync.md).

## Consequences

- The backend must retain enough version history for a user to compare same-record
  edits, or the client must preserve both versions locally and reconcile them.
- The UI needs a dedicated sync screen with side-by-side conflict review,
  quarantine editing/discarding, and sync states for both.
- Nothing is silently lost, but unresolved conflicts can delay statistics and
  require user attention.
- Resolved losing versions are retained for 30 days, then purged.

## Alternatives considered

- **Last-write-wins per record** — rejected: simple, but silently discards a
  legitimate edit made on another device.
- **Automatic field-level merge** — rejected for this phase: surprising field
  combinations and much higher complexity.
- **Reject or silently reorder out-of-order fill-ups** — rejected: can lose a
  real reading or hide a data-entry error instead of letting the user decide.
