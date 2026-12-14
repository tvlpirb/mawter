# 0031. In-process notification scheduler with web push and optional email

- Status: Accepted
- Date: 2026-12-12
- Supersedes: —
- Superseded by: —

## Context

OdoJournal is a single-replica FastAPI/SQLite deployment (ADR 0029) with derived
maintenance reminders (ADR 0013). Users need notifications without adding a
worker service, message queue, or third-party notification vendor. Web Push
requires VAPID keys, a service-worker push handler, and server-side
subscription storage. Email is optional and only available when the operator
configures SMTP.

## Decision

- **Web Push with VAPID.** The API stores one subscription per browser/device.
  The PWA subscribes with the public VAPID key from the API and the service
  worker shows notifications and handles clicks.
- **Daily digest, in the API process.** A background task started in the API
  lifespan checks every few minutes for accounts whose chosen local hour has
  arrived. It derives due/overdue work from the stored reminders, maintenance,
  and fill-ups, sends one digest, and records the local date so it cannot send
  twice. The Monday weekly summary is appended to the same digest.
- **Single-replica assumption.** The scheduler is valid because the deployment
  runs one API replica. A future multi-replica or external worker deployment
  must move the scheduler behind a shared lock/queue.
- **Per-device push, account-wide email.** Push subscriptions belong to a
  device and can be added/removed independently. Email is one account-wide
  opt-in and sends only when SMTP and the account preference are both present.
- **No notification for local-only workspaces.** The server cannot reach a
  device that has not linked an account; Settings explains this instead of
  pretending push works.
- **Environment-gated channels.** Empty VAPID keys disable push. Empty SMTP
  host disables email. No secrets are committed; push subscriptions are not
  exposed to other users.

## Consequences

- Notifications work while the PWA is closed, subject to the browser's push
  service and the OS notification permission.
- The scheduler adds a small recurring database scan to the API. It is scoped
  to accounts with at least one channel and runs once per digest window.
- A missed digest due to downtime is not backfilled the next day; the next
  local window sends fresh state. This avoids stale notification bursts.
- Push subscriptions can expire; the sender removes 404/410 endpoints.
- Email delivery is best-effort and optional; failures do not block push.
- Adding a second API replica requires an external scheduler or database lock.

## Alternatives considered

- **Client-only Notification API** — rejected: it cannot notify when the PWA
  is closed or the OS has suspended it.
- **A separate worker/queue** — deferred: more operational surface than a
  single-replica app needs now.
- **Third-party push service** — rejected: extra dependency and data processor
  for a feature the browser Push API already provides.
- **Per-reminder notification schedules** — rejected for v1: the daily digest
  is quieter, deduplicates naturally, and matches the product's maintenance
  review loop.
