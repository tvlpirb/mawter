import { migrateLegacyWebStorage } from './legacy-migration'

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

export const WORKSPACE_STORAGE_KEY = 'odojournal.workspace'
export const WORKSPACE_LINK_KEY = 'odojournal.workspace.linkPending'
export const WORKSPACE_LINK_EVENT = 'odojournal:workspace-link'

// Copy the former "driveiq" and "mawter" keys before anything reads the workspace choice.
// This is intentionally a module side effect: it must run before App renders.
migrateLegacyWebStorage()

function emitLinkChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(WORKSPACE_LINK_EVENT))
  }
}

let sessionMode: WorkspaceMode | null = null
let sessionLinkPending = false

function readStoredMode(): WorkspaceMode | null {
  try {
    const value = localStorage.getItem(WORKSPACE_STORAGE_KEY)
    sessionMode = value === 'local' || value === 'account' ? value : null
    return sessionMode
  } catch {
    // Storage can be blocked; keep the in-session choice.
    return sessionMode
  }
}

/** The saved workspace choice, or null on a first launch. */
export function loadWorkspaceMode(): WorkspaceMode | null {
  return readStoredMode()
}

export function saveWorkspaceMode(mode: WorkspaceMode): void {
  sessionMode = mode
  try {
    localStorage.setItem(WORKSPACE_STORAGE_KEY, mode)
  } catch {
    // A blocked storage API leaves the choice for this session only; the user
    // is asked again next launch.
  }
}

export function clearWorkspaceMode(): void {
  sessionMode = null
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

/**
 * The local workspace asked to sign in and link to an account. Persisted so a
 * Clerk OAuth redirect/reload resumes the flow instead of dropping it.
 */
export function isWorkspaceLinkPending(): boolean {
  try {
    sessionLinkPending = localStorage.getItem(WORKSPACE_LINK_KEY) === '1'
    return sessionLinkPending
  } catch {
    return sessionLinkPending
  }
}

export function requestWorkspaceLink(): void {
  sessionLinkPending = true
  try {
    localStorage.setItem(WORKSPACE_LINK_KEY, '1')
  } catch {
    // The in-session event still lets App open the link flow.
  }
  emitLinkChange()
}

export function cancelWorkspaceLink(): void {
  sessionLinkPending = false
  try {
    localStorage.removeItem(WORKSPACE_LINK_KEY)
  } catch {
    // Nothing else to do.
  }
  emitLinkChange()
}
