import { QueryClient } from '@tanstack/react-query'

/**
 * Server data is cached by query key for the session. Reads are instant after
 * the first fetch; mutations invalidate the keys they touch. Nothing is
 * considered stale on its own because this is a single-user app — every change
 * flows through our own mutations.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: Infinity,
      gcTime: 24 * 60 * 60 * 1000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
})
