# 0013. Multi-service maintenance records

- Status: In progress
- Date: 2026-12-09
- Related ADRs: [0013 — Maintenance reminders are derived](../decisions/0013-derived-maintenance-reminders.md),
  [0011 — Local-first offline sync](../decisions/0011-local-first-offline-sync.md)
- Parent: [0009 — Car maintenance](0009-car-maintenance.md)

## Problem

A maintenance record currently marks exactly one service type done. Real jobs
often cover several — an oil change usually includes the oil filter — so only
one of the two histories and reminders is updated. Owners either log duplicate
records or leave a reminder falsely overdue.

## Goals

- Let one record mark several service types as done, with one primary type for
  display and navigation.
- Treat every included type as completed for reminders, schedule rows, search,
  and per-service history.
- Keep the record's cost counted once in statistics and Activity.
- Remain backward compatible with existing records and clients.

## Non-goals

- Per-line-item service types, or splitting a record's cost across services.
- Bundle definitions in templates or automatic related-service suggestions.
- Automatically creating reminders for additional services.
- Changing the one-reminder-per-service-type rule.

## Acceptance criteria

- [x] A record exposes `service_types`, always containing its primary
      `service_type`.
- [x] Creating a record without `service_types` stores just the primary;
      creating with several stores a deduplicated set with the primary first.
- [x] Updating `service_types` replaces the set; a new primary is always
      included. Existing records are backfilled with one membership.
- [x] A matching service record resets every reminder whose type it includes.
- [x] Each included type appears as its own schedule row with the record as
      its last service.
- [x] Each included type's service history lists the shared record.
- [x] Search matches any included service label, and the log and Activity show
      the additional services.
- [x] Statistics still count the record once.
- [x] The maintenance form can add and remove additional preset services,
      preloads them when editing, and includes them in its payload.
- [x] Create/edit works offline and replays the set when synced.

## API contract delta

- `MaintenanceRecord` gains `service_types` (array of strings, primary first).
- `MaintenanceRecordCreate.service_types` is optional; omitted means
  `[service_type]`. All entries are trimmed, deduplicated, 1–80 characters;
  the primary is added if missing.
- `MaintenanceRecordUpdate.service_types` is optional and replaces the set;
  `null` and empty arrays are rejected. Updating only `service_type` adds the
  new type to the existing set.

## Data and migration notes

- New `maintenance_record_services` table: `record_id` (FK, cascade),
  `service_type`, composite primary key, index on `service_type`. The existing
  `service_type` column stays as the primary/display type.
- Migration `0010_multi_service_maintenance` backfills one row per existing
  record from its `service_type`; downgrade drops the table.
- The table is portable (no SQLite-only DDL).

## Verification

- Backend: create/read/update sets, primary normalization, invalid sets,
  cascade, backward compatibility, contract tests.
- Frontend: form add/remove and payload, derived reminders for secondary
  types, schedule rows, per-service history, search across types, offline
  replay.
- Manual: log an oil change plus filter, confirm both reminders reset and both
  histories show the job.

## Open questions

- Should the form apply a newly entered reminder interval to every included
  service, rather than only the primary? Start with the primary and revisit.
