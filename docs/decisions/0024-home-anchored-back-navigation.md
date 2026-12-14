# 0024. Home-anchored back navigation

- Status: Accepted
- Date: 2026-12-10
- Supersedes: [0009 — Persistent tab navigation](0009-persistent-tab-navigation.md)
- Superseded by: —

## Context

ADR 0009 made every tab switch push a history entry so that back returned to
the previous tab. That works for two tabs, but with five top-level
destinations it accumulates roots: visiting Vehicles, Stats, Activity, and
Settings leaves a stack of root screens, and back bounces through each of them
before reaching Home. That does not feel native: tabs are peers, not a
hierarchy, and Home is the app's anchor.

The keep-alive tab roots, per-tab remembered routes, in-tab history, and View
Transitions from ADR 0009 are still wanted, so this ADR replaces only the
history model that produced the bouncing.

## Decision

- Keep the Home and Vehicles roots mounted and hidden when inactive; Activity
  and Settings follow once their screens are ready. Their scroll, filters, and
  loaded data survive switches.
- Remember each tab's deepest route in `sessionStorage` (`odojournal.tabPath`), so
  tapping a tab returns to the level the user left it at.
- In-tab navigation (detail and form screens) pushes, and back pops it.
- Leaving Home pushes the first tab entry, so Home stays underneath. Every
  later tab switch replaces the current entry, so at most one tab screen sits
  above Home.
- Back from a tab root goes to Home, never to the previously visited tab root.
  If a back lands on a tab root from another root (for example, a history
  built by the old push-every-tab rule), redirect to Home with `replace`.
- Tapping the active tab replaces the current entry with that tab's root.
- A deep screen reached by tapping a tab (a remembered route) keeps the
  existing behavior: back first returns to that tab's root.
- Continue using the React Router data router and its `viewTransition`
  option, and refetch keep-alive pages quietly when they become active.

## Consequences

- Back from any tab root lands on Home, and repeated back presses no longer
  bounce between visited tabs. Back at Home with no earlier in-app entry
  exits the installed app.
- The previously visited tab is no longer reachable with back; switching tabs
  through the tab bar is the expected way to move between top-level peers.
- Tab switches replace history entries, so they do not grow the stack and the
  forward entries are discarded. In-tab detail/form history still works.
- Histories created by the old rule are corrected on the first root-to-root
  back; no stored migration is needed.
- The URL remains the single source of truth for the current screen.

## Alternatives considered

- **Keep pushing every tab switch (ADR 0009)** — rejected: back walks through
  every visited tab root before Home, which is the reported problem.
- **Replace every tab switch, including leaving Home** — rejected: Home would
  leave the history, so back from a tab would exit the app instead of
  returning Home.
- **Intercept the system back gesture** — rejected: browsers do not expose
  Android's back gesture or predictive-back animation to PWAs. The behavior
  has to come from the history stack and React Router.
- **A custom in-app history stack separate from the browser** — rejected:
  it would fight the browser's back button, deep links, and View Transitions.
