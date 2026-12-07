# 0008. Authentication and multi-user accounts

- Status: Draft
- Date: 2026-12-07
- Related ADRs: [0012 — Authentication and data isolation](../decisions/0012-authentication-and-data-isolation.md),
  [0005 — UUID identifiers](../decisions/0005-uuid-identifiers.md),
  [0011 — Local-first offline sync](../decisions/0011-local-first-offline-sync.md)

## Problem

The app has no accounts and no access control. Anyone who can reach the API can
read or modify all data, and data cannot be separated between users. Supporting
multiple people requires secure sign-in and server-enforced isolation.

## Goals

- Sign in with email + password and passkeys through a managed provider.
- Every API request is authenticated; invalid or missing tokens return 401.
- Each user sees only vehicles they own or have been shared, with roles.
- Existing data is retained and claimed by the first account.
- Offline cache and queued writes are isolated per user and cleared on sign-out.

## Non-goals

- Self-managed passwords, password reset, or MFA implementation (delegated to
  the provider).
- SSO/SAML and organization accounts.
- Sharing invite UI in this phase (roles are enforced server-side; the invite
  flow follows).
- Admin console.

## Acceptance criteria

- [ ] Signed-out users see a sign-in screen; the app does not render data.
- [ ] Email + password and passkey sign-in both work through the provider.
- [ ] `/api/v1` endpoints without a valid token return 401.
- [ ] A user cannot read or mutate another user's vehicles or fill-ups (403 or
      404, never data leakage).
- [ ] Owner, editor, and viewer permissions are enforced on the server.
- [ ] Existing single-user data is claimed by the first account after migration.
- [ ] The IndexedDB cache and mutation queue are namespaced per user and purged
      on sign-out; queued writes pause when re-authentication is required.
- [ ] Sign-out is available in Settings and returns to the sign-in screen.
- [ ] `GET /api/v1/me` returns the current account.

## API contract delta

- Add `bearerAuth` (HTTP bearer, JWT) as a global security scheme; every
  `/api/v1` operation requires it. `/health` stays unauthenticated.
- Add `GET /api/v1/me` returning `{ id, email, display_name }`.
- Add 401 (missing/invalid token) and 403 (insufficient role) responses.
- Vehicle list/detail and their fill-ups are scoped to the caller's access.

## Data and migration notes

- New tables: `users` (id, provider_subject unique, email unique,
  display_name, timestamps) and `vehicle_members` (vehicle_id, user_id, role;
  composite primary key).
- `vehicles.owner_id` references `users.id`. The first revision adds it
  nullable; on the first successful sign-in the backend claims rows with
  `owner_id IS NULL` for that account, after which a follow-up revision makes
  the column not null.
- Migrations stay portable (no SQLite-only DDL) per the existing convention.

## Verification

- Backend: token verification unit tests, 401/403 contract tests, and isolation
  tests with two accounts.
- Frontend: auth-gate component tests, per-user cache/queue namespacing tests,
  and a sign-out purge test.
- Manual: sign in on two accounts, confirm isolation and roles; go offline,
  update, sign out, and confirm local data is gone.

## Decisions

- Managed provider; no passwords stored by us.
- Private by default, with per-vehicle sharing via `vehicle_members` and
  owner/editor/viewer roles.
- Isolation is enforced on the server; the client never asserts ownership.
- Roles and sharing ship in the data model now; invite UI is a follow-up.

## Open questions

- Provider choice: Clerk or WorkOS AuthKit (both fit; pick during
  implementation based on passkey support and pricing).
- Account deletion and data export expectations for privacy.
- Invite mechanics (email invite vs share link).
