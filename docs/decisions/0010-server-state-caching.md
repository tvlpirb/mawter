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
  `useQuery` and are cached with `staleTime: Infinity`.
- Mutations (`useMutation`) invalidate the lists they affect and, where a
  mutation returns the updated entity, write it straight into the cache
  (`setQueryData`) so screens update without waiting on a refetch.
- The app provides a single `QueryClient` via `QueryClientProvider`.

## Consequences

- Returning to a tab reads from cache: no spinner, no network round-trip.
- Data changes are reflected exactly where the mutation touches; there is no
  global refetch-on-focus or polling.
- Cross-tab freshness relies on the same session's mutations; a second browser
  tab will not see changes until reload (acceptable for a single-user app).
- Manual `loading/error/retry` state in pages is replaced by query state.

## Alternatives considered

- **Hand-rolled cache** — rejected: reimplements dedupe, invalidation, and
  lifecycle handling poorly and is more code to maintain.
- **Refetch-on-activation** — rejected: still hits the network on every tab
  return and caused visible reloads.
