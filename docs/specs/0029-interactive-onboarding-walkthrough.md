# 0029. Interactive onboarding walkthrough

- Status: In progress
- Date: 2026-12-11
- Parent: [0025 — First-run onboarding and permission repair](0025-first-run-onboarding-and-permissions.md)
- Related ADRs: [0017 — IndexedDB local store and iOS persistence](../decisions/0017-indexeddb-local-store-ios-persistence.md),
  [0022 — Local-first account mode with a sync-ready bootstrap](../decisions/0022-local-first-account-mode-sync-ready-bootstrap.md),
  [0024 — Home-anchored back navigation](../decisions/0024-home-anchored-back-navigation.md)

## Problem

The first-run guide from [spec 0025](0025-first-run-onboarding-and-permissions.md)
explains the product in a passive carousel, then hands off to the first-vehicle
form. After the vehicle is saved the user lands on Home with no explanation of
the floating add button, **Log service**, the **Next up** card, the Stats or
Records screens, or where sync and backups live. New users still have to
discover the core loop — add a vehicle, log a fill-up, log a service, watch the
reminders and numbers update — by trial and error.

The welcome overview is worth keeping. What is missing is a short, hands-on
walkthrough that points at the real controls once there is a vehicle to use.

## Goals

- Keep the short welcome guide, storage step, and first-vehicle handoff from
  spec 0025 unchanged.
- After the first vehicle is saved, run a six-step guided walkthrough over the
  real app: Home overview, add a fill-up, log service, reminders, stats, and
  records/sync.
- Each step highlights the actual control, explains what it does in one
  sentence, and shows progress, Back, Next, and Skip.
- Manual Next; the highlighted control stays interactive so the user can try
  the real form. Records created while the walkthrough is active are
  **local-only drafts** that never sync; finishing or skipping offers to
  remove them (default) or keep them.
- Move between the screens that own each control; return the user to where the
  tour started when it finishes or is skipped.
- Stay usable on a phone and desktop, with keyboard support, reduced motion,
  and a fallback when an anchor is not on screen.
- Remember completion per workspace/device and offer **Replay walkthrough** in
  Settings.
- Never interrupt existing workspaces that already contain data, and never call
  the API for a local workspace.

## Non-goals

- Server-side, cross-device, or per-account walkthrough completion.
- Analytics, step funnels, video, or animated recordings.
- Touring every screen, search, templates, attachments, admin, or Settings.
- Changing the workspace choice, storage-permission flow, or first-vehicle
  form.
- Auto-advancing when the user performs the highlighted action in this phase.
- Undoing edits or deletes of pre-existing records made during the tour; only
  newly created records are drafts.
- Forcing the walkthrough on existing users or users who skip the welcome.
- New browser permissions.

## Acceptance criteria

**Entry and lifetime**

- [x] Finishing the welcome (the action that hands off to the first-vehicle
      form) arms the walkthrough for that new workspace.
- [x] Skipping the welcome marks the walkthrough done, so it does not start
      later; Settings replay still works.
- [x] Once the first vehicle is saved, the walkthrough starts automatically on
      Home with no extra prompt.
- [x] A workspace with existing data never starts it automatically; its state
      remains absent until the user replays it.
- [x] The walkthrough does not start in local mode from an API call; account
      mode still runs after the access gate and first sync are ready.

**Steps**

- [x] Exactly six steps, in this order: Home overview; add a fill-up (the add
      button and Refuel/Log service chooser); Log service on the vehicle
      screen; reminders/Next up; Stats; Records & sync.
- [x] Each step has a title, one or two sentences of purpose, a step count
      (“Step 3 of 6”), and points at the real control for that screen.
- [x] Steps 3–6 navigate to the screen that owns the control (vehicle,
      `/service`, `/stats`, `/records`) and explain how to return to Home.
- [x] Finishing or skipping returns the user to the screen where the tour
      started (Home for first run, Settings for replay).
- [x] If the anchor cannot be found, a centred callout with the same copy is
      shown and Next/Back still work.

**Interaction and layout**

- [x] Back, Next, Skip, and Escape work; the count and progress are visible;
      focus moves to the callout heading on each step; Next is always manual.
- [x] The highlighted control remains usable (the overlay does not swallow its
      clicks or taps), so the user can open a real form and try it.
- [x] Opening the highlighted form or chooser does not end the tour; the
      callout defers, and returning to the step's screen restores the same
      step. Navigation the tour itself performs also preserves progress.

**Tutorial drafts**

- [x] A create made while the walkthrough is active writes the local row but
      does not enqueue an outbox operation, so it never pushes or leaves the
      device; edits and deletes of pre-existing records are not drafts.
- [x] Finishing or skipping with drafts shows a summary of what was added and
      removes them by default; **Keep** instead admits them to the outbox in
      account mode (or keeps them locally in local mode) and closes the tour.
- [x] Removing drafts deletes the local rows and any attachments made during
      the tour without issuing server operations.
- [x] If the walkthrough is abandoned (reload, browser Back, tab close), the
      pending drafts are removed on the next app start and never sync.
- [x] Signing out or switching accounts clears the tutorial session and
      removes that account's pending drafts before the workspace is left.
- [x] A pull or push during the tour does not overwrite or transmit drafts;
      drafts use new ids and have no outbox entry.
- [x] With no drafts, finish/skip proceeds without a cleanup prompt.
- [x] On mobile the callout is a sheet above the bottom tab bar; on desktop it
      is an anchored card beside the control. The anchor scrolls into view and
      the card stays inside the viewport at 320px.
- [x] Reduced-motion users get instant positioning and no spotlight animation.
- [x] No new permission prompt is triggered by the tour.

**Replay and persistence**

- [x] Settings shows **Replay walkthrough** in local and account modes; it
      starts at step 1 and returns to Settings when finished or skipped.
- [x] Completion is stored under `odojournal.walkthrough.v1` (values `pending` and
      `done`); replay does not reset the first-run welcome flag.
- [x] The walkthrough is covered by unit/component tests and leaves existing
      onboarding, navigation, and settings tests green.

## API contract delta

None. This is client-only and needs no `docs/openapi.yaml` change.

## Data and migration notes

No Alembic migration. Add a device-local key:

- `odojournal.walkthrough.v1` — `pending` when the welcome is completed, `done`
  when the walkthrough is finished, skipped, or the welcome itself is skipped.
  An absent key means the workspace is not eligible for the automatic tour
  (existing users).
- The welcome's **Skip** writes `done`; its forward action writes `pending`.
  The tour starts when the shell sees `pending` and the workspace has at least
  one vehicle, then writes `done` on finish or skip.
- Replay is manual and does not require or change `pending`.
- While the tour is active, keep a `odojournal.walkthrough.session` record in
  `sessionStorage` with the draft entity/id/vehicle references. Repository
  create calls consult the tutorial session and skip `enqueueOp` while writing
  the normal local row; edits and deletes are untouched.
- On finish/skip, **Remove** deletes those rows and any attachments through the
  local store without server calls; **Keep** enqueues create operations for the
  kept records in account mode and leaves them local in local mode.
- On app start, a leftover session with drafts (abandoned tour) is cleaned
  before normal use. No database schema change is needed; drafts are ordinary
  local rows identified by the session list.
- The existing `odojournal.onboarding.v1` flag and the storage-permission helper are
  unchanged.

## Verification

- Unit tests for the step model, anchor lookup/fallback, and the
  pending/done state transitions.
- Component tests for first-run start after vehicle creation, Back/Next/Skip,
  Escape, missing anchors, and replay returning to Settings.
- Repository/session tests for draft create without an outbox op, remove vs.
  keep, attachment cleanup, and abandoned-session cleanup on the next start.
- App/shell tests confirming existing workspaces do not auto-start and the
  welcome-skip path does not arm the tour.
- Manual: new local workspace end to end; new account workspace after the
  access gate; replay from Settings; phone (bottom tabs, 320px) and desktop
  (left rail); keyboard-only and reduced-motion passes.
- Full `./scripts/check.sh`.

Automated verification passes. A manual device pass (phone bottom tabs,
desktop rail, keyboard-only, and reduced motion) remains before marking this
Shipped.

## Decisions

- Keep the short welcome overview and add the anchored walkthrough after the
  first vehicle (both, not either).
- Six core steps; Settings replay; no automatic prompt for existing users.
- Skipping the welcome opts out of the automatic tour.
- The tour is manual (Next advances) and leaves the highlighted control
  interactive; action detection is deferred. The tour keeps its step across
  in-app navigation, so trying a form does not lose the walkthrough.
- Records created during the tour are local-only drafts. Remove is the default
  at the end, with Keep for anyone who entered real data; edits to existing
  records are always real.
- Service uses `/service` as the stable anchor and mentions the Home Next up
  card, since a brand-new vehicle may have no Next up data yet.

## Open questions

- Should a future pass auto-advance or complete a step when the user performs
  the highlighted action (for example, opens the add chooser)?
- Should Records and Sync become separate steps once attachment uploads and
  server sync are more visible?
- If the user navigates away with browser Back mid-tour, should the tour resume
  on return or end as skipped? This phase ends it, records completion, and
  cleans pending drafts on the next start.
- Should **Keep** be the default when the draft count is small or the entry
  looks complete, to reduce the chance of deleting a real fill-up?
