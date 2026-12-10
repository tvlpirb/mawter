import { apiRequest } from './client'

export type MaintenanceItem = {
  id: string
  name: string
  cost: number
}

export type MaintenanceItemInput = {
  name: string
  cost: number
}

export type MaintenanceRecord = {
  id: string
  vehicle_id: string
  service_type: string
  /** Every service done, primary first. Optional for older cached records. */
  service_types?: string[]
  performed_at: string
  odometer_km: number
  cost: number | null
  vendor: string | null
  notes: string | null
  items: MaintenanceItem[]
  created_at: string
  updated_at: string
  /** Server-assigned sync revision; absent on old cached records. */
  server_revision?: number
}

export type MaintenanceInput = {
  id?: string
  service_type: string
  service_types?: string[]
  performed_at: string
  odometer_km: number
  cost: number | null
  vendor: string | null
  notes: string | null
  items?: MaintenanceItemInput[]
}

export type MaintenanceUpdate = Partial<Omit<MaintenanceInput, 'id'>>

export async function listMaintenance(
  vehicleId: string,
): Promise<MaintenanceRecord[]> {
  const body = await apiRequest<{ items: MaintenanceRecord[] }>(
    `/api/v1/vehicles/${encodeURIComponent(vehicleId)}/maintenance`,
  )
  return body.items
}

export function createMaintenance(
  vehicleId: string,
  input: MaintenanceInput,
): Promise<MaintenanceRecord> {
  return apiRequest<MaintenanceRecord>(
    `/api/v1/vehicles/${encodeURIComponent(vehicleId)}/maintenance`,
    { method: 'POST', body: JSON.stringify(input) },
  )
}

export function updateMaintenance(
  vehicleId: string,
  recordId: string,
  input: MaintenanceUpdate,
): Promise<MaintenanceRecord> {
  return apiRequest<MaintenanceRecord>(
    `/api/v1/vehicles/${encodeURIComponent(vehicleId)}/maintenance/${encodeURIComponent(recordId)}`,
    { method: 'PATCH', body: JSON.stringify(input) },
  )
}

export function deleteMaintenance(
  vehicleId: string,
  recordId: string,
): Promise<void> {
  return apiRequest<void>(
    `/api/v1/vehicles/${encodeURIComponent(vehicleId)}/maintenance/${encodeURIComponent(recordId)}`,
    { method: 'DELETE' },
  )
}
