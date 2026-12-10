import { apiRequest } from './client'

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
