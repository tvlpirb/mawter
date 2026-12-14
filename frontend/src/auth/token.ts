type TokenGetter = () => Promise<string | null>

let getter: TokenGetter | null = null

/** Register the provider's token getter (set while signed in). */
export function setAuthTokenGetter(next: TokenGetter | null): void {
  getter = next
}

/** Return the current access token, or null when signed out. */
export async function getAuthToken(): Promise<string | null> {
  if (!getter) {
    return null
  }
  try {
    return await getter()
  } catch {
    return null
  }
}

/** Notify the auth gate that the API rejected the session. */
export function signalUnauthorized(): void {
  window.dispatchEvent(new Event('odojournal:unauthorized'))
}
