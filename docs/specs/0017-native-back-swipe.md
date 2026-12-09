# 0017. Native back and swipe compatibility

- Status: In progress
- Date: 2026-12-09
- Related ADRs: [0007 — Client-side routing](../decisions/0007-client-side-routing.md),
  [0009 — Persistent tab navigation](../decisions/0009-persistent-tab-navigation.md)
- Parent: [0003 — Native-like navigation](0003-native-navigation.md)

## Problem

On iOS, installed home-screen web apps gained a native back-swipe in iOS 18.4,
and iOS 26 can start a content swipe from anywhere rather than only the screen
edge. The gesture is controlled by the OS, not the web app: there is no web API
or manifest flag to enable, disable, or customise it. The app must therefore
work *with* the native gesture, while keeping its own history, tab memory,
scroll restoration, and transitions from producing double animations, blank
snapshots, or unexpected exits.

Android system back and desktop browser back already drive the same history
stack; the test matrix must keep those behaviours intact.

## Goals

- Define and verify one consistent back model across iOS installed PWAs, iOS
  Safari tabs, Android, and desktop.
- Let native back/swipe pop history through the existing React Router POP path.
- Preserve tab memory, scroll position, and the existing back-control fallbacks.
- Avoid author transitions when the platform has already animated a swipe.
- Record what happens on direct/deep-linked cold starts and at a tab root.
- Keep a repeatable device/scenario test matrix.

## Non-goals

- A custom swipe-back gesture, or suppressing the native iOS gesture.
- Feature/OS-version sniffing or relying on non-standard WebKit APIs.
- Android predictive-back animation APIs or native wrapper apps.
- Changing route structure, backend, or authentication.

## Acceptance criteria

- [ ] On an installed iOS 18.4+ web app, an edge swipe back pops exactly one
      history entry and matches the visible Back control.
- [ ] On iOS 26 with the content swipe active, the same is true from a normal
      in-content swipe; if WebKit disables it, the visible Back control is the
      fallback.
- [ ] iOS versions without a native gesture (for example 18.3 or earlier)
      keep working through the in-app Back controls; no custom swipe is added.
- [ ] Android system back and desktop browser back produce the same route,
      tab-root, and scroll results as before.
- [x] A native swipe does not run a duplicate author View Transition; POP
      transitions are suppressed when the UA already animated the swipe.
- [ ] The internal scroller's manual scroll restoration does not leave a blank
      iOS swipe snapshot; if it does, the chosen fix is documented and tested.
- [x] Back from a deep screen opened by a tab tap returns to that tab's root
      consistently under both the Back control and a native gesture.
- [x] Swiping back with no in-app history behind the current route exits the
      installed app; the app does not add a synthetic root history entry.
- [ ] A leftward swipe on a fill-up or maintenance row still reveals actions
      and does not trigger navigation.
- [ ] Back/swipe works offline and with a restored PWA session.

## API contract delta

None.

## Data and migration notes

None.

## Current code audit

- `AppShell` listens to React Router's POP navigation type and applies tab
  memory/root redirects; native back enters through this path.
- `AppShell` sets `history.scrollRestoration = 'manual'` and restores an
  internal scroller per path. iOS native swipe snapshots are the main risk to
  verify against this.
- `BackLink` calls `navigate(-1)` with a view transition only when the user
  clicks the link. Browser/native POP can still make React Router replay an
  author transition when both routes were previously seen under one.
- `src/native-transitions.ts` now wraps `document.startViewTransition`. A
  capture-phase `popstate` listener reads `hasUAVisualTransition` and skips the
  author transition for that one POP; the router update still runs.
- Left-swipe `SwipeRow` gestures are horizontal in the opposite direction to
  the native back gesture and must be checked for edge conflicts.
- There is deliberately no synthetic root history entry: back at the root with
  no in-app history exits the installed app.

## Device and scenario matrix

Run each scenario on the following contexts. Mark pass/notes in the
implementation change and update this brief.

| Context | Native gesture expected |
| --- | --- |
| iOS 18.4+ installed PWA | Edge swipe back |
| iOS 26 installed PWA | Edge and/or content swipe, depending on WebKit |
| iOS 17–18.3 installed PWA | None; in-app Back only |
| iOS Safari tab (current) | Safari edge swipe |
| Android Chrome installed PWA | System back gesture |
| Android Chrome tab | System/browser back |
| Desktop browser | Browser back button/shortcut |

Scenarios:

1. Deep screen → back: vehicle detail → Vehicles, service history → vehicle,
   edit form → previous screen.
2. Tab-tap deep entry → back: tap Vehicles, reopen a remembered deep screen,
   then swipe back. Should land on the tab root.
3. Cross-tab history: Home → Stats/Activity, then back. Should return to where
   the user came from, not the tab's remembered root.
4. Direct cold start on a deep URL, then swipe/back.
5. At a tab root, swipe/back once; record whether the app exits or stays.
6. Scrolled history/list → open detail → back; compare the visible position
   during the native swipe preview and after it settles.
7. Fill-up/maintenance row left-swipe near the screen edge; verify actions
   open and navigation does not occur.
8. Offline/cached session: repeat 1, 2, 4, and 6.
9. Desktop and Android: repeat 1–3 and 6 to catch regressions.

## Verification

- Unit tests for the native transition guard: a `hasUAVisualTransition` POP
  runs the update without calling the original `startViewTransition`, a normal
  POP does not, and the skip flag is consumed once.
- Component/router tests for POP-driven tab-root redirects and scroll restore
  already cover the JS path.
- Manual device testing is required for native gestures: automated browsers
  cannot faithfully emulate the iOS WebKit back-swipe animation.
- Capture the iOS version and whether the app is installed or in Safari when
  reporting results.

## Decisions

- **Root exits.** With no in-app history, native back/swipe exits the installed
  app. Do not push a synthetic root entry on cold start.
- **Tab-root redirect applies to native POP.** If a deep screen was reached by
  tapping its tab, either a Back control or a native swipe returns to that
  tab's root before leaving the tab.
- **No custom swipe-back gesture.** Rely on the platform; keep visible Back
  controls for older iOS and accessibility.
- **Skip author transitions after a UA transition.** Use
  `hasUAVisualTransition` instead of trying to suppress the native gesture.

## Open questions

- Does `history.scrollRestoration = 'manual'` produce a blank iOS swipe preview
  in this app? If yes, what is the least invasive fix?
- Does the post-POP tab-root redirect feel correct on a native swipe, or should
  the native animation land on the tab root directly (it currently performs a
  second in-app replace after the POP)?
- Are the remaining iOS 18.4/26 device scenarios in the matrix passing?
