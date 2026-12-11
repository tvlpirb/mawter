import { resetSyncEngine } from '../data/sync-engine'
import { accountDatabaseName, deleteLocalDatabase } from '../local/db'
import { clearPersistedQueryCache, queryClient } from '../query-client'
import { removeTutorialDrafts } from '../walkthrough/drafts'
import { endWalkthrough } from '../walkthrough/store'

export type SignOutChoice = 'keep' | 'delete'

/**
 * Apply the user's sign-out choice before handing off to Clerk:
 *
 * - `keep` leaves the account-scoped IndexedDB workspace and persisted query
 *   cache on the device so signing back into the same account restores it.
 *   The in-memory cache is intentionally left alone: clearing it would make
 *   the query persister overwrite the kept cache with an empty snapshot. The
 *   sign-in screen renders no data, and a later sign-in to a different account
 *   clears it before that account's screens mount.
 * - `delete` removes that account's local database and persisted cache, and
 *   clears the in-memory cache.
 *
 * Other accounts' scoped databases are untouched.
 */
export async function applySignOutChoice(
  choice: SignOutChoice,
  userId: string | null,
): Promise<void> {
  // Stop any in-flight sync before the account database may be deleted, so a
  // late pull cannot reopen or repopulate it.
  resetSyncEngine()
  // Tutorial drafts are temporary in every sign-out choice; never leave them
  // behind for the next account on this device.
  endWalkthrough()
  await removeTutorialDrafts().catch(() => 0)
  if (choice === 'keep') {
    return
  }
  queryClient.clear()
  await deleteLocalDatabase(accountDatabaseName(userId))
  await clearPersistedQueryCache(userId)
}
