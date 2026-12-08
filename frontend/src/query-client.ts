import { QueryClient } from '@tanstack/react-query'
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import { clear, del, get, set } from 'idb-keyval'

import { getCurrentUserId } from './auth/session'

/**
 * Server data is cached by query key. Reads are instant after the first fetch;
 * mutations invalidate the keys they touch. The cache is persisted to
 * IndexedDB per account so it survives restarts and is available offline.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Keep data for offline use, but refresh in the background when the app
      // regains focus or reconnects so another device's changes appear.
      staleTime: 30_000,
      gcTime: 24 * 60 * 60 * 1000,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      retry: 1,
    },
  },
})

const memoryStorage = {
  getItem: async () => null,
  setItem: async () => {},
  removeItem: async () => {},
}

function makePersister(key: string) {
  return createAsyncStoragePersister({
    key,
    storage:
      typeof indexedDB !== 'undefined'
        ? {
            getItem: (name: string) => get(name),
            setItem: (name: string, value: string) => set(name, value),
            removeItem: (name: string) => del(name),
          }
        : memoryStorage,
  })
}

export function makePersistOptions(userId: string | null) {
  return {
    persister: makePersister(`driveiq.queryCache.${userId ?? 'anonymous'}`),
    maxAge: Infinity,
    dehydrateOptions: {
      shouldDehydrateQuery: (query: { queryKey: readonly unknown[] }) => {
        const root = query.queryKey[0]
        return root === 'vehicles' || root === 'fill-ups'
      },
    },
  }
}

/** Remove all locally cached data (used on sign-out). */
export async function clearLocalData(): Promise<void> {
  queryClient.clear()
  try {
    if (typeof indexedDB !== 'undefined') {
      await clear()
    }
  } catch {
    // A blocked storage API should not block sign-out.
  }
}

/** Re-exported for callers that only need the current user's key. */
export { getCurrentUserId }
