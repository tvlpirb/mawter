import { describe, expect, it } from 'vitest'

import type { FillUp } from '../src/api/fill-ups'
import type { MaintenanceRecord } from '../src/api/maintenance'
import type { Vehicle } from '../src/api/vehicles'
import { searchAll, type SearchEntry } from '../src/search'

const landCruiser: Vehicle = {
  id: 'v1',
  name: 'Land Cruiser',
  make: 'Toyota',
  model: 'Land Cruiser',
  year: 2019,
  license_plate: 'KCA 404',
  starting_odometer_km: 1000,
  notes: 'Overland build',
  archived_at: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

const corolla: Vehicle = {
  ...landCruiser,
  id: 'v2',
  name: 'Daily',
  make: 'Toyota',
  model: 'Corolla',
  year: 2020,
  license_plate: null,
  notes: null,
}

const fillUp: FillUp = {
  id: 'f1',
  vehicle_id: 'v1',
  filled_at: '2026-12-01T10:00:00',
  odometer_km: 15000,
  volume_l: 80,
  price_per_liter: 1.5,
  is_partial: false,
  station: 'Shell Highway',
  notes: null,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
}

const record: MaintenanceRecord = {
  id: 'm1',
  vehicle_id: 'v1',
  service_type: 'oil_change',
  service_types: ['oil_change', 'oil_filter'],
  performed_at: '2026-11-01',
  odometer_km: 14000,
  cost: 120,
  vendor: 'Garage 42',
  notes: 'Synthetic 5W-30',
  items: [{ id: 'i1', name: 'Oil filter', cost: 40 }],
  created_at: '2026-11-01T00:00:00Z',
  updated_at: '2026-11-01T00:00:00Z',
}

const entries: SearchEntry[] = [
  { vehicle: landCruiser, fillUps: [fillUp], maintenance: [record] },
  { vehicle: corolla, fillUps: [], maintenance: [] },
]

describe('searchAll', () => {
  it('returns nothing for a blank query', () => {
    expect(searchAll(entries, '  ').total).toBe(0)
  })

  it('finds vehicles by identity and plate', () => {
    const byMake = searchAll(entries, 'toyota')
    expect(byMake.vehicles.map((hit) => hit.vehicle.id).sort()).toEqual([
      'v1',
      'v2',
    ])

    const byPlate = searchAll(entries, 'kca 404')
    expect(byPlate.vehicles.map((hit) => hit.vehicle.id)).toEqual(['v1'])
  })

  it('requires every term to match', () => {
    const match = searchAll(entries, 'oil garage')
    expect(match.maintenance).toHaveLength(1)

    const miss = searchAll(entries, 'oil shell')
    expect(miss.maintenance).toHaveLength(0)
  })

  it('searches fill-ups by station, notes, date, and vehicle', () => {
    expect(searchAll(entries, 'shell').fillUps).toHaveLength(1)
    expect(searchAll(entries, '2026-12-01').fillUps).toHaveLength(1)
    expect(searchAll(entries, 'land cruiser').fillUps).toHaveLength(1)
    expect(searchAll(entries, 'daily').fillUps).toHaveLength(0)
  })

  it('searches maintenance by secondary service, vendor, and item', () => {
    expect(searchAll(entries, 'oil filter').maintenance).toHaveLength(1)
    expect(searchAll(entries, 'garage').maintenance).toHaveLength(1)
    expect(searchAll(entries, 'synthetic').maintenance).toHaveLength(1)
  })

  it('ranks vehicles whose name matches above looser matches', () => {
    const withNoteMatch: SearchEntry = {
      vehicle: {
        ...corolla,
        notes: 'Land Cruiser tow pig',
      },
      fillUps: [],
      maintenance: [],
    }
    const results = searchAll([withNoteMatch, entries[0]!], 'land cruiser')
    expect(results.vehicles[0]?.vehicle.id).toBe('v1')
  })

  it('sorts logs newest first', () => {
    const older = {
      ...fillUp,
      id: 'f0',
      filled_at: '2026-01-01T10:00:00',
    }
    const results = searchAll(
      [{ ...entries[0]!, fillUps: [older, fillUp] }],
      'shell',
    )
    expect(results.fillUps.map((hit) => hit.fillUp.id)).toEqual(['f1', 'f0'])
  })
})
