import { apiRequest } from './client'

export type MaintenanceReminder = {
  id: string
  vehicle_id: string
  service_type: string
  interval_days: number | null
  interval_km: number | null
  due_on: string | null
  baseline_at: string
  baseline_odometer_km: number | null
  created_at: string
  updated_at: string
  /** Server-assigned sync revision; absent on old cached records. */
  server_revision?: number
}

export type ReminderInput = {
  id?: string
  service_type: string
  interval_days: number | null
  interval_km: number | null
  due_on?: string | null
  baseline_at?: string | null
  baseline_odometer_km?: number | null
}

export type ReminderUpdate = Partial<Omit<ReminderInput, 'id'>>

export async function listReminders(
  vehicleId: string,
): Promise<MaintenanceReminder[]> {
  const body = await apiRequest<{ items: MaintenanceReminder[] }>(
    `/api/v1/vehicles/${encodeURIComponent(vehicleId)}/maintenance-reminders`,
  )
  return body.items
}

export function createReminder(
  vehicleId: string,
  input: ReminderInput,
): Promise<MaintenanceReminder> {
  return apiRequest<MaintenanceReminder>(
    `/api/v1/vehicles/${encodeURIComponent(vehicleId)}/maintenance-reminders`,
    { method: 'POST', body: JSON.stringify(input) },
  )
}

export function updateReminder(
  vehicleId: string,
  reminderId: string,
  input: ReminderUpdate,
): Promise<MaintenanceReminder> {
  return apiRequest<MaintenanceReminder>(
    `/api/v1/vehicles/${encodeURIComponent(vehicleId)}/maintenance-reminders/${encodeURIComponent(reminderId)}`,
    { method: 'PATCH', body: JSON.stringify(input) },
  )
}

export function deleteReminder(
  vehicleId: string,
  reminderId: string,
): Promise<void> {
  return apiRequest<void>(
    `/api/v1/vehicles/${encodeURIComponent(vehicleId)}/maintenance-reminders/${encodeURIComponent(reminderId)}`,
    { method: 'DELETE' },
  )
}
