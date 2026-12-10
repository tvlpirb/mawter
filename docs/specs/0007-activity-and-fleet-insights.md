# 0007. Activity feed and fleet insights

- Status: In progress
- Date: 2026-12-07
- Related ADRs: [0006 — Canonical metric storage](../decisions/0006-canonical-metric-storage.md),
  [0010 — Server-state caching](../decisions/0010-server-state-caching.md)

## Problem

The Activity tab is a stub, statistics are locked to a single vehicle, and
there is no way to narrow statistics to a time window. A fuel-and-mileage
tracker needs a cross-vehicle history and comparable, time-scoped totals.

The fleet view also stops at coarse all-or-nothing ranges: it cannot isolate a
season, a trip, or one car, and a single fleet total hides which months drove
the spend. Owners need a finer window, a monthly breakdown, and a vehicle
scope that can include all, some, or none of the cars.

## Goals

- Turn Activity into a cross-vehicle feed of fill-ups, grouped by month,
  newest first, showing vehicle, date, odometer, cost, and economy.
- Add an "All vehicles" view to statistics alongside the per-vehicle view.
- Offer fine-grained periods: last 3, 6, or 12 months, this month, this year,
  last year, all time, and a custom start/end window.
- Let the fleet view choose which vehicles to include (all, some, or none) and
  recompute every total and chart for that scope.
- Show a monthly breakdown of fill-ups, fuel spend, maintenance, total spend,
  distance, and economy, plus a monthly spend chart. Bounded windows include
  months with no activity.

## Non-goals

- Maintenance or expense entries in Activity (those come later).
- A month-by-month comparison of individual vehicles side by side.
- Exporting the monthly table or charts.

## Acceptance criteria

- [x] Activity lists fill-ups across vehicles, grouped by month, newest first.
- [x] Each activity row shows the vehicle, date, odometer, cost, and economy.
- [x] Statistics can toggle between one vehicle and all vehicles.
- [x] The all-vehicles view aggregates totals and shows a per-vehicle cost
      breakdown.
- [x] Time-range filters recompute the cards and charts for the chosen window.
- [x] Empty ranges and empty vehicles degrade gracefully.
- [x] Periods include last 3, 6, and 12 months, this month, this year, last
      year, all time, and a custom start/end window. Custom bounds are
      inclusive and a reversed window is rejected inline.
- [x] The fleet view can include all, some, or none of the vehicles; its cards,
      charts, and table follow the selection, and none shows a clear empty
      state.
- [x] A monthly breakdown table lists fill-ups, fuel, maintenance, total
      spend, distance, and economy with a totals row, and a monthly spend
      chart visualises the same window.
- [x] Bounded windows include empty months, and distance at the window edge is
      derived from the fill-up before the window.

## API contract delta

None — all derived client-side from the existing vehicle and fill-up data.

## Data and migration notes

None.

## Verification

- Unit tests for the time-range spans, inclusive filtering, monthly buckets,
  empty-month fill, boundary distance, and fleet aggregation.
- Component tests for the Activity feed, the statistics toggle/filters, the
  vehicle scope checkboxes, the monthly table, and the custom date inputs.
- Manual: switch vehicles, ranges, and the all-vehicles view; try a custom
  window and a reversed window on mobile.

## Decisions

- Time ranges: last 3, 6, or 12 months, this month, this year, last year,
  all time, and a custom start/end window. Rolling presets start on the first
  day of their month so the monthly buckets stay clean.
- Activity is read-only and links each row to the owning vehicle.
- Fleet view aggregates canonical totals and averages across the selected
  active vehicles and defaults to the last 12 months.
- The monthly breakdown is one row per month in the window, including zero
  months, with a totals row. Distance at the edge of a window includes the
  segment from the preceding fill-up so a filtered month is not undercounted.
- The per-vehicle statistics screen shares the same period picker.
