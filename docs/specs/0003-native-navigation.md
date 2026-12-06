# 0003. Native-like navigation and back gestures

- Status: In progress
- Date: 2026-12-07
- Related ADRs: [0007 — Client-side routing](../decisions/0007-client-side-routing.md),
  [0009 — Persistent tab navigation](../decisions/0009-persistent-tab-navigation.md),
  [0010 — Server-state caching](../decisions/0010-server-state-caching.md)

## Problem

Switching tabs loses screen state and scroll; the Android back gesture does
not navigate the app the way a native app does; and tapping a tab you are
already on does nothing.

## Goals

- Preserve each tab's state (scroll, selection, filters) across switches.
- Re-tap the active tab to reset it to its root.
- Back gesture pops through the in-app stack; at a tab root, back returns to
  the previous tab.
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
- [x] Back from a tab root returns to the previous tab.
- [x] Page transitions feel smooth (View Transitions API where supported).
- [x] Works on desktop (browser back button) and mobile.

## API contract delta

None.

## Data and migration notes

None.

## Verification

- Component tests for the persistent tab navigator: state preserved across
  switches, re-tap resets to root, and deep-level memory across tab switches.
- Manual on Android: back gesture, re-tap, and smoothness.

## Decisions

- Back at a tab root goes to the previous tab (not Home, not a no-op).
- Keep-alive now covers Home and Vehicles; Activity and Settings join the
  layout as their features land.
- Returning to a tab reads server data from the TanStack Query cache rather
  than re-fetching, so tab returns are instant (see ADR 0010).
