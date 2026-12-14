# 0023. Account lifecycle webhooks

- Status: In progress
- Date: 2026-12-10
- Related ADRs: [0012 — Authentication and data isolation](../decisions/0012-authentication-and-data-isolation.md),
  [0026 — Admin-controlled registration and invite codes](../decisions/0026-admin-controlled-registration-and-invites.md),
  [0027 — Admin allowlist uses verified user IDs](../decisions/0027-admin-allowlist-verified-user-ids.md),
  [0028 — Clerk webhooks for account lifecycle](../decisions/0028-clerk-webhooks-account-lifecycle.md)

## Problem

Clerk lets a person change their username or email and delete their account.
OdoJournal keys local accounts by the immutable Clerk user ID, so those changes do
not break sign-in or data access, but two gaps remain:

- The admin list caches the name and email captured at first sign-in. Profile
  changes never reach it unless the session token happens to carry an email
  claim.
- Deleting the Clerk account leaves the OdoJournal account, vehicles, membership
  rows, sync history, and other data orphaned. A still-valid token could even
  re-provision the deleted subject while registration is open.

OdoJournal needs trusted lifecycle events from Clerk rather than polling or
trusting profile data supplied by the browser.

## Goals

- Verify Clerk webhook deliveries with the signing secret.
- On `user.updated`, sync the display name and verified primary email into the
  local account so Settings and the admin list stay current.
- On `user.deleted`, hard-delete the OdoJournal account and cascading data, then
  remember the deleted provider subject so an unexpired token cannot create a
  new account.
- Keep provider-subject identity and the existing registration/invite rules.
- Make repeated or out-of-order deliveries harmless.

## Non-goals

- Provisioning accounts from `user.created`; account creation stays gated by
  registration or an invite on the first authenticated request.
- Polling the Clerk Backend API or storing a Clerk secret key.
- Deleting IndexedDB data on devices that were signed in when the provider
  account was deleted. A future client cleanup pass can handle orphaned
  account databases.
- Reclaiming attachment content files; there is no server upload path yet.
- Recovering or transferring a deleted account.

## Acceptance criteria

**Webhook endpoint**

- [x] `POST /webhooks/clerk` is public at the HTTP layer but requires a valid
  Svix signature, matching `svix-id`, `svix-timestamp`, and `svix-signature`
  headers.
- [x] Deliveries older than five minutes or with an invalid signature return
  401 and change nothing.
- [x] An unconfigured webhook secret returns 503; malformed JSON or a missing
  `type`/`data` returns 400.
- [x] Unknown event types and events for unknown subjects return 200 without
  creating an account.

**Profile updates**

- [x] `user.updated` updates the local display name from first/last name or
  username.
- [x] The stored email changes only to a verified primary address from the
  event; an unverified address or an email already held by another account
  leaves the stored email unchanged.
- [x] Admin matching immediately reflects the new verified email when
  `ADMIN_EMAILS` is in use; `ADMIN_USER_IDS` is unaffected.

**Deletion**

- [x] `user.deleted` hard-deletes the local account and cascades owned
  vehicles, fill-ups, maintenance, reminders, memberships, sync history,
  conflicts, and attachment metadata.
- [x] A deleted provider subject is recorded and any later authenticated
  request from an unexpired token returns 401 without recreating the account,
  even while registration is open.
- [x] Repeating `user.deleted` is idempotent; deleting an unknown subject
  records the tombstone and returns 200.
- [x] Deleted accounts no longer appear in the admin list.

**Compatibility and data**

- [x] Migration 0014 adds only the deleted-account tombstone table.
- [x] `docs/openapi.yaml` covers the webhook path, headers, body, and
  responses.
- [x] Existing authentication, registration, admin, sync, and local-first
  tests stay green.

## API contract delta

- Add `POST /webhooks/clerk`, with `security: []`, tag `webhooks`.
  - Headers: `svix-id`, `svix-timestamp`, `svix-signature`.
  - Body: `{ type: string, data: object }` (Clerk user object in `data`).
  - 200: `{ "status": "ok" }`.
  - 400: malformed event; 401: invalid or stale signature; 503: webhook
    secret not configured.
- Add `WebhookAck` and `ClerkWebhookEvent` schemas.
- `docs/openapi.yaml` is updated in the implementation change.

## Data and migration notes

- Migration 0014 creates `deleted_accounts(provider_subject primary key,
  deleted_at)`. It stores no email or display name.
- `user.updated` applies a verified email from
  `data.email_addresses[].verification.status == "verified"`, preferring the
  primary address. Email collisions keep the existing value and log a warning.
- Deleting the `users` row relies on the existing `ON DELETE CASCADE` foreign
  keys for owned data and `ON DELETE SET NULL` for invite/audit references.
- The tombstone denies future provisioning of the same immutable provider
  subject. A newly created Clerk identity has a new subject and is unaffected.

## Verification

- Backend: signature, timestamp, malformed body, unknown event, profile
  update, unverified email, email collision, cascade deletion, tombstone
  re-provision attempt, idempotency, migration, and contract tests.
- Manual: configure the Clerk webhook with `user.updated` and `user.deleted`,
  change a name/email, and confirm the admin list; delete a test Clerk user
  and confirm the local rows are gone and `/admin` no longer lists it.
- Full `./scripts/check.sh`.

Automated verification passes with the implementation change. A live Clerk
webhook delivery still needs a public endpoint (or tunnel) and
`CLERK_WEBHOOK_SECRET`, so the brief stays **In progress** until that manual
pass.

## Open questions

- Should a later client release purge orphaned IndexedDB account databases
  after a remote deletion?
- When server attachment uploads land, the deletion path must also remove
  content blobs for that account's attachment metadata.
