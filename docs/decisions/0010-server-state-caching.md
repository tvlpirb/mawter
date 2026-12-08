# 0010. Server-state caching with TanStack Query

- Status: Accepted
- Date: 2026-12-07
- Supersedes: —
- Superseded by: —

## Context

Keep-alive tabs preserved UI state (scroll, filter) but data was still fetched
on every return to a tab, and the Vehicles list fully remounted on tab
switches. Returning to a tab reloaded its data — visibly re-fetching and
flashing.

The fix is to separate UI state from server data: server data should be
fetched once, cached, and invalidated only when a mutation changes it.

## Decision

- Use TanStack Query (`@tanstack/react-query`) as the server-state cache.
- Each resource has a query key (`vehicles/list/{status}`,
  `vehicles/detail/{id}`, `fill-ups/list/{vehicleId}`); reads go through
  `useQuery`. Data is cached for offline use but treated as stale after 30
  seconds, so regaining focus or connectivity refreshes it in the background.
- Mutations (`useMutation`) invalidate the lists they affect and, where a
  mutation returns the updated entity, write it straight into the cache
  (`setQueryData`) so screens update without waiting on a refetch.
- The app provides a single `QueryClient` via `QueryClientProvider`.

## Consequences

- Returning to a tab reads from cache: no spinner. Refreshes happen in the
  background on focus or reconnect, not on every tab switch, and never blank
  the screen.
- Data changes are reflected exactly where the mutation touches; there is no
  polling.
- Changes made in another tab or device appear when this app regains focus or
  reconnects. A failed refresh keeps the cached data, so offline use continues
  to work.
- Deletes that return 404 are treated as already applied, so stale rows are
  cleared instead of failing forever.
- Manual `loading/error/retry` state in pages is replaced by query state.

## Alternatives considered

- **Hand-rolled cache** — rejected: reimplements dedupe, invalidation, and
  lifecycle handling poorly and is more code to maintain.
- **Refetch-on-activation** — rejected: still hits the network on every tab
  return and caused visible reloads.
