# 0003. Online-only data in v1

- Status: Superseded
- Date: 2026-12-04
- Supersedes: —
- Superseded by: [0011 — Local-first offline sync](0011-local-first-offline-sync.md)

## Context

OdoJournal is an installable PWA used on mobile and desktop. The app shell is
precached, but vehicle, fill-up, maintenance, and trip data live behind the
API.

Allowing offline data entry would require a local write store, a sync engine,
client-generated identities or idempotency keys, retry/backoff, conflict
rules, and UI for unsynced and failed items. That is a cross-cutting
investment before the core domain loop exists. The app may be used at the
pump, where connectivity can be poor, so silently failing or pretending to
save would be worse than an explicit offline state.

## Decision

For v1, data reads and writes require a reachable API. The app shell opens
offline and reports the disconnected state; mutations are disabled or fail
with a retry affordance. Design API mutations so a future offline queue can be
added without reshaping the contract (for example, client-generated IDs or
idempotency keys).

## Consequences

- v1 has no local data cache, sync engine, or conflict resolution.
- Offline use is limited to opening the shell; the UI must say so clearly.
- The API and data model should remain compatible with a future queue.
- Connectivity at the pump is a known risk; the offline banner and retry
  affordances are part of the minimum UX.
- Revisit when real usage shows that offline entry is necessary.

## Alternatives considered

- **Offline write queue** — deferred: significant local storage, sync,
  conflict, and unsynced-state work before the domain model is stable.
- **Read-only offline cache** — deferred: still requires a local cache and
  freshness rules; shell-only offline behavior is enough for v1.
