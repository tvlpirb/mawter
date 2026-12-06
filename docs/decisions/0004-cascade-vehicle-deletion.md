# 0004. Cascade permanent vehicle deletion

- Status: Accepted
- Date: 2026-12-04
- Supersedes: —
- Superseded by: —

## Context

Vehicles are archived rather than deleted immediately, and an archived vehicle
can be permanently deleted. A vehicle owns fill-ups, maintenance records,
trips, and future log types. Once the vehicle is purged, keeping those rows
would leave orphaned records with no owner and no meaningful UI.

The alternatives are to block permanent deletion while logs exist, detach and
keep the logs, soft-delete the logs, or cascade the delete.

## Decision

Permanently deleting an archived vehicle also permanently deletes all records
owned by that vehicle: its fill-ups, maintenance records, trips, and any
future vehicle-owned data. The API exposes permanent deletion only for archived
vehicles (`DELETE /api/v1/vehicles/{vehicle_id}`), requires a confirmation
that names the vehicle and states that its history will be removed, and
returns `204`. Vehicle-owned tables declare `ON DELETE CASCADE` foreign keys to
`vehicles`.

## Consequences

- Purging a vehicle is complete and leaves no orphaned rows.
- Permanent deletion is irreversible and destroys history. The default action
  is archive, and the permanent delete path needs a strong confirmation.
- Every future table that owns vehicle data must declare a cascading foreign
  key to `vehicles`; this is a standing migration invariant.
- Audit or export features added later must run before a purge or accept data
  loss.
- Deleting a vehicle with a large history is a non-trivial transaction, which
  is acceptable for a single-user app.

## Alternatives considered

- **Block deletion while logs exist** — rejected: tedious, and it pushes users
  into manually deleting every related record.
- **Detach and keep the logs** — rejected: orphaned rows are meaningless and
  complicate every query.
- **Soft-delete the logs** — rejected: keeps hidden data forever with no
  owner-facing use case.
