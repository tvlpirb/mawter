/**
 * Deployment checks for the installed PWA.
 *
 * The browser decides when to re-fetch sw.js, which can be hours or until the
 * next cold launch. A no-cache version manifest lets the running app notice a
 * deployment on focus/resume and offer a reload, even when the service worker
 * is still serving an older shell.
 */

export type DeployedVersion = {
  version: string
  build: string
}

export type UpdateCheckStatus = 'current' | 'available' | 'unknown'

export type UpdateCheck = {
  status: UpdateCheckStatus
  deployed: DeployedVersion | null
}

const VERSION_URL = '/version.json'

function parseVersion(value: unknown): DeployedVersion | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }
  const record = value as Record<string, unknown>
  if (typeof record.version !== 'string' || typeof record.build !== 'string') {
    return null
  }
  return { version: record.version, build: record.build }
}

/** Read the build currently served by the web container. */
export async function fetchDeployedVersion(): Promise<DeployedVersion | null> {
  try {
    // The timestamp also busts an edge/CDN cache that ignores no-store.
    const response = await fetch(`${VERSION_URL}?ts=${Date.now()}`, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
    if (!response.ok) {
      return null
    }
    return parseVersion(await response.json())
  } catch {
    return null
  }
}

/**
 * Compare the served build with the running one. The SHA is authoritative
 * when this is a deploy build; a version check keeps manual `dev` builds
 * useful.
 */
export function isUpdateAvailable(
  deployed: DeployedVersion | null,
  currentBuild: string = __BUILD_SHA__,
  currentVersion: string = __APP_VERSION__,
): boolean {
  if (!deployed) {
    return false
  }
  if (currentBuild && currentBuild !== 'dev') {
    return deployed.build !== currentBuild
  }
  // A build made without a SHA (for example the first deploy from an older
  // script) still needs to notice a real deployed build, even at the same
  // version. Once reloaded it picks up the SHA and compares normally.
  if (deployed.build !== 'dev') {
    return true
  }
  return deployed.version !== currentVersion
}

/** Ask the service worker to check for a new script as well. */
export async function refreshServiceWorker(): Promise<void> {
  try {
    const registration = await navigator.serviceWorker?.getRegistration()
    await registration?.update()
  } catch {
    // Offline or a browser without service workers: the manifest check still
    // runs on the next focus.
  }
}

/** Fetch the served version and, if possible, refresh the worker. */
export async function checkForUpdates(): Promise<UpdateCheck> {
  void refreshServiceWorker()
  const deployed = await fetchDeployedVersion()
  if (!deployed) {
    return { status: 'unknown', deployed: null }
  }
  return {
    status: isUpdateAvailable(deployed) ? 'available' : 'current',
    deployed,
  }
}

/** Activate any waiting worker and reload into the served build. */
export async function applyUpdate(): Promise<void> {
  try {
    const registration = await navigator.serviceWorker?.getRegistration()
    await registration?.update()
    registration?.waiting?.postMessage({ type: 'SKIP_WAITING' })
  } catch {
    // The reload below still re-fetches sw.js and the shell.
  }
  window.location.reload()
}

/**
 * Repair a stuck install: drop the service worker and its caches, then reload.
 * IndexedDB (vehicles, records, attachments, outbox) is not touched.
 */
export async function forceRefresh(): Promise<void> {
  try {
    const registration = await navigator.serviceWorker?.getRegistration()
    await registration?.unregister()
    if (typeof caches !== 'undefined') {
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
    }
  } catch {
    // Reload anyway; the browser re-registers the worker.
  }
  window.location.reload()
}
