import { afterEach, describe, expect, it } from 'vitest'

import type { Vehicle } from '../src/api/vehicles'
import {
  inferServiceMapModel,
  loadServiceMapModel,
  saveServiceMapModel,
} from '../src/service-map-models'

const vehicle: Vehicle = {
  id: 'v1',
  name: 'Daily',
  make: 'Toyota',
  model: 'Land Cruiser',
  year: 2019,
  license_plate: null,
  starting_odometer_km: 0,
  notes: null,
  archived_at: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

afterEach(() => localStorage.clear())

describe('service map models', () => {
  it('infers Civic and Land Cruiser maps from the vehicle', () => {
    expect(inferServiceMapModel(vehicle)).toBe('lc200')
    expect(
      inferServiceMapModel({
        ...vehicle,
        name: 'Civic',
        make: 'Honda',
        model: 'Civic',
      }),
    ).toBe('civic2000')
    expect(
      inferServiceMapModel({ ...vehicle, make: 'Honda', model: 'Accord' }),
    ).toBe('civic2000')
    expect(inferServiceMapModel(null)).toBe('lc200')
  })

  it('remembers a per-vehicle selection', () => {
    expect(loadServiceMapModel('v1')).toBeNull()
    saveServiceMapModel('v1', 'civic2000')
    expect(loadServiceMapModel('v1')).toBe('civic2000')
    expect(loadServiceMapModel('v2')).toBeNull()
  })
})
