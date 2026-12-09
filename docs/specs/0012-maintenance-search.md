# 0012. Maintenance search and per-service history

- Status: In progress
- Date: 2026-12-09
- Related ADRs: [0011 — Local-first offline sync](../decisions/0011-local-first-offline-sync.md)
- Parent: [0009 — Car maintenance](0009-car-maintenance.md)

## Problem

A growing service log is hard to scan, and records for one recurring service
are mixed into the full timeline. Owners cannot quickly answer "when did I
last replace the air filter, and what has it cost over time?".

## Goals

- Filter the vehicle's service history by a text query across service, vendor,
  notes, item names, and date.
- Open a dedicated history for one service type from a record or the schedule,
  showing its records, spend, last service, and next due.
- Keep both views working from the persisted cache while offline.

## Non-goals

- Server-side search, full-text indexing, or cross-vehicle search.
- Saved filters, sorting controls, or date-range pickers.
- Searching the fuel log or Activity feed (separate follow-up).

## Acceptance criteria

- [x] The maintenance history shows a search field when records exist.
- [x] The query filters case-insensitively by service label, vendor, notes,
      item name, or the record's date.
- [x] An empty result states that no records match and leaves the log intact.
- [x] Select-all and bulk delete operate on the currently filtered records.
- [x] A service name links to its per-service history.
- [x] The schedule's actions menu offers **View history** for each service.
- [x] The per-service screen shows record count, total cost, last service
      (date and odometer), next due state, and every matching record newest
      first.
- [x] The screen offers **Log service** and **Edit/Add reminder** prefilled for
      that service, and links each record to edit.
- [x] Archived vehicles remain read-only.

## API contract delta

None — both views derive from existing maintenance, reminder, and fill-up
reads.

## Data and migration notes

None.

## Verification

- Component tests: search filtering and no-match state, service link href, and
  the per-service summary/records with a derived due state.
- Manual: search from a cached log offline, then open a service history and
  confirm the actions prefill the right service type.

## Open questions

- Should search also cover Activity, and should service history gain its own
  filter or chart later?
