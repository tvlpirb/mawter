export const ONBOARDING_STORAGE_KEY = 'odojournal.onboarding.v1'
const COMPLETE_VALUE = 'done'

/** Whether this device has already finished or skipped the tour. */
export function hasCompletedOnboarding(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_STORAGE_KEY) === COMPLETE_VALUE
  } catch {
    return false
  }
}

/** Remember that the tour was finished or skipped. */
export function completeOnboarding(): void {
  try {
    localStorage.setItem(ONBOARDING_STORAGE_KEY, COMPLETE_VALUE)
  } catch {
    // A blocked storage API means the tour may show again next launch.
  }
}
