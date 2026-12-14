# 0028. Clerk webhooks for account lifecycle

- Status: Accepted
- Date: 2026-12-10
- Supersedes: —
- Superseded by: —

## Context

Accounts are keyed by the immutable Clerk subject and provisioned on the first
authenticated request (ADR 0012). Clerk lets users change names and emails and
delete their identity, but the backend has no reliable signal for those
changes. Names and emails stored at provisioning time go stale, and deleting a
Clerk user leaves server data orphaned. A still-valid access token could even
recreate an account for a deleted subject while registration is open.

The browser cannot be trusted to report profile changes for authorization;
admin email matching must only use provider-verified data.

## Decision

- Add a public `POST /webhooks/clerk` endpoint that verifies Clerk's Svix-style
  HMAC signature using `CLERK_WEBHOOK_SECRET`. Required headers are
  `svix-id`, `svix-timestamp`, and `svix-signature`; deliveries more than five
  minutes old are rejected. An unset secret returns 503 rather than accepting
  anything unsigned.
- Handle only `user.updated` and `user.deleted`. `user.created` is ignored so
  registration and invite rules remain the only way an account is provisioned.
- On `user.updated`, update the local display name from first/last name or
  username. Update the stored email only to a verified address from the Clerk
  user object, preferring the primary address. If another account already has
  that email, keep the old address and log a warning rather than failing the
  delivery.
- Token email claims now only replace a placeholder `@users.invalid` address.
  Once a real address exists, this webhook is the source of truth, so a stale
  token cannot overwrite a newer profile change.
- On `user.deleted`, insert a tombstone in `deleted_accounts` keyed by the
  provider subject and hard-delete the local `users` row. Existing foreign
  keys cascade owned vehicles and dependent records and null out invite/audit
  references.
- In `get_current_user`, reject a tombstoned provider subject with 401 before
  any provisioning. This prevents an unexpired token from recreating a deleted
  account.
- Keep processing idempotent: repeated updates or deletions return 200, and
  events for subjects that never signed in are acknowledged without creating
  rows.
- Do not fetch profiles from the Clerk Backend API or accept profile fields
  from the browser.

## Consequences

- Profile changes and deletions now require the Clerk webhook endpoint to be
  configured with the signing secret. Without it the rest of the app still
  works, but profile data can go stale and deletions are not propagated.
- A Clerk deletion is irreversible in OdoJournal: the account and all owned data,
  including vehicles shared with other members, are removed. This matches the
  full-sync choice; a soft-delete or ownership-transfer policy would need a
  new decision.
- Tombstones retain only the provider subject and deletion time. They are
  small and can be kept indefinitely to block token resurrection.
- Local IndexedDB copies and any future attachment content files are not
  removed by a remote Clerk deletion. Client cleanup and attachment blob
  cleanup remain follow-up work.
- `ADMIN_USER_IDS` remains the stable admin allowlist; a verified email update
  may newly match or stop matching `ADMIN_EMAILS`.

## Alternatives considered

- **Trust the email/name shown by the Clerk frontend** — rejected: a client
  could claim any profile value and escalate admin access.
- **Poll the Clerk Backend API** — rejected: needs a secret key, runs
  continuously, and still misses the exact deletion moment.
- **Soft-delete the account and keep data** — rejected by the product choice;
  it retains personal data and leaves no clear owner for cleanup.
- **Provision from `user.created`** — rejected: it would bypass the
  registration toggle and invite codes.
- **Rely only on session-token claims** — rejected: Clerk omits email by
  default (ADR 0027), and deletion has no claim at all.
