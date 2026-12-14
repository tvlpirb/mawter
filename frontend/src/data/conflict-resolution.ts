import { ApiError, errorMessage } from '../api/client'
import { resolveConflict, type ConflictResolution } from '../api/sync'
import { openLocalDatabase } from '../local/db'
import type { SyncConflict, SyncEntity } from '../local/types'
import { queryClient } from '../query-client'
import { retryFailedOperationsForVehicles } from './repository'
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

export type ConflictChoice = 'server' | 'local'

export type ConflictFailureReason =
  | 'stale'
  | 'forbidden'
  | 'missing'
  | 'failed'

export type ConflictBatchFailure = {
  conflict: SyncConflict
  reason: ConflictFailureReason
  detail: string
}

export type ResolvedConflictPair = {
  conflict: SyncConflict
  result: ConflictResolution
}

export type ConflictBatchSummary = {
  resolved: ResolvedConflictPair[]
  failures: ConflictBatchFailure[]
  /** access_revoked operations requeued after a vehicle resurrection. */
  retriedOperations: number
  /** True when a network failure stopped the remaining resolutions. */
  stopped: boolean
}

/** Keep bulk review responsive without flooding the API. */
const RESOLVE_CONCURRENCY = 4

type WritableStore = {
  put(value: unknown): Promise<unknown>
  delete(key: string): Promise<void>
  index(name: string): { getAllKeys(query: string): Promise<string[]> }
}

type Transaction = {
  objectStore(name: string): unknown
}

function storeOf(transaction: Transaction, name: string): WritableStore {
  return transaction.objectStore(name) as unknown as WritableStore
}

function vehicleIdFor(conflict: SyncConflict): string | null {
  return (
    conflict.vehicle_id ??
    (conflict.entity === 'vehicle' ? conflict.entity_id : null)
  )
}

async function applyResolutionToTransaction(
  transaction: Transaction,
  conflict: SyncConflict,
  result: ConflictResolution,
): Promise<void> {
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

  // The server returns the conflict in its resolved state. Replacing the open
  // mirror row drops the open count immediately, and the kept record's
  // sync_state above clears the edit block.
  await storeOf(transaction, 'conflicts').put(result.conflict)
}

async function writeLocalResolution(
  conflict: SyncConflict,
  result: ConflictResolution,
): Promise<void> {
  await writeLocalResolutions([{ conflict, result }])
}

async function writeLocalResolutions(
  pairs: ResolvedConflictPair[],
): Promise<void> {
  const db = await openLocalDatabase()
  const transaction = db.transaction([...TRANSACTION_STORES], 'readwrite')
  try {
    for (const { conflict, result } of pairs) {
      await applyResolutionToTransaction(transaction, conflict, result)
    }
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

async function invalidateAndResumeBatch(
  conflicts: SyncConflict[],
): Promise<void> {
  const vehicleIds = new Set<string>()
  for (const conflict of conflicts) {
    const vehicleId = vehicleIdFor(conflict)
    if (vehicleId) {
      vehicleIds.add(vehicleId)
    }
  }
  await queryClient.invalidateQueries({ queryKey: ['vehicles'] })
  for (const vehicleId of Array.from(vehicleIds)) {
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
  // `odojournal:local-write` event. The next pull repairs anything the local
  // write could not apply.
  await syncNow('conflict-resolved')
}

async function invalidateAndResume(conflict: SyncConflict): Promise<void> {
  await invalidateAndResumeBatch([conflict])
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

  // Resolving a vehicle conflict from the detail screen must also unblock the
  // child creates that were rejected while the vehicle was tombstoned. The
  // bulk path does the same; keep the two paths consistent.
  if (
    conflict.entity === 'vehicle' &&
    !result.deleted &&
    result.conflict.resolution === 'local'
  ) {
    await retryFailedOperationsForVehicles([conflict.entity_id])
  }

  await invalidateAndResume(conflict)
  if (localError) {
    throw localError
  }
}

function classifyFailure(
  conflict: SyncConflict,
  error: unknown,
): ConflictBatchFailure {
  if (error instanceof ApiError) {
    if (error.status === 409) {
      return { conflict, reason: 'stale', detail: error.detail }
    }
    if (error.status === 403) {
      return { conflict, reason: 'forbidden', detail: error.detail }
    }
    if (error.status === 404) {
      return { conflict, reason: 'missing', detail: error.detail }
    }
    return {
      conflict,
      reason: 'failed',
      detail: error.detail || errorMessage(error),
    }
  }
  return { conflict, reason: 'failed', detail: errorMessage(error) }
}

type Settlement = {
  conflict: SyncConflict
  result?: ConflictResolution
  failure?: ConflictBatchFailure
  /** The request never reached the API; stop issuing more requests. */
  network?: boolean
}

async function resolveOne(
  conflict: SyncConflict,
  choice: ConflictChoice,
): Promise<Settlement> {
  try {
    return { conflict, result: await resolveConflict(conflict.id, choice) }
  } catch (error) {
    return {
      conflict,
      failure: classifyFailure(conflict, error),
      network: error instanceof ApiError && error.status === 0,
    }
  }
}

async function applyResolvedConflicts(
  pairs: ResolvedConflictPair[],
  choice: ConflictChoice,
): Promise<number> {
  let localError: unknown = null
  try {
    await writeLocalResolutions(pairs)
  } catch (error) {
    localError = error
  }

  // Keeping a tombstoned vehicle locally resurrects it server-side. Operations
  // that were rejected as access_revoked while it was deleted can now replay;
  // requeue them before the sync that surfaces the record conflicts.
  const resurrected = new Set<string>()
  if (choice === 'local') {
    for (const { conflict, result } of pairs) {
      if (conflict.entity === 'vehicle' && !result.deleted) {
        resurrected.add(conflict.entity_id)
      }
    }
  }
  const retriedOperations =
    await retryFailedOperationsForVehicles(resurrected)

  await invalidateAndResumeBatch(pairs.map((pair) => pair.conflict))
  if (localError) {
    throw localError
  }
  return retriedOperations
}

/**
 * Resolve a set of conflicts with the same choice, applying successful
 * resolutions locally and returning per-item failures. Network failures stop
 * the remaining requests so the user can reconnect and retry; stale and
 * forbidden items stay open.
 */
export async function resolveConflictBatch(
  conflicts: SyncConflict[],
  choice: ConflictChoice,
  onProgress?: (done: number, total: number) => void,
): Promise<ConflictBatchSummary> {
  if (conflicts.length === 0) {
    return {
      resolved: [],
      failures: [],
      retriedOperations: 0,
      stopped: false,
    }
  }

  const outcomes: Settlement[] = []
  let stopped = false
  let nextIndex = 0
  let done = 0

  const worker = async (): Promise<void> => {
    while (!stopped) {
      const index = nextIndex
      nextIndex += 1
      if (index >= conflicts.length) {
        return
      }
      const outcome = await resolveOne(conflicts[index], choice)
      outcomes.push(outcome)
      if (outcome.network) {
        stopped = true
      }
      done += 1
      onProgress?.(done, conflicts.length)
    }
  }

  await Promise.all(
    Array.from(
      { length: Math.min(RESOLVE_CONCURRENCY, conflicts.length) },
      () => worker(),
    ),
  )

  const handled = new Set(outcomes.map((outcome) => outcome.conflict.id))
  if (stopped) {
    for (const conflict of conflicts) {
      if (!handled.has(conflict.id)) {
        outcomes.push({
          conflict,
          failure: {
            conflict,
            reason: 'failed',
            detail: 'Not attempted after the connection was lost.',
          },
        })
      }
    }
  }

  const resolved = outcomes
    .filter(
      (outcome): outcome is Settlement & { result: ConflictResolution } =>
        outcome.result !== undefined,
    )
    .map((outcome) => ({ conflict: outcome.conflict, result: outcome.result }))
  const failures = outcomes
    .filter(
      (outcome): outcome is Settlement & { failure: ConflictBatchFailure } =>
        outcome.failure !== undefined,
    )
    .map((outcome) => outcome.failure)

  let retriedOperations = 0
  if (resolved.length > 0) {
    retriedOperations = await applyResolvedConflicts(resolved, choice)
  } else if (failures.some((failure) => failure.reason === 'stale')) {
    // Pull the newer server revisions so the stale rows can be reviewed again.
    await syncNow('conflict-stale')
  }

  return { resolved, failures, retriedOperations, stopped }
}
