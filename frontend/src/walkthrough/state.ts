export const WALKTHROUGH_STORAGE_KEY = 'odojournal.walkthrough.v1'

export type WalkthroughStatus = 'pending' | 'done'

/**
 * The first-run walkthrough state. An absent key means the workspace predates
 * the walkthrough (or skipped the welcome), so it must never auto-start.
 */
export function getWalkthroughStatus(): WalkthroughStatus | null {
  try {
    const value = localStorage.getItem(WALKTHROUGH_STORAGE_KEY)
    return value === 'pending' || value === 'done' ? value : null
  } catch {
    return null
  }
}

function setWalkthroughStatus(status: WalkthroughStatus): void {
  try {
    localStorage.setItem(WALKTHROUGH_STORAGE_KEY, status)
  } catch {
    // A blocked storage API may show the tour again next launch.
  }
}

/** Called when the welcome guide hands off to the first-vehicle form. */
export function armWalkthrough(): void {
  setWalkthroughStatus('pending')
}

/** Called after the walkthrough ends, or when the welcome is skipped. */
export function completeWalkthrough(): void {
  setWalkthroughStatus('done')
}
