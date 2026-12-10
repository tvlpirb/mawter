/**
 * The install chooses one of two workspaces on first launch:
 *
 * - `local`   — a self-contained workspace stored only in this browser.
 * - `account` — the existing signed-in (or, without Clerk, anonymous) flow
 *               backed by the API.
 *
 * The choice is remembered so the app does not ask on every launch. An unset
 * choice is treated as `account` by the data layer; only the app gate shows
 * the first-launch screen. This keeps direct page renders (tests, deep links
 * while the gate is loading) on the existing server-backed path.
 */
export type WorkspaceMode = 'local' | 'account'

export const WORKSPACE_STORAGE_KEY = 'driveiq.workspace'

function readStoredMode(): WorkspaceMode | null {
  try {
    const value = localStorage.getItem(WORKSPACE_STORAGE_KEY)
    return value === 'local' || value === 'account' ? value : null
  } catch {
    return null
  }
}

/** The saved workspace choice, or null on a first launch. */
export function loadWorkspaceMode(): WorkspaceMode | null {
  return readStoredMode()
}

export function saveWorkspaceMode(mode: WorkspaceMode): void {
  try {
    localStorage.setItem(WORKSPACE_STORAGE_KEY, mode)
  } catch {
    // A blocked storage API leaves the choice for this session only; the user
    // is asked again next launch.
  }
}

export function clearWorkspaceMode(): void {
  try {
    localStorage.removeItem(WORKSPACE_STORAGE_KEY)
  } catch {
    // Nothing else to do.
  }
}

/**
 * True when the user chose the on-device workspace. Local mode never calls the
 * API. `loadWorkspaceMode` is consulted on every call because tests and the
 * first-launch gate can change it without reloading.
 */
export function isLocalWorkspace(): boolean {
  return loadWorkspaceMode() === 'local'
}

/** True for signed-in/account mode, including the legacy unset default. */
export function isAccountWorkspace(): boolean {
  return loadWorkspaceMode() !== 'local'
}
