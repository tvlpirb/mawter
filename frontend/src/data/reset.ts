import { clear as clearKeyval } from 'idb-keyval'

import { clearAccountData } from '../api/account'
import { getCurrentUserId } from '../auth/session'
import {
  accountDatabaseName,
  deleteAllLocalDatabases,
  deleteLocalDatabase,
  localDatabaseName,
} from '../local/db'
import { queryClient } from '../query-client'

const STORAGE_PREFIXES = ['odojournal.', 'mawter.', 'driveiq.']

function clearWebStorage(storage: Storage): void {
  try {
    const keys: string[] = []
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index)
      if (key && STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix))) {
        keys.push(key)
      }
    }
    for (const key of keys) {
      storage.removeItem(key)
    }
  } catch {
    // A blocked storage API must not stop the reset.
  }
}

async function clearOdoJournalCaches(): Promise<void> {
  if (typeof caches === 'undefined') {
    return
  }
  try {
    const keys = await caches.keys()
    await Promise.all(
      keys
        .filter(
          (key) =>
            key.startsWith('workbox-') ||
            key.startsWith('odojournal-') ||
            key.startsWith('mawter-') ||
            key.startsWith('driveiq-'),
        )
        .map((key) => caches.delete(key)),
    )
  } catch {
    // Cache Storage may be unavailable in private modes.
  }
}

async function unregisterServiceWorkers(): Promise<void> {
  try {
    const registrations =
      await navigator.serviceWorker?.getRegistrations()
    await Promise.all(
      (registrations ?? []).map((registration) => registration.unregister()),
    )
  } catch {
    // Re-registering on the reload is enough if unregister fails.
  }
}

/**
 * Erase every OdoJournal database, query cache, service-worker cache, app
 * preference, and onboarding flag in this browser. Clerk/session keys and
 * unrelated origin keys are left alone.
 */
export async function clearBrowserData(): Promise<void> {
  queryClient.clear()

  // Closes cached connections first; deletes local and every account database.
  await deleteAllLocalDatabases()
  // Browsers without indexedDB.databases() still clear the current workspace.
  await deleteLocalDatabase(localDatabaseName())
  const userId = getCurrentUserId()
  if (userId) {
    await deleteLocalDatabase(accountDatabaseName(userId))
  }

  try {
    await clearKeyval()
  } catch {
    // The persisted query cache may already be gone.
  }

  clearWebStorage(localStorage)
  clearWebStorage(sessionStorage)
  await clearOdoJournalCaches()
  await unregisterServiceWorkers()
}

/**
 * Account reset deletes server data first; a failed request leaves this
 * browser untouched. Local mode only clears the device.
 */
export async function resetAllData(options: {
  account: boolean
}): Promise<void> {
  if (options.account) {
    await clearAccountData()
  }
  await clearBrowserData()
  window.location.replace('/')
}
