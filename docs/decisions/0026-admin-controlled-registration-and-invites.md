# 0026. Admin-controlled registration and invite codes

- Status: Accepted
- Date: 2026-12-10
- Supersedes: —
- Superseded by: —

## Context

`get_current_user` provisions a local account just in time for any Clerk
identity that presents a valid token (ADR 0012). That is convenient for a
single-user install but means anyone who can complete the provider's sign-up
gets an OdoJournal account, storage quota, and sync access.

The owner wants an admin to be able to close registration while keeping
existing accounts working, and to invite a specific person with a single-use
code when registration is closed. The app currently uses only Clerk's
publishable key and verifies tokens locally; it has no provider secret key and
no provider-side invitation flow. The local workspace must remain usable
without an account.

## Decision

- Store one app-level registration setting in the database. A missing row means
  registration is **enabled**, which preserves current behavior and lets the
  first admin exist before any setting is written.
- Expose admin-only endpoints and an `/admin` Registration section to switch
  registration and to generate, list, copy, and revoke invite codes.
- Generate one-time codes server-side from an unambiguous uppercase alphabet,
  stored in canonical `XXXX-XXXX-XXXX-XXXX` form. A code is active until it is
  used or revoked; this phase has no expiry or email binding.
- In `get_current_user`, look up an existing local account first. Existing
  accounts always pass, regardless of the setting.
- For an unseen provider subject:
  - If registration is enabled, provision the account as before.
  - If registration is disabled, require a valid code in the optional
    `X-OdoJournal-Invite-Code` header on the first authenticated request
    (`GET /api/v1/me` is the client bootstrap). Without one, return 403 and
    create nothing.
  - Consume the code and create the user in one transaction, with the code
    update conditional on it still being active so two claims cannot both win.
- Keep the first-account legacy-vehicle adoption rule, including for accounts
  provisioned with an invite.
- Treat Clerk's own sign-up availability as a deployment concern. The app gate
  controls OdoJournal accounts, data, and sync; provider-level invitations can be
  enabled later without changing this model.

## Consequences

- Admins control who can create an OdoJournal account and therefore who can sync.
  Existing accounts are never locked out by the toggle.
- A Clerk identity can still exist without an OdoJournal account. The invite screen
  explains the state, but fully closing provider sign-up requires Clerk
  dashboard configuration.
- Invite codes are bearer secrets copied out of band. They are stored in
  plaintext so an admin can re-copy an active code, and travel in a request
  header over TLS. Compromise of a code allows one account creation until the
  admin revokes it.
- Without expiry or attempt rate limiting, unused codes stay valid until
  revoked. That is acceptable for a small self-hosted deployment and is
  revisited if codes are exposed more widely.
- The setting is database state, so backups and deployment restores include
  registration policy along with accounts and invites.

## Alternatives considered

- **Use Clerk dashboard sign-up restrictions only** — rejected: it cannot
  express app-level one-time invites and would require a provider round trip
  for every policy change.
- **Clerk Backend API invitations** — rejected for this phase: needs a secret
  key and provider-side email delivery, and the app already has a local
  account model that must be gated anyway.
- **Default registration off with an env bootstrap code** — rejected: a fresh
  install has no admin yet, and a missing setting naturally preserves the
  existing open behavior.
- **Create accounts in a pending state and require admin approval** — rejected:
  more states and UI, and it still lets unapproved identities consume rows;
  a one-time code is the same control with less bookkeeping.
- **Require an invite code even while registration is open** — rejected for
  now: the admin toggle already supports invite-only operation, and requiring
  both would make open registration meaningless.
