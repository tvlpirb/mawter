import { apiRequest } from './client'

export type InviteStatus = 'active' | 'used' | 'revoked'

export type AdminInvite = {
  id: string
  code: string
  status: InviteStatus
  created_at: string
  created_by_email: string | null
  used_at: string | null
  used_by_email: string | null
}

export type AdminRegistration = {
  registration_enabled: boolean
  invites: AdminInvite[]
}

export type AdminRegistrationState = {
  registration_enabled: boolean
}

export function getAdminRegistration(): Promise<AdminRegistration> {
  return apiRequest<AdminRegistration>('/api/v1/admin/registration')
}

export function setRegistrationEnabled(
  enabled: boolean,
): Promise<AdminRegistrationState> {
  return apiRequest<AdminRegistrationState>('/api/v1/admin/registration', {
    method: 'PATCH',
    body: JSON.stringify({ registration_enabled: enabled }),
  })
}

export function createAdminInvite(): Promise<AdminInvite> {
  return apiRequest<AdminInvite>('/api/v1/admin/invites', { method: 'POST' })
}

export function revokeAdminInvite(inviteId: string): Promise<void> {
  return apiRequest<void>(
    `/api/v1/admin/invites/${encodeURIComponent(inviteId)}`,
    { method: 'DELETE' },
  )
}

export type AdminUser = {
  id: string
  email: string
  display_name: string | null
  created_at: string
  last_sync_at: string | null
  access_version: number
  vehicle_count: number
  attachment_count: number
  attachment_usage_bytes: number
  attachment_quota_bytes: number
  is_admin: boolean
}

export function listAdminUsers(): Promise<{ items: AdminUser[] }> {
  return apiRequest<{ items: AdminUser[] }>('/api/v1/admin/users')
}

export function updateAdminUserQuota(
  userId: string,
  attachmentQuotaBytes: number,
): Promise<AdminUser> {
  return apiRequest<AdminUser>(
    `/api/v1/admin/users/${encodeURIComponent(userId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ attachment_quota_bytes: attachmentQuotaBytes }),
    },
  )
}
