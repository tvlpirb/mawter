import { apiRequest } from './client'

/** The server's view of the signed-in account (ADR 0025). */
export type CurrentAccount = {
  id: string
  email: string
  display_name: string | null
  is_admin: boolean
  attachment_quota_bytes: number
  last_sync_at: string | null
}

/**
 * Read the current account. A new user claims registration with an optional
 * single-use invite code when the server has closed sign-ups (ADR 0026).
 */
export function getCurrentAccount(inviteCode?: string): Promise<CurrentAccount> {
  const code = inviteCode?.trim()
  return apiRequest<CurrentAccount>('/api/v1/me', {
    headers: code ? { 'X-OdoJournal-Invite-Code': code } : undefined,
  })
}

/** Permanently delete the signed-in account's data on the server. */
export function clearAccountData(): Promise<void> {
  return apiRequest<void>('/api/v1/account/data', { method: 'DELETE' })
}
