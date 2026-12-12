# 0018. Better reminder UI

- Status: In progress
- Date: 2026-12-09
- Related ADRs: [0013 — Maintenance reminders are derived](../decisions/0013-derived-maintenance-reminders.md),
  [0011 — Local-first offline sync](../decisions/0011-local-first-offline-sync.md)
- Parent: [0010 — Maintenance reminders](0010-maintenance-reminders.md)

## Problem

Reminders are only visible inside one vehicle's Maintenance tab and a small
Home nudge. A row gives a service name and a single due value but not *why* it
is due, which trigger is close, or whether the odometer reading is fresh. The
reminder form exposes a due date, day interval, kilometre interval, and
baseline all at once, making the common cases harder than they should be.

## Goals

- Add a dedicated Reminders screen across vehicles, with a vehicle filter and
  status groups.
- Make rows explain the next due date/distance, countdown, source, progress,
  and odometer freshness.
- Give the form clear trigger modes (one-off date, days, distance, both),
  presets, and a live next-due preview.
- Use the same fuzzy-searchable service picker as the maintenance form so
  preset and custom service entry behaves consistently.
- Add reminder summaries with counts and links on Home and the vehicle screen.

## Non-goals

- Snooze, pause, bulk actions, or new quick actions.
- Email, push, or background notification delivery.
- New reminder types, multiple reminders per service, or schema changes.
- Per-reminder notification preferences.

## Acceptance criteria

- [x] `/service` (with `/reminders` as a legacy redirect) lists every configured reminder across active vehicles,
      grouped by Overdue, Due soon, Upcoming, Not started, and Completed.
- [x] A vehicle filter narrows the screen; the filter is URL-addressable.
- [x] Rows show the service, vehicle, status, last service, separate date and
      distance due values, countdowns, progress, source (last service or
      baseline), and current odometer freshness where available.
- [x] Each row links to the service history or vehicle; reminders can be
      edited and delete remains available.
- [x] The vehicle Maintenance schedule uses the enriched row details while
      retaining Done, Edit, Delete, Log service, and View history.
- [x] The reminder form offers **Date**, **Days**, **Distance**, and **Both**
      modes with only the relevant fields and common presets.
- [x] The service field uses the shared fuzzy-searchable picker; presets and
      custom text round-trip on edit, and Enter never submits the form.
- [x] A live preview shows the next due value, status, and whether it is based
      on the last service or the baseline; invalid/incomplete input explains
      what is missing.
- [x] Baseline fields move into an advanced section; the current odometer hint
      remains available.
- [x] Editing round-trips the existing trigger into the matching mode and
      writes nulls for fields outside the chosen mode.
- [x] Home shows reminder counts and a link to the reminders screen; the
      vehicle screen shows a summary bar with counts and the next reminder.
- [x] Empty, loading, error, and offline-cached states are covered.

## API contract delta

None. Fleet reminders use the existing per-vehicle reminder endpoint; no
`docs/openapi.yaml` change.

## Data and migration notes

None. The fleet data hook gains reminder queries; no table or column changes.

## Verification

- Unit tests for countdown/source/progress helpers and fleet reminder grouping.
- Component tests for the Reminders screen (filter, groups, empty state),
  enriched schedule rows, trigger modes/payload/preview, and summary links.
- Manual: switch vehicles, open a reminder, edit each trigger mode, confirm
  Home/vehicle counts, and test offline from the persisted cache.

## Decisions

- The fleet overview is the Service tab (`/service`, with `/reminders`
  redirecting) opened from Home and vehicle
  schedules, not a sixth bottom tab.
- Trigger modes are explicit: one-off date, days, distance, or both intervals.
  A one-off date and a recurring interval are not mixed, avoiding the backend's
  date-precedence ambiguity.
- The form preview derives status from the same reminder logic the schedule
  uses, so the preview and saved reminder cannot disagree.
- Service entry reuses the maintenance form's combobox instead of a native
  select, so fuzzy search, custom text, and keyboard behavior match.
- Home and the vehicle screen show counts and links backed by the same
  per-vehicle schedule data.

## Open questions

- Should the next pass add snooze/pause/bulk actions once this layout lands?
- Which email lead times and per-reminder notification controls should the
  future delivery UI expose?
