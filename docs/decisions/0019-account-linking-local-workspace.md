# 0019. Account linking from a local workspace

- Status: Accepted
- Date: 2026-12-10
- Supersedes: —
- Superseded by: —

## Context

Phase 1 made the local workspace the working source of truth without an
account ([ADR 0015](0015-local-first-multi-device-sync.md),
[ADR 0017](0017-indexeddb-local-store-ios-persistence.md)). Phase 2 must let a
local workspace be claimed by an account without duplicating records. The
product decisions are that existing account data merges additively, same-UUID
server records win until the conflict UI exists, and the local workspace stays
on the device as a recovery copy.

The existing backend already has a useful property: every resource `POST`
accepts an optional client-generated UUID and returns the existing row on
replay. Records are therefore idempotent per UUID without a new batch endpoint.

## Decision

- **Reuse the existing per-resource create endpoints.** Account linking does
  not add a backend or OpenAPI endpoint. Vehicles, fill-ups, maintenance, and
  reminders are uploaded in dependency order with their client UUIDs.
- **Preview on the client.** The app reads the local workspace and the
  account's vehicles plus child lists for matching vehicle ids, then classifies
  every local record as will-add, already-on-account, covered (a redundant
  reminder), or stays-local. The preview shows counts and reasons before the
  user confirms.
- **Additive merge.** Records with different UUIDs are added; existing account
  records are never deleted or overwritten. A same-UUID server record is kept
  as-is. Field-level comparison and manual conflict review remain phase 3.
- **Archive is a second request.** `VehicleCreate` cannot set `archived_at`, so
  a new local archived vehicle is created and then archived. On retry, an
  archived state is re-applied only when this workspace's outbox shows it
  created that vehicle; unrelated account vehicles are never re-archived.
- **Classify known conflicts instead of aborting.** Fill-ups that break the
  merged odometer sequence, duplicate date+odometer pairs, reminders already
  covered by an account service type, invalid records, and orphan children
  stay in the local recovery copy. The user acknowledges them before switching.
  Network, 401, 5xx, and unexpected failures abort and leave local mode intact.
- **Seed from server truth.** After a successful upload, the account-scoped
  IndexedDB database is filled with the account snapshot and the create/archive
  responses, not raw local rows. The account query cache is cleared. The local
  workspace database and its metadata are kept; the local outbox is cleared.
- **Remember the intent.** A pending-link flag survives a Clerk OAuth reload.
  Normal local mode still never initialises Clerk.

## Consequences

- No migration or contract change is needed for phase 2; the server-side
  behavior is the existing idempotent create contract.
- The preview is client-computed and therefore approximate between the preview
  and the upload. The apply re-reads the account and rebuilds the plan, and
  per-record responses are authoritative.
- Same-UUID field differences are invisible until phase 3. Duplicate-looking
  records with different UUIDs remain separate; this is recorded as an open
  question in [spec 0019](../specs/0019-local-first-optional-sync.md).
- Records that stay local are safe but accessible only through the on-device
  workspace/export until a later phase adds a recovery screen.
- The eventual batch push/pull protocol in
  [ADR 0018](0018-server-issued-change-feed.md) will replace the upload
  mechanics, not this ownership and merge policy.
- Linking provides no server-side cursor or tombstone, so a linked workspace
  is not yet multi-device sync.

## Alternatives considered

- **A dedicated `POST /workspaces/link` preview/apply endpoint** — deferred:
  server-authoritative and atomic, but duplicates existing create logic and
  would be replaced by the phase-3 batch push.
- **Overwrite or replace account records with local ones** — rejected:
  destructive and would silently discard another device's data.
- **Block linking whenever any record cannot be uploaded** — rejected: a single
  unorderable fill-up would make linking impossible. Explicit, acknowledged
  skips keep the local recovery copy and let the clean subset link.
- **Delete the local workspace after linking** — rejected for phase 2: keeping
  it is the safest recovery path and is cheap.
