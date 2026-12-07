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

export async function listFillUps(vehicleId: string): Promise<FillUp[]> {
  const body = await apiRequest<{ items: FillUp[] }>(
    `/api/v1/vehicles/${encodeURIComponent(vehicleId)}/fill-ups`,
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
