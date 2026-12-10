# 0027. Admin allowlist uses verified user IDs

- Status: Accepted
- Date: 2026-12-10
- Supersedes: —
- Superseded by: —

## Context

ADR 0025 bootstrapped administrators with `ADMIN_EMAILS`. The backend maps a
Clerk token subject to a local `users` row and originally took the email from
the token's `email` claim. Clerk session tokens do not include an email claim
by default, so accounts were created with a placeholder
`<subject>@users.invalid` address. An operator could add the real email to
`ADMIN_EMAILS` and still get 403, because the checked local row never held that
address.

The provider subject (`sub`, for example `user_2abc...`) is always present in
the verified token and cannot be changed by the client. The application must
not trust a client-supplied email for authorization.

## Decision

- Keep `ADMIN_EMAILS` for deployments whose Clerk session token includes a
  verified email claim.
- Add `ADMIN_USER_IDS`, a comma-separated allowlist of provider subjects. A
  subject match is exact and case-sensitive. This is the recommended admin
  bootstrap because it only relies on claims the provider always verifies.
- Determine admin status from either the verified subject or the account
  email. `GET /api/v1/me`, `/api/v1/admin/*`, and the admin user list use the
  same check.
- When a verified token includes an email claim that differs from a
  placeholder `@users.invalid` row, persist it for display and email-based
  allowlisting. A unique-email collision keeps the existing row unchanged.
  This lets operators switch to email matching by customising the Clerk
  session token later. [ADR 0028](0028-clerk-webhooks-account-lifecycle.md)
  later makes webhooks the source of truth once a real address exists, so
  token claims do not overwrite newer profile changes.
- Show the Clerk account ID in Settings so an operator can find the value
  needed for `ADMIN_USER_IDS`.
- Never accept an email from an unverified request header, query parameter, or
  request body for authorization.

## Consequences

- The first administrator can be configured with a value that is always in the
  token, even when Clerk's default token template is used.
- Changing `ADMIN_USER_IDS` or `ADMIN_EMAILS` requires a server restart
  because settings are process environment.
- Email-based matching remains supported but depends on a Clerk dashboard
  token customisation; documentation and the Admin forbidden state explain
  the ID alternative.
- Existing placeholder accounts can be upgraded in place when the provider
  starts sending an email claim, so no data migration is needed.
- The admin list still shows the local row's email, which may be a placeholder
  until a claim is configured.

## Alternatives considered

- **Only customise the Clerk session token to add email** — rejected as the
  sole mechanism: it requires a dashboard change and fails silently when
  omitted, which is exactly what happened here.
- **Fetch emails from the Clerk Backend API with a secret key** — deferred:
  it adds another secret and a network dependency for admin checks that a
  verified subject already answers.
- **Trust the email shown by the Clerk frontend** — rejected: any signed-in
  user could claim an admin email and escalate privileges.
- **Match email entries against provider subjects in `ADMIN_EMAILS`** —
  rejected: the name and value semantics would be misleading; a separate
  variable is clearer.
