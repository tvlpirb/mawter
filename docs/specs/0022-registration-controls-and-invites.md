# 0022. Registration controls and invite codes

- Status: In progress
- Date: 2026-12-10
- Related ADRs: [0012 — Authentication and data isolation](../decisions/0012-authentication-and-data-isolation.md),
  [0025 — Server attachment storage and admin quotas](../decisions/0025-server-attachment-storage-and-admin-quotas.md),
  [0026 — Admin-controlled registration and invite codes](../decisions/0026-admin-controlled-registration-and-invites.md)

## Problem

Clerk currently lets anyone who reaches the sign-in page create an identity,
and the backend provisions an OdoJournal account on that identity's first API
request. Once self-hosted, the owner needs a way to stop open sign-up without
losing access for existing accounts. A first admin needs to be able to hand a
single-use code to a person they want to invite, and the invitee should be
blocked from syncing until that code is accepted. The local workspace must
stay account-free and unchanged.

## Goals

- An admin can turn new-account registration on or off.
- An admin can generate, copy, and revoke single-use invite codes, and see
  whether each code is active, used, or revoked.
- When registration is open, a verified Clerk user is provisioned normally.
- When registration is closed, a new Clerk user gets no OdoJournal account and
  cannot sync until they enter a valid active invite code.
- Existing accounts sign in and sync normally regardless of the setting.
- A local workspace remains available without an account and never calls the
  API.

## Non-goals

- Disabling Clerk's own sign-up page or deleting Clerk identities. The backend
  gates OdoJournal account provisioning; provider-level sign-up restrictions remain
  a deployment setting.
- Emailing or messaging invite codes; admins copy and share them out of band.
- Expiring codes, multi-use codes, binding a code to an email address, or
  rate-limiting code attempts.
- Vehicle-sharing invitations (roles and membership are a separate concern).
- Account deletion or self-service account recovery.

## Acceptance criteria

**Admin controls**

- [x] `GET /api/v1/admin/registration` returns the current registration state
  and every invite code with its status and creator/consumer where applicable.
- [x] `PATCH /api/v1/admin/registration` turns registration on or off and is
  admin-only.
- [x] `POST /api/v1/admin/invites` creates a high-entropy single-use code;
  codes are unambiguous when read aloud or typed and stay visible to admins
  for re-copying until used or revoked.
- [x] `DELETE /api/v1/admin/invites/{id}` revokes an unused code; used codes
  cannot be revoked.
- [x] Non-admin requests to these endpoints return 403.
- [x] The `/admin` screen has a Registration section with an on/off control, a
  generate action, copyable codes, status labels, used-by details, and a
  revoke action for active codes.

**Account provisioning**

- [x] With registration enabled, a verified user with no local account is
  provisioned as before.
- [x] With registration disabled, a verified user with no local account gets
  403 from `/api/v1/me` and no `users` row is created.
- [x] Entering an active invite code provisions the account once, marks the
  code used by that account, and returns the normal `/api/v1/me` payload.
- [x] A used, revoked, or unknown code is rejected with 403 and leaves the
  code and accounts unchanged.
- [x] Two concurrent attempts with the same code cannot both provision an
  account.
- [x] Existing accounts are never blocked by the registration setting.
- [x] The first account still claims pre-ownership vehicles, including when it
  is provisioned with an invite code.

**Frontend**

- [x] The account app checks `/api/v1/me` before starting the sync engine and
  before rendering account data.
- [x] A new user with closed registration sees an invite screen with a code
  field, a clear explanation, sign-out, and an error for a rejected code.
- [x] A successful claim enters the app and starts sync without a reload.
- [x] The same gate protects the local-workspace linking flow.
- [x] Local workspace mode never contacts `/api/v1` or requires a code.
- [x] Settings shows the Administration link only for admins (already true).

**Compatibility and data**

- [x] The migration adds registration settings and invite codes without
  touching existing accounts or data.
- [x] `docs/openapi.yaml` covers the new header, admin endpoints, schemas, and
  403 responses.
- [x] Existing authentication, sync, admin, and local-first tests stay green.

## API contract delta

- `GET /api/v1/me` accepts an optional `X-OdoJournal-Invite-Code` header. It is
  only consulted when the verified user has no local account and registration
  is closed. Responses:
  - 200 with `CurrentUser` when the account exists, is provisioned because
    registration is open, or is provisioned with a valid invite.
  - 403 `{"detail":"Registration is closed. An invite code is required."}`
    when no code is supplied.
  - 403 `{"detail":"That invite code is invalid, used, or revoked."}` when a
    code is supplied but is not active.
- `GET /api/v1/admin/registration` returns:
  `{ registration_enabled: boolean, invites: AdminInvite[] }`.
- `PATCH /api/v1/admin/registration` accepts
  `{ registration_enabled: boolean }` and returns
  `{ registration_enabled: boolean }`.
- `POST /api/v1/admin/invites` returns 201 with `AdminInvite`. The code stays
  visible in later list responses so an admin can re-copy it until it is used
  or revoked.
- `DELETE /api/v1/admin/invites/{invite_id}` returns 204, 404 for an unknown
  code, and 409 for a used code.
- `AdminInvite` fields: `id`, `code`, `status` (`active` | `used` |
  `revoked`), `created_at`, `created_by_email`, `used_at`, `used_by_email`.
- All admin endpoints keep the existing 401/403 behavior. Update
  `docs/openapi.yaml` in the implementation change.

## Data and migration notes

- Migration 0013 creates:
  - `registration_settings(id=1, registration_enabled bool not null default
    true, updated_at, updated_by_id nullable FK users SET NULL)`. A missing row
    means registration is enabled, preserving existing behavior and avoiding an
    unusable first-run state.
  - `invite_codes(id UUID, code unique, created_by_id nullable FK users SET
    NULL, created_at, used_at nullable, used_by_id nullable FK users SET NULL,
    revoked_at nullable)`. Active means unused and unrevoked; there is no
    expiry in this phase.
- Codes are generated server-side from an unambiguous alphabet and stored in
  canonical `XXXX-XXXX-XXXX-XXXX` form. Input is normalized by removing spaces
  and dashes and uppercasing before lookup.
- Claiming a code and creating the user happen in one transaction. The update
  is conditional on the code still being active so concurrent claims cannot
  both succeed.
- No seed rows are written; the singleton setting is created on the first
  admin change.

## Verification

- Backend: open and closed provisioning, invite success and every rejection
  path, one-time use, revoke, existing-account bypass, admin authorization,
  first-account vehicle claiming, migration, and OpenAPI contract tests.
- Frontend: admin registration controls and invite list, account gate states
  (checking, invite required, rejected, ready), linking-flow gate, and the
  existing App/sync tests with the new preflight.
- Manual: close registration, sign in as a new Clerk user, confirm the invite
  screen and no sync; claim a generated code and confirm sync starts; revoke an
  unused code; reopen registration and confirm a new sign-in provisions.
- Full `./scripts/check.sh`.

Automated verification passes with the implementation change; the live Clerk
manual pass remains before this brief moves to **Shipped**.

## Open questions

- Should a later phase enforce this at the Clerk provider level or add Clerk
  organization invitations? The backend gate is the app-level enforcement for
  now.
- Should codes gain optional expiry or a maximum-use count after real use?
