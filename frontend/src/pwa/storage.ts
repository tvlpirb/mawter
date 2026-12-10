import { useEffect, useSyncExternalStore } from 'react'

/**
 * Storage persistence state. `checked` is false until the browser has been
 * asked; the UI shows a neutral state instead of claiming a result.
 */
export type StoragePersistence =
  | 'checking'
  | 'granted'
  | 'not-granted'
  | 'unsupported'

type StorageManagerLike = {
  persisted?: () => Promise<boolean>
  persist?: () => Promise<boolean>
}

const listeners = new Set<() => void>()

let persistence: StoragePersistence = 'checking'
let checked = false
let requestedThisSession = false
let inFlight: Promise<StoragePersistence> | null = null

function notify(): void {
  listeners.forEach((listener) => listener())
}

function storageManager(): StorageManagerLike | undefined {
  if (typeof navigator === 'undefined') {
    return undefined
  }
  return (navigator as Navigator & { storage?: StorageManagerLike }).storage
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function snapshot(): StoragePersistence {
  return persistence
}

/** Read the current persistence state without prompting the user. */
export async function refreshStoragePersistence(): Promise<StoragePersistence> {
  const manager = storageManager()
  if (!manager || (typeof manager.persisted !== 'function' && typeof manager.persist !== 'function')) {
    persistence = 'unsupported'
    checked = true
    notify()
    return persistence
  }

  try {
    if (typeof manager.persisted === 'function') {
      persistence = (await manager.persisted()) ? 'granted' : 'not-granted'
    } else {
      // Without persisted() there is no way to know; a persist() call is the
      // only signal, so wait for engagement before treating it as missing.
      persistence = 'not-granted'
    }
  } catch {
    persistence = 'unsupported'
  }
  checked = true
  notify()
  return persistence
}

/**
 * Ask the browser to make this origin's storage persistent. The request is
 * silent in Safari and may still be denied there; the result is shown in
 * Settings. Returns the resulting status.
 */
export function requestPersistentStorage(): Promise<StoragePersistence> {
  if (inFlight) {
    return inFlight
  }
  inFlight = (async () => {
    const manager = storageManager()
    if (!manager || typeof manager.persist !== 'function') {
      persistence = 'unsupported'
      checked = true
      notify()
      return persistence
    }
    try {
      persistence = (await manager.persist()) ? 'granted' : 'not-granted'
    } catch {
      persistence = 'not-granted'
    }
    checked = true
    notify()
    return persistence
  })().finally(() => {
    inFlight = null
  })
  return inFlight
}

/**
 * Called after the first meaningful local write. Checking first keeps the
 * prompt tied to a real user action rather than a cold app start.
 */
export function noteMeaningfulWrite(): void {
  void (async () => {
    if (!checked) {
      await refreshStoragePersistence()
    }
    if (persistence === 'not-granted' && !requestedThisSession) {
      requestedThisSession = true
      await requestPersistentStorage()
    }
  })()
}

/**
 * On later visits with existing local data, retry a previously denied
 * request. The browser decides silently; Settings reports the outcome.
 */
export async function retryPersistenceForExistingData(
  hasLocalData: boolean,
): Promise<StoragePersistence> {
  const status = await refreshStoragePersistence()
  if (hasLocalData && status === 'not-granted' && !requestedThisSession) {
    requestedThisSession = true
    return requestPersistentStorage()
  }
  return status
}

/** React binding for the persistence state, with a manual request action. */
export function useStoragePersistence(): {
  status: StoragePersistence
  request: () => Promise<StoragePersistence>
} {
  const status = useSyncExternalStore(subscribe, snapshot, snapshot)
  useEffect(() => {
    void refreshStoragePersistence()
  }, [])
  return { status, request: requestPersistentStorage }
}

/** Test helper: forget the memoized status between cases. */
export function resetStoragePersistenceForTests(): void {
  persistence = 'checking'
  checked = false
  requestedThisSession = false
  inFlight = null
  notify()
}
