import { delMany, entries, setMany } from 'idb-keyval'

/**
 * One-time copies from the app's former "driveiq" namespaces to "mawter".
 * The browser has no way to rename a database or move every local key, so the
 * first read/open copies data forward and then removes the old copy.
 *
 * These literals are the only place the old name is intentionally retained.
 */
const LEGACY_STORAGE_PREFIX = 'driveiq.'
const STORAGE_PREFIX = 'mawter.'
const LEGACY_QUERY_PREFIX = 'driveiq.queryCache.'
const QUERY_PREFIX = 'mawter.queryCache.'
const LEGACY_MODEL_CACHE = 'driveiq-vehicle-models'

function migrateStorage(storage: Storage | null): void {
  if (!storage) {
    return
  }
  try {
    const legacyKeys: string[] = []
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index)
      if (key?.startsWith(LEGACY_STORAGE_PREFIX)) {
        legacyKeys.push(key)
      }
    }
    for (const key of legacyKeys) {
      const value = storage.getItem(key)
      if (value === null) {
        continue
      }
      const nextKey = STORAGE_PREFIX + key.slice(LEGACY_STORAGE_PREFIX.length)
      try {
        if (storage.getItem(nextKey) === null) {
          storage.setItem(nextKey, value)
        }
        storage.removeItem(key)
      } catch {
        // Leave the legacy value in place if the new one could not be written.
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
    const legacy = all.filter(
      (entry): entry is [string, unknown] =>
        typeof entry[0] === 'string' && entry[0].startsWith(LEGACY_QUERY_PREFIX),
    )
    if (legacy.length === 0) {
      return
    }
    await setMany(
      legacy.map(([key, value]) => [
        QUERY_PREFIX + key.slice(LEGACY_QUERY_PREFIX.length),
        value,
      ]),
    )
    await delMany(legacy.map(([key]) => key))
  } catch {
    // The entity stores are authoritative; a lost query cache just refetches.
  }
}

/** Remove the old Workbox runtime cache for vehicle models. */
export function deleteLegacyRuntimeCaches(): void {
  if (typeof caches === 'undefined') {
    return
  }
  void caches.delete(LEGACY_MODEL_CACHE).catch(() => {
    // Cache Storage may be unavailable; the cache is rebuilt on demand.
  })
}
