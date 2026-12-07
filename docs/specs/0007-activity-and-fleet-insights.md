# 0007. Activity feed and fleet insights

- Status: In progress
- Date: 2026-12-07
- Related ADRs: [0006 — Canonical metric storage](../decisions/0006-canonical-metric-storage.md),
  [0010 — Server-state caching](../decisions/0010-server-state-caching.md)

## Problem

The Activity tab is a stub, statistics are locked to a single vehicle, and
there is no way to narrow statistics to a time window. A fuel-and-mileage
tracker needs a cross-vehicle history and comparable, time-scoped totals.

## Goals

- Turn Activity into a cross-vehicle feed of fill-ups, grouped by month,
  newest first, showing vehicle, date, odometer, cost, and economy.
- Add an "All vehicles" view to statistics alongside the per-vehicle view.
- Add time-range filters (all time, this year, last 6 months, this month) to
  statistics.

## Non-goals

- Maintenance or expense entries in Activity (those come later).
- Custom date ranges or a calendar picker.
- Fleet-wide charts beyond a per-vehicle cost breakdown.

## Acceptance criteria

- [x] Activity lists fill-ups across vehicles, grouped by month, newest first.
- [x] Each activity row shows the vehicle, date, odometer, cost, and economy.
- [x] Statistics can toggle between one vehicle and all vehicles.
- [x] The all-vehicles view aggregates totals and shows a per-vehicle cost
      breakdown.
- [x] Time-range filters recompute the cards and charts for the chosen window.
- [x] Empty ranges and empty vehicles degrade gracefully.

## API contract delta

None — all derived client-side from the existing vehicle and fill-up data.

## Data and migration notes

None.

## Verification

- Unit tests for the time-range filter and fleet aggregation.
- Component tests for the Activity feed and the statistics toggle/filters.
- Manual: switch vehicles, ranges, and the all-vehicles view.

## Decisions

- Time ranges: all time, this year, last 6 months, this month.
- Activity is read-only and links each row to the owning vehicle.
- Fleet view aggregates canonical totals and averages across active vehicles.
