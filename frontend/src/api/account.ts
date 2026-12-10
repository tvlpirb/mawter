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

export function getCurrentAccount(): Promise<CurrentAccount> {
  return apiRequest<CurrentAccount>('/api/v1/me')
}
