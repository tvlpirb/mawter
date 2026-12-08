# 0010. Maintenance reminders

- Status: In progress
- Date: 2026-12-08
- Related ADRs: [0013 — Maintenance reminders are derived](../decisions/0013-derived-maintenance-reminders.md),
  [0012 — Authentication and data isolation](../decisions/0012-authentication-and-data-isolation.md),
  [0011 — Local-first offline sync](../decisions/0011-local-first-offline-sync.md)
- Parent: [0009 — Car maintenance](0009-car-maintenance.md) (stage 2)

## Problem

Owners know what maintenance was done but not what is due next. Without
reminders the app is a history, not a maintenance aid.

## Goals

- Define reminders per vehicle: a specific due date, an interval in days
  and/or km, or both.
- Derive due state from the latest matching service, falling back to a
  baseline stored on the reminder.
- Show overdue/due-soon status on the vehicle, in the Vehicles list, and on
  Home.
- Create or update a reminder while logging a service.
- Work offline like the other maintenance writes.

## Non-goals

- Push or email notifications.
- Per-reminder, user-tunable thresholds.
- Recurring calendar rules (RRULE) or multiple reminders per service type.
- Fleet-wide reminder dashboards.

## Model

One reminder per vehicle + service type.

`maintenance_reminders`: id (UUID), vehicle_id (FK cascade), service_type
(80), interval_days (nullable, > 0), interval_km (nullable, > 0), due_on
(specific date, nullable), baseline_at (date), baseline_odometer_km
(nullable, >= 0), timestamps.
Checks: at least one of due_on / interval_days / interval_km; unique
`(vehicle_id, service_type)`.

Creating a reminder without a baseline defaults `baseline_at` to the vehicle's
creation date and `baseline_odometer_km` to its starting odometer.

## Due state (derived, ADR 0013)

For a reminder, find the latest maintenance record with the same
`service_type` (exact match):

- Record exists: `base_date = performed_at`, `base_km = odometer_km`.
- Otherwise: `base_date = baseline_at`, `base_km = baseline_odometer_km`.

A reminder with `due_on` set is a one-off deadline: status follows that date
directly, and it becomes **completed** when a matching service is logged after
the reminder was created.

Otherwise, compute per dimension:

- Date: `due_date = base_date + interval_days`.
- Distance: `due_km = base_km + interval_km` (only if both are known).

Current odometer = the greatest of the vehicle's latest fill-up odometer,
latest maintenance odometer, and starting odometer.

Status (worst dimension wins):

- **Overdue**: today > due_date, or current odometer >= due_km.
- **Due soon**: within 14 days, or within 500 km (fixed constants).
- **Upcoming**: otherwise.
- **Not started**: a distance interval with no known base odometer and no
  matching record.
- **Completed**: a due-date reminder with a matching service logged after
  creation (never counts as overdue/due soon).

## Acceptance criteria

- [x] A reminder can be created with a day interval, a km interval, a specific
      due date, or a combination; duplicates per service type are rejected.
- [x] A specific-date reminder becomes completed when a matching service is
      logged after it was created.
- [x] Baseline defaults are applied when omitted on create.
- [x] Due state is computed from the latest matching service record, ignoring
      the baseline once a service exists.
- [x] Editing or deleting a service record updates due state immediately.
- [x] The vehicle's Maintenance tab shows a schedule per service with the
      last service and next due, and supports add, edit, and delete.
- [x] The Vehicles list shows the worst status per vehicle (overdue/due soon).
- [x] Home shows the most urgent scheduled services for the selected
      vehicle, linking to the full schedule.
- [x] Logging a service can optionally create or update its reminder in one
      step.
- [x] Reminder writes queue and sync offline.
- [x] Owner/editor can write; viewers can read.

## API contract delta

- `GET|POST /api/v1/vehicles/{vehicle_id}/maintenance-reminders`
- `PATCH|DELETE /api/v1/vehicles/{vehicle_id}/maintenance-reminders/{reminder_id}`
- Schemas `MaintenanceReminderCreate/Update/Read/List`; `id` accepted on
  create for idempotent replays; 409 for a duplicate service type; 401/403 as
  for the other resources.

## Data and migration notes

- New migration creating `maintenance_reminders` with the cascade FK, checks,
  and unique constraint; portable DDL (batch mode where SQLite needs it).
- No change to `maintenance_records`.

## Verification

- Unit tests for due-state derivation: record vs baseline, date-only,
  distance-only, both, thresholds, not started.
- Backend CRUD, uniqueness, validation, and access tests; contract test.
- Component tests for the reminder list/form, Vehicles badge, Home nudge, and
  inline reminder fields.
- Offline queue/replay test for reminder writes.

## Decisions

- Baseline lives on the reminder so a reminder is useful before the first
  logged service.
- Fixed due-soon thresholds (14 days / 500 km).
- Status appears on the vehicle Maintenance tab, the Vehicles list, and Home.
- Reminders can be managed directly and created inline while logging.

## Open questions

- Whether to allow snoozing a reminder until a date/odometer.
- Whether a service record for a custom type should match reminders by
  normalized (case-insensitive) text.
