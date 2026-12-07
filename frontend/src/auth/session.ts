/** The signed-in user's id, used to namespace local storage. */
let currentUserId: string | null = null

export function setCurrentUserId(id: string | null): void {
  currentUserId = id
}

export function getCurrentUserId(): string | null {
  return currentUserId
}

/** Key prefix for data that belongs to one account. */
export function userScopedKey(prefix: string): string {
  return `${prefix}.${currentUserId ?? 'anonymous'}`
}
