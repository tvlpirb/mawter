import { afterEach, describe, expect, it } from 'vitest'

import type { FillUp } from '../src/api/fill-ups'
import {
  convertKmPerL,
  deriveEconomies,
  formatEconomy,
  loadEconomyUnit,
  saveEconomyUnit,
} from '../src/economy'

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

function number(value: number): string {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(
    value,
  )
}

afterEach(() => {
  localStorage.clear()
})

describe('deriveEconomies', () => {
  it('returns no economy for the first full entry', () => {
    const economies = deriveEconomies([fillUp({ id: 'a' })])

    expect(economies.get('a')).toBeNull()
  })

  it('computes economy between consecutive full entries', () => {
    const economies = deriveEconomies([
      fillUp({ id: 'a', filled_at: '2026-11-01T10:00:00', odometer_km: 1000, volume_l: 40 }),
      fillUp({ id: 'b', filled_at: '2026-12-01T10:00:00', odometer_km: 1200, volume_l: 40 }),
    ])

    expect(economies.get('b')).toBeCloseTo(5, 5)
  })

  it('absorbs partial fills into the next full entry', () => {
    const economies = deriveEconomies([
      fillUp({ id: 'a', filled_at: '2026-11-01T10:00:00', odometer_km: 1000, volume_l: 40 }),
      fillUp({
        id: 'partial',
        filled_at: '2026-11-15T10:00:00',
        odometer_km: 1100,
        volume_l: 20,
        is_partial: true,
      }),
      fillUp({ id: 'b', filled_at: '2026-12-01T10:00:00', odometer_km: 1200, volume_l: 30 }),
    ])

    expect(economies.get('partial')).toBeNull()
    // (1200 - 1000) / (20 + 30)
    expect(economies.get('b')).toBeCloseTo(4, 5)
  })

  it('orders by timestamp regardless of input order', () => {
    const economies = deriveEconomies([
      fillUp({ id: 'b', filled_at: '2026-12-01T10:00:00', odometer_km: 1200, volume_l: 40 }),
      fillUp({ id: 'a', filled_at: '2026-11-01T10:00:00', odometer_km: 1000, volume_l:40 }),
    ])

    expect(economies.get('a')).toBeNull()
    expect(economies.get('b')).toBeCloseTo(5, 5)
  })
})

describe('formatEconomy', () => {
  it('formats km/l', () => {
    expect(formatEconomy(4, 'km_per_l')).toBe(`${number(4)} km/l`)
  })

  it('formats l/100km', () => {
    expect(formatEconomy(4, 'l_per_100km')).toBe(`${number(25)} l/100km`)
  })

  it('formats mpg', () => {
    expect(formatEconomy(4, 'mpg')).toBe(`${number(4 * 2.35214583)} mpg`)
  })

  it('shows a dash for null', () => {
    expect(formatEconomy(null, 'mpg')).toBe('—')
  })
})

describe('convertKmPerL', () => {
  it('converts between economy units', () => {
    expect(convertKmPerL(5, 'km_per_l')).toBe(5)
    expect(convertKmPerL(5, 'l_per_100km')).toBe(20)
    expect(convertKmPerL(5, 'mpg')).toBeCloseTo(5 * 2.35214583, 5)
  })
})

describe('economy unit preference', () => {
  it('defaults by unit system and persists overrides', () => {
    expect(loadEconomyUnit('metric')).toBe('l_per_100km')
    expect(loadEconomyUnit('imperial')).toBe('mpg')

    saveEconomyUnit('km_per_l')
    expect(loadEconomyUnit('metric')).toBe('km_per_l')
    expect(loadEconomyUnit('imperial')).toBe('km_per_l')
  })
})
