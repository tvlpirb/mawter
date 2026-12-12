# 0021. Server attachment sync and admin quotas

- Status: In progress
- Date: 2026-12-10
- Related ADRs: [0012 — Authentication and data isolation](../decisions/0012-authentication-and-data-isolation.md),
  [0017 — IndexedDB local store and iOS persistence](../decisions/0017-indexeddb-local-store-ios-persistence.md),
  [0018 — Server-issued change feed](../decisions/0018-server-issued-change-feed.md),
  [0025 — Server attachment storage and admin quotas](../decisions/0025-server-attachment-storage-and-admin-quotas.md),
  [0021 — Conflict and quarantine retention](../decisions/0021-conflict-quarantine-retention-and-history.md)

## Problem

Stage 1 attachments are device-only. A user who attaches a receipt on a phone
cannot see it on a laptop, and there is no server-side limit on attachment
storage. The owner wants a server-backed attachment store, a per-user hard cap
of 50 MB by default that an administrator can change, and a way to see which
users are syncing and how much space they use.

## Goals

- Store attachment metadata and content on the server, scoped through the
  existing vehicle access rules.
- Enforce a per-user attachment quota (default 50 MiB) before bytes are
  written; administrators can change it.
- Provide an admin-only user list with sync activity, vehicle counts, and
  attachment count/usage, plus quota editing.
- Expose REST list/upload/download/delete endpoints that the local-first
  client can use for content transfer.
- Upload account-workspace attachments when online, download attachments from
  other devices, and retry pending uploads/deletes after reconnects.
- Keep the sync feed's JSON batches free of binary data; attachment metadata
  carries revisions and tombstones so it can join the change feed later.
- Preserve local-only attachment behaviour for local workspaces.

## Non-goals

- Sharing attachments with people who cannot access the vehicle.
- OCR, PDF annotation, thumbnails generated server-side, or virus scanning.
- Object storage, multiple API replicas, or a CDN.
- Admin self-promotion, user deletion, or changing another user's vehicle
  access from this interface.
- Per-file quotas beyond the existing 20 MB source / 5 MB processed caps.

## Acceptance criteria

The admin interface, server content transfer, quota enforcement, and the
local-first client transfer path are implemented. Multi-device manual QA
remains before marking the brief shipped.

**Admin interface**

- [x] `GET /api/v1/me` includes `is_admin`, `attachment_quota_bytes`, and
  `last_sync_at`.
- [x] `GET /api/v1/admin/users` is admin-only and lists every account with
  email, display name, creation time, last sync time, access version, vehicle
  count, attachment count, usage, and quota.
- [x] `PATCH /api/v1/admin/users/{id}` is admin-only and updates
  `attachment_quota_bytes` with validation and an audit-friendly response.
- [x] Non-admin requests to `/api/v1/admin` return 403.
- [x] The PWA has an `/admin` screen listing users and editing quotas, shown
  from Settings only for admins, with a clear forbidden state.
- [x] Quota changes are reflected immediately in the admin list without a
  reload.

**Server storage**

- [x] Uploading an attachment validates the vehicle scope, entity link, magic
  bytes, per-file cap, and remaining quota before writing metadata or bytes.
- [x] Content is stored once by SHA-256 and downloaded with the correct MIME
  type; users without vehicle access get 404.
- [x] Deleting an attachment tombstones it and reclaims content only when no
  live attachment references the same hash.
- [x] Attachment metadata includes a globally unique revision and tombstone for
  the later sync-feed phase.
- [x] Usage and counts exclude tombstones.

**Sync visibility**

- [x] A successful pull or push updates the caller's `last_sync_at`.
- [x] The admin list distinguishes never-synced accounts from recently synced
  ones.

**Client transfer**

- [x] Account-workspace attachments are marked pending, uploaded when the
      account is signed in and online, and marked synced on success.
- [x] Other devices download server metadata and content into the local store;
      local-only workspaces keep all evidence on the device. Downloaded images
      generate a local thumbnail; PDFs keep the file icon.
- [x] Deleting a synced attachment queues a server tombstone; the local row and
      bytes are removed only after the server accepts it (or returns 404).
- [x] Rows show **Synced**, **On this device**, or **Not synced**, and local
      backup/restore continues to work.
- [x] Upload and delete retries run on startup, reconnect, focus, and after an
      attachment write.

**Compatibility and data**

- [x] The migration adds the user quota/timestamp columns and the attachments
  table without touching existing rows or local-only stage 1 data.
- [x] The contract in `docs/openapi.yaml` covers the new `/me` fields, the
  admin endpoints, and the attachment REST endpoints.
- [x] Existing authenticated, sync, and attachment behaviour stays green.

## API contract delta

- `GET /api/v1/me` gains `is_admin`, `attachment_quota_bytes`, and
  `last_sync_at`.
- `GET /api/v1/admin/users` (admin-only) returns `{items: AdminUserRead[]}`.
- `PATCH /api/v1/admin/users/{user_id}` accepts
  `{attachment_quota_bytes: int}` and returns `AdminUserRead`.
- `GET /api/v1/vehicles/{vehicle_id}/attachments` lists live metadata for a
  vehicle (read access).
- `POST /api/v1/vehicles/{vehicle_id}/attachments` accepts multipart form data
  (`file`, `entity_type`, `entity_id`, `kind`, optional `caption`, `sha256`,
  `width`, `height`) and returns the stored metadata (write access).
- `GET /api/v1/attachments/{attachment_id}/content` streams the file with its
  stored MIME type (read access).
- `DELETE /api/v1/attachments/{attachment_id}` tombstones it (write access).
- Update `docs/openapi.yaml` and the contract tests alongside implementation.

## Data and migration notes

- Migration 0012 adds `users.attachment_quota_bytes` (default 50 MiB),
  `users.last_sync_at`, and the `attachments` table with indexes on owner,
  vehicle, entity, hash, and revision. It is portable (ADD COLUMN and new
  table/indexes only).
- Attachment content lives under `ATTACHMENT_STORAGE_DIR`, default
  `backend/var/attachments`, addressed by SHA-256.
- Quota usage is the sum of live attachment sizes owned by the user; physical
  deduplication does not reduce a user's charge.
- `ADMIN_EMAILS` is a comma-separated allowlist; no admin flag is persisted.
  ADR 0027 adds `ADMIN_USER_IDS`, the reliable verified-subject allowlist, and
  upgrades placeholder addresses from verified email claims. ADR 0028 makes
  Clerk webhooks the source of truth for later profile changes.

## Verification

- Backend: admin authorization and quota updates; `/me` fields; upload/download
  access for owner/editor/viewer/outsider; magic-byte, entity-link, per-file,
  and quota rejection before writes; dedupe and last-reference cleanup;
  last-sync timestamps; migration and contract tests.
- Frontend: admin page rendering, forbidden state, quota editing, Settings
  gating, attachment upload/download reconciliation, queued deletes, sync
  status labels, and existing attachment and backup suites.
- Manual: sign in as an allowlisted admin, list users, lower a quota below
  current usage, restore it, and confirm a non-admin cannot open `/admin`.
- Full `./scripts/check.sh`.

## Open questions

- When should attachment metadata join `/sync/pull` and `/sync/push` rather
  than only the REST endpoints? This phase keeps content transfer separate and
  leaves the feed integration to the client-queue phase.
- Should the server generate thumbnails for clients, or continue to upload the
  client-generated thumbnail? This phase stores only the source file; clients
  generate a local thumbnail after downloading a remote image.
- Is filesystem storage acceptable for the first deployment, or should the
  first production host use an object store and a storage adapter?
