import { requestPersistentStorage, type StoragePersistence } from './storage'

export type AppPermissionResult = {
  persistentStorage: StoragePersistence
}

/**
 * Request every browser permission Mawter currently needs.
 *
 * Persistent storage is the only one today. Notification, camera, microphone,
 * and location permissions are deliberately not requested because no feature
 * uses them yet; add any future permission here and to the shared UI rather
 * than scattering prompts through screens.
 */
export async function requestAppPermissions(): Promise<AppPermissionResult> {
  return {
    persistentStorage: await requestPersistentStorage(),
  }
}
