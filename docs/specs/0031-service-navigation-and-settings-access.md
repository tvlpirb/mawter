# 0031. Service navigation and Settings access

- Status: In progress
- Date: 2026-12-12
- Related ADRs: [0030 — Service-first navigation with a Settings cog utility item](../decisions/0030-service-first-navigation-and-settings-access.md),
  [0009 — Persistent tab navigation](../decisions/0009-persistent-tab-navigation.md)

## Problem

The fleet maintenance overview sits at `/reminders` outside the tab bar, while
Settings occupies a persistent tab. Users oriented around maintenance have to
leave the primary navigation to see what is due, and the five-tab bar has no
room for both Service and Settings.

## Goals

- Make **Service** a persistent destination: Home, Vehicles, Service, Insights,
  Activity.
- Keep Settings a first-class route as a **cog-only** item at the far right of
  the same mobile tab bar, after the five content destinations, and as the last
  desktop rail nav item. Give it a narrower `0.8fr` grid cell while sizing the
  cog from the tab font and centering it in the same flex row as the labels; do
  not add another app bar or page-specific gears.
- Keep reminders unconditional; no Fuel/Maintenance/Both preference or
  maintenance-hiding mode.
- Preserve deep links, tab-state memory, and the existing `/stats` route.
- Redirect legacy `/reminders` links (including the `vehicle` filter) to
  `/service`.

## Non-goals

- A workspace focus/lens setting.
- New maintenance data, reminder delivery, or schema changes.
- Renaming `/stats` to `/insights` in the URL.
- Moving deep-screen Settings access outside the tab roots.

## Acceptance criteria

- [x] The mobile tab bar and desktop rail show Home, Vehicles, Service,
      Insights, Activity; Settings is not one of the five content tabs.
- [x] Settings is a cog-only sixth item at the far right of the mobile tab bar
      on every shell screen, including deep screens, and the last desktop rail
      nav item.
- [x] The cog scales from the tab label font (`1.5em`) and shares the labels'
      flex-centered row; measured at 320–390px it is 12.7px against an 11px
      label line and centered within 1px.
- [x] The Settings cell is narrower at `0.8fr` against `1fr` for each content
      tab: measured 44.1px vs 55.2px at 320px and 53.8px vs 67.2px at 390px,
      with the active underline matching the cell exactly.
- [x] The five content cells keep every label inside its cell down to 320px.
- [x] `/service` renders the fleet maintenance overview: urgency groups,
      counts, vehicle filter, next action, and selected-vehicle **Log service**
      and **Add reminder** actions.
- [x] Service has a floating **Log service** action: it goes straight to the
      form when one vehicle is in scope, and opens a vehicle chooser when
      several are.
- [x] `/reminders` redirects to `/service` and keeps the query string.
- [x] The Stats tab is labelled **Insights** while `/stats` remains the route.
- [x] Opening Settings from a non-Home tab replaces that entry; returning to
      the tab restores its remembered level without a duplicate history entry.
- [x] The walkthrough's reminder step targets `/service` and `service-header`.
- [x] No focus preference is stored or read.
- [x] Navigation, Service page, and Settings-link tests pass.

## API contract delta

None.

## Data and migration notes

None. Existing tab-path session keys for `stats` are ignored; no schema change.

## Verification

- Navigation tests for the five destinations, Settings access, and back
  behavior.
- Service page tests for grouping, filtering, and empty state.
- Walkthrough anchor/path test.
- Manual: phone bottom bar, desktop rail, Settings round trip, legacy
  `/reminders?vehicle=` link, and keyboard navigation.
- Full `./scripts/check.sh`.

## Decisions

- Follow ADR 0030: Service is persistent; Settings is a cog-only sixth item in
  the same mobile bar with a narrower cell, sized from the tab font, and the
  last desktop rail item.
- Insights is a label change only; `/stats` stays the URL.
- Settings replaces the current history entry when opened from a non-Home tab.
