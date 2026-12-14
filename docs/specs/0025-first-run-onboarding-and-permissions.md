# 0025. First-run onboarding and permission repair

- Status: Shipped
- Date: 2026-12-10
- Related ADRs: [0017 — IndexedDB local store and iOS persistence](../decisions/0017-indexeddb-local-store-ios-persistence.md),
  [0022 — Local-first account mode with a sync-ready bootstrap](../decisions/0022-local-first-account-mode-sync-ready-bootstrap.md)

## Problem

A new install lands on Home with no explanation of what OdoJournal does, where the
data lives, or what to do first. Users can also miss the browser's persistent
storage state: the browser may silently evict local records, and the current
request button is buried in a local-only Settings section. There is no way to
replay the explanation after the first launch.

The first-run experience should explain the app, ask for durable storage at an
appropriate moment, and lead directly into adding the first vehicle. Replaying
the tour should always be possible from Settings.

## Goals

- Show a short, skippable guide on the first launch after the workspace choice
  (and, for account mode, after sign-in/access).
- Include a storage-protection step with the same persistent-storage action
  available from Settings.
- Hand off to the existing add-vehicle form for the first vehicle.
- Remember completion locally and skip onboarding for existing workspaces that
  already contain data.
- Offer a Settings action to replay the tour at any time.
- Show a prominent **Fix** action in Settings when persistent storage is not
  granted, and report the result.
- Keep the permission call centralized so future real permission needs can be
  added without duplicating UI logic.
- Avoid requesting permissions the app does not use.

## Non-goals

- Notifications, camera, microphone, or location permissions. OdoJournal has no
  feature that uses them today.
- Server-side onboarding state or cross-device tutorial completion.
- Analytics or tracking of onboarding steps.
- A separate vehicle-creation form; the existing form is reused.
- Forcing existing users through the tour when they already have local data.
- Changing the first-launch workspace choice.

## Acceptance criteria

**First run**

- [x] A new workspace with no local data opens `/welcome` before the app shell.
- [x] Existing local data marks onboarding complete and opens the app without
  the tour.
- [x] The guide has multiple steps, visible progress, Back/Next, and Skip.
- [x] The welcome step previews fill-ups and mileage, maintenance and
  reminders, stats and charts, and receipts/records.
- [x] A second step shows a clearly labelled static sample dashboard with
  mileage, spend, a chart, and reminders; it creates no records and needs no
  account.
- [x] Skip marks the tour complete and opens Home.
- [x] The final action marks the tour complete and opens
  `/vehicles/new?onboarding=1`.
- [x] The vehicle form in onboarding mode is titled **Add your first vehicle**
  and still creates through the normal repository/mutation path.
- [x] Completion is persisted under `odojournal.onboarding.v1`; the tour does not
  return on the next launch.

**Storage protection**

- [x] The guide's storage step shows the current persistence status.
- [x] When persistence is not granted, a **Fix** button requests persistent
  storage and updates the status/message without leaving the step.
- [x] Settings shows the same **Fix** action whenever persistent storage is not
  granted, in local and account modes, and refreshes browser usage after it
  completes.
- [x] Unsupported or denied requests explain the limitation and backup/install
  fallback; no notification, camera, or location prompt is triggered.
- [x] The fix goes through one app-permissions helper so future permission
  needs can be added there.

**Replay**

- [x] Settings always exposes **Replay tutorial**, which opens
  `/welcome?replay=1`.
- [x] Replay shows the guide without forcing vehicle creation; closing or
  finishing returns to Settings.
- [x] Replay does not clear the completed flag or repeat automatically.

**Compatibility**

- [x] Local mode never calls the API for onboarding.
- [x] Account onboarding still respects Clerk sign-in and the account access
  gate.
- [x] Existing navigation, workspace-choice, Settings, and storage tests stay
  green.
- [x] No API or database migration is required.

## API contract delta

None. This is client-only; `docs/openapi.yaml` is unchanged.

## Data and migration notes

- No Alembic migration.
- Add `odojournal.onboarding.v1` in `localStorage` with value `done`. It is
  device/workspace-agnostic for now and is not synced.
- Existing data is detected with the repository's `hasLocalData()` check; a
  positive result writes the completion flag automatically.
- The permissions helper currently requests only persistent storage via
  `navigator.storage.persist()`.

## Verification

- Component tests for the guide steps, Skip, final vehicle handoff, replay
  return path, and storage fix success/denial.
- App-shell tests for the first-run redirect and the completed/existing-data
  bypass.
- Settings tests for Replay tutorial and the Fix action; update the existing
  iOS persistence test to the new button.
- Manual: clear site data, choose a workspace, complete/skip the tour, add a
  vehicle, replay from Settings, and grant/deny storage.
- Full `./scripts/check.sh`.

Automated verification passes. A manual device pass is still recommended after
deployment.

## Open questions

- Should tutorial completion become per account and sync across devices, or
  remain a per-device convenience?
- If push notifications for reminders are added, should the onboarding store
  step request notification permission then, with the same permissions helper?
