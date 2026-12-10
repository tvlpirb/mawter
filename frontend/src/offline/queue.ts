import { openLocalDatabase } from '../local/db'
import type { OfflineOp, OutboxRecord } from '../local/types'
import { isLocalWorkspace } from '../local/workspace'

export type { OfflineOp, OutboxRecord } from '../local/types'

type Listener = () => void

const listeners = new Set<Listener>()

/** Tell subscribers that the outbox changed (pending counts, sync status). */
export function notifyQueue(): void {
  listeners.forEach((listener) => listener())
}

/** All queued writes in insertion order. */
export async function listOutbox(): Promise<OutboxRecord[]> {
  try {
    const db = await openLocalDatabase()
    const records = await db.getAll('outbox')
    return records.sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))
  } catch {
    return []
  }
}

export async function listOps(): Promise<OfflineOp[]> {
  return (await listOutbox()).map((record) => record.op)
}

/**
 * Append a write to the outbox. Local-only workspaces mark the operation as
 * not syncable: it is kept for a future account link but must never reach the
 * API in this mode.
 */
export async function enqueueOp(
  op: OfflineOp,
  options: { syncable?: boolean } = {},
): Promise<void> {
  const db = await openLocalDatabase()
  const record: OutboxRecord = {
    id: op.id,
    op,
    created_at: new Date().toISOString(),
    syncable: options.syncable ?? !isLocalWorkspace(),
  }
  await db.add('outbox', record)
  notifyQueue()
}

export async function removeOp(id: string): Promise<void> {
  try {
    const db = await openLocalDatabase()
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

export async function pendingCount(): Promise<number> {
  return (await listOutbox()).length
}

export function subscribeQueue(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
