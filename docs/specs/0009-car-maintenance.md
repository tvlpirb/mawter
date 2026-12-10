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
- Choose the service from a searchable, fuzzy-filtered list of presets, with a
  free-text custom option, instead of scanning a long native select.
- Show a maintenance log on the vehicle screen and include entries in Activity.
- Fold maintenance costs into vehicle and fleet statistics.
- Remind owners what is due by time and/or distance.
- Work offline with the same queue-and-sync behaviour as fill-ups.

## Non-goals

- OBD integration and a vendor directory. Local receipt/PDF attachments are
  specified in [0020](0020-local-attachments-and-records.md).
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

### Stage 4 — Multi-service records

Detailed brief: [0013 — Multi-service maintenance records](0013-multi-service-maintenance.md).

- One record can mark several service types done (for example an oil change
  plus the oil filter), with one primary type for display.
- A record membership table stores every included type; existing records are
  backfilled with one entry.
- Reminders, schedule rows, search, and per-service histories match any
  included type; costs and Activity still count the record once.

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
- [x] The service field searches presets fuzzily as the user types, keeps
      keyboard selection with the arrow keys and Enter, and offers the typed
      text as a custom service; the same control adds extra services.
- [x] On phones the option list stays in the page flow and the field scrolls
      to the top, so the keyboard does not hide it. A clear (×) button resets
      the search without changing the chosen service.
- [x] The Also done picker stays open after each choice so several services
      can be added in one go; Done closes it. A record still has one primary
      service.

**Stage 2**

- [x] A reminder can be created with a time interval, a distance interval, or
      both.
- [x] Due state is computed from the latest matching service record.
- [x] Overdue and due-soon states are visible on the vehicle screen.
- [x] Editing or deleting a record updates reminder state immediately.

**Stage 3**

- [x] A record can optionally list items whose costs sum to its total.
- [x] Records without items continue to work unchanged.
- [x] Adding an item focuses its name field; Enter moves from the name to the
      cost, and Enter in the cost dismisses the keyboard instead of submitting
      the form.

**Stage 4**

- [x] A record can mark several service types done, with one primary type.
- [x] Reminders and histories match every included type.
- [x] Existing records remain valid with a single type.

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
  offline queue/replay, fuzzy service search and keyboard selection, and item
  Enter focus behavior.
- Manual: log, edit, delete, go offline and sync, check reminders per stage.

## Decisions

- Start with one record per service; add itemised breakdown later while
  keeping `cost` authoritative.
- Reminders are time and/or distance, derived from the last service (ADR 0013).
- Service types come from presets plus a custom free-text option. The picker
  filters presets with fuzzy subsequence matching as the user types; Enter in
  the picker selects and never submits the form.
- Inline item rows own the Enter key: name → cost, then blur. Adding an item
  focuses the new name field.
- On phones the option list is in the page flow and the field scrolls to the
  top when focused, so the keyboard cannot cover the list. A clear button
  resets the search text; it does not change the chosen service.
- The Also done picker stays open across choices so several services can be
  added in one pass, with an explicit Done action. The primary picker closes
  on selection because a record has exactly one primary service.
- Maintenance costs appear in statistics and Activity from stage 1.

## Open questions

- Whether "not started" reminders should seed from the vehicle's creation date
  and starting odometer, or wait for the first logged service.
- Whether Home should surface a single "most urgent" maintenance item.
