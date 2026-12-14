import type { AppAccount } from './auth-context'

const STORAGE_KEY = 'odojournal.account.v1'

/** Last signed-in account, used to open the local workspace while offline. */
export function loadCachedAccount(): AppAccount | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return null
    }
    const value = JSON.parse(raw) as Partial<AppAccount>
    if (typeof value.id !== 'string' || !value.id) {
      return null
    }
    return {
      id: value.id,
      name: typeof value.name === 'string' ? value.name : null,
      email: typeof value.email === 'string' ? value.email : null,
    }
  } catch {
    return null
  }
}

export function saveCachedAccount(account: AppAccount): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(account))
  } catch {
    // A blocked store only costs the offline shortcut.
  }
}

export function clearCachedAccount(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Nothing else to do.
  }
}
