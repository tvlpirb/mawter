import { apiRequest } from './client'

export type FillUp = {
  id: string
  vehicle_id: string
  filled_at: string
  odometer_km: number
  volume_l: number
  price_per_liter: number
  is_partial: boolean
  station: string | null
  notes: string | null
  created_at: string
  updated_at: string
  /** Server-assigned sync revision; absent on old cached records. */
  server_revision?: number
  /** Set when the merged log put this entry out of order. */
  quarantined_at?: string | null
  quarantine_reason?: string | null
}

export type FillUpInput = {
  id?: string
  filled_at: string
  odometer_km: number
  volume_l: number
  price_per_liter: number
  is_partial: boolean
  station: string | null
  notes: string | null
}

export type FillUpUpdate = Partial<FillUpInput>

export async function listFillUps(
  vehicleId: string,
  includeQuarantined = false,
): Promise<FillUp[]> {
  const suffix = includeQuarantined ? '?include_quarantined=true' : ''
  const body = await apiRequest<{ items: FillUp[] }>(
    `/api/v1/vehicles/${encodeURIComponent(vehicleId)}/fill-ups${suffix}`,
  )
  return body.items
}

export function createFillUp(
  vehicleId: string,
  input: FillUpInput,
): Promise<FillUp> {
  return apiRequest<FillUp>(
    `/api/v1/vehicles/${encodeURIComponent(vehicleId)}/fill-ups`,
    { method: 'POST', body: JSON.stringify(input) },
  )
}

export function updateFillUp(
  vehicleId: string,
  fillUpId: string,
  input: FillUpUpdate,
): Promise<FillUp> {
  return apiRequest<FillUp>(
    `/api/v1/vehicles/${encodeURIComponent(vehicleId)}/fill-ups/${encodeURIComponent(fillUpId)}`,
    { method: 'PATCH', body: JSON.stringify(input) },
  )
}

export function deleteFillUp(
  vehicleId: string,
  fillUpId: string,
): Promise<void> {
  return apiRequest<void>(
    `/api/v1/vehicles/${encodeURIComponent(vehicleId)}/fill-ups/${encodeURIComponent(fillUpId)}`,
    { method: 'DELETE' },
  )
}
