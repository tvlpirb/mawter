import { describe, expect, it } from 'vitest'

import type { FillUp } from '../src/api/fill-ups'
import type { MaintenanceRecord } from '../src/api/maintenance'
import type { Vehicle } from '../src/api/vehicles'
import {
  aggregateSeries,
  buildFleetStats,
  buildMaintenanceSeries,
  buildStatSeries,
  buildStats,
} from '../src/stats'

function fillUp(overrides: Partial<FillUp>): FillUp {
  return {
    id: 'f1',
    vehicle_id: 'v1',
    filled_at: '2026-01-01T10:00:00',
    odometer_km: 1000,
    volume_l: 40,
    price_per_liter: 1.5,
    is_partial: false,
    station: null,
    notes: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

describe('buildStats', () => {
  it('derives totals, averages, and a chronological series', () => {
    const fillUps = [
      fillUp({ id: 'f1', filled_at: '2026-01-01T10:00:00', odometer_km: 1000, volume_l: 40, price_per_liter: 1.5 }),
      fillUp({ id: 'f2', filled_at: '2026-02-01T10:00:00', odometer_km: 1200, volume_l: 40, price_per_liter: 1.6 }),
      fillUp({ id: 'f3', filled_at: '2026-03-01T10:00:00', odometer_km: 1500, volume_l: 40, price_per_liter: 1.7 }),
    ]

    const stats = buildStats(fillUps)

    expect(stats.fillUpCount).toBe(3)
    expect(stats.totalVolumeL).toBe(120)
    expect(stats.totalCost).toBe(40 * 1.5 + 40 * 1.6 + 40 * 1.7)
    expect(stats.totalDistanceKm).toBe(500)
    expect(stats.currentOdometerKm).toBe(1500)
    expect(stats.averageEconomyKmPerL).toBeCloseTo(6.5)
    expect(stats.costPerDistance).toBeCloseTo(192 / 500)
    expect(stats.averagePricePerLiter).toBeCloseTo(1.6)
    expect(stats.bestEconomyKmPerL).toBeCloseTo(7.5)
    expect(stats.worstEconomyKmPerL).toBeCloseTo(5)

    expect(stats.series.map((point) => point.fillUp.id)).toEqual(['f1', 'f2', 'f3'])
    expect(stats.series[0]?.distanceKm).toBeNull()
    expect(stats.series[0]?.economyKmPerL).toBeNull()
    expect(stats.series[1]?.distanceKm).toBe(200)
    expect(stats.series[1]?.economyKmPerL).toBeCloseTo(5)
    expect(stats.series[2]?.economyKmPerL).toBeCloseTo(7.5)
  })

  it('returns empty results for no fill-ups', () => {
    const stats = buildStats([])

    expect(stats.fillUpCount).toBe(0)
    expect(stats.totalCost).toBe(0)
    expect(stats.totalVolumeL).toBe(0)
    expect(stats.totalDistanceKm).toBe(0)
    expect(stats.averageEconomyKmPerL).toBeNull()
    expect(stats.costPerDistance).toBeNull()
    expect(stats.averagePricePerLiter).toBeNull()
    expect(stats.bestEconomyKmPerL).toBeNull()
    expect(stats.worstEconomyKmPerL).toBeNull()
    expect(stats.series).toEqual([])
  })

  it('keeps series chronological regardless of input order', () => {
    const fillUps = [
      fillUp({ id: 'f3', filled_at: '2026-03-01T10:00:00', odometer_km: 1500 }),
      fillUp({ id: 'f1', filled_at: '2026-01-01T10:00:00', odometer_km: 1000 }),
      fillUp({ id: 'f2', filled_at: '2026-02-01T10:00:00', odometer_km: 1200 }),
    ]

    expect(buildStats(fillUps).series.map((point) => point.fillUp.id)).toEqual([
      'f1',
      'f2',
      'f3',
    ])
  })
})

describe('buildStatSeries', () => {
  it('reports distance driven per fill, not the odometer reading', () => {
    const fillUps = [
      fillUp({ id: 'f1', filled_at: '2026-01-01T10:00:00', odometer_km: 1000 }),
      fillUp({ id: 'f2', filled_at: '2026-02-01T10:00:00', odometer_km: 1200 }),
      fillUp({ id: 'f3', filled_at: '2026-03-01T10:00:00', odometer_km: 1500 }),
    ]
    const series = buildStatSeries(buildStats(fillUps), 'metric', 'l_per_100km')

    // First fill has no prior reading; the others are odometer deltas.
    expect(series.distance.map((point) => point.value)).toEqual([200, 300])
    const monthly = aggregateSeries(series.distance, 'month', 'sum')
    expect(monthly.map((point) => point.value)).toEqual([200, 300])
  })
})

describe('aggregateSeries', () => {
  const points = [
    { date: '2026-12-01T10:00:00', label: 'Dec 1', value: 10 },
    { date: '2026-12-08T10:00:00', label: 'Dec 8', value: 20 },
    { date: '2026-12-15T10:00:00', label: 'Dec 15', value: 30 },
    { date: '2027-01-05T10:00:00', label: 'Jan 5', value: 40 },
  ]

  it('returns points unchanged for per-fill granularity', () => {
    expect(aggregateSeries(points, 'fill')).toEqual(points)
  })

  it('sums values per month', () => {
    const result = aggregateSeries(points, 'month', 'sum')

    expect(result.map((point) => point.value)).toEqual([60, 40])
    expect(result[0]?.date).toBe('2026-12')
  })

  it('averages values per month', () => {
    const result = aggregateSeries(points, 'month', 'average')

    expect(result.map((point) => point.value)).toEqual([20, 40])
  })

  it('buckets by Monday-based week in sum mode', () => {
    const result = aggregateSeries(points, 'week', 'sum')

    // 2026-12-01 is a Tuesday -> week of Nov 30; 12-08 and 12-15 are Tuesdays
    // in their own weeks; 2027-01-05 is its own week.
    expect(result).toHaveLength(4)
  })

  it('passes through points without a date', () => {
    const result = aggregateSeries(
      [{ label: 'A', value: 5 }, ...points],
      'month',
      'sum',
    )

    expect(result[0]).toEqual({ label: 'A', value: 5 })
    expect(result).toHaveLength(3)
  })
})


describe('maintenance in stats', () => {
  const maintenance = [
    {
      id: 'm1',
      vehicle_id: 'v1',
      service_type: 'oil_change',
      performed_at: '2026-02-01',
      odometer_km: 1100,
      cost: 120,
      vendor: null,
      notes: null,
      items: [],
      created_at: '2026-02-01T00:00:00Z',
      updated_at: '2026-02-01T00:00:00Z',
    },
  ]

  it('adds maintenance to the combined totals', () => {
    const fillUps = [
      fillUp({ id: 'f1', filled_at: '2026-01-01T10:00:00', odometer_km: 1000 }),
      fillUp({ id: 'f2', filled_at: '2026-02-01T10:00:00', odometer_km: 1200 }),
    ]
    const stats = buildStats(fillUps, maintenance)

    expect(stats.maintenanceCost).toBe(120)
    expect(stats.combinedCost).toBeCloseTo(stats.totalCost + 120)
    expect(stats.combinedCostPerDistance).toBeCloseTo(
      (stats.totalCost + 120) / stats.totalDistanceKm,
    )
  })

  it('builds a maintenance spend series', () => {
    const series = buildMaintenanceSeries(maintenance)

    expect(series).toHaveLength(1)
    expect(series[0]?.value).toBe(120)
    expect(series[0]?.date).toBe('2026-02-01')
  })
})

describe('buildStats with a date span', () => {
  it('carries the first in-window distance from its predecessor', () => {
    const fillUps = [
      fillUp({
        id: 'before',
        filled_at: '2025-12-20T10:00:00',
        odometer_km: 1000,
        volume_l: 40,
      }),
      fillUp({
        id: 'inside',
        filled_at: '2026-01-10T10:00:00',
        odometer_km: 1200,
        volume_l: 40,
      }),
    ]

    const stats = buildStats(fillUps, [], {
      from: '2026-01-01',
      to: '2026-01-31',
    })

    expect(stats.fillUpCount).toBe(1)
    expect(stats.totalDistanceKm).toBe(200)
    expect(stats.averageEconomyKmPerL).toBeCloseTo(5)
    expect(stats.currentOdometerKm).toBe(1200)
    expect(stats.series).toHaveLength(1)
    expect(stats.series[0]).toMatchObject({
      distanceKm: 200,
      economyKmPerL: 5,
    })
  })
})


describe('buildFleetStats', () => {
  it('averages the fuel price from fuel cost, not total cost', () => {
    const vehicle: Vehicle = {
      id: 'v1',
      name: 'Daily',
      make: 'Toyota',
      model: 'Corolla',
      year: 2020,
      license_plate: null,
      starting_odometer_km: 1000,
      notes: null,
      archived_at: null,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    }
    const maintenance: MaintenanceRecord = {
      id: 'm1',
      vehicle_id: 'v1',
      service_type: 'oil_change',
      performed_at: '2026-01-05',
      odometer_km: 1200,
      cost: 100,
      vendor: null,
      notes: null,
      items: [],
      created_at: '2026-01-05T00:00:00Z',
      updated_at: '2026-01-05T00:00:00Z',
    }

    const stats = buildFleetStats([
      {
        vehicle,
        fillUps: [fillUp({ volume_l: 40, price_per_liter: 1.5 })],
        maintenance: [maintenance],
      },
    ])

    expect(stats.totalCost).toBe(160)
    expect(stats.averagePricePerLiter).toBeCloseTo(1.5)
  })
})
