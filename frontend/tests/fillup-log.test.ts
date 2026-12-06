import { describe, expect, it } from 'vitest'

import type { FillUp } from '../src/api/fill-ups'
import { buildFillUpLog } from '../src/fillup-log'

function fillUp(overrides: Partial<FillUp> = {}): FillUp {
  return {
    id: 'id',
    vehicle_id: 'v1',
    filled_at: '2026-12-01T10:00:00',
    odometer_km: 1000,
    volume_l: 40,
    price_per_liter: 1.5,
    is_partial: false,
    station: null,
    notes: null,
    created_at: '2026-12-01T00:00:00+00:00',
    updated_at: '2026-12-01T00:00:00+00:00',
    ...overrides,
  }
}

describe('buildFillUpLog', () => {
  it('groups entries by month, newest month first', () => {
    const months = buildFillUpLog([
      fillUp({ id: 'a', filled_at: '2026-11-05T10:00:00' }),
      fillUp({ id: 'b', filled_at: '2026-12-20T10:00:00', odometer_km: 1200 }),
      fillUp({ id: 'c', filled_at: '2026-12-01T10:00:00', odometer_km: 1100 }),
    ])

    expect(months.map((month) => month.key)).toEqual(['2026-12', '2026-11'])
    expect(months[0].entries.map((entry) => entry.fillUp.id)).toEqual(['b', 'c'])
  })

  it('computes distance since the previous entry', () => {
    const [month] = buildFillUpLog([
      fillUp({ id: 'a', filled_at: '2026-12-01T10:00:00', odometer_km: 1000 }),
      fillUp({ id: 'b', filled_at: '2026-12-20T10:00:00', odometer_km: 1200 }),
    ])

    expect(month.entries[0].distanceKm).toBe(200)
    expect(month.entries[1].distanceKm).toBeNull()
  })

  it('computes month totals', () => {
    const [month] = buildFillUpLog([
      fillUp({ id: 'a', filled_at: '2026-12-01T10:00:00', odometer_km: 1000, volume_l: 40 }),
      fillUp({ id: 'b', filled_at: '2026-12-20T10:00:00', odometer_km: 1200, volume_l: 40 }),
    ])

    expect(month.totalDistanceKm).toBe(200)
    expect(month.totalVolumeL).toBe(80)
    expect(month.totalCost).toBe(120)
  })

  it('attaches economy per full entry', () => {
    const [month] = buildFillUpLog([
      fillUp({ id: 'a', filled_at: '2026-12-01T10:00:00', odometer_km: 1000, volume_l: 40 }),
      fillUp({ id: 'b', filled_at: '2026-12-20T10:00:00', odometer_km: 1200, volume_l: 40 }),
    ])

    expect(month.entries[0].economyKmPerL).toBeCloseTo(5, 5)
    expect(month.entries[1].economyKmPerL).toBeNull()
  })
})
