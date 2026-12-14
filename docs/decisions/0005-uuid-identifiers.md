# 0005. UUID identifiers for domain resources

- Status: Accepted
- Date: 2026-12-04
- Supersedes: —
- Superseded by: —

## Context

Every domain resource — vehicles now; fill-ups, maintenance, trips later —
needs a stable identifier. Integer auto-increment keys are simple, but they
are server-generated, reveal ordering and record counts, and make offline
creation harder. OdoJournal deliberately keeps the door open to an offline queue
later (ADR 0003), and the API should expose opaque identifiers regardless of
storage.

## Decision

Domain resources use UUIDs as primary keys. The API exposes them as opaque
strings (`type: string`, `format: uuid` in OpenAPI). Clients must not parse,
sort, or otherwise depend on identifier structure. UUIDs are generated
server-side for now; the format allows client-generated IDs if an offline
queue is added later. UUIDv4 is the initial default; the API contract does not
expose the version, so a later move to UUIDv7 for sortability needs no client
change.

## Consequences

- Identifiers are globally unique and safe to generate on the client later.
- Keys are larger than integers, but the cost is negligible at single-user
  scale.
- IDs are less readable in logs and debugging; include human-readable names in
  operational logs.
- Every table uses UUID primary keys, and foreign keys are UUIDs.
- Clients treat IDs as opaque, so the UUID version can change without a
  contract change.
- The offline queue remains possible without reshaping identifiers.

## Alternatives considered

- **Integer auto-increment** — rejected: server-generated, leaks ordering and
  counts, and complicates offline-created records.
- **ULID** — rejected: adds a concept and possibly a dependency for no
  meaningful benefit over UUIDs here.
- **Natural or composite keys** — rejected: unstable, not opaque, and awkward
  to change when business fields change.
