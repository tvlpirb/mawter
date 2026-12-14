# 0012. Authentication, accounts, and data isolation

- Status: Accepted
- Date: 2026-12-07
- Supersedes: —
- Superseded by: —

## Context

OdoJournal is currently single-user with no authentication: anyone who can reach
the API can read and change every vehicle and fill-up. Supporting multiple
users requires proving who a request is from and ensuring one account can
never read or alter another's data, including when offline.

Rolling our own password storage, reset flows, MFA, and session handling is a
security liability. Data isolation must be enforced by the server, not the UI.

## Decision

- **Managed identity provider.** Identity is handled by a managed OIDC
  provider (Clerk or WorkOS AuthKit are the candidates; both support email +
  password and passkeys). We never store passwords.
- **Token verification in the API.** FastAPI verifies the provider's access
  token on every `/api/v1` request — signature via JWKS, issuer, audience, and
  expiry — through a `get_current_user` dependency. Unauthenticated requests
  return 401.
- **Local user records.** A `users` table maps the provider subject to an
  internal id. Users are provisioned just-in-time on their first verified
  request.
- **Ownership and sharing.**
  - `vehicles.owner_id` references `users.id` (not null after migration).
  - `vehicle_members(vehicle_id, user_id, role)` grants access with role
    `editor` or `viewer`; the owner is implicit.
  - Rules: read = owner or any member; write = owner or editor; delete and
    manage sharing = owner.
- **Server-side scoping.** Every query joins through the current user's access;
  client-supplied ids are never trusted as ownership.
- **Offline isolation.** The persisted query cache and the mutation queue are
  namespaced by user id and purged on sign-out. Sync pauses if the token cannot
  be refreshed and asks the user to sign in again.
- **Transport security.** HTTPS is required in every environment; tokens and
  cookies are never sent over plain HTTP.

## Consequences

- A schema migration adds `users`, `vehicle_members`, and `vehicles.owner_id`,
  and backfills existing rows (claimed by the first account).
- The OpenAPI contract gains a bearer security scheme and 401/403 responses.
- The frontend gains a sign-in gate, sign-out, and per-user local storage.
- Sharing is enforced in the domain model from day one, but invite UI can ship
  later.
- Auth adds a provider dependency and requires the deployment to serve HTTPS
  and register callback URLs.

## Alternatives considered

- **Roll our own (JWT + password hashing + reset + MFA)** — rejected: high
  security surface and ongoing maintenance with little product value.
- **Supabase (Postgres + Auth + RLS)** — rejected for now: would require
  migrating off SQLite and reshaping the backend.
- **Self-hosted IdP (Authentik/Keycloak)** — rejected: operational burden for a
  small app when a managed provider covers the need.
- **Client-only auth (hide UI)** — rejected: no protection against direct API
  access or tampering.
