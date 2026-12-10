import { useSyncExternalStore } from 'react'

/**
 * The single status source for the sync UI. The default engine publishes here;
 * local-only mode and injected test engines do not overwrite it.
 */
export type SyncDisplayState =
  | 'local-only'
  | 'syncing'
  | 'pending'
  | 'synced'
  | 'conflicted'
  | 'failed'

export type SyncStatusSnapshot = {
  state: SyncDisplayState
  ready: boolean
  syncing: boolean
  pending: number
  failed: number
  conflicts: number
  quarantined: number
  lastSyncedAt: string | null
  lastError: string | null
}

const INITIAL: SyncStatusSnapshot = {
  state: 'local-only',
  ready: false,
  syncing: false,
  pending: 0,
  failed: 0,
  conflicts: 0,
  quarantined: 0,
  lastSyncedAt: null,
  lastError: null,
}

let snapshot: SyncStatusSnapshot = INITIAL
const listeners = new Set<() => void>()

function notify(): void {
  listeners.forEach((listener) => listener())
}

export function getSyncStatus(): SyncStatusSnapshot {
  return snapshot
}

export function subscribeSyncStatus(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function updateSyncStatus(patch: Partial<SyncStatusSnapshot>): void {
  snapshot = { ...snapshot, ...patch }
  notify()
}

export function setSyncStatusState(state: SyncDisplayState): void {
  if (snapshot.state !== state) {
    updateSyncStatus({ state })
  }
}

export function resetSyncStatus(): void {
  snapshot = INITIAL
  notify()
}

/** React binding for components. */
export function useSyncStatus(): SyncStatusSnapshot {
  return useSyncExternalStore(subscribeSyncStatus, getSyncStatus, getSyncStatus)
}
