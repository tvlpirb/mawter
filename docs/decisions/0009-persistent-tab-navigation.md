# 0009. Persistent tab navigation

- Status: Superseded
- Date: 2026-12-07
- Supersedes: —
- Superseded by: [0024 — Home-anchored back navigation](0024-home-anchored-back-navigation.md)

## Context

The PWA should feel native: switching between the bottom tabs (Home,
Vehicles, Activity, Settings) must preserve each tab's screen state and scroll
position; tapping the active tab again resets it to its root; and the Android
back gesture should pop through in-app history rather than close the app.

React Router unmounts a route when you leave it, so a naive tab bar loses
local state and scroll on every switch. Browsers do not expose the system back
gesture or the Android 13+ predictive-back animation to web apps.

## Decision

- Keep the Home and Vehicles roots mounted and hide the inactive one with CSS.
  Their scroll, filter, and loaded data survive switching. Activity and
  Settings are still thin stubs and remount until their features land.
- Remember each tab's deepest route in `sessionStorage` (`odojournal.tabPath`), so
  tapping a tab returns to the same level the user left it at.
- Tab switches push a history entry so the back gesture returns to the previous
  tab; re-tapping the active tab replaces the current entry with the tab root
  (reset); in-tab navigation (detail, forms) pushes.
- Use the React Router data router (`createBrowserRouter`) and its
  `viewTransition` option, which wraps forward and back navigations in the View
  Transitions API and scopes the animation to the content column.
- Keep-alive pages refetch quietly when they become active again so returning
  to a tab shows fresh data without a loading flash.

## Consequences

- Tab state and scroll survive switching; re-tap-to-reset is a first-class
  behavior.
- Back at a tab root returns to the previous tab; deeper screens pop to their
  parent first. The URL remains the single source of truth.
- Predictive-back's system animation is out of reach; View Transitions are the
  closest available substitute.
- Keep-alive pages must be kept fresh explicitly (activation refetch), or they
  would show stale data after mutations in other screens.

## Alternatives considered

- **State serialization** — rejected: restores scroll/selection but loses
  in-flight UI and is more code than mounting once.
- **Per-tab router instances** — rejected: multiple histories in one web app
  are brittle.
- **Replace on every tab switch** — rejected: back would skip past the
  previous tab and exit, rather than returning to it.
