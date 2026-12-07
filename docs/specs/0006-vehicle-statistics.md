# 0006. Vehicle statistics

- Status: In progress
- Date: 2026-12-07
- Related ADRs: [0006 — Canonical metric storage](../decisions/0006-canonical-metric-storage.md),
  [0008 — Currency display symbol](../decisions/0008-currency-display-symbol.md),
  [0010 — Server-state caching](../decisions/0010-server-state-caching.md)

## Problem

Home shows only four summary numbers for the selected vehicle. There is no
view of how spend, fuel, and economy evolve over time, so the app cannot answer
"how much am I spending" or "is my economy improving" at a glance.

## Goals

- On Home, show a statistics section for the **selected vehicle**.
- Stat cards: total spent, total fuel, distance driven, average economy, cost
  per distance, average fuel price, fill-up count, and best/worst economy.
- Trend charts: economy per fill-up and spend per fill-up over time.
- Respect the app's units, currency, and economy-unit settings, and update when
  the vehicle switcher changes.

## Non-goals

- Fleet-wide aggregation (selected vehicle only for now).
- A dedicated statistics tab or screen.
- Exporting charts or statistics.
- Maintenance or trip statistics.

## Acceptance criteria

- [x] Home shows the stat cards for the selected vehicle, empty when there are
      no fill-ups.
- [x] Economy trend chart renders per fill-up in the selected economy unit.
- [x] Spend trend chart renders per fill-up in the selected currency.
- [x] Switching vehicles recalculates everything.
- [x] Values convert correctly between metric and imperial units.
- [x] Single-fill-up and no-fill-up vehicles degrade gracefully.

## API contract delta

None — everything is derived client-side from the existing fill-up data.

## Data and migration notes

None.

## Verification

- Unit tests for the derived statistics (totals, averages, series).
- Component tests for the cards and charts, including empty and single-entry
  cases.
- Manual: switch vehicles and units; confirm the dashboard updates.

## Decisions

- Selected vehicle only, on Home.
- Stat cards plus economy, spend, and fuel-price trend charts.
- Charts use Recharts, are theme-aware, and label their axes with units.
- On mobile the charts are a swipeable carousel; tapping a chart opens a
  dedicated statistics screen; hovering (desktop) or tapping a point shows the
  value.
