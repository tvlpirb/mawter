# 0003. Native-like navigation and back gestures

- Status: In progress
- Date: 2026-12-07
- Related ADRs: [0007 — Client-side routing](../decisions/0007-client-side-routing.md),
  [0009 — Persistent tab navigation](../decisions/0009-persistent-tab-navigation.md)
  (superseded),
  [0024 — Home-anchored back navigation](../decisions/0024-home-anchored-back-navigation.md),
  [0010 — Server-state caching](../decisions/0010-server-state-caching.md)

## Problem

Switching tabs loses screen state and scroll; the Android back gesture does
not navigate the app the way a native app does; tapping a tab you are already
on does nothing; and visiting several tab roots piles up history so back
bounces between them before reaching Home.

## Goals

- Preserve each tab's state (scroll, selection, filters) across switches.
- Re-tap the active tab to reset it to its root.
- Back gesture pops through the in-app stack; at a tab root, back returns to
  Home rather than the previously visited tab root.
- Tab switches replace each other above Home, so the history stack does not
  accumulate roots.
- Smooth, native-feeling transitions where the browser allows.

## Non-goals

- Intercepting the system back gesture or the Android 13+ predictive-back
  animation (not available to PWAs).
- Analytics or telemetry.
- Backend or API changes.

## Acceptance criteria

- [x] Switching tabs and returning preserves the previous tab's scroll and
      selection.
- [x] Tapping the active tab returns to that tab's root screen.
- [x] The Android back gesture navigates back through in-app history within a
      tab (detail → list → previous tab root).
- [x] Back from a tab root returns Home, not the previously visited tab root.
- [x] Page transitions feel smooth (View Transitions API where supported).
- [x] Works on desktop (browser back button) and mobile.

## API contract delta

None.

## Data and migration notes

None.

## Verification

- Component tests for the persistent tab navigator: state preserved across
  switches, re-tap resets to root, deep-level memory across tab switches, and
  back from a tab root landing on Home.
- Manual on Android: back gesture, re-tap, and smoothness.

## Decisions

- Back at a tab root goes Home (not the previous tab, not a no-op). Leaving
  Home pushes; every later tab switch replaces the current screen, and a
  root-to-root back is redirected to Home so older stacked histories behave
  the same way.
- Keep-alive now covers Home and Vehicles; Activity and Settings join the
  layout as their features land.
- Returning to a tab reads server data from the TanStack Query cache rather
  than re-fetching, so tab returns are instant (see ADR 0010).
