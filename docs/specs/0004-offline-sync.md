# 0004. Offline use and sync

- Status: In progress
- Date: 2026-12-07
- Related ADRs: [0003 — Online-only data in v1](../decisions/0003-online-only-data.md) (superseded),
  [0011 — Local-first offline sync](../decisions/0011-local-first-offline-sync.md)

## Problem

The app needs a reachable backend to read or write anything. At the pump or in
a garage with poor signal the app is effectively read-only, and changes cannot
be made until a connection returns.

## Goals

- All data (vehicles, fill-ups) reads work offline and survive app restarts.
- Create, edit, archive/restore, and delete work offline; changes appear
  immediately.
- Offline changes sync automatically, in order, when connectivity returns.
- The UI shows sync state (pending count, synced, or failed).

## Non-goals

- Multi-device sync or conflict resolution (last-write-wins, single device).
- Offline authentication (there is no auth).
- Real-time collaboration.

## Acceptance criteria

- [x] Vehicles and fill-ups load from local cache with no connection, including
      after a full app restart.
- [x] Adding, editing, archiving, restoring, and deleting vehicles and fill-ups
      work offline and update the UI immediately.
- [x] Queued offline changes sync to the backend automatically when connectivity
      returns, in the order they were made.
- [x] A pending/failed sync indicator is visible.
- [x] Create requests carry a client-generated UUID and replay idempotently.
- [x] Online behavior is unchanged.

## API contract delta

- `POST /api/v1/vehicles` accepts an optional `id` (UUID); if it already exists,
  returns the existing vehicle.
- `POST /api/v1/vehicles/{id}/fill-ups` accepts an optional `id` (UUID); if it
  already exists, returns the existing fill-up.

## Data and migration notes

None — the optional `id` uses the existing primary keys.

## Verification

- Unit tests for the mutation queue and replay.
- Component tests for offline mutation behavior and the sync indicator.
- Manual (remaining): airplane mode, add/edit/delete, restart the app, then
  reconnect.

## Decisions

- Single device, full offline CRUD, last-write-wins (see ADR 0011).
- Client-generated UUIDs remove any need for temporary-id remapping.
