import type { FillUp } from './api/fill-ups'
import type { MaintenanceRecord } from './api/maintenance'
import type { Vehicle } from './api/vehicles'
import {
  maintenanceTypeLabel,
  recordServiceLabel,
  recordServiceTypes,
} from './maintenance-types'

export type VehicleHit = {
  vehicle: Vehicle
  score: number
}

export type FillUpHit = {
  vehicle: Vehicle
  fillUp: FillUp
}

export type MaintenanceHit = {
  vehicle: Vehicle
  record: MaintenanceRecord
}

export type SearchResults = {
  vehicles: VehicleHit[]
  fillUps: FillUpHit[]
  maintenance: MaintenanceHit[]
  total: number
}

export type SearchEntry = {
  vehicle: Vehicle
  fillUps: FillUp[]
  maintenance: MaintenanceRecord[]
}

const MAX_HITS = 40

function tokensFor(query: string): string[] {
  return query.trim().toLowerCase().split(/\s+/).filter(Boolean)
}

function matches(text: string, tokens: string[]): boolean {
  const haystack = text.toLowerCase()
  return tokens.every((token) => haystack.includes(token))
}

function vehicleText(vehicle: Vehicle): string {
  return [
    vehicle.name,
    vehicle.make,
    vehicle.model,
    String(vehicle.year),
    vehicle.license_plate ?? '',
    vehicle.notes ?? '',
  ].join(' ')
}

function fillUpText(vehicle: Vehicle, fillUp: FillUp): string {
  return [
    vehicleText(vehicle),
    fillUp.station ?? '',
    fillUp.notes ?? '',
    fillUp.filled_at,
    String(fillUp.odometer_km),
    fillUp.is_partial ? 'partial' : '',
  ].join(' ')
}

function maintenanceText(vehicle: Vehicle, record: MaintenanceRecord): string {
  return [
    vehicleText(vehicle),
    recordServiceLabel(record),
    recordServiceTypes(record).map(maintenanceTypeLabel).join(' '),
    record.vendor ?? '',
    record.notes ?? '',
    record.performed_at,
    String(record.odometer_km),
    record.cost === null ? '' : String(record.cost),
    ...record.items.map((item) => item.name),
  ].join(' ')
}

function newestFirst<T>(items: T[], date: (item: T) => string): T[] {
  return [...items].sort((a, b) => (date(a) < date(b) ? 1 : -1))
}

/**
 * Rank and filter every cached vehicle and log by all whitespace-separated
 * query terms. Vehicles come first, then logs newest first.
 */
export function searchAll(
  entries: SearchEntry[],
  query: string,
): SearchResults {
  const tokens = tokensFor(query)
  if (tokens.length === 0) {
    return { vehicles: [], fillUps: [], maintenance: [], total: 0 }
  }

  const vehicles: VehicleHit[] = []
  const fillUps: FillUpHit[] = []
  const maintenance: MaintenanceHit[] = []

  for (const entry of entries) {
    const { vehicle } = entry
    const text = vehicleText(vehicle)
    if (matches(text, tokens)) {
      const name = vehicle.name.toLowerCase()
      const score = tokens.every((token) => name.includes(token)) ? 2 : 1
      vehicles.push({ vehicle, score })
    }
    for (const fillUp of entry.fillUps) {
      if (matches(fillUpText(vehicle, fillUp), tokens)) {
        fillUps.push({ vehicle, fillUp })
      }
    }
    for (const record of entry.maintenance) {
      if (matches(maintenanceText(vehicle, record), tokens)) {
        maintenance.push({ vehicle, record })
      }
    }
  }

  vehicles.sort(
    (a, b) =>
      b.score - a.score || a.vehicle.name.localeCompare(b.vehicle.name),
  )
  const sortedFillUps = newestFirst(fillUps, (hit) => hit.fillUp.filled_at).slice(
    0,
    MAX_HITS,
  )
  const sortedMaintenance = newestFirst(
    maintenance,
    (hit) => hit.record.performed_at,
  ).slice(0, MAX_HITS)

  return {
    vehicles,
    fillUps: sortedFillUps,
    maintenance: sortedMaintenance,
    total: vehicles.length + fillUps.length + maintenance.length,
  }
}
