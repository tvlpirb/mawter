import { delMany, entries, setMany } from 'idb-keyval'

/**
 * One-time copies from the app's former namespaces to "odojournal".
 * The browser has no way to rename a database or move every local key, so the
 * first read/open copies data forward and then removes the old copy.
 *
 * These literals are the only place the old names are intentionally retained.
 */
const LEGACY_STORAGE_PREFIXES = ['mawter.', 'driveiq.']
const STORAGE_PREFIX = 'odojournal.'
const LEGACY_QUERY_PREFIXES = ['mawter.queryCache.', 'driveiq.queryCache.']
const QUERY_PREFIX = 'odojournal.queryCache.'
const LEGACY_RUNTIME_CACHES = [
  'mawter-vehicle-models',
  'mawter-attachment-viewers',
  'driveiq-vehicle-models',
  'driveiq-attachment-viewers',
]

function migrateStorage(storage: Storage | null): void {
  if (!storage) {
    return
  }
  try {
    for (const legacyPrefix of LEGACY_STORAGE_PREFIXES) {
      const legacyKeys: string[] = []
      for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index)
        if (key?.startsWith(legacyPrefix)) {
          legacyKeys.push(key)
        }
      }
      for (const key of legacyKeys) {
        const value = storage.getItem(key)
        if (value === null) {
          continue
        }
        const nextKey = STORAGE_PREFIX + key.slice(legacyPrefix.length)
        try {
          if (storage.getItem(nextKey) === null) {
            storage.setItem(nextKey, value)
          }
          storage.removeItem(key)
        } catch {
          // Leave the legacy value in place if the new one could not be written.
        }
      }
    }
  } catch {
    // A blocked storage API keeps the old values and the app still works.
  }
}

/** Move local and session storage keys before the first read. */
export function migrateLegacyWebStorage(): void {
  if (typeof window === 'undefined') {
    return
  }
  try {
    migrateStorage(window.localStorage)
  } catch {
    // Accessing localStorage can throw in private or blocked contexts.
  }
  try {
    migrateStorage(window.sessionStorage)
  } catch {
    // Session storage is optional.
  }
}

/** Move the persisted TanStack Query cache keys (a secondary cache). */
export async function migrateLegacyQueryCache(): Promise<void> {
  try {
    const all = await entries()
    const existingKeys = new Set(all.map(([key]) => key))
    const updates: [string, unknown][] = []
    const legacyKeys: string[] = []

    for (const legacyPrefix of LEGACY_QUERY_PREFIXES) {
      for (const [key, value] of all) {
        if (typeof key !== 'string' || !key.startsWith(legacyPrefix)) {
          continue
        }
        legacyKeys.push(key)
        const nextKey = QUERY_PREFIX + key.slice(legacyPrefix.length)
        if (!existingKeys.has(nextKey)) {
          updates.push([nextKey, value])
          existingKeys.add(nextKey)
        }
      }
    }
    if (legacyKeys.length === 0) {
      return
    }
    if (updates.length > 0) {
      await setMany(updates)
    }
    await delMany(legacyKeys)
  } catch {
    // The entity stores are authoritative; a lost query cache just refetches.
  }
}

/** Remove the old Workbox runtime caches written under former names. */
export function deleteLegacyRuntimeCaches(): void {
  if (typeof caches === 'undefined') {
    return
  }
  for (const cacheName of LEGACY_RUNTIME_CACHES) {
    void caches.delete(cacheName).catch(() => {
      // Cache Storage may be unavailable; the cache is rebuilt on demand.
    })
  }
}
