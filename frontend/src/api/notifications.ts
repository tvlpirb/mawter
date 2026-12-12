import { apiRequest } from './client'

export type NotificationSettings = {
  push_enabled: boolean
  email_enabled: boolean
  vapid_public_key: string
  digest_hour: number
  timezone: string
  notify_due: boolean
  notify_weekly: boolean
  email_notifications: boolean
  push_devices: number
}

export type NotificationSettingsUpdate = Partial<
  Pick<
    NotificationSettings,
    | 'digest_hour'
    | 'timezone'
    | 'notify_due'
    | 'notify_weekly'
    | 'email_notifications'
  >
>

export type PushSubscriptionKeys = {
  p256dh: string
  auth: string
}

export type NotificationTestResult = {
  push: number
  email: boolean
}

export function getNotificationSettings(): Promise<NotificationSettings> {
  return apiRequest<NotificationSettings>('/api/v1/notifications/settings')
}

export function updateNotificationSettings(
  input: NotificationSettingsUpdate,
): Promise<NotificationSettings> {
  return apiRequest<NotificationSettings>('/api/v1/notifications/settings', {
    method: 'PATCH',
    body: JSON.stringify(input),
  })
}

export function savePushSubscription(subscription: {
  endpoint: string
  keys: PushSubscriptionKeys
  user_agent?: string
}): Promise<void> {
  return apiRequest<void>('/api/v1/notifications/subscriptions', {
    method: 'POST',
    body: JSON.stringify(subscription),
  })
}

export function removePushSubscription(endpoint: string): Promise<void> {
  return apiRequest<void>('/api/v1/notifications/subscriptions', {
    method: 'DELETE',
    body: JSON.stringify({ endpoint }),
  })
}

export function sendTestNotification(): Promise<NotificationTestResult> {
  return apiRequest<NotificationTestResult>('/api/v1/notifications/test', {
    method: 'POST',
  })
}
