import { openLocalDatabase } from '../local/db'
import type {
  OfflineOp,
  OutboxRecord,
  OutboxStatus,
  SyncAction,
  SyncEntity,
} from '../local/types'
import { isLocalWorkspace } from '../local/workspace'

export type { OfflineOp, OutboxRecord } from '../local/types'

type Listener = () => void

const listeners = new Set<Listener>()

/** Tell subscribers that the outbox changed (pending counts, sync status). */
export function notifyQueue(): void {
  listeners.forEach((listener) => listener())
}

type OpMeta = {
  entity: SyncEntity
  entity_id: string
  vehicle_id: string | null
  action: SyncAction
}

/** Derive the sync-facing identity and action of a legacy or new op. */
export function describeOp(op: OfflineOp): OpMeta {
  switch (op.kind) {
    case 'create-vehicle':
      return {
        entity: 'vehicle',
        entity_id: op.body.id,
        vehicle_id: op.body.id,
        action: 'create',
      }
    case 'update-vehicle':
      return {
        entity: 'vehicle',
        entity_id: op.vehicleId,
        vehicle_id: op.vehicleId,
        action: 'update',
      }
    case 'archive-vehicle':
      return {
        entity: 'vehicle',
        entity_id: op.vehicleId,
        vehicle_id: op.vehicleId,
        action: 'archive',
      }
    case 'restore-vehicle':
      return {
        entity: 'vehicle',
        entity_id: op.vehicleId,
        vehicle_id: op.vehicleId,
        action: 'restore',
      }
    case 'delete-vehicle':
      return {
        entity: 'vehicle',
        entity_id: op.vehicleId,
        vehicle_id: op.vehicleId,
        action: 'delete',
      }
    case 'create-fill-up':
      return {
        entity: 'fill_up',
        entity_id: op.body.id,
        vehicle_id: op.vehicleId,
        action: 'create',
      }
    case 'update-fill-up':
      return {
        entity: 'fill_up',
        entity_id: op.fillUpId,
        vehicle_id: op.vehicleId,
        action: 'update',
      }
    case 'delete-fill-up':
      return {
        entity: 'fill_up',
        entity_id: op.fillUpId,
        vehicle_id: op.vehicleId,
        action: 'delete',
      }
    case 'create-maintenance':
      return {
        entity: 'maintenance',
        entity_id: op.body.id,
        vehicle_id: op.vehicleId,
        action: 'create',
      }
    case 'update-maintenance':
      return {
        entity: 'maintenance',
        entity_id: op.recordId,
        vehicle_id: op.vehicleId,
        action: 'update',
      }
    case 'delete-maintenance':
      return {
        entity: 'maintenance',
        entity_id: op.recordId,
        vehicle_id: op.vehicleId,
        action: 'delete',
      }
    case 'create-reminder':
      return {
        entity: 'reminder',
        entity_id: op.body.id,
        vehicle_id: op.vehicleId,
        action: 'create',
      }
    case 'update-reminder':
      return {
        entity: 'reminder',
        entity_id: op.reminderId,
        vehicle_id: op.vehicleId,
        action: 'update',
      }
    case 'delete-reminder':
      return {
        entity: 'reminder',
        entity_id: op.reminderId,
        vehicle_id: op.vehicleId,
        action: 'delete',
      }
  }
}

export type EnqueueOptions = {
  syncable?: boolean
  baseRevision?: number | null
  snapshot?: unknown
  databaseName?: string
}

function buildRecord(op: OfflineOp, options: EnqueueOptions): OutboxRecord {
  const meta = describeOp(op)
  return {
    id: op.id,
    op,
    created_at: new Date().toISOString(),
    syncable: options.syncable ?? !isLocalWorkspace(),
    ...meta,
    base_revision: options.baseRevision ?? null,
    snapshot: options.snapshot,
    attempts: 0,
    last_error: null,
    status: 'pending',
  }
}

export type MergeDecision =
  | { kind: 'skip' }
  | { kind: 'add' }
  | { kind: 'replace'; record: OutboxRecord }

/**
 * Decide how a new pending op combines with the latest pending op for the
 * same entity. Updates carry no payload (the push reads the current local
 * snapshot), so consecutive field edits collapse into one operation.
 */
export function mergeDecision(
  existing: OutboxRecord,
  incoming: OutboxRecord,
): MergeDecision {
  const earlier = existing.base_revision ?? incoming.base_revision
  if (incoming.action === 'create') {
    return { kind: 'add' }
  }
  if (incoming.action === 'update') {
    if (existing.action === 'create' || existing.action === 'update') {
      return { kind: 'skip' }
    }
    return { kind: 'add' }
  }
  if (incoming.action === 'delete') {
    if (existing.action === 'delete') {
      return { kind: 'skip' }
    }
    if (existing.action === 'archive') {
      // The server only deletes archived vehicles. Keep the archive, then send
      // the delete after its revision has been applied.
      return { kind: 'add' }
    }
    // Keep the earliest base revision and the original queue position.
    return {
      kind: 'replace',
      record: { ...incoming, seq: existing.seq, base_revision: earlier },
    }
  }
  // archive / restore
  if (existing.action === 'archive' || existing.action === 'restore') {
    if (existing.action === incoming.action) {
      return { kind: 'skip' }
    }
    return {
      kind: 'replace',
      record: { ...incoming, seq: existing.seq, base_revision: earlier },
    }
  }
  return { kind: 'add' }
}

async function applyCoalescing(
  store: {
    getAll: () => Promise<OutboxRecord[]>
    add: (record: OutboxRecord) => Promise<unknown>
    put: (record: OutboxRecord) => Promise<unknown>
  },
  record: OutboxRecord,
): Promise<void> {
  const all = await store.getAll()
  const candidates = all
    .filter(
      (entry) =>
        entry.syncable &&
        entry.status === 'pending' &&
        entry.entity === record.entity &&
        entry.entity_id === record.entity_id,
    )
    .sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))
  const existing = candidates[candidates.length - 1]
  if (!existing) {
    await store.add(record)
    return
  }
  const decision = mergeDecision(existing, record)
  if (decision.kind === 'add') {
    await store.add(record)
  } else if (decision.kind === 'replace') {
    await store.put(decision.record)
  }
}

/**
 * Append a write to the outbox. Local-only workspaces mark the operation as
 * not syncable: it is kept for a future account link but must never reach the
 * API in this mode. Account workspaces coalesce pending edits per entity.
 */
export async function enqueueOp(
  op: OfflineOp,
  options: EnqueueOptions = {},
): Promise<void> {
  const db = await openLocalDatabase(options.databaseName)
  const record = buildRecord(op, options)
  if (!record.syncable) {
    await db.add('outbox', record)
    notifyQueue()
    return
  }
  const transaction = db.transaction('outbox', 'readwrite')
  await applyCoalescing(transaction.store, record)
  await transaction.done
  notifyQueue()
}

/** All queued writes in insertion order. */
export async function listOutbox(
  databaseName?: string,
): Promise<OutboxRecord[]> {
  try {
    const db = await openLocalDatabase(databaseName)
    const records = await db.getAll('outbox')
    return records.sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))
  } catch {
    return []
  }
}

export async function listOps(): Promise<OfflineOp[]> {
  return (await listOutbox()).map((record) => record.op)
}

export async function removeOp(id: string, databaseName?: string): Promise<void> {
  try {
    const db = await openLocalDatabase(databaseName)
    const records = await db.getAll('outbox')
    const matches = records.filter(
      (record) => record.id === id || record.op.id === id,
    )
    if (matches.length === 0) {
      return
    }
    const transaction = db.transaction('outbox', 'readwrite')
    await Promise.all(
      matches
        .filter((record): record is OutboxRecord & { seq: number } =>
          typeof record.seq === 'number',
        )
        .map((record) => transaction.store.delete(record.seq)),
    )
    await transaction.done
  } finally {
    notifyQueue()
  }
}

/** Set the lifecycle state of a queued write (sending/failed/pending). */
export async function setOutboxStatus(
  id: string,
  status: OutboxStatus,
  changes: Partial<Pick<OutboxRecord, 'attempts' | 'last_error' | 'base_revision'>> = {},
  databaseName?: string,
): Promise<void> {
  const db = await openLocalDatabase(databaseName)
  const records = await db.getAll('outbox')
  const record = records.find((entry) => entry.id === id)
  if (!record || typeof record.seq !== 'number') {
    return
  }
  await db.put('outbox', { ...record, ...changes, status })
  notifyQueue()
}

/** Return in-flight operations to pending after a crash or a failed send. */
export async function resetSendingOps(databaseName?: string): Promise<void> {
  try {
    const db = await openLocalDatabase(databaseName)
    const records = await db.getAll('outbox')
    const sending = records.filter(
      (record): record is OutboxRecord & { seq: number } =>
        record.status === 'sending' && typeof record.seq === 'number',
    )
    if (sending.length === 0) {
      return
    }
    const transaction = db.transaction('outbox', 'readwrite')
    await Promise.all(
      sending.map((record) =>
        transaction.store.put({ ...record, status: 'pending' }),
      ),
    )
    await transaction.done
  } finally {
    notifyQueue()
  }
}

export async function pendingCount(databaseName?: string): Promise<number> {
  return (await listOutbox(databaseName)).filter(
    (record) => record.status !== 'failed',
  ).length
}

export function subscribeQueue(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
