# 0030. Clear all account and device data

- Status: In progress
- Date: 2026-12-11
- Related ADRs: [0004 — Cascade vehicle deletion](../decisions/0004-cascade-vehicle-deletion.md),
  [0012 — Authentication and data isolation](../decisions/0012-authentication-and-data-isolation.md),
  [0015 — Local-first multi-device sync](../decisions/0015-local-first-multi-device-sync.md),
  [0018 — Server-issued change feed](../decisions/0018-server-issued-change-feed.md)

## Problem

Imported, test, or conflicting data can leave an account and a device in a
state that is easier to reset than repair. There is no supported way to erase
all of a signed-in account's server records and the OdoJournal data kept in the
browser without deleting the Clerk identity or hand-editing IndexedDB.
Starting over should be explicit, final, and not affect anyone else.

## Goals

- Add a Settings **Danger zone** action: **Clear all data**.
- In account mode, hard-delete the signed-in account's server data: its
  vehicles and cascaded records, attachments it owns, memberships, sync
  receipts, and conflicts; keep the account, profile, invites, admin
  configuration, and the global revision counter.
- Bump the account's `access_version` so other signed-in devices receive a
  scope reset and prune their copies on the next pull.
- In the browser, erase every OdoJournal workspace database (all accounts and the
  local workspace), the persisted query cache, OdoJournal service-worker caches,
  and app `localStorage`/`sessionStorage` keys (`odojournal.*` and legacy
  `driveiq.*`). Keep Clerk/session storage and unrelated keys.
- Unregister OdoJournal service workers so the reload starts from the network.
- Require typing `DELETE`; make the irreversibility and multi-device effect
  clear. Account mode requires a successful server call before wiping the
  browser.
- Reload into a fresh first-run state (workspace choice, then the welcome
  guide/tour, because the onboarding and walkthrough flags are also cleared).

## Non-goals

- Deleting the Clerk or OdoJournal account identity. That remains Clerk account
  deletion / the account lifecycle webhook.
- Deleting server data owned by other accounts, including vehicles shared with
  the signed-in user. The reset removes the user's memberships only.
- Resetting the global revision counter, registration policy, invite codes, or
  admin settings.
- Selective per-vehicle resets, undo, or recovery.
- Clearing unrelated browser data or signing the user out of Clerk.

## Acceptance criteria

- [x] Settings shows a **Danger zone** in local and account modes.
- [x] The confirmation dialog requires typing `DELETE`; the confirm action is
      disabled until it matches.
- [x] Account mode is blocked while offline and does not clear local data if
      the server request fails.
- [x] Account reset calls `DELETE /api/v1/account/data` with the bearer token,
      then wipes the browser. Local mode skips the API call.
- [x] Server reset removes the account's vehicles and cascaded fill-ups,
      maintenance records, reminders, attachments, and memberships; removes
      its sync operations and conflicts; bumps `access_version`; leaves other
      accounts and the account/profile intact.
- [x] Browser reset removes all OdoJournal workspace and legacy databases, the
      query cache, OdoJournal service-worker caches, OdoJournal storage keys, and
      service-worker registrations; Clerk and unrelated keys remain.
- [x] After success the app reloads to the workspace choice/welcome with no
      old records, conflicts, outbox entries, or onboarding-complete flag.
- [x] Other devices reset their local scope on the next pull.
- [x] Unit tests cover the server deletion and the browser wipe; a component
      test covers the typed confirmation.

## API contract delta

Add `DELETE /api/v1/account/data` (tag `account`, bearer auth) returning
`204 No Content` after deleting the caller's data. Update
`docs/openapi.yaml` in the implementation change.

## Data and migration notes

None. Rows are hard-deleted through the existing foreign-key cascades; no
Alembic revision is needed. The globally monotonic `sync_counter` is not reset,
so revisions never go backwards.

## Verification

- Backend test: two accounts with vehicles, children, conflicts, receipts,
  attachments, and shared memberships; reset one and assert only its data is
  removed, `access_version` is bumped, and the account still exists.
- Frontend tests: storage/cache/database wipe leaves Clerk and unrelated keys;
  the Settings dialog requires `DELETE`; local mode does not call the API.
- Manual: account reset with another device signed in (watch it prune), local
  workspace reset, offline attempt, and a reload into the welcome guide.
- Full `./scripts/check.sh`.

Automated verification passes. A manual multi-device reset and offline check
remain before marking this Shipped.

## Decisions

- Keep the account and Clerk session; only data is erased.
- Account mode wipes the server first; if that fails, nothing local is cleared.
- Browser reset is all-accounts/all-workspaces for this origin, not just the
  current workspace.
- App preferences, onboarding, and walkthrough flags are cleared as part of the
  browser wipe; the user starts from the workspace choice/welcome.
