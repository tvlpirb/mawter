import { currentDatabaseName, openLocalDatabase } from './db'

/**
 * Sync metadata lives beside the entity stores in each workspace database.
 * The database name is always explicit in the sync engine so an in-flight
 * pull cannot follow a workspace-mode change into another database.
 */
export const SYNC_CURSOR_KEY = 'sync_cursor'
export const SYNC_ACCESS_VERSION_KEY = 'sync_access_version'
export const SYNC_SCOPE_KEY = 'sync_scope'
export const SYNC_READY_KEY = 'sync_ready'
export const LAST_SYNCED_AT_KEY = 'last_synced_at'
export const LAST_SYNC_ERROR_KEY = 'last_sync_error'
export const SYNC_RETENTION_CUTOFF_KEY = 'sync_retention_cutoff'
export const LEGACY_OUTBOX_KEY = 'legacy_outbox_migrated'

/** Per-database in-memory cache so every repository call stays cheap. */
const readyCache = new Map<string, boolean>()

export async function readSyncMeta<T>(
  key: string,
  databaseName: string = currentDatabaseName(),
): Promise<T | undefined> {
  try {
    const db = await openLocalDatabase(databaseName)
    const record = await db.get('meta', key)
    return record?.value as T | undefined
  } catch {
    return undefined
  }
}

export async function writeSyncMeta(
  key: string,
  value: unknown,
  databaseName: string = currentDatabaseName(),
): Promise<void> {
  const db = await openLocalDatabase(databaseName)
  await db.put('meta', { key, value })
}

export async function deleteSyncMeta(
  key: string,
  databaseName: string = currentDatabaseName(),
): Promise<void> {
  try {
    const db = await openLocalDatabase(databaseName)
    await db.delete('meta', key)
  } catch {
    // A blocked store must not block sign-out or linking.
  }
}

/**
 * Whether the first complete pull has finished for this database. Account
 * reads and writes stay on the REST bootstrap path until it has.
 */
export async function isSyncReady(
  databaseName: string = currentDatabaseName(),
): Promise<boolean> {
  const cached = readyCache.get(databaseName)
  if (cached !== undefined) {
    return cached
  }
  const value = await readSyncMeta<boolean>(SYNC_READY_KEY, databaseName)
  readyCache.set(databaseName, value === true)
  return value === true
}

export function setSyncReadyCache(databaseName: string, value: boolean): void {
  readyCache.set(databaseName, value)
}

/** Forget the memoized readiness for one database, or all of them. */
export function resetSyncReadyCache(databaseName?: string): void {
  if (databaseName) {
    readyCache.delete(databaseName)
  } else {
    readyCache.clear()
  }
}

/** Test helper: clear the process-wide status and readiness caches. */
export function resetSyncMetaForTests(): void {
  readyCache.clear()
}
