import { describe, expect, it } from 'vitest'

import type { FillUp } from '../src/api/fill-ups'
import { buildStats } from '../src/stats'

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
