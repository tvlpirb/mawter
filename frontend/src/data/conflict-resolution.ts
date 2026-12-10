import type { ConflictResolution } from '../api/sync'
import { openLocalDatabase } from '../local/db'
import type { SyncConflict, SyncEntity } from '../local/types'
import { queryClient } from '../query-client'
import { syncNow } from './sync-engine'

type EntityStore = 'vehicles' | 'fill_ups' | 'maintenance' | 'reminders'

const ENTITY_STORE: Record<SyncEntity, EntityStore> = {
  vehicle: 'vehicles',
  fill_up: 'fill_ups',
  maintenance: 'maintenance',
  reminder: 'reminders',
}

const TRANSACTION_STORES = [
  'vehicles',
  'fill_ups',
  'maintenance',
  'reminders',
  'conflicts',
  'meta',
] as const

type WritableStore = {
  put(value: unknown): Promise<unknown>
  delete(key: string): Promise<void>
  index(name: string): { getAllKeys(query: string): Promise<string[]> }
}

function storeOf(
  transaction: { objectStore(name: string): unknown },
  name: string,
): WritableStore {
  return transaction.objectStore(name) as unknown as WritableStore
}

async function writeLocalResolution(
  conflict: SyncConflict,
  result: ConflictResolution,
): Promise<void> {
  const db = await openLocalDatabase()
  const transaction = db.transaction([...TRANSACTION_STORES], 'readwrite')
  try {
    const entityStore = storeOf(transaction, ENTITY_STORE[conflict.entity])
    if (result.deleted) {
      await entityStore.delete(conflict.entity_id)
      if (conflict.entity === 'vehicle') {
        // The server cascades a permanent delete; mirror that locally so the
        // vehicle's children do not linger until the next scoped pull.
        const vehicleId = conflict.entity_id
        for (const name of ['fill_ups', 'maintenance', 'reminders'] as const) {
          const child = storeOf(transaction, name)
          const keys = await child.index('by_vehicle').getAllKeys(vehicleId)
          await Promise.all(keys.map((key) => child.delete(key)))
        }
      }
    } else if (result.record) {
      await entityStore.put({
        ...result.record,
        sync_state:
          conflict.entity === 'fill_up' && result.record.quarantined_at
            ? 'quarantined'
            : 'synced',
      })
    }

    // The server returns the conflict in its resolved state. Replacing the
    // open mirror row drops the open count immediately, and the kept record's
    // sync_state above clears the edit block.
    await storeOf(transaction, 'conflicts').put(result.conflict)
    await transaction.done
  } catch (error) {
    try {
      transaction.abort()
    } catch {
      // Already finished or aborted.
    }
    throw error
  }
}

async function invalidateAndResume(conflict: SyncConflict): Promise<void> {
  const vehicleId =
    conflict.vehicle_id ??
    (conflict.entity === 'vehicle' ? conflict.entity_id : null)
  await queryClient.invalidateQueries({ queryKey: ['vehicles'] })
  if (vehicleId) {
    await queryClient.invalidateQueries({
      queryKey: ['fill-ups', 'list', vehicleId],
    })
    await queryClient.invalidateQueries({
      queryKey: ['maintenance', 'list', vehicleId],
    })
    await queryClient.invalidateQueries({
      queryKey: ['reminders', 'list', vehicleId],
    })
  }
  // Server truth, not a queued local write: no outbox op and no
  // `mawter:local-write` event. The next pull repairs anything the local
  // write could not apply.
  await syncNow('conflict-resolved')
}

/**
 * Apply the server's resolution to the local working copy.
 *
 * The resolve call has already succeeded, so a local write failure must not
 * roll back the server state. In that case the entity and conflict are left
 * for the next pull, queries are still invalidated, and the error is surfaced
 * to the caller.
 */
export async function applyConflictResolution(
  conflict: SyncConflict,
  result: ConflictResolution,
): Promise<void> {
  let localError: unknown = null
  try {
    await writeLocalResolution(conflict, result)
  } catch (error) {
    localError = error
  }
  await invalidateAndResume(conflict)
  if (localError) {
    throw localError
  }
}
