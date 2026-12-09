# 0015. Global search

- Status: In progress
- Date: 2026-12-09
- Related ADRs: [0011 — Local-first offline sync](../decisions/0011-local-first-offline-sync.md),
  [0007 — Client-side routing](../decisions/0007-client-side-routing.md)

## Problem

Search only exists inside one vehicle's maintenance log. Finding a fill-up,
service, or vehicle by station, vendor, note, plate, or service name means
navigating vehicle by vehicle.

## Goals

- Search vehicles, fill-ups, and maintenance across every vehicle, including
  archived ones, from one screen.
- Make search reachable from every top-level tab and with `/` or
  `Cmd/Ctrl+K`.
- Work from the persistent offline cache.
- Show grouped, ranked results that link to the right screen.

## Non-goals

- Server-side search or new API endpoints.
- Searching reminders, templates, or future trips (add as they ship).
- Saved searches, filters, or fuzzy typo correction.

## Acceptance criteria

- [x] `/search` shows a labelled search input and grouped results for
      vehicles, fill-ups, and maintenance.
- [x] Every whitespace-separated term must match somewhere in an item
      (case-insensitive) across its searchable fields:
      vehicle identity, name/make/model/year/plate/notes; fill-up station,
      notes, date, and odometer; maintenance service labels, vendor, notes,
      date, item names, and odometer.
- [x] Vehicle name matches rank first; log results are newest first.
- [x] Results show enough context (vehicle, date, service/label, cost or
      odometer) and link to the vehicle, fill-up log, or service history.
- [x] Empty query shows a prompt; no matches shows a clear empty state;
      loading and error states are explicit.
- [x] Search reads from cached queries and keeps working offline.
- [x] A search control is available from Home, Vehicles, Stats, Activity, and
      Settings.
- [x] `/` focuses or opens search when the user is not typing; `Cmd/Ctrl+K`
      does the same everywhere.

## API contract delta

None — reuse `GET /api/v1/vehicles?status=all` and the existing nested lists.

## Data and migration notes

None.

## Verification

- Unit tests for token matching, ranking, archived vehicles, and field
  coverage.
- Component tests for grouped result links, empty query, no matches, and the
  search entry point.
- Manual: search with a cached/offline app, open a maintenance result, and
  return with back.

## Open questions

- Should a single letter search immediately, or wait for two characters?
  Start with immediate results, capped per group.
