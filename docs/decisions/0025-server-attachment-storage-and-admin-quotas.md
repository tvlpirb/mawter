# 0025. Server attachment storage and admin quotas

- Status: Accepted
- Date: 2026-12-10
- Supersedes: —
- Superseded by: —

## Context

Attachments are device-only after stage 1. Making them sync means the backend
must store binary content, scope it through vehicle access, and bound per-user
usage. The owner also wants an administrative view of syncing users and an
adjustable hard cap, defaulting to 50 MB.

The existing sync protocol carries small JSON snapshots. Sending files through
`POST /api/v1/sync/push` would blow up batch sizes and memory. The backend is a
single FastAPI process over SQLite in this phase, so object storage is not yet
available.

## Decision

- Store attachment metadata in a new SQLite `attachments` table and file bytes
  on the backend filesystem, content-addressed by SHA-256 under
  `ATTACHMENT_STORAGE_DIR` (default `backend/var/attachments`). Identical
  content is stored once physically.
- Each user gets `attachment_quota_bytes`, default **50 MiB**, adjustable by an
  administrator. Usage is the sum of that user's live attachment sizes;
  physical deduplication across users does not reduce a user's quota.
- Admin access is an environment allowlist (`ADMIN_EMAILS`, comma-separated,
  case-insensitive), exposed as `is_admin` on `GET /api/v1/me`. Admin routes
  under `/api/v1/admin` return 403 to everyone else. This avoids a
  chicken-and-egg first-admin UI; the allowlist is the bootstrap path.
  [ADR 0027](0027-admin-allowlist-verified-user-ids.md) extends this with a
  verified provider-user-ID allowlist because Clerk tokens omit email by
  default.
- Record `last_sync_at` on users when they pull or push, so the admin user
  list can show genuine sync activity.
- Upload endpoints validate the token, the vehicle scope, the entity link, the
  file magic bytes, the 20 MB per-file cap, and the user's quota before writing
  anything. Viewers can read; owners and editors can upload and delete.
- Attachment metadata carries a globally unique revision and a tombstone so it
  can join the existing change feed in a later phase. This change exposes
  REST list/upload/download/delete only; the client sync engine and content
  transfer are the next phase.
- Deleting an attachment tombstones its metadata and removes the file only when
  no live row (for any user) references the same hash.

## Consequences

- The server now has binary state to back up; `ATTACHMENT_STORAGE_DIR` and the
  database must be backed up together.
- One process and a filesystem are assumed. Moving to object storage or
  multiple API replicas will require revisiting the storage layer.
- Admin management depends on an environment variable; changing admins means
  a redeploy or restart. The admin UI deliberately cannot promote admins.
- Users who hit the quota must delete attachments or ask an admin for more
  space. The cap is enforced server-side before any bytes are written.
- Cross-user physical deduplication saves disk but can leak timing/size
  information only through admin usage totals, not content access; content
  downloads always require vehicle access.
- The client remains local-first: uploads and downloads will be queued and
  retried in the next phase, and quotas will surface there.

## Alternatives considered

- **Store bytes as base64 in JSON rows** — rejected: bloats the database and
  the sync protocol and makes range downloads impossible.
- **S3/R2 object storage from day one** — rejected for this phase: adds
  deployment and credential complexity before the sync shape is proven.
- **Per-user storage directories** — rejected: duplicates identical files and
  complicates access checks; content addressing already isolates access at the
  metadata layer.
- **An `is_admin` database flag editable from the UI** — rejected: it needs a
  bootstrap admin and adds a privilege-escalation surface before there is a
  reason to change admins at runtime.
- **Client-supplied quota or usage** — rejected: quotas are server-owned and
  enforced before writes.
