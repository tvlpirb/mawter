import { apiRequest } from './client'

export type VehicleStatus = 'active' | 'archived' | 'all'

export type Vehicle = {
  id: string
  name: string
  make: string
  model: string
  year: number
  license_plate: string | null
  starting_odometer_km: number | null
  notes: string | null
  archived_at: string | null
  created_at: string
  updated_at: string
  /** Server-assigned sync revision; absent on old cached records. */
  server_revision?: number
}

export type VehicleInput = {
  id?: string
  name: string
  make: string
  model: string
  year: number
  license_plate: string | null
  starting_odometer_km: number | null
  notes: string | null
}

export type VehicleUpdate = Partial<VehicleInput>

export async function listVehicles(
  status: VehicleStatus = 'active',
): Promise<Vehicle[]> {
  const body = await apiRequest<{ items: Vehicle[] }>(
    `/api/v1/vehicles?status=${status}`,
  )
  return body.items
}

export function getVehicle(vehicleId: string): Promise<Vehicle> {
  return apiRequest<Vehicle>(`/api/v1/vehicles/${encodeURIComponent(vehicleId)}`)
}

export function createVehicle(input: VehicleInput): Promise<Vehicle> {
  return apiRequest<Vehicle>('/api/v1/vehicles', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function updateVehicle(
  vehicleId: string,
  input: VehicleUpdate,
): Promise<Vehicle> {
  return apiRequest<Vehicle>(
    `/api/v1/vehicles/${encodeURIComponent(vehicleId)}`,
    { method: 'PATCH', body: JSON.stringify(input) },
  )
}

export function archiveVehicle(vehicleId: string): Promise<Vehicle> {
  return apiRequest<Vehicle>(
    `/api/v1/vehicles/${encodeURIComponent(vehicleId)}/archive`,
    { method: 'POST' },
  )
}

export function restoreVehicle(vehicleId: string): Promise<Vehicle> {
  return apiRequest<Vehicle>(
    `/api/v1/vehicles/${encodeURIComponent(vehicleId)}/restore`,
    { method: 'POST' },
  )
}

export function deleteVehicle(vehicleId: string): Promise<void> {
  return apiRequest<void>(`/api/v1/vehicles/${encodeURIComponent(vehicleId)}`, {
    method: 'DELETE',
  })
}
