import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { FillUp } from '../src/api/fill-ups'
import type { Vehicle } from '../src/api/vehicles'
import { buildActivity } from '../src/activity'
import { buildFleetStats } from '../src/stats'
import { filterFillUpsByRange } from '../src/time-range'

function makeVehicle(id: string, name: string): Vehicle {
  return {
    id,
    name,
    make: 'Toyota',
    model: 'Corolla',
    year: 2020,
    license_plate: null,
    starting_odometer_km: null,
    notes: null,
    archived_at: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  }
}

function makeFillUp(id: string, vehicleId: string, filledAt: string, odometerKm: number): FillUp {
  return {
    id,
    vehicle_id: vehicleId,
    filled_at: filledAt,
    odometer_km: odometerKm,
    volume_l: 40,
    price_per_liter: 1.5,
    is_partial: false,
    station: null,
    notes: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  }
}

beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-07T12:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('filterFillUpsByRange', () => {
  const fillUps = [
    makeFillUp('a', 'v1', '2026-12-01T10:00:00', 1000),
    makeFillUp('b', 'v1', '2026-07-01T10:00:00', 900),
    makeFillUp('c', 'v1', '2026-01-15T10:00:00', 800),
    makeFillUp('d', 'v1', '2025-11-01T10:00:00', 700),
  ]

  it('keeps everything for all time', () => {
    expect(filterFillUpsByRange(fillUps, 'all')).toHaveLength(4)
  })

  it('keeps only the current year for the year range', () => {
    expect(filterFillUpsByRange(fillUps, 'year').map((f) => f.id)).toEqual([
      'a',
      'b',
      'c',
    ])
  })

  it('keeps only the current month for the month range', () => {
    expect(filterFillUpsByRange(fillUps, 'month').map((f) => f.id)).toEqual(['a'])
  })
})

describe('buildFleetStats', () => {
  it('aggregates totals and averages across vehicles', () => {
    const v1 = makeVehicle('v1', 'A')
    const v2 = makeVehicle('v2', 'B')
    const fleet = buildFleetStats([
      {
        vehicle: v1,
        fillUps: [
          makeFillUp('a', 'v1', '2026-01-01T10:00:00', 1000),
          makeFillUp('b', 'v1', '2026-02-01T10:00:00', 1200),
        ],
      },
      {
        vehicle: v2,
        fillUps: [makeFillUp('c', 'v2', '2026-03-01T10:00:00', 2000)],
      },
    ])

    expect(fleet.vehicleCount).toBe(2)
    expect(fleet.fillUpCount).toBe(3)
    expect(fleet.totalCost).toBe(3 * 40 * 1.5)
    expect(fleet.totalVolumeL).toBe(120)
    expect(fleet.totalDistanceKm).toBe(200)
    expect(fleet.averageEconomyKmPerL).toBeCloseTo(200 / 120)
    expect(fleet.perVehicle).toHaveLength(2)
  })
})

describe('buildActivity', () => {
  it('includes maintenance alongside fill-ups', () => {
    const v1 = makeVehicle('v1', 'A')
    const months = buildActivity([
      {
        vehicle: v1,
        fillUps: [makeFillUp('a', 'v1', '2026-03-01T10:00:00', 1000)],
        maintenance: [
          {
            id: 'm1',
            vehicle_id: 'v1',
            service_type: 'oil_change',
            performed_at: '2026-03-05',
            odometer_km: 1100,
            cost: 120,
            vendor: null,
            notes: null,
            items: [],
            created_at: '2026-03-05T00:00:00Z',
            updated_at: '2026-03-05T00:00:00Z',
          },
        ],
      },
    ])

    expect(months[0]?.items.map((item) => item.kind)).toEqual([
      'maintenance',
      'fill-up',
    ])
  })

  it('groups entries by month across vehicles, newest first', () => {
    const v1 = makeVehicle('v1', 'A')
    const v2 = makeVehicle('v2', 'B')
    const months = buildActivity([
      {
        vehicle: v1,
        fillUps: [makeFillUp('a', 'v1', '2026-03-01T10:00:00', 1000)],
        maintenance: [],
      },
      {
        vehicle: v2,
        fillUps: [makeFillUp('b', 'v2', '2026-01-01T10:00:00', 500)],
        maintenance: [],
      },
    ])

    expect(months.map((month) => month.key)).toEqual(['2026-03', '2026-01'])
    expect(months[0]?.items[0]?.vehicle.id).toBe('v1')
    expect(months[1]?.items[0]?.vehicle.id).toBe('v2')
  })
})
