# 0031. Service navigation and Settings access

- Status: In progress
- Date: 2026-12-12
- Related ADRs: [0030 — Service-first navigation with Settings behind a gear](../decisions/0030-service-first-navigation-and-settings-access.md),
  [0009 — Persistent tab navigation](../decisions/0009-persistent-tab-navigation.md)

## Problem

The fleet maintenance overview sits at `/reminders` outside the tab bar, while
Settings occupies a persistent tab. Users oriented around maintenance have to
leave the primary navigation to see what is due, and the five-tab bar has no
room for both Service and Settings.

## Goals

- Make **Service** a persistent destination: Home, Vehicles, Service, Insights,
  Activity.
- Keep Settings a first-class route as a gear-only utility item at the far
  right of the same mobile tab bar, after the five content destinations, and as
  the last desktop rail nav item. Do not add another app bar or scatter gears
  through page-specific header actions.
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
      Insights, Activity; Settings is not a tab.
- [x] A single, icon-only Settings gear is the sixth item at the far right of
      the mobile tab bar on every shell screen, including deep screens; the
      desktop rail shows Settings as its last nav item.
- [x] The six-column mobile bar keeps its labels inside their cells down to
      320px, and the gear has the accessible name “Settings”.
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

- Follow ADR 0030: Service is persistent; Settings is a gear-only utility item
  in the same mobile bar and the last desktop rail item.
- Insights is a label change only; `/stats` stays the URL.
- Settings replaces the current history entry when opened from a non-Home tab.
