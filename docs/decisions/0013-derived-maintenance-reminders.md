# 0013. Maintenance reminders are derived

- Status: Accepted
- Date: 2026-12-08
- Supersedes: —
- Superseded by: —

## Context

Maintenance reminders could be stored as explicit due dates/odometers that the
app updates when a service is logged, or computed from the last service
record plus an interval. Stored schedules drift when records are edited,
backdated, or deleted, and need repair logic.

## Decision

- A reminder is configuration only: vehicle, service type, a specific due
  date, an interval in days and/or kilometres (at least one trigger
  required), and an optional baseline date/odometer used before any matching
  service exists.
- Due state is **derived on read** from the latest matching maintenance record:
  `due_date = performed_at + interval_days`, `due_km = odometer_km +
  interval_km`. With no matching record, the reminder's baseline is used
  instead; a distance reminder with no known base odometer is *not started*.
- A specific `due_on` date is a one-off deadline; a matching service logged
  after the reminder's creation marks it *completed*.
- Status is computed against today's date and the vehicle's current odometer:
  overdue, due soon (within 14 days or 500 km), or upcoming.
- No stored due state, no background jobs, no notification scheduling in the
  first iteration.

## Consequences

- Editing or deleting a service record immediately corrects its reminder; no
  reconciliation code.
- Status is only as fresh as the locally known odometer — which is the latest
  recorded fill-up or maintenance odometer.
- Notifications, if added, must recompute at delivery time rather than trust a
  stored date.

## Alternatives considered

- **Stored due dates updated on write** — rejected: drifts and needs repair.
- **Calendar recurrence rules (RRULE)** — rejected as overkill for a per-vehicle
  service interval.
