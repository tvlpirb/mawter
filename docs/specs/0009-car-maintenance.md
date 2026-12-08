# 0009. Car maintenance

- Status: In progress
- Date: 2026-12-08
- Related ADRs: [0012 — Authentication and data isolation](../decisions/0012-authentication-and-data-isolation.md),
  [0013 — Maintenance reminders are derived](../decisions/0013-derived-maintenance-reminders.md),
  [0011 — Local-first offline sync](../decisions/0011-local-first-offline-sync.md)

## Problem

The app tracks fuel but not upkeep. Owners cannot record services, see what was
done and when, or know what is due next, and their cost picture omits
maintenance.

## Goals

- Record maintenance per vehicle: type, date, odometer, cost, vendor, notes.
- Show a maintenance log on the vehicle screen and include entries in Activity.
- Fold maintenance costs into vehicle and fleet statistics.
- Remind owners what is due by time and/or distance.
- Work offline with the same queue-and-sync behaviour as fill-ups.

## Non-goals

- Receipt attachments, OBD integration, vendor directory.
- Push/email notifications (reminders are shown in-app).
- Fleet-wide maintenance scheduling rules.
- Multi-user assignment of maintenance tasks.

## Delivery stages

This feature ships in stages; each is independently usable.

### Stage 1 — Maintenance records

- One record per service (no line items yet).
- Schema: `maintenance_records` (id, vehicle_id, service_type, performed_at,
  odometer_km, cost, vendor, notes, timestamps).
- API nested under vehicles; read for any member, write for owner/editor.
- Client-generated UUIDs and offline queueing, matching fill-ups.
- Vehicle detail gains a maintenance log and an add/edit form; Activity and
  statistics include maintenance.

### Stage 2 — Reminders

Detailed brief: [0010 — Maintenance reminders](0010-maintenance-reminders.md).

- Schema: `maintenance_reminders` (id, vehicle_id, service_type,
  interval_days, interval_km, timestamps); at least one interval required.
- Due state derived from the latest matching record (ADR 0013).
- Due-soon/overdue badges on the vehicle screen; manage reminders there.
- Optional Home nudge when something is overdue.

### Stage 3 — Itemised services

- Optional `maintenance_items` per record (name, cost) as a breakdown; the
  record's `cost` remains the authoritative total.
- Migration adds the table; existing records are valid with no items.

## Acceptance criteria

**Stage 1**

- [x] A vehicle lists its maintenance records, newest first.
- [x] Records can be created, edited, and deleted; fields validate (type,
      date not more than a day ahead — client time-zone tolerance — and cost
      and odometer not negative).
- [x] Each record shows type, date, odometer, cost, and vendor.
- [x] Activity includes maintenance alongside fill-ups.
- [x] Statistics include maintenance spend (total and per distance) and a
      period chart.
- [x] Records and edits work offline and sync like fill-ups.
- [x] Only vehicle owner/editors can write; viewers can read.

**Stage 2**

- [x] A reminder can be created with a time interval, a distance interval, or
      both.
- [x] Due state is computed from the latest matching service record.
- [x] Overdue and due-soon states are visible on the vehicle screen.
- [x] Editing or deleting a record updates reminder state immediately.

**Stage 3**

- [ ] A record can optionally list items whose costs sum to its total.
- [ ] Records without items continue to work unchanged.

## API contract delta

- `GET|POST /api/v1/vehicles/{vehicle_id}/maintenance`
- `PATCH|DELETE /api/v1/vehicles/{vehicle_id}/maintenance/{record_id}`
- Stage 2 adds `GET|POST .../maintenance-reminders` and
  `PATCH|DELETE .../maintenance-reminders/{reminder_id}`.
- Schemas `MaintenanceRecordCreate/Update/Read/List`, later
  `MaintenanceReminderCreate/Update/Read`; `id` accepted on create for
  idempotent replays. 401/403 like the existing resources.

## Data and migration notes

- Port of the existing pattern: UUID primary key, `vehicle_id` FK with
  `ON DELETE CASCADE`, timestamps, checks on non-negative values, index on
  `(vehicle_id, performed_at)`.
- Stage 3 adds `maintenance_items` with a cascading FK to records.
- Migrations stay portable (batch mode where SQLite needs it).

## Verification

- Backend: CRUD, ordering, validation, access control, contract tests.
- Frontend: form validation, list rendering, Activity and stats integration,
  offline queue/replay.
- Manual: log, edit, delete, go offline and sync, check reminders per stage.

## Decisions

- Start with one record per service; add itemised breakdown later while
  keeping `cost` authoritative.
- Reminders are time and/or distance, derived from the last service (ADR 0013).
- Service types come from presets plus a custom free-text option.
- Maintenance costs appear in statistics and Activity from stage 1.

## Open questions

- Whether "not started" reminders should seed from the vehicle's creation date
  and starting odometer, or wait for the first logged service.
- Whether Home should surface a single "most urgent" maintenance item.
